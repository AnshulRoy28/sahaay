import type { Extracted } from "./types";
import anydocWorkerUrl from "./document.worker.ts?worker&url";

async function anydoc(bytes: ArrayBuffer): Promise<string> {
  const worker = new Worker(anydocWorkerUrl, { type: "module" });
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { worker.terminate(); reject(new Error("AnyDoc conversion timed out.")); }, 45000);
    worker.onmessage = (event) => {
      clearTimeout(timer); worker.terminate();
      if (event.data.error) reject(Object.assign(new Error(event.data.error), { code: event.data.code }));
      else resolve(event.data.markdown);
    };
    worker.onerror = () => { clearTimeout(timer); worker.terminate(); reject(new Error("AnyDoc could not start.")); };
    worker.postMessage(bytes, [bytes]);
  });
}
export async function extractPdf(file: File, progress: (message: string) => void): Promise<Extracted> {
  if (file.size > 25 * 1024 * 1024) throw new Error("Please choose a PDF smaller than 25 MB.");
  const bytes = await file.arrayBuffer();
  progress("Reading your textbook with AnyDoc…");
  // Start AnyDoc immediately; attach rejection handling while PDF page extraction runs.
  const converted = anydoc(bytes.slice(0)).then(markdown => ({ markdown, error: null as Error | null }), error => ({ markdown: "", error: error as Error }));
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: bytes });
  const doc = await task.promise;
  try {
    if (doc.numPages > 500) throw new Error("Please split the textbook into units of up to 500 pages.");
    const labels = await doc.getPageLabels();
    const pages = [];
    let empty = 0;
    for (let page = 1; page <= doc.numPages; page++) {
      progress(`Reading page ${page} of ${doc.numPages}…`);
      const current = await doc.getPage(page);
      const content = await current.getTextContent();
      const text = content.items.map(item => "str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "").join("");
      const printed = text.match(/Unit\s+\d+\.indd\s+(\d+)/i)?.[1];
      pages.push({ page, label: printed || labels?.[page - 1] || String(page), text });
      if (text.trim().length < 45) empty++;
      current.cleanup();
    }
    const result = await converted;
    if (empty > 0 || (result.error as Error & { code?: string })?.code === "needsOcr") {
      throw Object.assign(new Error(`${empty || "Some"} pages need OCR.`), { needsOcr: true, pageCount: doc.numPages });
    }
    const markdown = result.markdown || pages.map(p => `## PDF page ${p.page} · textbook page ${p.label}\n\n${p.text}`).join("\n\n");
    const damaged = pages.some(p => (p.text.match(/�/g)?.length || 0) > 8);
    return { pages, markdown, pageCount: doc.numPages, method: result.markdown ? "AnyDoc + PDF.js page mapping" : "PDF.js text extraction",
      warning: result.error ? `PDF text extraction was used because AnyDoc was unavailable (${result.error.message.slice(0, 140)}).` : damaged ? "Some punctuation may be imperfect. Check the original PDF when a passage looks unclear." : undefined };
  } finally { await task.destroy(); }
}
