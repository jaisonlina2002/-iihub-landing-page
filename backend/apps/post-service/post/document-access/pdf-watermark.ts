import type { Readable } from 'node:stream';

import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib';

import { ATTACHMENT_UPLOAD } from '../attachments/attachment-policy';

export class PdfWatermarkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfWatermarkError';
  }
}

export interface WatermarkStamp {
  /** The downloader's handle, e.g. "asha.k". ASCII by the username rule. */
  username: string;
  /** The access request id; its first 8 characters are printed as the trace ref. */
  traceId: string;
  at: Date;
}

/**
 * Only printable ASCII reaches the page: pdf-lib's standard fonts encode
 * WinAnsi and throw on anything else, and the handle and ids are ASCII anyway.
 */
function ascii(text: string): string {
  return text.replace(/[^\x20-\x7e]/g, '?');
}

export function watermarkLabel(stamp: WatermarkStamp): string {
  const when = stamp.at.toISOString().slice(0, 16).replace('T', ' ');
  return ascii(`Downloaded by @${stamp.username} | ${when} UTC | ref ${stamp.traceId.slice(0, 8)}`);
}

/** Reads a stored object into memory, refusing anything over the upload limit. */
export async function readAll(source: Readable, maxBytes = ATTACHMENT_UPLOAD.MAX_BYTES): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of source) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buf.length;
    if (total > maxBytes) {
      source.destroy();
      throw new PdfWatermarkError('PDF is larger than the upload limit');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

/**
 * Stamps every page with who downloaded the file: one faint diagonal line
 * across the middle (hard to crop out) and one small line along the bottom
 * (easy to read). The trace ref is the access request id, which the
 * document_download audit row ties to a person and a time.
 *
 * Fails closed: an encrypted or unreadable PDF throws PdfWatermarkError and
 * is never served unmarked.
 */
export async function watermarkPdf(bytes: Uint8Array, stamp: WatermarkStamp): Promise<Uint8Array> {
  let doc: PDFDocument;
  try {
    // ignoreEncryption stays false: an encrypted PDF cannot be stamped reliably.
    doc = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    throw new PdfWatermarkError(`Cannot open PDF: ${(error as Error).name}`);
  }

  const label = watermarkLabel(stamp);
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (const page of doc.getPages()) {
    const { width, height } = page.getSize();
    const diagonal = Math.hypot(width, height);

    // Diagonal line: sized to span most of the page diagonal.
    const bigSize = Math.max(10, Math.min(40, (diagonal * 0.8) / Math.max(1, font.widthOfTextAtSize(label, 1))));
    const bigWidth = font.widthOfTextAtSize(label, bigSize);
    const angle = Math.atan2(height, width);
    page.drawText(label, {
      x: width / 2 - (bigWidth / 2) * Math.cos(angle),
      y: height / 2 - (bigWidth / 2) * Math.sin(angle),
      size: bigSize,
      font,
      color: rgb(0.45, 0.45, 0.45),
      opacity: 0.18,
      rotate: degrees((angle * 180) / Math.PI),
    });

    // Footer line.
    page.drawText(label, {
      x: 18,
      y: 10,
      size: 7,
      font,
      color: rgb(0.3, 0.3, 0.3),
      opacity: 0.75,
    });
  }

  doc.setSubject(ascii(`IIHUB download ref ${stamp.traceId.slice(0, 8)}`));
  return doc.save({ useObjectStreams: true });
}
