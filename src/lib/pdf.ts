import type { PDFDocumentProxy } from "pdfjs-dist";

// Below this many characters we treat the page as scanned and send an image instead.
const MIN_TEXT_CHARS = 40;

// prevTail / nextHead: a little text from the pages around this one, so the model can
// finish a sentence that is cut at the page break. They are context only, not translated.
export type PagePayload = { text: string; prevTail?: string; nextHead?: string } | { image: string };

const CONTEXT_CHARS = 300;

export async function getPageText(pdf: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  let out = "";
  for (const item of content.items) {
    if (!("str" in item)) continue;
    out += item.str + (item.hasEOL ? "\n" : "");
  }
  return out.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

async function renderPageJpeg(pdf: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1.6 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvas, viewport }).promise;
  const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

export async function getPagePayload(pdf: PDFDocumentProxy, pageNumber: number): Promise<PagePayload> {
  const text = await getPageText(pdf, pageNumber);
  if (text.length >= MIN_TEXT_CHARS) {
    const [prev, next] = await Promise.all([
      pageNumber > 1 ? getPageText(pdf, pageNumber - 1) : Promise.resolve(""),
      pageNumber < pdf.numPages ? getPageText(pdf, pageNumber + 1) : Promise.resolve(""),
    ]);
    return {
      text,
      prevTail: prev.slice(-CONTEXT_CHARS) || undefined,
      nextHead: next.slice(0, CONTEXT_CHARS) || undefined,
    };
  }
  return { image: await renderPageJpeg(pdf, pageNumber) };
}
