import { open } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';

/**
 * What is inside a ZIP, before anybody can download it.
 *
 * The upload guard checks a file's first bytes, which is enough to know that a
 * ZIP is a ZIP. It is not enough to know what the ZIP CONTAINS: an archive can
 * carry a Windows executable, a shell script, or a file name that escapes the
 * directory it is unpacked into. Those are decided here, by reading the
 * archive's central directory - the list of entries with their names, sizes
 * and compression method.
 *
 * Everything is read with Node's own `zlib`, so no new dependency is needed.
 * Only the parts of the ZIP format a reader actually needs are implemented:
 * the End Of Central Directory record, the central directory, and the local
 * headers used to pull one entry's bytes back.
 *
 * The archive is never unpacked. Only its directory is read.
 */

const EOCD_SIGNATURE = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const CENTRAL_SIGNATURE = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
const LOCAL_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

const EOCD_SIZE = 22;
const CENTRAL_HEADER_SIZE = 46;
const LOCAL_HEADER_SIZE = 30;

/** A ZIP comment may be up to 64 KiB, so the EOCD can sit that far from the end. */
const MAX_COMMENT = 0xffff;

/** ZIP64 markers: the 16-bit/32-bit fields are all "maxed out" and the real
 *  values live in an extra field this reader does not implement. */
const ZIP64_MARKER_16 = 0xffff;
const ZIP64_MARKER_32 = 0xffffffff;

export const ZIP_LIMITS = {
  /** How many entries an archive may hold. */
  maxEntries: 2000,
  /** How much the archive may expand to once unpacked. */
  maxTotalUncompressedBytes: 200 * 1024 * 1024,
  /** How much one entry may expand relative to how much it takes up. */
  maxCompressionRatio: 100,
  /** How much of one entry is read when its content is inspected. */
  maxEntryBytesToRead: 8 * 1024 * 1024,
} as const;

/**
 * Extensions an uploaded archive may not carry.
 *
 * These are the shapes that execute: binaries the operating system will run,
 * scripts a shell or a browser will run, and the installers that deliver them.
 * A plain data archive (images, documents, source files, data) is untouched.
 */
export const DANGEROUS_ZIP_EXTENSIONS: ReadonlySet<string> = new Set([
  // Windows executables and installers
  'exe', 'com', 'scr', 'pif', 'cpl', 'msi', 'msix', 'msp', 'mst', 'bat', 'cmd',
  'dll', 'ocx', 'sys', 'drv', 'gadget', 'application', 'appx', 'msu',
  // Script hosts and scripts
  'vbs', 'vbe', 'vxd', 'js', 'jse', 'ws', 'wsc', 'wsf', 'wsh', 'hta', 'ps1',
  'psm1', 'psd1', 'sh', 'bash', 'zsh', 'csh', 'ksh', 'py', 'pyc', 'pyo', 'php',
  'phtml', 'pl', 'rb', 'cgi', 'jsp', 'jspx', 'asp', 'aspx', 'cer', 'swf',
  // Library and package formats that carry code
  'jar', 'war', 'ear', 'class', 'jnlp', 'xll', 'apk', 'ipa', 'app', 'deb',
  'rpm', 'pkg', 'dmg', 'appimage', 'run', 'elf', 'so', 'dylib',
  // Shortcuts, registry and script data that auto-run
  'lnk', 'reg', 'url', 'scf', 'inf', 'ins', 'isp', 'job', 'desktop',
  // Disk images: a disk image is a delivery mechanism
  'iso', 'img', 'vhd', 'vhdx', 'vmdk', 'qcow2', 'ova', 'ovf',
]);

/**
 * Somewhere bytes can be read from: a file on disk, or a buffer already in
 * memory. The inspector works on either, so the same rules apply to a post
 * attachment on disk and to a resume held in memory.
 */
export interface ByteSource {
  readonly size: number;
  read(position: number, length: number): Promise<Buffer>;
}

/** A byte source over a buffer already in memory. */
export function bufferSource(buffer: Buffer): ByteSource {
  return {
    size: buffer.length,
    async read(position: number, length: number): Promise<Buffer> {
      if (position < 0 || length <= 0 || position >= buffer.length) return Buffer.alloc(0);
      const start = Math.min(position, buffer.length);
      return buffer.subarray(start, Math.min(start + length, buffer.length));
    },
  };
}

/** A byte source over a file on disk. */
export async function fileSource(filePath: string): Promise<ByteSource> {
  const handle = await open(filePath, 'r');
  const stat = await handle.stat();
  return {
    size: stat.size,
    async read(position: number, length: number): Promise<Buffer> {
      if (position < 0 || length <= 0 || position >= stat.size) return Buffer.alloc(0);
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, position);
      return buffer.subarray(0, bytesRead);
    },
  };
}

/** One entry of the central directory. */
export interface ZipEntry {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
  /** 0 = stored, 8 = deflated. */
  method: number;
  localHeaderOffset: number;
}

export interface ZipInspection {
  ok: boolean;
  /** Why the archive was refused, when it was. */
  reason?: string;
  entries: ZipEntry[];
  /** How much the archive expands to. */
  totalUncompressed: number;
}

function fail(reason: string, entries: ZipEntry[] = [], totalUncompressed = 0): ZipInspection {
  return { ok: false, reason, entries, totalUncompressed };
}

/** The last path segment of an entry name, lower-cased, without its dot. */
export function extensionOf(name: string): string {
  const last = name.split('/').pop() ?? '';
  const dot = last.lastIndexOf('.');
  if (dot <= 0) return '';
  return last.slice(dot + 1).toLowerCase();
}

/**
 * An entry name that would escape the directory it is unpacked into
 * ("zip slip"), or that points at an absolute path.
 */
export function isTraversalEntryName(name: string): boolean {
  if (name.startsWith('/') || name.startsWith('\\')) return true;
  // A Windows drive letter ("C:\evil.dll") or a UNC path.
  if (/^[a-zA-Z]:/.test(name)) return true;
  const segments = name.split(/[\\/]/);
  return segments.some((segment) => segment === '..');
}

/**
 * Reads the archive's central directory and reports what it holds.
 *
 * The file is never unpacked: only the directory is read, so a hostile
 * archive cannot make the server extract anything.
 *
 * `refuseDangerousExtensions: false` keeps every structural check (bombs,
 * names that escape their folder, malformed directories) but leaves the
 * entries' file types to the malware scanner (post attachments).
 */
export async function inspectZip(
  source: ByteSource,
  options: { refuseDangerousExtensions?: boolean } = {},
): Promise<ZipInspection> {
  const refuseDangerousExtensions = options.refuseDangerousExtensions !== false;
  const sizeBytes = source.size;
  if (sizeBytes < EOCD_SIZE) return fail('The archive is too small to be a ZIP.');

  const tailSize = Math.min(sizeBytes, EOCD_SIZE + MAX_COMMENT);
  const tail = await source.read(sizeBytes - tailSize, tailSize);

  // The End Of Central Directory is the last record in the file, before any
  // comment. Scan backwards and take the first hit whose comment length
  // accounts for exactly the rest of the file.
  let eocd = -1;
  for (let i = tail.length - EOCD_SIZE; i >= 0; i -= 1) {
    if (!tail.subarray(i, i + 4).equals(EOCD_SIGNATURE)) continue;
    const commentLength = tail.readUInt16LE(i + 20);
    if (i + EOCD_SIZE + commentLength === tail.length) {
      eocd = i;
      break;
    }
    if (eocd === -1) eocd = i;
  }
  if (eocd === -1) return fail('The archive has no readable central directory.');

  const totalEntries = tail.readUInt16LE(eocd + 10);
  const directorySize = tail.readUInt32LE(eocd + 12);
  const directoryOffset = tail.readUInt32LE(eocd + 16);

  if (
    totalEntries === ZIP64_MARKER_16 ||
    directorySize === ZIP64_MARKER_32 ||
    directoryOffset === ZIP64_MARKER_32
  ) {
    return fail('The archive uses a ZIP64 layout this reader does not support.');
  }
  if (totalEntries > ZIP_LIMITS.maxEntries) {
    return fail(`The archive holds ${totalEntries} entries, over the ${ZIP_LIMITS.maxEntries} allowed.`);
  }
  if (directoryOffset + directorySize > sizeBytes) {
    return fail('The archive directory points outside the file.');
  }

  const directory = await source.read(directoryOffset, directorySize);
  const entries: ZipEntry[] = [];
  let totalUncompressed = 0;
  let cursor = 0;

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + CENTRAL_HEADER_SIZE > directory.length) {
      return fail('The archive directory is truncated.', entries, totalUncompressed);
    }
    if (!directory.subarray(cursor, cursor + 4).equals(CENTRAL_SIGNATURE)) {
      return fail('The archive directory is malformed.', entries, totalUncompressed);
    }
    const method = directory.readUInt16LE(cursor + 10);
    const compressedSize = directory.readUInt32LE(cursor + 20);
    const uncompressedSize = directory.readUInt32LE(cursor + 24);
    const nameLength = directory.readUInt16LE(cursor + 28);
    const extraLength = directory.readUInt16LE(cursor + 30);
    const commentLength = directory.readUInt16LE(cursor + 32);
    const localHeaderOffset = directory.readUInt32LE(cursor + 42);
    const nameStart = cursor + CENTRAL_HEADER_SIZE;
    const name = directory.subarray(nameStart, nameStart + nameLength).toString('utf8');
    cursor = nameStart + nameLength + extraLength + commentLength;

    if (isTraversalEntryName(name)) {
      return fail(`The archive holds a file name that escapes its folder ("${name}").`, entries, totalUncompressed);
    }
    const extension = extensionOf(name);
    if (refuseDangerousExtensions && extension && DANGEROUS_ZIP_EXTENSIONS.has(extension)) {
      return fail(`The archive holds a file this service does not accept (".${extension}").`, entries, totalUncompressed);
    }

    totalUncompressed += uncompressedSize;
    if (totalUncompressed > ZIP_LIMITS.maxTotalUncompressedBytes) {
      return fail('The archive expands to more than the allowed size.', entries, totalUncompressed);
    }
    if (
      compressedSize > 0 &&
      uncompressedSize / compressedSize > ZIP_LIMITS.maxCompressionRatio
    ) {
      return fail('The archive expands far beyond its own size.', entries, totalUncompressed);
    }

    entries.push({ name, compressedSize, uncompressedSize, method, localHeaderOffset });
  }

  return { ok: true, entries, totalUncompressed };
}

/**
 * One entry's bytes, read back from the archive.
 *
 * Only entries small enough to matter are read, and only when the caller
 * asks for them - the directory read above never unpacks anything.
 */
export async function readZipEntry(
  source: ByteSource,
  entry: ZipEntry,
  maxBytes = ZIP_LIMITS.maxEntryBytesToRead,
): Promise<Buffer | null> {
  const local = await source.read(entry.localHeaderOffset, LOCAL_HEADER_SIZE);
  if (local.length < LOCAL_HEADER_SIZE || !local.subarray(0, 4).equals(LOCAL_SIGNATURE)) {
    return null;
  }
  const nameLength = local.readUInt16LE(26);
  const extraLength = local.readUInt16LE(28);
  const dataStart = entry.localHeaderOffset + LOCAL_HEADER_SIZE + nameLength + extraLength;
  const toRead = Math.min(entry.compressedSize, maxBytes);
  if (toRead <= 0) return Buffer.alloc(0);
  const compressed = await source.read(dataStart, toRead);

  if (entry.method === 0) return compressed;
  if (entry.method !== 8) return null;
  try {
    return inflateRawSync(compressed);
  } catch {
    return null;
  }
}

/** Entry names whose content is text worth reading for hostile markers. */
export function isTextEntry(name: string): boolean {
  const extension = extensionOf(name);
  return (
    extension === 'xml' ||
    extension === 'txt' ||
    extension === 'htm' ||
    extension === 'html' ||
    extension === 'rels' ||
    extension === 'json' ||
    extension === 'csv' ||
    extension === 'svg' ||
    extension === 'md'
  );
}
