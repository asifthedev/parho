"use client";

import { AudioLines, Mic, MicOff } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import IconTip from "./IconTip";
import type { VoicePhase } from "./VoiceVisualizer";

export type VoiceLine = {
  id: number;
  role: "user" | "agent";
  text: string;
  responseId?: string;
  // Agent text still streaming in.
  live?: boolean;
  // The reader talked over the agent, so it stopped early.
  interrupted?: boolean;
};

type Props = {
  phase: VoicePhase;
  connected: boolean;
  isMuted: boolean;
  error?: string;
  getLevel: () => number;
  onMute: (muted: boolean) => void;
  onEnd: () => void;
  // Ends the call and goes back to the text box.
  onSwitchToText: () => void;
};

const TITLE: Record<VoicePhase, string> = {
  idle: "Call ended",
  connecting: "Connecting…",
  listening: "Listening… boliye",
  thinking: "Soch rahi hoon…",
  speaking: "Bol rahi hoon…",
};

// The live Talk call, at the bottom of the Ask AI tab, in place of the text box.
export default function VoiceBar({ phase, connected, isMuted, error, getLevel, onMute, onEnd, onSwitchToText }: Props) {
  const orb = useRef<HTMLSpanElement>(null);

  // The round icon grows with the voice level. Written straight to the element, so it never re-renders the app.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const level = phase === "listening" || phase === "speaking" ? Math.min(1, getLevel() * 2.2) : 0;
      if (orb.current) orb.current.style.boxShadow = `0 0 0 ${Math.round(level * 10)}px color-mix(in oklab, var(--r-accent) 22%, transparent)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [phase, getLevel]);

  return (
    <div className="flex flex-col gap-2 border-t border-[var(--r-hair)] px-4 pt-3 pb-3">
      {error && <p className="px-1 text-[13px] font-medium text-destructive">{friendlyError(error)}</p>}
      <div className="fade-in flex items-center gap-3 rounded-2xl bg-[var(--r-soft)] p-3 ring-1 ring-[var(--r-hair)]">
        <span
          ref={orb}
          className={`flex size-11 flex-none items-center justify-center rounded-full bg-[var(--r-accent)] text-[var(--r-bg)] transition-shadow duration-100 ${
            phase === "connecting" || phase === "thinking" ? "animate-pulse" : ""
          }`}
        >
          <AudioLines className="size-5" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-bold">{isMuted && connected ? "Mic band hai" : TITLE[phase]}</span>
          <span className="text-[12.5px] leading-snug text-[var(--r-muted)]">
            {phase === "connecting" ? "Mic ki ijazat dein agar browser pooche" : "Beech mein bol kar AI ko rok sakte hain"}
          </span>
        </span>
        <IconTip
          label={isMuted ? "Unmute microphone" : "Mute microphone"}
          side="top"
          variant="outline"
          size="icon-lg"
          className="size-10 border-[var(--r-hair)] bg-[var(--r-bg)] text-[var(--r-ink)] hover:bg-[var(--r-bg)]"
          onClick={() => onMute(!isMuted)}
          disabled={!connected}
        >
          {isMuted ? <Mic /> : <MicOff />}
        </IconTip>
        <Button size="lg" className="h-10 bg-[var(--r-ink)] px-4 font-semibold text-[var(--r-bg)] hover:bg-[var(--r-ink)]/85" onClick={onEnd}>
          End
        </Button>
      </div>
      <p className="text-center text-[12.5px] text-[var(--r-muted)]">
        Prefer typing?{" "}
        <button type="button" onClick={onSwitchToText} className="font-semibold text-[var(--r-accent)] underline">
          Switch to text
        </button>
      </p>
    </div>
  );
}

function friendlyError(message: string) {
  if (/permission|notallowed|denied/i.test(message)) {
    return "Microphone access is blocked. Allow the microphone for this site in your browser, then press the mic again.";
  }
  if (/notfound|no.*device/i.test(message)) return "No microphone found. Connect one and try again.";
  return message;
}

export { friendlyError as friendlyVoiceError };
