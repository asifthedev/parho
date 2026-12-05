"use client";

import { ArrowRight, HardDrive, TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { track } from "@/lib/analytics";
import type { Usage } from "@/lib/cloud";
import { formatBytes, usedShare } from "@/lib/limits";
import { planById } from "@/lib/plans";
import { showUpgrade } from "@/lib/upgrade";
import { cn } from "@/lib/utils";

const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// Warn at 80% of a limit; at 100% it's an error.
const WARN = 0.8;

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// Storage bar plus warnings about the user's Gemini and ElevenLabs credits.
export default function UsagePanel({
  usage,
  onSettings,
  showBar = true,
}: {
  usage: Usage | null;
  onSettings: () => void;
  // The library shows its own storage bar in the "Add a book" card, so it only needs the warnings.
  showBar?: boolean;
}) {
  // Which limits people hit, once per kind per visit to the screen.
  const storageShare = usage ? usedShare(usage.storage.used, usage.storage.limit) : 0;
  const credits = usage?.elevenLabs.credits;
  const limitKinds = [
    storageShare >= 1 ? "storage_full" : storageShare >= WARN ? "storage_almost_full" : null,
    usage?.gemini.limitHitAt ? "gemini_quota" : null,
    credits && credits.limit > 0 && credits.used >= credits.limit ? "elevenlabs_credits" : usage?.elevenLabs.limitHitAt ? "elevenlabs_credits" : null,
  ]
    .filter(Boolean)
    .join(",");
  useEffect(() => {
    for (const kind of limitKinds.split(",").filter(Boolean)) track("limit_warning", { kind });
  }, [limitKinds]);

  if (!usage) return null;
  const share = storageShare;
  const warnings: { tone: "warn" | "error"; text: React.ReactNode }[] = [];

  if (share >= 1) {
    warnings.push({ tone: "error", text: "Your storage is full. Delete a book below to add new ones." });
  } else if (share >= WARN) {
    warnings.push({ tone: "warn", text: `Your storage is almost full (${Math.round(share * 100)}%). Delete old books to make room.` });
  }

  // Google doesn't say how much Gemini quota is left; we only know when it last ran out.
  // The server only sends limitHitAt when it happened in the last 24 hours.
  if (usage.gemini.limitHitAt) {
    warnings.push({
      tone: "error",
      text: (
        <>
          Your Gemini quota ran out on {when(usage.gemini.limitHitAt)}. Translate and Explain will work again when Google
          resets it, or{" "}
          <button type="button" onClick={onSettings} className="font-semibold underline">
            add another key
          </button>
          .
        </>
      ),
    });
  }

  const c = usage.elevenLabs.credits;
  if (c && c.limit > 0) {
    const s = usedShare(c.used, c.limit);
    const reset = c.resetsAt ? ` They reset on ${new Date(c.resetsAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}.` : "";
    if (s >= 1) warnings.push({ tone: "error", text: `Your ElevenLabs credits are used up, so Talk won't work.${reset}` });
    else if (s >= WARN) {
      warnings.push({
        tone: "warn",
        text: `You've used ${Math.round(s * 100)}% of your ElevenLabs credits (${(c.limit - c.used).toLocaleString()} left).${reset}`,
      });
    }
  } else if (usage.elevenLabs.limitHitAt) {
    warnings.push({ tone: "error", text: "Your ElevenLabs credits ran out, so Talk won't work until you top up." });
  }

  const plan = usage.plan;
  const pagesLeft = plan.pages.limit == null ? null : Math.max(0, plan.pages.limit - plan.pages.used);
  const talkLeft = plan.voiceSeconds.limit == null ? null : Math.max(0, plan.voiceSeconds.limit - plan.voiceSeconds.used);
  const out = pagesLeft === 0 || talkLeft === 0;

  return (
    <div className="flex flex-col gap-3">
      {plan.pages.limit != null && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-card px-3.5 py-2.5 text-[13.5px] ring-1 ring-border">
          <span className="font-semibold">{planById(plan.plan).name} plan</span>
          <span className="text-muted-foreground">
            <strong className="text-foreground">{plan.pages.used}</strong> of {plan.pages.limit} pages this month
          </span>
          {plan.voiceSeconds.limit != null && (
            <span className="text-muted-foreground">
              <strong className="text-foreground">{minutes(plan.voiceSeconds.used)}</strong> of {minutes(plan.voiceSeconds.limit)} Talk
            </span>
          )}
          {plan.plan !== "scholar" && (
            <button
              type="button"
              onClick={() => showUpgrade({ reason: pagesLeft === 0 ? "pages" : talkLeft === 0 ? "voice" : "almost", left: pagesLeft ?? undefined, manual: true })}
              className={cn("ml-auto inline-flex items-center gap-1 font-semibold", out ? "text-destructive" : "text-brand-ink")}
            >
              {out ? "Limit reached · Upgrade" : "Upgrade"} <ArrowRight className="size-3.5" />
            </button>
          )}
        </div>
      )}
      <div className={cn("flex flex-wrap items-center gap-3 text-[13px] text-muted-foreground", !showBar && "hidden")}>
        <HardDrive className="size-4" />
        <span>
          <strong className="text-foreground">{formatBytes(usage.storage.used)}</strong> of {formatBytes(usage.storage.limit)} used
        </span>
        <span
          className="h-1.5 min-w-32 flex-1 overflow-hidden rounded-full bg-muted sm:max-w-64"
          role="progressbar"
          aria-label="Storage used"
          aria-valuenow={Math.round(share * 100)}
        >
          <span
            className={cn("block h-full rounded-full transition-[width] duration-500", share >= 1 ? "bg-destructive" : share >= WARN ? "bg-amber-500" : "bg-primary")}
            style={{ width: `${Math.max(share * 100, 1.5)}%` }}
          />
        </span>
      </div>
      {warnings.map((w, i) => (
        <p
          key={i}
          role="alert"
          className={cn(
            "fade-in flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-[13.5px] leading-relaxed ring-1",
            w.tone === "error" ? "bg-red-50 text-red-900 ring-red-200" : "bg-amber-50 text-amber-950 ring-amber-200",
          )}
        >
          <TriangleAlert className="mt-0.5 size-4 flex-none" />
          <span>{w.text}</span>
        </p>
      ))}
    </div>
  );
}
