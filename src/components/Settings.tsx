"use client";

import {
  ArrowLeft,
  AudioLines,
  Check,
  KeyRound,
  Languages,
  LogOut,
  MonitorPlay,
  Volume2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { isMuted, playTap, setMuted } from "@/lib/sounds";
import type { VoiceMode } from "@/lib/voice";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  TranslationLanguageSelect,
  VoiceLanguageSelect,
} from "./LanguagePicker";
import Logo from "./Logo";
import { USER_KEYS_ENABLED } from "@/lib/plan-flags";

// What the server tells us: the last 4 characters of each saved key, never the key itself.
export type KeyStatus = {
  gemini: string | null;
  elevenLabs: string | null;
  agentId: string | null;
};

// Which part of Settings to show first: the API keys, or the voice & sound options.
export type SettingsSection = "keys" | "voice";

type Props = {
  // First visit: no Gemini key yet, so there is nothing to go back to.
  required?: boolean;
  focus?: SettingsSection;
  onDone: (status: KeyStatus) => void;
  // Lets someone who signed in with the wrong Google account get out.
  onSignOut?: () => void;
};

function readVoiceMode(): VoiceMode {
  try {
    return localStorage.getItem("parho:voice-mode") === "websocket"
      ? "websocket"
      : "webrtc";
  } catch {
    return "webrtc";
  }
}

export default function Settings({
  required,
  focus,
  onDone,
  onSignOut,
}: Props) {
  const [status, setStatus] = useState<KeyStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [sounds, setSounds] = useState(() => !isMuted());
  const [recording, setRecording] = useState(
    () => readVoiceMode() === "websocket",
  );
  const voiceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/keys")
      .then((r) => r.json())
      .then((s: KeyStatus) => setStatus(s))
      .catch(() => setError("Couldn't load your settings."));
  }, []);

  // "Voice settings" from the user menu opens here, scrolled to the voice part.
  useEffect(() => {
    if (focus === "voice") voiceRef.current?.scrollIntoView({ block: "start" });
  }, [focus]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    // Only send fields the user typed in, so saved keys stay as they are.
    const body: Record<string, string> = {};
    for (const name of ["gemini", "elevenLabs", "agentId"]) {
      const v = String(form.get(name) ?? "").trim();
      if (v) body[name] = v;
    }
    if (!Object.keys(body).length) {
      if (required)
        return setError(
          "Paste your Gemini API key first. It's free from Google AI Studio.",
        );
      return status && onDone(status);
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/api/keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as KeyStatus & { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Couldn't save your keys.");
      setStatus(json);
      setSaved(true);
      track("api_key_saved", {
        gemini: !!body.gemini,
        elevenlabs: !!body.elevenLabs,
        agent_id: !!body.agentId,
        first_setup: !!required,
      });
      formEl.reset();
      if (required && json.gemini) onDone(json);
    } catch (err) {
      track("api_key_rejected", {
        gemini: !!body.gemini,
        elevenlabs: !!body.elevenLabs,
      });
      setError(err instanceof Error ? err.message : "Couldn't save your keys.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(name: "gemini" | "elevenLabs") {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/keys", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [name]: "" }),
    });
    if (res.ok) {
      setStatus((await res.json()) as KeyStatus);
      track("api_key_removed", { key: name });
    }
    setBusy(false);
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-[1200px] items-center gap-4 px-6 py-3.5">
          <Logo />
          <span className="flex-1" />
          {onSignOut && (
            <Button
              variant="ghost"
              size="sm"
              className="font-semibold"
              onClick={onSignOut}
            >
              <LogOut />
              Sign out
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto flex max-w-[560px] flex-col gap-6 px-4 pt-12 pb-20">
        {!required && status && (
          <button
            type="button"
            onClick={() => onDone(status)}
            className="flex w-fit items-center gap-1.5 text-sm font-semibold text-brand-ink"
          >
            <ArrowLeft className="size-4" />
            Back to library
          </button>
        )}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold tracking-[0.08em] text-brand-ink uppercase">
            {USER_KEYS_ENABLED ? "Your API keys" : "Your account"}
          </span>
          <h1 className="text-[30px] leading-tight font-bold tracking-[-0.02em]">
            {required ? "Add your Gemini key to start" : "Settings"}
          </h1>
          <p className="text-[15px] leading-relaxed text-muted-foreground">
            {USER_KEYS_ENABLED
              ? "Parho uses your own keys, so translations and voice use your own free quota. Keys are encrypted before they are saved, and they are never shown again."
              : "Choose your languages, voice and sounds. Your plan covers translations and Talk, no keys needed."}
          </p>
        </div>

        {USER_KEYS_ENABLED && (
          <form onSubmit={save} className="flex flex-col gap-5">
            <Card className="gap-4 rounded-2xl p-6">
              <KeyHeader
                title="Gemini API key"
                saved={status?.gemini}
                note="Needed for Translate and Explain."
              />
              <Input
                name="gemini"
                type="password"
                autoComplete="off"
                placeholder={
                  status?.gemini ? "Paste a new key to replace it" : "AIza…"
                }
                className="h-11"
              />
              <p className="text-[13px] text-muted-foreground">
                Free key:{" "}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-brand-ink underline"
                >
                  aistudio.google.com/apikey
                </a>
                {status?.gemini && (
                  <button
                    type="button"
                    className="ml-3 font-semibold text-destructive"
                    onClick={() => remove("gemini")}
                    disabled={busy}
                  >
                    Remove
                  </button>
                )}
              </p>
            </Card>

            <Card className="gap-4 rounded-2xl p-6">
              <KeyHeader
                title="ElevenLabs API key"
                saved={status?.elevenLabs}
                note="Optional. Needed for Talk (voice)."
              />
              <Input
                name="elevenLabs"
                type="password"
                autoComplete="off"
                placeholder={
                  status?.elevenLabs ? "Paste a new key to replace it" : "sk_…"
                }
                className="h-11"
              />
              <Input
                name="agentId"
                autoComplete="off"
                placeholder={
                  status?.agentId
                    ? `Agent: ${status.agentId}`
                    : "Agent ID (optional, we create one for you)"
                }
                className="h-11"
              />
              <p className="text-[13px] text-muted-foreground">
                Key:{" "}
                <a
                  href="https://elevenlabs.io/app/settings/api-keys"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-brand-ink underline"
                >
                  elevenlabs.io → API keys
                </a>
                . Leave Agent ID empty and Parho creates a reading-buddy agent
                in your account.
                {status?.elevenLabs && (
                  <button
                    type="button"
                    className="ml-3 font-semibold text-destructive"
                    onClick={() => remove("elevenLabs")}
                    disabled={busy}
                  >
                    Remove
                  </button>
                )}
              </p>
            </Card>

            {error && (
              <p className="text-sm font-semibold text-destructive">{error}</p>
            )}
            {saved && !error && (
              <p className="flex items-center gap-1.5 text-sm font-semibold text-brand-ink">
                <Check className="size-4" /> Saved.
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              className="h-11 font-semibold"
              disabled={busy || !status}
            >
              {busy ? "Checking your keys…" : "Save keys"}
            </Button>
          </form>
        )}

        {!required && (
          <div className="flex flex-col gap-3">
            <h2 className="text-xl font-bold tracking-[-0.02em]">Language</h2>
            <Card className="gap-4 rounded-2xl p-6">
              <label className="flex flex-col gap-1.5">
                <span className="flex items-center gap-2 text-[15px] font-semibold">
                  <Languages className="size-[18px] text-muted-foreground" />{" "}
                  Translation
                </span>
                <span className="text-[13px] text-muted-foreground">
                  Pages, Explain, Translate and Ask AI answers are written in
                  this language.
                </span>
                <TranslationLanguageSelect className="mt-1 w-full" />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="flex items-center gap-2 text-[15px] font-semibold">
                  <AudioLines className="size-[18px] text-muted-foreground" />{" "}
                  Voice
                </span>
                <span className="text-[13px] text-muted-foreground">
                  The language Talk speaks and listens in.
                </span>
                <VoiceLanguageSelect className="mt-1 w-full" />
              </label>
            </Card>
          </div>
        )}

        {!required && (
          <div ref={voiceRef} className="flex scroll-mt-6 flex-col gap-3">
            <h2 className="text-xl font-bold tracking-[-0.02em]">
              Voice &amp; sound
            </h2>
            <Card className="gap-0 rounded-2xl p-2">
              <SettingSwitch
                icon={<Volume2 />}
                title="Sound effects"
                note="Small sounds when a page turns, a translation is ready, or something fails."
                on={sounds}
                onChange={(on) => {
                  setSounds(on);
                  setMuted(!on);
                  track("setting_change", { setting: "sound_effects", on });
                  if (on) playTap();
                }}
              />
              <SettingSwitch
                icon={<MonitorPlay />}
                title="Screen-recording mode"
                note="Turn on if Loom or OBS records the screen but not Talk's voice. Adds a little delay."
                on={recording}
                onChange={(on) => {
                  setRecording(on);
                  track("setting_change", {
                    setting: "screen_recording_mode",
                    on,
                  });
                  try {
                    localStorage.setItem(
                      "parho:voice-mode",
                      on ? "websocket" : "webrtc",
                    );
                  } catch {}
                }}
              />
              <div className="flex items-start gap-3 rounded-xl px-3 py-3 text-[13.5px] text-muted-foreground">
                <AudioLines className="mt-0.5 size-[18px] flex-none" />
                <span>
                  Talk uses a female voice, starts by explaining what you
                  selected, and keeps answers short.
                  {USER_KEYS_ENABLED
                    ? " It runs on your ElevenLabs key above."
                    : ""}
                </span>
              </div>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}

function SettingSwitch({
  icon,
  title,
  note,
  on,
  onChange,
}: {
  icon: React.ReactNode;
  title: string;
  note: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-3 hover:bg-muted/60 [&>svg]:mt-0.5 [&>svg]:size-[18px] [&>svg]:flex-none [&>svg]:text-muted-foreground">
      {icon}
      <span className="flex flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold">{title}</span>
        <span className="text-[13px] text-muted-foreground">{note}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        className="peer sr-only"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className="relative mt-0.5 h-6 w-10 flex-none rounded-full bg-muted transition-colors peer-checked:bg-primary peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4"
      />
    </label>
  );
}

function KeyHeader({
  title,
  saved,
  note,
}: {
  title: string;
  saved?: string | null;
  note: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex flex-col gap-0.5">
        <span className="flex items-center gap-2 text-base font-bold">
          <KeyRound className="size-4 text-brand-ink" />
          {title}
        </span>
        <span className="text-[13px] text-muted-foreground">{note}</span>
      </div>
      {saved ? (
        <span className="rounded-full bg-brand-soft px-2.5 py-1 text-[12px] font-semibold text-brand-ink">
          Saved {saved}
        </span>
      ) : (
        <span className="rounded-full bg-muted px-2.5 py-1 text-[12px] font-semibold text-muted-foreground">
          Not set
        </span>
      )}
    </div>
  );
}
