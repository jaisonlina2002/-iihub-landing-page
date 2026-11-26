import { open } from 'node:fs/promises';
import { findPdfGuardMarkers, RESUME_GUARD_RULES } from '../apps/media-service/media/upload-guard';

async function readSelectedFile(path: string): Promise<Buffer> {
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > RESUME_GUARD_RULES.maxBytes) {
      throw new Error('invalid input');
    }
    const bytes = Buffer.alloc(RESUME_GUARD_RULES.maxBytes + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(bytes, length, bytes.length - length, null);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > RESUME_GUARD_RULES.maxBytes) throw new Error('invalid input');
    return bytes.subarray(0, length);
  } finally {
    await file.close();
  }
}

async function readStdin(): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > RESUME_GUARD_RULES.maxBytes) throw new Error('invalid input');
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, size);
}

async function main(): Promise<void> {
  if (process.argv.length !== 3) throw new Error('invalid input');
  const input = process.argv[2] === '-' ? await readStdin() : await readSelectedFile(process.argv[2]);
  if (!input.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error('invalid input');
  const markers = findPdfGuardMarkers(input);
  if (markers.length) process.stdout.write(`${markers.join('\n')}\n`);
}

void main().catch(() => {
  process.stderr.write('Could not inspect input. Choose a readable PDF no larger than 5 MB.\n');
  process.exitCode = 1;
});
