"use client";

import { BookOpen, Check, Copy, FileText, Languages, Mic, MoreHorizontal, RefreshCw, SendHorizontal, Trash2, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { track } from "@/lib/analytics";
import type { PastCall } from "@/lib/cloud";
import type { AskRow, PageTranslation, ReadingTheme } from "@/lib/types";
import { language } from "@/lib/languages";
import { useLang } from "@/lib/lang-pref";
import { contactLink } from "@/lib/plan-flags";
import IconTip from "./IconTip";
import { TranslationLanguageSelect } from "./LanguagePicker";
import type { VoiceLine } from "./VoiceCard";

export type SideTab = "page" | "selections" | "ai";

// A chat question that is waiting for its answer (or failed).
export type ChatPending = { question: string; image?: string; loading: boolean; error?: string };

// The Explain / Translate request that is running now (not saved yet).
export type Ask = {
  selection: string;
  image?: string;
  mode: "explain" | "translate";
  loading: boolean;
  error?: string;
};

// A selection the next chat question is about ("Ask AI" on the page, or "Ask follow-up").
export type Quote = { text: string; image?: string };

type Props = {
  page: number;
  numPages: number;
  bookTitle: string;
  tab: SideTab;
  onTab: (t: SideTab) => void;
  theme: ReadingTheme;
  onClose: () => void;
  onGoToPage: (page: number) => void;

  // Page tab
  translation: PageTranslation | undefined; // undefined = not cached
  cachedLoaded: boolean;
  saved: boolean;
  loading: boolean;
  // A first draft is on screen while the second model polishes it.
  previewing?: boolean;
  stage?: string;
  error?: string;
  nextReady: boolean;
  nextLoading: boolean;
  onTranslate: (force?: boolean) => void;
  onTranslateNext: () => void;

  // Selections tab
  ask: Ask | null;
  history: AskRow[];
  onShowOnPage: (row: AskRow) => void;
  onFollowUp: (row: AskRow) => void;
  onDelete: (row: AskRow) => void;

  // Ask AI tab (history rows with mode "chat", plus Talk calls)
  chat: ChatPending | null;
  chatStart: number;
  onNewChat: () => void;
  onChatSend: (question: string) => void;
  quote: Quote | null;
  onClearQuote: () => void;
  onTalk: () => void;
  pastCalls: PastCall[];
  // The call running now; its lines show at the end of the chat.
  liveLines: VoiceLine[] | null;
  // The live-call bar that replaces the text box during a call.
  voiceBar: React.ReactNode;
  voiceLive: boolean;
};

const tabTrigger =
  "h-9 flex-1 gap-1.5 rounded-lg px-3 text-[14px] font-medium text-[var(--r-muted)] hover:text-[var(--r-ink)] data-[active]:bg-[var(--r-bg)] data-[active]:font-semibold data-[active]:text-[var(--r-ink)] data-[active]:shadow-sm";

const outlineIcon = "size-10 border-[var(--r-hair)] bg-transparent text-[var(--r-muted)] hover:bg-[var(--r-soft)] hover:text-[var(--r-ink)]";

export default function TranslationPanel(props: Props) {
  const { page, tab, theme } = props;
  const pageScroll = useRef<HTMLDivElement>(null);

  // A new page starts at the top of the translation.
  useEffect(() => {
    pageScroll.current?.querySelector("[data-slot=scroll-area-viewport]")?.scrollTo({ top: 0 });
  }, [page]);

  const selections = props.history.filter((h) => h.mode !== "chat");
  const selectionCount = selections.length + (props.ask?.loading ? 1 : 0);

  return (
    <section aria-label="Reading help" className={`theme-${theme} flex h-full min-h-0 flex-col bg-[var(--r-bg)] text-[var(--r-ink)] transition-colors`}>
      <Tabs value={tab} onValueChange={(v) => props.onTab(v as SideTab)} className="min-h-0 flex-1 gap-0">
        {/* Header stays put; only the tab content scrolls. */}
        <div className="flex items-center gap-2 border-b border-[var(--r-hair)] px-4 py-3">
          <TabsList className="h-11 flex-1 rounded-xl bg-[var(--r-soft)] p-1">
            <TabsTrigger value="page" className={tabTrigger}>
              Page
            </TabsTrigger>
            <TabsTrigger value="selections" className={`${tabTrigger} group/sel`}>
              Selections
              {selectionCount > 0 && (
                <span className="rounded-full bg-[var(--r-hair)] px-1.5 text-[11px] leading-[18px] font-semibold text-[var(--r-muted)] tabular-nums group-data-[active]/sel:bg-[var(--r-accent)] group-data-[active]/sel:text-[var(--r-bg)]">
                  {selectionCount}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="ai" className={tabTrigger}>
              Ask AI
              {props.voiceLive && <span className="size-1.5 rounded-full bg-emerald-500" aria-label="Call live" />}
            </TabsTrigger>
          </TabsList>
          <IconTip label="Close panel" variant="ghost" size="icon" className="text-[var(--r-muted)] hover:bg-[var(--r-soft)] hover:text-[var(--r-ink)]" onClick={props.onClose}>
            <X />
          </IconTip>
        </div>

        <TabsContent value="page" className="min-h-0">
          <ScrollArea ref={pageScroll} className="h-full">
            <PageTab {...props} />
          </ScrollArea>
        </TabsContent>

        <TabsContent value="selections" className="min-h-0">
          <ScrollArea className="h-full">
            <SelectionsTab
              page={page}
              ask={props.ask}
              rows={selections}
              onShowOnPage={props.onShowOnPage}
              onFollowUp={props.onFollowUp}
              onDelete={props.onDelete}
            />
          </ScrollArea>
        </TabsContent>

        {/* Kept mounted so a live call and a half-typed question survive switching tabs. */}
        <TabsContent value="ai" keepMounted className="flex min-h-0 flex-col data-[hidden]:hidden">
          <ChatTab {...props} />
        </TabsContent>
      </Tabs>
    </section>
  );
}

// ---------- Page tab ----------

function PageTab(props: Props) {
  const { translation, loading, error, cachedLoaded, page, numPages } = props;
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!translation) return;
    const text = translation.blocks
      .map((b) => (b.type === "list" ? b.items.map((i) => `• ${i}`).join("\n") : b.text))
      .join("\n\n")
      .replace(/\*\*/g, "");
    await navigator.clipboard.writeText(text);
    track("copy", { what: "page_translation" });
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const ready = !!translation && !loading;
  return (
    <div aria-live="polite" className="flex flex-col px-5 pt-5 pb-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-[22px] leading-tight font-bold tracking-[-0.02em]">Page {page}</h2>
          <TranslationLanguageSelect compact className="mt-1 w-fit" />
        </div>
        {props.saved && ready ? (
          <span className="flex items-center gap-1 rounded-full border border-[var(--r-hair)] px-2.5 py-1 text-[12.5px] font-medium text-[var(--r-muted)]">
            <Check className="size-3.5" /> Saved
          </span>
        ) : loading ? (
          <span className="flex items-center gap-1.5 rounded-full border border-[var(--r-hair)] px-2.5 py-1 text-[12.5px] font-medium text-[var(--r-muted)]">
            <span className="size-1.5 animate-pulse rounded-full bg-[var(--r-accent)]" /> {props.previewing ? "Polishing" : "Translating"}
          </span>
        ) : null}
      </div>

      {ready && (
        <div className="mt-4 flex gap-2">
          <IconTip label={copied ? "Copied" : "Copy translation"} variant="outline" size="icon-lg" className={outlineIcon} onClick={copy}>
            {copied ? <Check /> : <Copy />}
          </IconTip>
          <IconTip label="Translate again" variant="outline" size="icon-lg" className={outlineIcon} onClick={() => props.onTranslate(true)}>
            <RefreshCw />
          </IconTip>
        </div>
      )}

      <div className="mt-4 border-t border-[var(--r-hair)]" />

      {loading && props.previewing && translation ? (
        <>
          <p className="mt-4 flex items-center gap-2 text-[12.5px] font-medium text-[var(--r-muted)]">
            <span className="size-1.5 animate-pulse rounded-full bg-[var(--r-accent)]" />
            First draft · {props.stage ?? "Polishing it with a second model…"}
          </p>
          <div className="opacity-90">
            <TranslationBody data={translation} />
          </div>
        </>
      ) : loading ? (
        <TranslationSkeleton label={props.stage} />
      ) : error ? (
        <div className="flex flex-col items-start gap-3 py-8">
          <p className="text-[15px] font-semibold">Translation failed.</p>
          <p className="text-sm text-[var(--r-muted)]">{error}</p>
          <Button size="lg" className="h-11 px-4 font-semibold" onClick={() => props.onTranslate(true)}>
            Try again
          </Button>
        </div>
      ) : translation ? (
        <TranslationBody data={translation} />
      ) : cachedLoaded ? (
        <div className="flex flex-col items-start gap-3 py-8">
          <p className="text-lg font-bold tracking-[-0.02em]">Not translated yet</p>
          <p className="text-[14.5px] leading-relaxed text-[var(--r-muted)]">
            Once a page is translated, it&apos;s saved. You won&apos;t spend tokens on it again.
          </p>
          <Button size="lg" className="mt-1 h-11 px-4 font-semibold" onClick={() => props.onTranslate()}>
            <Languages />
            Translate page {page}
          </Button>
        </div>
      ) : null}

      {ready && page < numPages && (
        <div className="mt-5 flex items-center gap-3 rounded-2xl bg-[var(--r-soft)] px-4 py-3.5 ring-1 ring-[var(--r-hair)]">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[14.5px] font-bold">Next: page {page + 1}</span>
            <span className="text-[12.5px] text-[var(--r-muted)]">
              {props.nextReady ? "Translated and saved" : props.nextLoading ? "Translating…" : "Not translated yet"}
            </span>
          </span>
          {props.nextReady ? (
            <Button className="h-10 px-4 font-semibold" onClick={() => props.onGoToPage(page + 1)}>
              Go to page {page + 1}
            </Button>
          ) : (
            <Button className="h-10 px-4 font-semibold" onClick={props.onTranslateNext} disabled={props.nextLoading}>
              {props.nextLoading ? "Translating…" : `Translate page ${page + 1}`}
            </Button>
          )}
        </div>
      )}

      {ready && <ReportLink title={props.bookTitle} page={page} />}
    </div>
  );
}

// Opens WhatsApp with the developer, with the book and page filled in.
function ReportLink({ title, page }: { title: string; page: number }) {
  // Shown only when the site owner set a contact number (NEXT_PUBLIC_DEVELOPER_CONTACT).
  const href = contactLink(`Parho: the translation of page ${page} of "${title}" looks wrong.`);
  if (!href) return null;
  return (
    <p className="mt-4 text-[13px] text-[var(--r-muted)]">
      Translation looks wrong?{" "}
      <a href={href} target="_blank"
        rel="noreferrer"
        onClick={() => track("report_translation")}
        className="font-semibold text-[var(--r-accent)] underline"
      >
        Report it
      </a>
    </p>
  );
}

// Renders **bold** inside a line of text.
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") && p.length > 4 ? (
          <strong key={i} className="font-bold text-[var(--r-strong)]">
            {p.slice(2, -2)}
          </strong>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

function TranslationBody({ data }: { data: PageTranslation }) {
  const lang = language(useLang());
  if (data.blocks.length === 0) {
    return <p className="py-8 text-[15px] text-[var(--r-muted)]">No text found on this page to translate.</p>;
  }
  // Paragraphs are numbered ¶1, ¶2… so the reader can refer to them; headings are not.
  let n = 0;
  return (
    <div className="fade-in">
      <article lang={lang.htmlLang} dir="auto" className="-mx-2.5 flex flex-col gap-1 pt-3 text-[16.5px] leading-[1.75]">
        {data.blocks.map((b, i) => {
          if (b.type === "heading") {
            return (
              <h3 key={i} dir="auto" className="mt-2 px-2.5 text-[19px] leading-tight font-bold tracking-[-0.02em]">
                {b.text.replace(/\*\*/g, "")}
              </h3>
            );
          }
          n++;
          return (
            <div key={i} className="rounded-xl px-2.5 py-2 transition-colors hover:bg-[var(--r-soft)]">
              <span className="mb-0.5 block text-[12px] font-semibold text-[var(--r-muted)] tabular-nums">¶{n}</span>
              {b.type === "list" ? (
                <ul className="list-disc space-y-1 pl-5 marker:text-[var(--r-accent)]">
                  {(b.items ?? []).map((it, j) => (
                    <li key={j}>
                      <RichText text={it} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p dir="auto" className={b.type === "quote" ? "italic" : undefined}>
                  <RichText text={b.text} />
                </p>
              )}
            </div>
          );
        })}
      </article>

      {data.glossary.length > 0 && (
        <div className="pt-4">
          <p className="mb-2.5 text-xs font-semibold tracking-[0.08em] text-[var(--r-muted)] uppercase">Mushkil alfaaz · {data.glossary.length}</p>
          <dl className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-px overflow-hidden rounded-[14px] border border-[var(--r-hair)] bg-[var(--r-hair)]">
            {data.glossary.map((g) => (
              <div key={g.word} className="flex flex-col gap-0.5 bg-[var(--r-bg)] px-4 py-3">
                <dt className="font-serif text-[14px] text-[var(--r-muted)] italic">{g.word}</dt>
                <dd dir="auto" className="text-[15px] font-semibold">{g.meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function TranslationSkeleton({ label }: { label?: string }) {
  const widths = ["w-full", "w-11/12", "w-full", "w-3/4", "w-full", "w-10/12", "w-2/3"];
  return (
    <div className="flex flex-col gap-3.5 py-6" aria-label="Translating">
      <p className="mb-1 flex items-center gap-2 text-[13px] font-medium text-[var(--r-muted)]">
        <span className="size-1.5 animate-pulse rounded-full bg-[var(--r-accent)]" />
        {label ?? "Translating…"}
      </p>
      {widths.map((w, i) => (
        <Skeleton key={i} className={`h-4 bg-[var(--r-hair)] ${w}`} />
      ))}
    </div>
  );
}

// ---------- Selections tab ----------

type Filter = "all" | "words" | "explanations";

// Up to three words counts as a word; longer translations are phrases.
const kindOf = (row: { mode: AskRow["mode"]; selection: string; image?: string }) =>
  row.mode === "explain" ? "Explanation" : row.image ? "Area" : row.selection.trim().split(/\s+/).length <= 3 ? "Word" : "Phrase";

function SelectionsTab({
  page,
  ask,
  rows,
  onShowOnPage,
  onFollowUp,
  onDelete,
}: {
  page: number;
  ask: Ask | null;
  rows: AskRow[];
  onShowOnPage: (row: AskRow) => void;
  onFollowUp: (row: AskRow) => void;
  onDelete: (row: AskRow) => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const words = rows.filter((r) => r.mode === "translate");
  const explanations = rows.filter((r) => r.mode === "explain");
  const shown = filter === "words" ? words : filter === "explanations" ? explanations : rows;
  const showAsk = !!ask && (ask.loading || !!ask.error) && (filter === "all" || (filter === "words") === (ask.mode === "translate"));

  if (rows.length === 0 && !ask) {
    return (
      <div className="flex flex-col items-start gap-2 px-6 py-10">
        <p className="text-lg font-bold tracking-[-0.02em]">Nothing selected yet</p>
        <p className="text-[14.5px] leading-relaxed text-[var(--r-muted)]">
          Click a word or select text on the page, then press <strong className="text-[var(--r-ink)]">Translate</strong> or{" "}
          <strong className="text-[var(--r-ink)]">Explain</strong>. Everything is saved here with its page.
        </p>
      </div>
    );
  }

  // This page first, then the other pages in book order.
  const pages = [...new Set(shown.map((r) => r.page))].sort((a, b) => (a === page ? -1 : b === page ? 1 : a - b));
  if (showAsk && !pages.includes(page)) pages.unshift(page);
  const newest = shown.find((r) => r.page === page)?.id;

  return (
    <div className="flex flex-col gap-4 px-5 py-5">
      <div role="group" aria-label="Filter" className="flex flex-wrap gap-2">
        {(
          [
            ["all", "All", rows.length],
            ["words", "Words", words.length],
            ["explanations", "Explanations", explanations.length],
          ] as const
        ).map(([id, label, n]) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => {
              setFilter(id);
              track("selections_filter", { filter: id });
            }}
            className={`rounded-full border px-3.5 py-1.5 text-[13.5px] transition-colors ${
              filter === id
                ? "border-[var(--r-accent)] bg-[var(--r-soft)] font-semibold text-[var(--r-accent)]"
                : "border-[var(--r-hair)] text-[var(--r-ink)] hover:bg-[var(--r-soft)]"
            }`}
          >
            {label} · {n}
          </button>
        ))}
      </div>

      {pages.length === 0 && <p className="text-[14px] text-[var(--r-muted)]">Nothing here yet.</p>}

      {pages.map((p) => (
        <div key={p} className="flex flex-col gap-3">
          <p className="pt-1 text-xs font-semibold tracking-[0.08em] text-[var(--r-muted)] uppercase">Page {p}</p>
          {p === page && showAsk && ask && (
            <SelectionCard
              kind={kindOf(ask)}
              selection={ask.selection}
              image={ask.image}
              active
              body={
                ask.loading ? (
                  <div className="flex flex-col gap-2 pt-1">
                    <Skeleton className="h-4 w-2/3 bg-[var(--r-hair)]" />
                    <Skeleton className="h-3.5 w-full bg-[var(--r-hair)]" />
                  </div>
                ) : (
                  <p className="text-sm text-destructive">{ask.error}</p>
                )
              }
            />
          )}
          {shown
            .filter((r) => r.page === p)
            .map((r) => (
              <SelectionCard
                key={r.cloudId ?? r.id}
                kind={kindOf(r)}
                selection={r.selection}
                image={r.image}
                active={r.id === newest && !(showAsk && ask?.loading)}
                body={
                  r.mode === "translate" ? (
                    <p dir="auto" className="text-[18px] leading-snug font-bold">{r.text}</p>
                  ) : (
                    <p dir="auto" className="text-[15.5px] leading-relaxed whitespace-pre-line">
                      <RichText text={r.text} />
                    </p>
                  )
                }
                actions={
                  <>
                    <button type="button" onClick={() => onShowOnPage(r)} className="font-semibold text-[var(--r-accent)] hover:underline">
                      Show on page
                    </button>
                    <button type="button" onClick={() => onFollowUp(r)} className="font-semibold text-[var(--r-accent)] hover:underline">
                      Ask follow-up
                    </button>
                    <span className="flex-1" />
                    <RowMenu text={`${r.selection}\n${r.text}`} onDelete={() => onDelete(r)} />
                  </>
                }
              />
            ))}
        </div>
      ))}
    </div>
  );
}

function SelectionCard({
  kind,
  selection,
  image,
  body,
  actions,
  active,
}: {
  kind: string;
  selection: string;
  image?: string;
  body: React.ReactNode;
  actions?: React.ReactNode;
  active?: boolean;
}) {
  return (
    <div
      className={`fade-in flex flex-col gap-2 rounded-2xl border p-4 transition-colors ${
        active ? "border-[var(--r-accent)] bg-[var(--r-soft)]/50" : "border-[var(--r-hair)]"
      }`}
    >
      <span
        className={`w-fit rounded-md px-2 py-0.5 text-[12px] font-semibold ${
          kind === "Explanation" ? "bg-[var(--r-hair)] text-[var(--r-ink)]" : "bg-[var(--r-soft)] text-[var(--r-accent)]"
        }`}
      >
        {kind}
      </span>
      {image && (
        // eslint-disable-next-line @next/next/no-img-element -- a local data URL from the page canvas
        <img src={image} alt="Selected area of the page" className="max-h-28 w-fit rounded-lg ring-1 ring-[var(--r-hair)]" />
      )}
      {selection && <p className="line-clamp-3 font-serif text-[19px] leading-snug italic">{selection}</p>}
      {body}
      {actions && <div className="flex items-center gap-5 pt-1 text-[13.5px]">{actions}</div>}
    </div>
  );
}

function RowMenu({ text, onDelete }: { text: string; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label="More"
            className="flex size-8 items-center justify-center rounded-lg text-[var(--r-muted)] hover:bg-[var(--r-soft)] hover:text-[var(--r-ink)]"
          />
        }
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem
          onClick={() => {
            navigator.clipboard.writeText(text).catch(() => {});
            track("copy", { what: "selection" });
          }}
        >
          <Copy /> Copy
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ---------- Ask AI ----------

const SUGGESTIONS = ["Is page ka khulasa batao", "Main idea kya hai?", "Mushkil alfaaz samjhao"];

type Line = { key: string; role: "user" | "agent"; text: string; voice?: boolean; image?: string; interrupted?: boolean; live?: boolean };

function ChatTab(props: Props) {
  const { page, chat: pending, quote } = props;
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = !!pending?.loading;

  // Text questions and earlier Talk calls of this page, oldest first, since the last "New chat".
  const items = [
    ...props.history
      .filter((h) => h.mode === "chat" && h.page === page && h.createdAt >= props.chatStart)
      .map((h) => ({
        at: h.createdAt,
        lines: [
          { key: `q${h.cloudId ?? h.id}`, role: "user", text: h.selection, image: h.image },
          { key: `a${h.cloudId ?? h.id}`, role: "agent", text: h.text },
        ] as Line[],
      })),
    ...props.pastCalls
      .filter((c) => c.page === page && c.createdAt >= props.chatStart)
      .map((c) => ({
        at: c.createdAt,
        lines: c.messages.map((m, i) => ({ key: `${c.id}-${i}`, role: m.role, text: spoken(m.text), voice: true, interrupted: m.interrupted })) as Line[],
      })),
  ].sort((a, b) => a.at - b.at);
  const lines = [
    ...items.flatMap((i) => i.lines),
    ...(props.liveLines ?? []).map((l) => ({ key: `live${l.id}`, role: l.role, text: spoken(l.text), voice: true, interrupted: l.interrupted, live: l.live })),
  ];
  const empty = lines.length === 0 && !pending;

  // Keep the newest message in view. After the layout settles, since the answer and the cleared
  // "typing" bubble arrive in separate renders.
  const lastText = lines.at(-1)?.text;
  useEffect(() => {
    const id = requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: "end" }));
    return () => cancelAnimationFrame(id);
  }, [lines.length, lastText, pending, page]);

  // "Ask AI" on a selection: put the cursor in the box.
  useEffect(() => {
    if (quote) inputRef.current?.focus();
  }, [quote]);

  function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    props.onChatSend(q.slice(0, 2_000));
    setDraft("");
  }

  return (
    <>
      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 rounded-full border border-[var(--r-hair)] px-3 py-1 text-[12.5px] font-medium">
              <FileText className="size-3.5 text-[var(--r-muted)]" />
              Answers use page {page}
            </span>
            {!empty && (
              <button type="button" onClick={props.onNewChat} className="text-[13px] font-medium text-[var(--r-muted)] hover:text-[var(--r-ink)]">
                New chat
              </button>
            )}
          </div>

          {empty && (
            <div className="flex flex-col items-start gap-2 pt-2">
              <p className="text-lg font-bold tracking-[-0.02em]">Page {page} ke baare mein poochein</p>
              <p className="text-[14.5px] leading-relaxed text-[var(--r-muted)]">
                Type karein ya <strong className="text-[var(--r-ink)]">mic</strong> dabakar bolein. Jawab aap ki chuni hui language mein, isi page ke hisaab se.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      track("ai_suggestion_click");
                      send(s);
                    }}
                    className="rounded-full border border-[var(--r-hair)] px-3 py-1.5 text-[13px] text-[var(--r-ink)] hover:bg-[var(--r-soft)]"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {lines.map((l) => (l.role === "user" ? <UserBubble key={l.key} line={l} /> : <AgentLine key={l.key} line={l} page={page} />))}

          {pending && (
            <>
              <UserBubble line={{ key: "pending", role: "user", text: pending.question, image: pending.image }} />
              {pending.loading ? (
                <div className="flex gap-3">
                  <Avatar />
                  <p className="flex gap-1 pt-3" aria-label="AI is typing">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="size-1.5 animate-bounce rounded-full bg-[var(--r-muted)]" style={{ animationDelay: `${i * 120}ms` }} />
                    ))}
                  </p>
                </div>
              ) : (
                <p className="pl-10 text-[13.5px] text-[var(--r-muted)]">
                  {pending.error}{" "}
                  <button type="button" onClick={() => send(pending.question)} className="font-semibold text-[var(--r-accent)] hover:underline">
                    Try again
                  </button>
                </p>
              )}
            </>
          )}
          <div ref={endRef} />
        </div>
      </ScrollArea>

      {props.voiceBar ?? (
        <form
          className="flex flex-col gap-2 border-t border-[var(--r-hair)] px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          {quote && (
            <div className="flex items-center gap-2 rounded-xl bg-[var(--r-soft)] py-1.5 pr-1 pl-3 text-[13px]">
              <span className="font-semibold text-[var(--r-accent)]">About</span>
              {quote.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local data URL from the page canvas
                <img src={quote.image} alt="Selected area" className="h-7 rounded ring-1 ring-[var(--r-hair)]" />
              ) : (
                <span className="line-clamp-1 flex-1 font-serif italic">“{quote.text}”</span>
              )}
              <span className={quote.image ? "flex-1" : undefined} />
              <IconTip label="Remove" variant="ghost" size="icon-sm" className="text-[var(--r-muted)]" onClick={props.onClearQuote}>
                <X />
              </IconTip>
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter makes a new line.
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              rows={1}
              maxLength={2_000}
              placeholder={quote ? "Is ke baare mein kya poochna hai?" : `Page ${page} ke baare mein poochein…`}
              aria-label="Your question"
              className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-[var(--r-hair)] bg-[var(--r-bg)] px-3.5 py-3 text-[14px] text-[var(--r-ink)] outline-none placeholder:text-[var(--r-muted)] focus:border-[var(--r-accent)]"
            />
            <IconTip label={quote ? "Talk about this" : "Talk about this page"} variant="outline" size="icon-lg" className={`size-11 rounded-full ${outlineIcon}`} onClick={props.onTalk}>
              <Mic />
            </IconTip>
            <Button type="submit" size="icon-lg" className="size-11 rounded-full" disabled={busy || !draft.trim()} aria-label="Send">
              <SendHorizontal />
            </Button>
          </div>
        </form>
      )}
    </>
  );
}

// The voice reads tags like "[slow]" or "[happy]" as delivery cues; they are not part of the answer.
const spoken = (text: string) => text.replace(/\[[a-z][a-z ]{0,20}\]\s*/gi, "").trim();

function UserBubble({ line }: { line: Line }) {
  return (
    <div className="fade-in flex max-w-[85%] flex-col gap-1 self-end rounded-2xl bg-[var(--r-soft)] px-3.5 py-2.5 text-[14.5px] leading-relaxed">
      {line.voice && (
        <span className="flex items-center gap-1 text-[12px] font-semibold text-[var(--r-accent)]">
          <Mic className="size-3" /> Voice
        </span>
      )}
      {line.image && (
        // eslint-disable-next-line @next/next/no-img-element -- a local data URL from the page canvas
        <img src={line.image} alt="Selected area" className="max-h-24 w-fit rounded-lg ring-1 ring-[var(--r-hair)]" />
      )}
      <span className="whitespace-pre-line">{line.text}</span>
    </div>
  );
}

function AgentLine({ line, page }: { line: Line; page: number }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="fade-in flex gap-3">
      <Avatar />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p dir="auto" className="text-[15px] leading-relaxed whitespace-pre-line">
          <RichText text={line.text} />
          {line.live && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-[3px] animate-pulse bg-current" />}
        </p>
        {line.interrupted ? (
          <span className="text-[12px] text-[var(--r-muted)]">You interrupted · answer stopped here</span>
        ) : (
          !line.live &&
          !line.voice && (
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 rounded-full border border-[var(--r-hair)] px-2.5 py-0.5 text-[12px] font-medium">Page {page}</span>
              <button
                type="button"
                aria-label={copied ? "Copied" : "Copy answer"}
                title={copied ? "Copied" : "Copy answer"}
                onClick={() => {
                  navigator.clipboard.writeText(line.text.replace(/\*\*/g, "")).catch(() => {});
                  track("copy", { what: "ai_answer" });
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
                className="flex size-7 items-center justify-center rounded-lg text-[var(--r-muted)] hover:bg-[var(--r-soft)] hover:text-[var(--r-ink)]"
              >
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              </button>
            </div>
          )
        )}
      </div>
    </div>
  );
}

function Avatar() {
  return (
    <span className="flex size-7 flex-none items-center justify-center rounded-lg bg-[var(--r-accent)] text-[var(--r-bg)]">
      <BookOpen className="size-4" />
    </span>
  );
}
