"use client";

import { useEffect, useRef } from "react";

export type VoicePhase = "idle" | "connecting" | "listening" | "thinking" | "speaking";

type Props = {
  phase: VoicePhase;
  // Live level 0..1 of the mic (listening) or the agent's voice (speaking).
  getLevel: () => number;
};

const BAR_SHAPE = [0.55, 0.8, 1, 0.8, 0.55];

const LABEL: Record<VoicePhase, string> = {
  idle: "Ready",
  connecting: "Connecting…",
  listening: "Listening…",
  thinking: "Thinking…",
  speaking: "Speaking…",
};

export default function VoiceVisualizer({ phase, getLevel }: Props) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);

  // Bars follow the real audio level while listening or speaking.
  useEffect(() => {
    if (phase !== "listening" && phase !== "speaking") return;
    let raf = 0;
    let smooth = 0;
    const tick = (time: number) => {
      const raw = Math.min(1, Math.max(0, getLevel()));
      smooth = smooth * 0.7 + raw * 0.3;
      bars.current.forEach((el, i) => {
        if (!el) return;
        // A small idle wave so the bars never look frozen.
        const wave = 0.18 + 0.12 * Math.sin(time / 260 + i * 0.9);
        const h = Math.max(wave, smooth * 1.6 * BAR_SHAPE[i]);
        el.style.transform = `scaleY(${Math.min(1, h).toFixed(3)})`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, getLevel]);

  const active = phase === "listening" || phase === "speaking";
  const color = phase === "speaking" ? "bg-[var(--r-accent)]" : "bg-primary";

  return (
    <div className="flex flex-col items-center gap-3 py-3" role="status" aria-live="polite">
      <div className="relative flex size-24 items-center justify-center">
        {/* Soft rings: pulse while thinking or connecting, breathe while listening. */}
        <span
          aria-hidden="true"
          className={`absolute inset-0 rounded-full bg-primary/15 ${
            phase === "thinking" || phase === "connecting"
              ? "animate-ping motion-reduce:animate-none"
              : phase === "listening"
                ? "animate-pulse motion-reduce:animate-none"
                : ""
          }`}
        />
        <span aria-hidden="true" className="absolute inset-2 rounded-full bg-[var(--r-bg)] shadow-sm ring-1 ring-[var(--r-hair)]" />

        {active && (
          <span aria-hidden="true" className="relative flex h-10 items-center gap-1">
            {BAR_SHAPE.map((_, i) => (
              <span
                key={i}
                ref={(el) => {
                  bars.current[i] = el;
                }}
                className={`h-10 w-1.5 origin-center rounded-full ${color} transition-transform duration-75`}
                style={{ transform: "scaleY(0.2)" }}
              />
            ))}
          </span>
        )}

        {phase === "thinking" && (
          <span aria-hidden="true" className="relative flex items-center gap-1.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="size-2.5 animate-bounce rounded-full bg-primary motion-reduce:animate-none"
                style={{ animationDelay: `${i * 140}ms` }}
              />
            ))}
          </span>
        )}

        {(phase === "connecting" || phase === "idle") && (
          <span aria-hidden="true" className="relative size-3 rounded-full bg-primary/60" />
        )}
      </div>
      <span className="text-[13px] font-semibold text-[var(--r-muted)]">{LABEL[phase]}</span>
    </div>
  );
}
