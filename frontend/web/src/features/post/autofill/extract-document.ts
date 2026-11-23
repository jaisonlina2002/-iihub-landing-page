/**
 * Reads the text of a picked attachment in the browser, for auto-fill.
 *
 *   .pdf             pdf.js text layer (scanned PDFs have none → "")
 *   .docx            mammoth's raw text
 *   .png .jpg .jpeg .webp  OCR with tesseract.js (English) — flyers and posters
 *
 * Every reader is imported only when a file of its kind is picked, so none of
 * them weigh on the create page's first load. Old binary .doc files cannot be
 * read in a browser (and the attachment policy does not accept them).
 *
 * OCR note: tesseract.js fetches its worker, engine and English language data
 * from cdn.jsdelivr.net the first time it runs (several MB, then cached by the
 * browser). If the site's Content-Security-Policy blocks that host, image
 * auto-fill fails quietly and the upload itself is unaffected.
 */

export type DocumentKind = "pdf" | "docx" | "image";

export function documentKindOf(fileName: string): DocumentKind | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".pdf")) return "pdf";
  if (lower.endsWith(".docx")) return "docx";
  if (/\.(png|jpe?g|webp)$/.test(lower)) return "image";
  return null;
}

async function docxText(file: File): Promise<string> {
  const mod = await import("mammoth");
  const mammoth = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return value;
}

async function imageText(file: File): Promise<string> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(file);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

/**
 * First-aid on whatever a reader returned, before the auto-fill engine's own
 * sanitiser sees it: zero-width and unprintable glyphs out, OCR's decorative
 * backslashes out, line endings normalised. The heavy noise-line dropping is
 * fields.ts's job; this only stops the raw bytes from confusing it.
 */
function preenOcrText(raw: string): string {
  return (raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u2060\uFEFF]/g, "")
    .replace(/\\+/g, " ");
}

/** The document's text ("" when it has none). Throws only when the file cannot be read at all. */
export async function extractDocumentText(file: File): Promise<string> {
  switch (documentKindOf(file.name)) {
    case "pdf": {
      const { extractPdfText } = await import("@/shared/pdf/extract-text");
      return preenOcrText(await extractPdfText(file));
    }
    case "docx":
      return preenOcrText(await docxText(file));
    case "image":
      return preenOcrText(await imageText(file));
    default:
      return "";
  }
}
