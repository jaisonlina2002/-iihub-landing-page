/** pdf-parse ships no types for its inner entry point (see resume-text.ts). */
declare module 'pdf-parse/lib/pdf-parse.js' {
  const pdfParse: (
    data: Uint8Array,
  ) => Promise<{ text: string; numpages: number }>;
  export default pdfParse;
}
