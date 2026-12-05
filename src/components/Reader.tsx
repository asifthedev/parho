"use client";

import { ConversationProvider, useConversation } from "@elevenlabs/react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Check, ChevronDown, ChevronLeft, ChevronRight, Crop, Minus, PanelRight, Plus, ScanText, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Toggle } from "@/components/ui/toggle";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type PastCall, deleteAsk, downloadBookFile, getConversations, patchBook, pullBook, saveAsk, saveConversation } from "@/lib/cloud";
import { errorKind, secondsSince, track } from "@/lib/analytics";
import { db } from "@/lib/db";
import { getPagePayload, getPageText } from "@/lib/pdf";
import { readPipeline } from "@/lib/pipeline";
import { EXPLAIN_TRIGGER, type VoiceMode } from "@/lib/voice";
import { AGENT_BASE_LANGUAGE, type LangId, rowLang, voiceLanguage } from "@/lib/languages";
import { getLang, getVoiceLang, useLang } from "@/lib/lang-pref";
import { nudgeForPages, showUpgrade } from "@/lib/upgrade";
import { playEndChime, playError, playPageTurn, playStartChime, playSuccess, startThinkingSound } from "@/lib/sounds";
import { TRANSLATION_VERSION, type AskRow, type Book, type PageTranslation, type ReadingTheme, type TranslationRow } from "@/lib/types";
import IconTip from "./IconTip";
import LoadingScreen from "./LoadingScreen";
import PdfPane, { type AskMode, type Picked } from "./PdfPane";
import TranslationPanel, { type Ask, type ChatPending, type Quote, type SideTab } from "./TranslationPanel";
import VoiceBar, { type VoiceLine } from "./VoiceCard";
import type { VoicePhase } from "./VoiceVisualizer";

const ZOOM_MIN = 0.6;
const ZOOM_MAX = 2;
// Zoom is relative to the page fitted to the window's width (1 = fit width).
const ZOOMS = [0.75, 1, 1.25, 1.5, 2];
const THEMES: { id: ReadingTheme; label: string; swatch: string }[] = [
  { id: "light", label: "Light", swatch: "#FFFFFF" },
  { id: "sepia", label: "Sepia", swatch: "#F7EFDD" },
  { id: "dark", label: "Dark", swatch: "#1C1B22" },
];

function useStored<T extends string>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      return (localStorage.getItem(key) as T | null) ?? initial;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        localStorage.setItem(key, v);
      } catch {}
    },
    [key],
  );
  return [value, set] as const;
}

// startPage: open on this page with its translation showing (from the library's "Translated pages" list).
type ReaderProps = { bookId: string; onClose: () => void; startPage?: number };

// "Talk" runs on each user's own ElevenLabs agent. The server hands out a one-time token per call.
export default function ReaderWithVoice(props: ReaderProps) {
  return (
    <ConversationProvider>
      <Reader {...props} />
    </ConversationProvider>
  );
}

type Voice = {
  // Which Talk call this is, so its transcript is saved to the cloud only once.
  callId: number;
  page: number;
  selection: string;
  image?: string;
  lines: VoiceLine[];
  // Reading the text out of a boxed area before the call starts.
  preparing?: boolean;
  error?: string;
};

// "data:image/jpeg;base64,AAAA" -> "AAAA"
const base64 = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(",") + 1);

function Reader({ bookId, onClose, startPage }: ReaderProps) {
  // The language pages are translated into; a page saved in another language is translated again.
  const lang = useLang();
  // Load the book once. A live query would hand PDF.js a new Blob on every update and reload it.
  const [book, setBook] = useState<Book | null>(null);
  // Set when the PDF couldn't be downloaded from the cloud.
  const [fileError, setFileError] = useState<string | null>(null);
  // 0..1 while the PDF downloads to this device for the first time.
  const [download, setDownload] = useState(0);
  const inFlight = useRef(new Set<number>());
  const saveTimer = useRef<number | undefined>(undefined);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  // The page on screen, for async work that finishes later (sounds only play for the page being read).
  const pageRef = useRef(page);
  useEffect(() => {
    pageRef.current = page;
  }, [page]);
  // Leaving the book: save the last page now instead of waiting for the debounce.
  useEffect(
    () => () => {
      if (saveTimer.current !== undefined) {
        window.clearTimeout(saveTimer.current);
        patchBook(bookId, { lastPage: pageRef.current, opened: true });
      }
    },
    [bookId],
  );
  // Analytics: what one reading session looked like, sent when the reader leaves the book.
  const session = useRef({ start: 0, pages: new Set<number>(), translated: 0, selections: 0, chats: 0, calls: 0 });
  useEffect(() => {
    session.current.pages.add(page);
  }, [page]);
  useEffect(() => {
    const s = session.current;
    s.start = performance.now();
    return () => {
      track("reading_session", {
        minutes: Math.round(secondsSince(s.start) / 6) / 10,
        pages_viewed: s.pages.size,
        pages_translated: s.translated,
        selections: s.selections,
        ai_questions: s.chats,
        voice_calls: s.calls,
      });
    };
  }, [bookId]);
  const [zoom, setZoom] = useState(1);
  const zoomTo = (z: number) => {
    setZoom(z);
    track("zoom_change", { zoom: z === 1 ? "fit_width" : Math.round(z * 100) });
  };
  const zoomBy = (d: number) => zoomTo(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +(zoom + d).toFixed(2))));
  const [theme, setTheme] = useStored<ReadingTheme>("parho:theme", "light");
  const [voiceMode] = useStored<VoiceMode>("parho:voice-mode", "webrtc");
  // Closed by default: the reader starts with the English page alone.
  const [panelOpen, setPanelOpen] = useState(false);
  const [tab, setTab] = useState<SideTab>("page");
  // The selection the next AI question is about.
  const [quote, setQuote] = useState<Quote | null>(null);
  // "Show on page" from the Selections tab.
  const [highlight, setHighlight] = useState<{ page: number; text: string; key: number } | null>(null);
  // "New chat": per page, the time the current chat started. Older messages stay saved but are hidden.
  const chatKey = `parho:chat-start:${bookId}`;
  const [chatStarts, setChatStarts] = useState<Record<number, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem(chatKey) ?? "{}") as Record<number, number>;
    } catch {
      return {};
    }
  });
  // Select-area mode for scanned pages.
  const [snip, setSnip] = useState(false);
  // Whether the current page has a text layer. null = not known yet.
  const [textOnPage, setTextOnPage] = useState<{ page: number; hasText: boolean } | null>(null);

  const [loadingPages, setLoadingPages] = useState<Set<number>>(new Set());
  const [errors, setErrors] = useState<Record<number, string>>({});
  // What the translation pipeline is doing right now, per page.
  const [stages, setStages] = useState<Record<number, string>>({});
  // The first draft of a page, shown while the second model polishes it.
  const [previews, setPreviews] = useState<Record<number, PageTranslation>>({});
  // The header button turns from "Translate page" into "Hide panel" in the same spot; a double click must not close it again.
  const panelOpenedAt = useRef(0);
  const [ask, setAsk] = useState<Ask | null>(null);
  // The AI chat question waiting for an answer, and the page it belongs to.
  const [chatPending, setChatPending] = useState<(ChatPending & { page: number }) | null>(null);
  const askId = useRef(0);

  // ---------- Voice ----------

  const [voice, setVoice] = useState<Voice | null>(null);
  // True from the moment the reader stops talking until the agent starts answering.
  const [thinking, setThinking] = useState(false);
  const lineId = useRef(0);
  const callId = useRef(0);
  const savedCalls = useRef(new Set<number>());
  const callStarted = useRef(0);
  // The plan's record of the current Talk call: reported when it ends, so its real length is counted.
  const billedCall = useRef<{ callId: string; conversationId?: string; timer?: ReturnType<typeof setTimeout>; timeUp?: boolean } | null>(null);
  const latestVoice = useRef<Voice | null>(null);
  useEffect(() => {
    latestVoice.current = voice;
  });

  // Earlier Talk calls of this book; the Voice tab shows the ones of the current page.
  const [pastCalls, setPastCalls] = useState<PastCall[]>([]);
  const loadPastCalls = useCallback(
    () =>
      getConversations(bookId)
        .then(setPastCalls)
        .catch(() => {}),
    [bookId],
  );
  useEffect(() => {
    loadPastCalls();
  }, [loadPastCalls]);

  // Saves a finished Talk call's transcript to the account, once.
  const saveCall = useCallback(
    async (v: Voice | null) => {
      if (!v || savedCalls.current.has(v.callId) || !v.lines.some((l) => l.text.trim())) return;
      savedCalls.current.add(v.callId);
      await saveConversation({
        bookId,
        page: v.page,
        selection: v.selection,
        image: v.image,
        messages: v.lines.map((l) => ({ role: l.role, text: l.text, interrupted: l.interrupted })),
      });
      await loadPastCalls();
    },
    [bookId, loadPastCalls],
  );
  const updateLines = useCallback((fn: (lines: VoiceLine[]) => VoiceLine[]) => {
    setVoice((v) => v && { ...v, lines: fn(v.lines) });
  }, []);

  const convo = useConversation({
    // Agent text streams in part by part; the final message then replaces it.
    onAgentChatResponsePart: ({ text, type, response_id }) => {
      if (type === "start") {
        setThinking(false);
        const id = ++lineId.current;
        updateLines((ls) => [...ls, { id, role: "agent", text: "", responseId: response_id, live: true }]);
      } else {
        updateLines((ls) =>
          ls.map((l) =>
            l.live && l.role === "agent" && (!response_id || l.responseId === response_id)
              ? { ...l, text: l.text + (type === "delta" ? text : ""), live: type !== "stop" }
              : l,
          ),
        );
      }
    },
    onMessage: ({ message, role, response_id }) => {
      // Our own "explain" kick-off message is not something the reader said.
      if (role === "user" && message.trim() === EXPLAIN_TRIGGER) return;
      if (role === "user") {
        setThinking(true);
        const id = ++lineId.current;
        updateLines((ls) => [...ls, { id, role, text: message }]);
        return;
      }
      setThinking(false);
      let matched = false;
      updateLines((ls) => {
        const next = ls.map((l) => {
          const same = l.role === "agent" && ((response_id && l.responseId === response_id) || (!response_id && l.live));
          if (!same) return l;
          matched = true;
          return { ...l, text: message, live: false };
        });
        return matched ? next : [...next, { id: ++lineId.current, role, text: message }];
      });
    },
    onModeChange: ({ mode }) => {
      if (mode === "speaking") setThinking(false);
    },
    // The reader talked over the agent: stop its line and keep only what it actually said.
    onInterruption: () => {
      updateLines((ls) => {
        const last = [...ls].reverse().find((l) => l.role === "agent");
        return last ? ls.map((l) => (l.id === last.id ? { ...l, live: false, interrupted: true } : l)) : ls;
      });
    },
    onAgentResponseCorrection: ({ corrected_agent_response, response_id }) => {
      updateLines((ls) =>
        ls.map((l) =>
          l.role === "agent" && (!response_id || l.responseId === response_id)
            ? { ...l, text: corrected_agent_response, live: false, interrupted: true }
            : l,
        ),
      );
    },
    onConnect: ({ conversationId }) => {
      if (billedCall.current) billedCall.current.conversationId = conversationId;
    },
    onDisconnect: () => {
      setThinking(false);
      playEndChime();
      // Report the call so the server counts its real length; show the upgrade when Talk time ran out.
      const billed = billedCall.current;
      billedCall.current = null;
      if (billed) {
        clearTimeout(billed.timer);
        fetch("/api/voice/usage", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ callId: billed.callId, conversationId: billed.conversationId ?? null }),
        }).catch(() => {});
        if (billed.timeUp) showUpgrade({ reason: "voice" });
      }
      // Once the call is saved it shows among the earlier messages; drop the live copy then (unless it failed).
      const ended = latestVoice.current;
      if (ended) {
        track("voice_call_end", {
          seconds: secondsSince(callStarted.current),
          reader_turns: ended.lines.filter((l) => l.role === "user").length,
          ai_turns: ended.lines.filter((l) => l.role === "agent").length,
          interruptions: ended.lines.filter((l) => l.interrupted).length,
        });
      }
      saveCall(ended).then(() => setVoice((v) => (v && v.callId === ended?.callId && !v.error ? null : v)));
    },
    onError: (message) => setVoice((v) => v && { ...v, error: String(message) }),
  });
  const voiceActive = convo.status === "connected" || convo.status === "connecting";

  // As soon as a call connects, ask the agent to explain the selection, so it starts talking on its own.
  const kickedOff = useRef(0);
  useEffect(() => {
    if (convo.status !== "connected" || !voice || kickedOff.current === voice.callId) return;
    kickedOff.current = voice.callId;
    convo.sendUserMessage(EXPLAIN_TRIGGER);
  }, [convo, convo.status, voice]);
  const thinkingForKickoff = convo.status === "connected" && !!voice && voice.lines.length === 0;

  const phase: VoicePhase =
    voice?.preparing || convo.status === "connecting"
      ? "connecting"
      : convo.status === "connected"
        ? convo.mode === "speaking"
          ? "speaking"
          : thinking || thinkingForKickoff
            ? "thinking"
            : "listening"
        : "idle";

  // Soft sound while the agent is thinking.
  useEffect(() => {
    if (phase !== "thinking") return;
    return startThinkingSound();
  }, [phase]);

  // The visualizer reads live audio levels every frame through refs, so it never re-renders the app.
  const levelSource = useRef({ convo, phase });
  useEffect(() => {
    levelSource.current = { convo, phase };
  });
  const getLevel = useCallback(() => {
    const { convo: c, phase: p } = levelSource.current;
    try {
      return p === "speaking" ? c.getOutputVolume() : c.isMuted ? 0 : c.getInputVolume();
    } catch {
      return 0;
    }
  }, []);

  // ---------- Book and pages ----------

  useEffect(() => {
    let live = true;
    db.books.get(bookId).then(async (b) => {
      if (!b) return onClose();
      setPage(startPage ?? b.lastPage);
      if (startPage) {
        setPanelOpen(true);
        setTab("page");
      }
      patchBook(bookId, { opened: true });
      // Translations and Explain history made on other devices.
      pullBook(bookId).catch(() => {});
      if (b.file) return setBook(b);
      // First time on this device: download the PDF from the cloud once, then keep it here.
      setBook({ ...b, file: undefined });
      try {
        const file = await downloadBookFile(bookId, (f) => live && setDownload(f));
        await db.books.update(bookId, { file });
        if (live) setBook({ ...b, file });
      } catch (err) {
        if (live) setFileError(err instanceof Error ? err.message : "Couldn't download the book.");
      }
    });
    return () => {
      live = false;
    };
  }, [bookId, onClose, startPage]);

  const numPages = pdf?.numPages ?? book?.numPages ?? 0;

  const cached = useLiveQuery(async () => current(await db.translations.get([bookId, page]), lang), [bookId, page, lang]);
  const nextCached = useLiveQuery(
    async () => current(await db.translations.get([bookId, page + 1]), lang) != null,
    [bookId, page, lang],
  );
  const translatedCount = useLiveQuery(() => db.translations.where("bookId").equals(bookId).count(), [bookId]);
  const history = useLiveQuery(() => db.asks.where("bookId").equals(bookId).reverse().sortBy("createdAt"), [bookId]) ?? [];

  async function translate(target: number, force = false) {
    // A ref, not state: a fast double click must not start two paid translations of the same page.
    if (!pdf || inFlight.current.has(target)) return;
    inFlight.current.add(target);
    const targetLang = getLang();
    if (!force && current(await db.translations.get([bookId, target]), targetLang)) {
      inFlight.current.delete(target);
      return;
    }

    setLoadingPages((s) => new Set(s).add(target));
    setErrors((e) => {
      const next = { ...e };
      delete next[target];
      return next;
    });
    const started = performance.now();
    try {
      const payload = await getPagePayload(pdf, target);
      setStages((s) => ({ ...s, [target]: "Translating…" }));
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // bookId + page let the server save the result to the account.
        body: JSON.stringify({ ...payload, bookId, page: target, lang: targetLang }),
      });
      if (!res.ok || !res.body) {
        const json = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
        if (json.code === "PLAN_LIMIT") showUpgrade({ reason: "pages" });
        throw new Error(json.error ?? `Server error ${res.status}`);
      }
      const result = await readPipeline(
        res.body,
        (label) => setStages((s) => ({ ...s, [target]: label })),
        (draft) => setPreviews((p) => ({ ...p, [target]: draft })),
      );
      await db.translations.put({
        bookId,
        page: target,
        data: result.data,
        model: result.model,
        lang: targetLang,
        review: result.review,
        createdAt: Date.now(),
        v: TRANSLATION_VERSION,
      });
      if (pageRef.current === target) playSuccess();
      nudgeForPages(result.usage);
      session.current.translated++;
      track("page_translate", {
        seconds: secondsSince(started),
        again: force,
        ahead: target !== pageRef.current,
        review_fixes: result.review?.issues ?? 0,
        model: result.model,
      });
    } catch (err) {
      track("page_translate_failed", { reason: errorKind(err) });
      if (pageRef.current === target) playError();
      setErrors((e) => ({ ...e, [target]: friendly(err) }));
    } finally {
      inFlight.current.delete(target);
      setPreviews((p) => {
        const next = { ...p };
        delete next[target];
        return next;
      });
      setLoadingPages((s) => {
        const n = new Set(s);
        n.delete(target);
        return n;
      });
      setStages((s) => {
        const next = { ...s };
        delete next[target];
        return next;
      });
    }
  }

  function goTo(n: number) {
    if (!numPages) return;
    const p = Math.min(Math.max(1, n), numPages);
    if (p === page) return;
    playPageTurn();
    setPage(p);
    setAsk(null);
    stopTalk();
    db.books.update(bookId, { lastPage: p, openedAt: Date.now() });
    // Holding an arrow key flips many pages; tell the server only where the reader stopped.
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => patchBook(bookId, { lastPage: p, opened: true }), 800);
  }

  function togglePanel() {
    if (panelOpen) return closePanel();
    track("panel_open", { tab });
    panelOpenedAt.current = Date.now();
    setPanelOpen(true);
  }

  function closePanel() {
    if (Date.now() - panelOpenedAt.current < 600) return;
    stopTalk();
    setPanelOpen(false);
  }

  // Keyboard: ← → change the page, Esc leaves select-area mode, then closes the panel.
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyRef.current = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") return;
      if (e.key === "ArrowRight") goTo(page + 1);
      if (e.key === "ArrowLeft") goTo(page - 1);
      if (e.key === "Escape") {
        if (snip) setSnip(false);
        else closePanel();
      }
    };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function handleLoad(doc: PDFDocumentProxy) {
    setPdf(doc);
    if (book && book.numPages !== doc.numPages) {
      db.books.update(bookId, { numPages: doc.numPages });
      patchBook(bookId, { numPages: doc.numPages });
    }
    if (page > doc.numPages) setPage(1);
  }

  // ---------- Talk ----------

  function stopTalk() {
    saveCall(voice);
    if (voiceActive) convo.endSession();
    setThinking(false);
    setVoice(null);
  }

  async function startTalk(picked: Picked) {
    // Play the chime first, inside the click, so the browser lets the page use audio.
    playStartChime();
    setPanelOpen(true);
    setTab("ai");
    saveCall(voice);
    if (voiceActive) convo.endSession();
    setThinking(false);
    const call = { callId: ++callId.current, page };
    session.current.calls++;
    callStarted.current = performance.now();
    track("voice_call_start", { about: picked.image ? "area" : picked.text.length > 300 ? "page" : "selection", recording_mode: voiceMode === "websocket" });
    setVoice({ ...call, selection: picked.text, image: picked.image, lines: [], preparing: true });

    try {
      // The voice agent takes text, so read the text out of a boxed area first.
      let selected = picked.text;
      if (picked.image) {
        const res = await fetch("/api/explain", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: base64(picked.image), mode: "ocr" }),
        });
        const json = (await res.json()) as { text?: string; error?: string };
        if (!res.ok || !json.text) throw new Error(json.error ?? "Couldn't read the text in that area.");
        selected = json.text;
        setVoice((v) => v && { ...v, selection: selected });
      }
      const websocket = voiceMode === "websocket";
      const voiceLang = voiceLanguage(getVoiceLang());
      const [pageText, tokenRes] = await Promise.all([
        pdf ? getPageText(pdf, page) : Promise.resolve(""),
        fetch(`/api/voice/token${websocket ? "?mode=websocket" : ""}`),
      ]);
      const { token, signedUrl, error, code, callId, seconds } = (await tokenRes.json().catch(() => ({}))) as {
        token?: string;
        signedUrl?: string;
        error?: string;
        code?: string;
        callId?: string;
        seconds?: number | null;
      };
      if (code === "PLAN_LIMIT") showUpgrade({ reason: "voice" });
      if (!tokenRes.ok || !(token || signedUrl)) throw new Error(error ?? "Couldn't start the voice call.");
      // On Parho's key the plan gives this many seconds; the call ends by itself when they run out.
      if (callId) {
        const billed: NonNullable<typeof billedCall.current> = { callId };
        if (seconds) {
          billed.timer = setTimeout(() => {
            billed.timeUp = true;
            convo.endSession();
          }, seconds * 1000);
        }
        billedCall.current = billed;
      }
      setVoice((v) => v && { ...v, preparing: false });
      convo.startSession({
        // WebRTC gives the lowest delay and built-in echo cancellation. Recording mode uses a WebSocket, whose
        // audio plays through the normal speakers output, so Loom/OBS capture it.
        ...(websocket ? { signedUrl: signedUrl!, connectionType: "websocket" as const } : { conversationToken: token!, connectionType: "webrtc" as const }),
        // The agent is set up in Urdu/Hindi; any other voice language is sent as an override.
        ...(voiceLang.agent !== AGENT_BASE_LANGUAGE ? { overrides: { agent: { language: voiceLang.agent } } } : {}),
        dynamicVariables: {
          reply_language: voiceLang.speak,
          selected_text: selected,
          page_text: pageText.slice(0, 4000),
          book_title: book?.title ?? "",
          page_number: page,
        },
      });
    } catch (err) {
      track("voice_call_failed", { reason: errorKind(err) });
      setVoice((v) => v && { ...v, preparing: false, error: err instanceof Error ? err.message : "Unknown error" });
    }
  }

  // ---------- Explain / Translate a selection ----------

  async function askAbout(picked: Picked, mode: AskMode) {
    if (mode === "ask") {
      track("selection_ask_ai", { area: !!picked.image });
      return openAiChat({ text: picked.text, image: picked.image });
    }
    const id = ++askId.current;
    const started = performance.now();
    const words = picked.text.trim() ? picked.text.trim().split(/\s+/).length : 0;
    setPanelOpen(true);
    setTab("selections");
    setAsk({ selection: picked.text, image: picked.image, mode, loading: true });
    try {
      const context = pdf ? await getPageText(pdf, page) : undefined;
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Someone may select a whole chapter; the server accepts up to 8,000 characters.
          lang: getLang(),
          selection: picked.text.slice(0, 8_000) || undefined,
          image: picked.image ? base64(picked.image) : undefined,
          context: context?.slice(0, 40_000),
          mode,
        }),
      });
      // A timeout page from the host is HTML, not JSON.
      const json = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? `The server didn't answer (${res.status}). Please try again.`);
      await saveAsk({
        bookId,
        page,
        mode,
        selection: picked.text.slice(0, 5_000),
        image: picked.image,
        text: (json.text ?? "").slice(0, 10_000),
        createdAt: Date.now(),
      });
      playSuccess();
      session.current.selections++;
      track(mode === "explain" ? "selection_explain" : "selection_translate", {
        words,
        area: !!picked.image,
        seconds: secondsSince(started),
      });
      if (id === askId.current) setAsk(null);
    } catch (err) {
      track("selection_failed", { mode, reason: errorKind(err) });
      if (id === askId.current) {
        playError();
        setAsk({ selection: picked.text, image: picked.image, mode, loading: false, error: friendly(err) });
      }
    }
  }

  // ---------- AI chat about the page ----------

  function openAiChat(about?: Quote) {
    panelOpenedAt.current = Date.now();
    setPanelOpen(true);
    setTab("ai");
    if (about) setQuote(about);
  }

  async function sendChat(typed: string) {
    const at = page;
    const about = quote;
    // A question about a selection carries the selected words, so the answer (and the saved chat) make sense later.
    const question = about?.text ? `“${about.text.slice(0, 1_500)}” — ${typed}` : typed;
    setQuote(null);
    setChatPending({ page: at, question, image: about?.image, loading: true });
    const started = performance.now();
    try {
      const context = pdf ? await getPageText(pdf, at) : undefined;
      // The last few questions of this page's current chat, so follow-ups ("aur detail mein?") make sense.
      const earlier = history
        .filter((h) => h.mode === "chat" && h.page === at && h.createdAt >= (chatStarts[at] ?? 0))
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(-6)
        .map((h) => ({ q: h.selection.slice(0, 4_000), a: h.text.slice(0, 6_000) }));
      const res = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "chat",
          lang: getLang(),
          selection: question,
          image: about?.image ? base64(about.image) : undefined,
          context: context?.slice(0, 40_000),
          history: earlier,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? `The server didn't answer (${res.status}). Please try again.`);
      await saveAsk({
        bookId,
        page: at,
        mode: "chat",
        selection: question.slice(0, 5_000),
        image: about?.image,
        text: (json.text ?? "").slice(0, 10_000),
        createdAt: Date.now(),
      });
      playSuccess();
      session.current.chats++;
      track("ai_chat", { seconds: secondsSince(started), about_selection: !!about, follow_up: earlier.length > 0 });
      setChatPending((c) => (c?.question === question ? null : c));
    } catch (err) {
      track("ai_chat_failed", { reason: errorKind(err) });
      playError();
      setChatPending({ page: at, question, image: about?.image, loading: false, error: friendly(err) });
    }
  }

  function newChat() {
    track("ai_new_chat");
    const next = { ...chatStarts, [page]: Date.now() };
    setChatStarts(next);
    setChatPending(null);
    try {
      localStorage.setItem(chatKey, JSON.stringify(next));
    } catch {}
  }

  // The mic in the AI tab: a voice call about the quoted selection, or else the whole page.
  async function talk() {
    if (quote) {
      setQuote(null);
      return startTalk(quote);
    }
    const text = pdf ? await getPageText(pdf, page) : "";
    startTalk({ text: text.slice(0, 1_500) || `Page ${page}` });
  }

  // ---------- Selections ----------

  // On small screens the panel covers the page, so close it to show the text.
  const narrow = () => window.matchMedia("(max-width: 1023px)").matches;

  function showOnPage(row: AskRow) {
    track("selection_show_on_page", { other_page: row.page !== page });
    goTo(row.page);
    setHighlight({ page: row.page, text: row.selection, key: Date.now() });
    if (narrow()) setPanelOpen(false);
  }

  function followUp(row: AskRow) {
    track("selection_follow_up");
    if (row.page !== page) goTo(row.page);
    openAiChat({ text: row.selection, image: row.image });
  }

  function removeAsk(row: AskRow) {
    track("selection_delete", { mode: row.mode });
    deleteAsk(row).catch(() => playError());
  }

  if (!book) return <LoadingScreen label="Opening your book…" />;

  const isLoading = loadingPages.has(page);
  const scanned = textOnPage?.page === page && !textOnPage.hasText;

  const translated = translatedCount ?? 0;
  const zoomLabel = zoom === 1 ? "Fit width" : `${Math.round(zoom * 100)}%`;
  const aiOpen = panelOpen && tab === "ai";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      {/* Header never scrolls away, so page controls are always one click away. */}
      <header className="z-40 flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b bg-card px-4 py-2.5 sm:px-5">
        <IconTip label="Back to library" variant="outline" size="icon-lg" className="size-10" onClick={onClose}>
          <ArrowLeft />
        </IconTip>
        <div className="flex min-w-0 flex-[1_1_160px] flex-col">
          <span className="truncate text-[15px] font-bold">{book.title}</span>
          <span className="truncate text-[12.5px] text-muted-foreground">
            Page {page} of {numPages || "…"} · {translated} {translated === 1 ? "page" : "pages"} translated
          </span>
        </div>

        <nav aria-label="Page navigation" className="flex items-center gap-2">
          <IconTip label="Previous page" variant="outline" size="icon-lg" className="size-10" onClick={() => goTo(page - 1)} disabled={page <= 1}>
            <ChevronLeft />
          </IconTip>
          <form
            className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground"
            onSubmit={(e) => {
              e.preventDefault();
              const input = e.currentTarget.elements.namedItem("page") as HTMLInputElement;
              const n = parseInt(input.value, 10);
              if (Number.isFinite(n)) goTo(n);
              input.value = String(Number.isFinite(n) && numPages ? Math.min(Math.max(1, n), numPages) : page);
            }}
          >
            <label htmlFor="page-input" className="max-sm:sr-only">
              Page
            </label>
            <Input
              key={page}
              id="page-input"
              name="page"
              inputMode="numeric"
              defaultValue={page}
              onBlur={(e) => (e.target.value = String(page))}
              className="h-10 w-[54px] bg-card text-center text-sm font-semibold text-foreground"
            />
            <span>of {numPages || "…"}</span>
          </form>
          <IconTip
            label="Next page"
            variant="outline"
            size="icon-lg"
            className="size-10"
            onClick={() => goTo(page + 1)}
            disabled={!numPages || page >= numPages}
          >
            <ChevronRight />
          </IconTip>
        </nav>

        <Separator orientation="vertical" className="h-6 max-md:hidden" />

        <div className="flex items-center gap-0.5 max-md:hidden">
          <IconTip label="Zoom out" variant="ghost" size="icon" onClick={() => zoomBy(-0.25)} disabled={zoom <= ZOOM_MIN}>
            <Minus />
          </IconTip>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" className="h-9 min-w-[104px] gap-1 px-2.5 text-[13.5px] font-semibold" aria-label="Zoom" />}>
              {zoomLabel}
              <ChevronDown className="size-3.5 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="min-w-40">
              {ZOOMS.map((z) => (
                <DropdownMenuItem key={z} onClick={() => zoomTo(z)}>
                  <span className="flex-1">{z === 1 ? "Fit width" : `${z * 100}%`}</span>
                  {zoom === z && <Check className="text-primary" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <IconTip label="Zoom in" variant="ghost" size="icon" onClick={() => zoomBy(0.25)} disabled={zoom >= ZOOM_MAX}>
            <Plus />
          </IconTip>
        </div>

        <Separator orientation="vertical" className="h-6 max-md:hidden" />

        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="outline" size="icon-lg" className="size-10 text-[15px] font-semibold" aria-label="Reading theme" title="Reading theme" />}
            >
              Aa
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-48">
              <p className="px-2.5 pt-1.5 pb-1 text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Panel theme</p>
              {THEMES.map((t) => (
                <DropdownMenuItem
                  key={t.id}
                  onClick={() => {
                    setTheme(t.id);
                    track("theme_change", { theme: t.id });
                  }}
                >
                  <span className="size-4 rounded-full border border-[#D9D5CC]" style={{ background: t.swatch }} />
                  <span className="flex-1">{t.label}</span>
                  {theme === t.id && <Check className="text-primary" />}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setZoom(1)}>
                <span className="flex-1">Reset zoom</span>
                <span className="text-[12px] text-muted-foreground">{zoomLabel}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <IconTip
            label={panelOpen ? "Hide panel" : "Show panel"}
            variant="outline"
            size="icon-lg"
            aria-pressed={panelOpen}
            aria-controls="reading-panel"
            className={`size-10 ${panelOpen ? "border-primary/30 bg-brand-soft text-brand-ink hover:bg-brand-soft" : ""}`}
            onClick={togglePanel}
          >
            <PanelRight />
          </IconTip>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {/* The PDF stays fixed. It scrolls only inside its own box when the page is taller than the screen. */}
        <section aria-label="Original PDF page" className="relative min-w-0 flex-1">
          {book.file ? (
            <PdfPane
              file={book.file}
              page={page}
              zoom={zoom}
              snip={snip}
              onSnipDone={() => setSnip(false)}
              onLoad={handleLoad}
              onAsk={askAbout}
              onTextFound={(hasText) => setTextOnPage({ page, hasText })}
              highlight={highlight}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-[15px] text-muted-foreground">
              {fileError ? (
                <span className="font-semibold text-destructive">{fileError}</span>
              ) : (
                <span className="flex w-64 flex-col items-center gap-3" role="progressbar" aria-valuenow={Math.round(download * 100)}>
                  <span className="font-medium">Downloading your book to this device…</span>
                  <span className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <span className="block h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${Math.max(4, download * 100)}%` }} />
                  </span>
                  <span className="text-[12.5px] tabular-nums">{Math.round(download * 100)}% · only the first time</span>
                </span>
              )}
            </div>
          )}

          {/* Tips at the top of the page. */}
          {(snip || scanned) && (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-4">
              <div className="fade-in pointer-events-auto flex items-center gap-3 rounded-full border bg-card/95 py-1.5 pr-1.5 pl-4 text-[13px] shadow-[0_12px_30px_-12px_rgba(30,20,60,0.3)] backdrop-blur">
                <ScanText className="size-4 text-brand-ink" />
                {snip ? (
                  <>
                    <span className="font-medium">Drag a box around the part you want help with.</span>
                    <Button size="sm" variant="ghost" className="h-8 rounded-full px-3" onClick={() => setSnip(false)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="font-medium">This page is a scan, so text can&apos;t be selected.</span>
                    <Button size="sm" className="h-8 rounded-full px-3 font-semibold" onClick={() => setSnip(true)}>
                      <Crop />
                      Select area
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center">
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-2xl border bg-card/95 p-1.5 shadow-[0_16px_36px_-14px_rgba(30,20,60,0.3)] backdrop-blur">
              {/* Box an area of the page (for scanned pages, or pictures and tables). */}
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Toggle
                      size="lg"
                      pressed={snip}
                      onPressedChange={(on) => {
                        setSnip(on);
                        if (on) track("select_area_on", { scanned_page: scanned });
                      }}
                      aria-label="Select area"
                      className="h-10 gap-2 rounded-xl px-3.5 text-[14px] font-medium data-[pressed]:bg-brand-soft data-[pressed]:text-brand-ink"
                    />
                  }
                >
                  <Crop />
                  Select area
                </TooltipTrigger>
                <TooltipContent side="top">Draw a box on the page. Use it when text can&apos;t be selected.</TooltipContent>
              </Tooltip>

              <span aria-hidden="true" className="h-6 w-px bg-border" />

              <Button
                size="lg"
                variant={aiOpen ? "outline" : "default"}
                className={`h-10 gap-2 rounded-xl px-4 text-[14px] font-semibold ${aiOpen ? "border-primary/60 bg-brand-soft text-brand-ink hover:bg-brand-soft" : ""}`}
                onClick={() => (aiOpen ? closePanel() : openAiChat())}
                aria-pressed={aiOpen}
              >
                <Sparkles />
                Ask AI
              </Button>
            </div>
          </div>
        </section>

        {panelOpen && (
          <aside
            id="reading-panel"
            className="fade-in flex min-h-0 w-[420px] flex-none flex-col border-l max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:w-[min(420px,100%)] max-lg:shadow-[-20px_0_50px_-20px_rgba(30,20,60,0.35)]"
          >
            <TranslationPanel
              page={page}
              numPages={numPages}
              bookTitle={book.title}
              tab={tab}
              onTab={(t) => {
                setTab(t);
                track("panel_tab", { tab: t });
              }}
              theme={theme}
              onClose={closePanel}
              onGoToPage={goTo}
              translation={cached?.data ?? (isLoading ? previews[page] : undefined)}
              cachedLoaded={cached !== undefined}
              saved={!!cached}
              loading={isLoading}
              previewing={isLoading && !cached && !!previews[page]}
              stage={stages[page]}
              error={errors[page]}
              nextReady={!!nextCached}
              nextLoading={loadingPages.has(page + 1)}
              onTranslate={(force) => translate(page, force)}
              onTranslateNext={() => translate(page + 1)}
              ask={ask}
              history={history}
              onShowOnPage={showOnPage}
              onFollowUp={followUp}
              onDelete={removeAsk}
              chat={chatPending?.page === page ? chatPending : null}
              chatStart={chatStarts[page] ?? 0}
              onNewChat={newChat}
              onChatSend={sendChat}
              quote={quote}
              onClearQuote={() => setQuote(null)}
              onTalk={talk}
              pastCalls={pastCalls}
              liveLines={voice && voice.page === page ? voice.lines : null}
              voiceLive={convo.status === "connected"}
              voiceBar={
                voice ? (
                  <VoiceBar
                    phase={phase}
                    connected={convo.status === "connected"}
                    isMuted={convo.isMuted}
                    error={voice.error ?? convo.message}
                    getLevel={getLevel}
                    onMute={convo.setMuted}
                    onEnd={() => (voiceActive ? convo.endSession() : setVoice(null))}
                    onSwitchToText={stopTalk}
                  />
                ) : null
              }
            />
          </aside>
        )}
      </div>
    </div>
  );
}


// Browser network errors ("Failed to fetch") mean nothing to a reader.
function friendly(err: unknown): string {
  const msg = err instanceof Error ? err.message : "";
  if (!navigator.onLine || /Failed to fetch|NetworkError|Load failed/i.test(msg)) return "You're offline. Check your internet and try again.";
  return msg || "Something went wrong. Please try again.";
}

// A cached page made with an older prompt counts as not translated.
// A saved page counts only if it is up to date and in the reader's language.
function current(row: TranslationRow | undefined, lang: LangId): TranslationRow | null {
  return row && row.v === TRANSLATION_VERSION && rowLang(row.lang) === lang ? row : null;
}
