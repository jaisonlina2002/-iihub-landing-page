/**
 * Reads the text layer of a PDF in the browser with pdf.js.
 *
 * Loaded only when a PDF is picked (dynamic import), so pdf.js never weighs
 * on the first load of the create page. `isEvalSupported: false` keeps
 * pdf.js from compiling font code with eval (defence in depth for
 * CVE-2024-4367, already fixed in this pdf.js version). Scanned PDFs have no
 * text layer and come back as "".
 */
export async function extractPdfText(file: File, maxPages = 8): Promise<string> {
  // A damaged PDF can leave the parser waiting forever; fail honestly after
  // 20s (the row shows "failed", the upload itself is never affected).
  return Promise.race([
    readPdfText(file, maxPages),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("PDF parsing timed out")), 20_000)),
  ]);
}

async function readPdfText(file: File, maxPages: number): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // One shared worker, bundled by webpack as a real module worker.
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(
      new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url),
      { type: "module" },
    );
  }
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  try {
    const pages: string[] = [];
    const last = Math.min(doc.numPages, maxPages);
    for (let n = 1; n <= last; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if (!("str" in item)) continue;
        text += item.str;
        text += item.hasEOL ? "\n" : " ";
      }
      pages.push(text);
      page.cleanup();
    }
    return pages.join("\n\n");
  } finally {
    void doc.destroy();
  }
}
