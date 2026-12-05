"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import type { PDFDocumentProxy } from "pdfjs-dist";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import { Check, Copy, Languages, MessageCircle, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { track } from "@/lib/analytics";
import { Skeleton } from "@/components/ui/skeleton";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

// Widest the page gets at 100%. Wider pages make lines too long to read comfortably.
const MAX_PAGE_WIDTH = 880;
// Smallest box (in CSS px) that counts as an area selection.
const MIN_BOX = 12;

// "ask": open the AI chat about the selection.
export type AskMode = "explain" | "translate" | "ask";
// What the reader picked: text, or an image of a boxed area (scanned pages).
export type Picked = { text: string; image?: string };

type Props = {
  file: Blob;
  page: number;
  zoom: number;
  // Select-area mode: drag a box on the page instead of selecting text.
  snip: boolean;
  onSnipDone: () => void;
  onLoad: (pdf: PDFDocumentProxy) => void;
  onAsk: (picked: Picked, mode: AskMode) => void;
  // Called after each page's text is read: false means a scanned page with no text layer.
  onTextFound: (hasText: boolean) => void;
  // "Show on page": mark this text on the page. `key` changes on every click, so the same text can be shown again.
  highlight?: { page: number; text: string; key: number } | null;
};

type Sel = { picked: Picked; top: number; left: number; at: string };
type Box = { x: number; y: number; w: number; h: number };

export default function PdfPane({ file, page, zoom, snip, onSnipDone, onLoad, onAsk, onTextFound, highlight }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  // Size of the last rendered page. The placeholder keeps this size while the next page renders,
  // so the layout does not collapse and jump on every page change.
  const [pageSize, setPageSize] = useState<{ w: number; h: number } | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [box, setBox] = useState<(Box & { at: string }) | null>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [copied, setCopied] = useState(false);

  // Marks the text of a saved selection on the page. The text layer renders after the page, so retry briefly.
  useEffect(() => {
    if (!highlight || highlight.page !== page || !highlight.text.trim()) return;
    let tries = 0;
    let timer: number | undefined;
    const run = () => {
      const found = markText(sheetRef.current, highlight.text);
      if (!found && tries++ < 25) timer = window.setTimeout(run, 160);
    };
    run();
    return () => window.clearTimeout(timer);
  }, [highlight, page, zoom]);

  // Fit the page to the available width.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    // Ignore tiny changes, so a scrollbar appearing does not trigger a re-render loop.
    const ro = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      setWidth((w) => (Math.abs(w - next) > 4 ? next : w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Back to the top of the page when the page changes.
  useEffect(() => {
    boxRef.current?.scrollTo({ top: 0 });
  }, [page]);

  // Hide the toolbar on scroll. A page or zoom change hides it (and the box) through `at`.
  const at = `${page}-${zoom}`;
  useEffect(() => {
    const hide = () => setSel(null);
    window.addEventListener("scroll", hide, true);
    return () => window.removeEventListener("scroll", hide, true);
  }, []);

  // ---------- Text selection ----------

  function handleMouseUp(e: React.MouseEvent) {
    if (snip) return;
    const s = window.getSelection();
    if (!s) return;

    // A plain click on a word selects that word.
    if (s.isCollapsed) {
      const range = wordRangeAt(e.clientX, e.clientY, boxRef.current);
      if (range) {
        s.removeAllRanges();
        s.addRange(range);
        // PDF.js sometimes splits one word over two text pieces ("i" + "ncrease"). The browser's own
        // word movement crosses those pieces, so widen the selection to the whole word with it.
        if (typeof s.modify === "function") {
          s.collapseToStart();
          s.modify("move", "forward", "character");
          s.modify("move", "backward", "word");
          s.modify("extend", "forward", "word");
          if (/\s$/.test(s.toString())) s.modify("extend", "backward", "character");
        }
      }
    }

    const text = s.toString().replace(/\s+/g, " ").trim();
    if (text.length < 2 || !boxRef.current?.contains(s.anchorNode)) {
      setSel(null);
      return;
    }
    const rect = s.getRangeAt(0).getBoundingClientRect();
    // Keep the toolbar (about 370px wide) inside the window for words near the right edge.
    setSel({ picked: { text }, top: Math.max(8, rect.top - 52), left: Math.max(8, Math.min(rect.left, window.innerWidth - 380)), at });
  }

  // ---------- Area selection (scanned pages) ----------

  function point(e: React.PointerEvent) {
    const r = sheetRef.current!.getBoundingClientRect();
    return { x: Math.min(Math.max(0, e.clientX - r.left), r.width), y: Math.min(Math.max(0, e.clientY - r.top), r.height) };
  }

  function onPointerDown(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = point(e);
    setSel(null);
    setBox({ ...drag.current, w: 0, h: 0, at });
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) return;
    const p = point(e);
    const s = drag.current;
    setBox({ x: Math.min(s.x, p.x), y: Math.min(s.y, p.y), w: Math.abs(p.x - s.x), h: Math.abs(p.y - s.y), at });
  }

  function onPointerUp() {
    const start = drag.current;
    drag.current = null;
    if (!start || !box || box.w < MIN_BOX || box.h < MIN_BOX) {
      setBox(null);
      return;
    }
    const image = cropPage(sheetRef.current, box);
    if (!image) {
      setBox(null);
      return;
    }
    const r = sheetRef.current!.getBoundingClientRect();
    setSel({
      picked: { text: "", image },
      top: Math.max(8, r.top + box.y - 52),
      left: Math.max(8, r.left + box.x),
      at,
    });
  }

  function ask(mode: AskMode) {
    if (!sel) return;
    onAsk(sel.picked, mode);
    window.getSelection()?.removeAllRanges();
    setSel(null);
    setBox(null);
    if (sel.picked.image) onSnipDone();
  }

  async function copySel() {
    if (!sel?.picked.text) return;
    try {
      await navigator.clipboard.writeText(sel.picked.text);
      track("copy", { what: "page_text" });
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {}
  }

  function cancelBox() {
    setSel(null);
    setBox(null);
  }

  // A few px spare: the width only updates on changes over 4px, so a scrollbar appearing must not cause sideways scrolling.
  const pageWidth = Math.max(Math.min((width || MAX_PAGE_WIDTH) - 6, MAX_PAGE_WIDTH) * zoom, 240);
  const showBox = box && box.at === at;

  return (
    <div
      ref={boxRef}
      className="pdf-pane h-full overflow-auto bg-[#EDECE8] px-3 pt-4 pb-24 sm:px-8 sm:pt-6"
      onMouseUp={handleMouseUp}
    >
      <div ref={sheetRef} className="relative mx-auto w-fit" style={{ minHeight: pageSize?.h }}>
        {/* White sheet behind the page, so a page change never shows an empty gap. */}
        {pageSize && (
          <div aria-hidden="true" className="absolute top-0 left-0 bg-white" style={{ width: pageSize.w, height: pageSize.h }} />
        )}
        {/* react-pdf suspends while a page loads. Without this boundary React hides the whole app. */}
        <Suspense fallback={null}>
          <Document
            file={file}
            onLoadSuccess={onLoad}
            loading={<PageSkeleton width={pageWidth} />}
            error={<p className="p-6 text-center text-sm text-muted-foreground">Couldn&apos;t open this PDF.</p>}
            className="relative"
          >
            <Page
              pageNumber={page}
              width={pageWidth}
              loading={
                pageSize ? (
                  <div className="bg-white" style={{ width: pageSize.w, height: pageSize.h }} />
                ) : (
                  <PageSkeleton width={pageWidth} />
                )
              }
              onLoadSuccess={(p) => setPageSize({ w: p.width, h: p.height })}
              onGetTextSuccess={(content) =>
                onTextFound(content.items.some((it) => "str" in it && it.str.trim().length > 0))
              }
              className="overflow-hidden shadow-[0_30px_60px_-35px_rgba(30,20,60,0.25)]"
            />
          </Document>
        </Suspense>

        {/* Select-area layer: sits over the page and draws the box. */}
        {snip && (
          <div
            role="presentation"
            className="absolute inset-0 z-10 cursor-crosshair touch-none bg-primary/[0.04]"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
        )}
        {showBox && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute z-20 rounded-sm border-2 border-primary bg-primary/10 shadow-[0_0_0_9999px_rgba(20,15,40,0.25)]"
            style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
          />
        )}
      </div>

      {sel && sel.at === at && (
        <div
          role="toolbar"
          aria-label="Selection actions"
          className="fade-in fixed z-50 flex items-center gap-0.5 rounded-xl bg-[#17151F] p-1 text-white shadow-[0_16px_32px_-12px_rgba(0,0,0,0.45)]"
          style={{ top: sel.top, left: sel.left }}
          onMouseUp={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <ToolButton onClick={() => ask("translate")}>
            <Languages />
            Translate
          </ToolButton>
          <ToolButton onClick={() => ask("explain")}>
            <Sparkles />
            Explain
          </ToolButton>
          <ToolButton onClick={() => ask("ask")}>
            <MessageCircle />
            Ask AI
          </ToolButton>
          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-white/15" />
          {sel.picked.image ? (
            <ToolButton onClick={cancelBox} label="Cancel selection">
              <X />
            </ToolButton>
          ) : (
            <ToolButton onClick={copySel} label={copied ? "Copied" : "Copy text"}>
              {copied ? <Check /> : <Copy />}
            </ToolButton>
          )}
        </div>
      )}
    </div>
  );
}

function ToolButton({ onClick, label, children }: { onClick: () => void; label?: string; children: React.ReactNode }) {
  return (
    <Button
      size={label ? "icon-sm" : "sm"}
      variant="ghost"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`h-[34px] gap-1.5 text-[13px] font-semibold text-white hover:bg-white/10 hover:text-white ${label ? "w-[34px]" : "px-3"}`}
    >
      {children}
    </Button>
  );
}

// Finds `text` in the page's text layer and marks the pieces it covers. Returns false when the layer isn't there yet.
function markText(sheet: HTMLElement | null, text: string): boolean {
  const layer = sheet?.querySelector(".textLayer");
  const spans = layer ? Array.from(layer.querySelectorAll<HTMLElement>("span")).filter((el) => !el.querySelector("span")) : [];
  if (!spans.length) return false;
  layer!.querySelectorAll(".pdf-hl").forEach((el) => el.classList.remove("pdf-hl"));

  const norm = (t: string) => t.replace(/\s+/g, " ").toLowerCase();
  let full = "";
  const starts: number[] = [];
  for (const el of spans) {
    starts.push(full.length);
    full += norm(el.textContent ?? "") + " ";
  }
  // Long selections often break across hyphenated lines; their start is enough to find them.
  const needle = norm(text).trim();
  let at = full.indexOf(needle);
  let len = needle.length;
  if (at < 0 && needle.length > 40) {
    at = full.indexOf(needle.slice(0, 40));
    len = needle.length;
  }
  if (at < 0) return true;
  const hit = spans.filter((_, i) => starts[i] < at + len && starts[i] + (spans[i].textContent?.length ?? 0) > at);
  hit.forEach((el) => {
    // Restart the fade animation when the same text is shown again.
    el.classList.remove("pdf-hl");
    void el.offsetWidth;
    el.classList.add("pdf-hl");
  });
  hit[0]?.scrollIntoView({ block: "center", behavior: "smooth" });
  return true;
}

// Crops the boxed area out of the rendered page canvas, at the canvas's full resolution.
function cropPage(sheet: HTMLElement | null, box: Box): string | null {
  const canvas = sheet?.querySelector<HTMLCanvasElement>("canvas.react-pdf__Page__canvas");
  if (!canvas) return null;
  const scale = canvas.width / canvas.getBoundingClientRect().width;
  const sx = Math.round(box.x * scale);
  const sy = Math.round(box.y * scale);
  const sw = Math.round(box.w * scale);
  const sh = Math.round(box.h * scale);
  // Keep the image small enough to send fast, but sharp enough to read.
  const out = Math.min(1, 1600 / Math.max(sw, sh));
  const crop = document.createElement("canvas");
  crop.width = Math.max(1, Math.round(sw * out));
  crop.height = Math.max(1, Math.round(sh * out));
  const ctx = crop.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, crop.width, crop.height);
  ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, crop.width, crop.height);
  return crop.toDataURL("image/jpeg", 0.88);
}

// The word under the pointer, inside the PDF text layer.
function wordRangeAt(x: number, y: number, root: HTMLElement | null): Range | null {
  const pos = document.caretPositionFromPoint?.(x, y);
  const node = pos?.offsetNode;
  if (!node || node.nodeType !== Node.TEXT_NODE || !root?.contains(node)) return null;
  if (!node.parentElement?.closest(".textLayer")) return null;

  const text = node.textContent ?? "";
  const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}'’-]/u.test(c);
  let start = pos.offset;
  let end = pos.offset;
  while (start > 0 && isWord(text[start - 1])) start--;
  while (end < text.length && isWord(text[end])) end++;
  if (end - start < 2) return null;

  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  return range;
}

function PageSkeleton({ width }: { width: number }) {
  return <Skeleton className="rounded-sm bg-white/70" style={{ width, height: width * 1.35 }} />;
}
