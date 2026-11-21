import JSZip from 'jszip';

/**
 * Minimal but genuine files of each supported kind, for the attachment specs.
 * Test-only: lives under test/ so it is never built into the app.
 */

export const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n', 'latin1');

export const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('IHDR-and-the-rest'),
]);

export const JPG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from('JFIF-and-the-rest'),
]);

export const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]), // chunk size, any value passes the sniff
  Buffer.from('WEBP'),
  Buffer.from('VP8-and-the-rest'),
]);

/** A Windows executable header - what a renamed .exe looks like. */
export const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64, 0x90)]);

export const SHELL_SCRIPT = Buffer.from('#!/bin/sh\nrm -rf /\n');

/** A ZIP holding the given entries, so a spec can build an archive on purpose. */
export async function zipWith(entries: Record<string, string>): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(entries)) zip.file(name, content);
  return zip.generateAsync({ type: 'nodebuffer' });
}

export const officeFile = (part: 'word' | 'ppt' | 'xl') =>
  zipWith({
    '[Content_Types].xml': '<Types/>',
    [`${part}/document.xml`]: '<doc/>',
  });

export const plainZip = () => zipWith({ 'readme.txt': 'hello', 'data/values.csv': '1,2,3' });

export const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  zip: 'application/zip',
} as const;
