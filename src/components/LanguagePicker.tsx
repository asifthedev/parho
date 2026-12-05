"use client";

import { ChevronDown } from "lucide-react";
import { track } from "@/lib/analytics";
import { LANGUAGES, VOICE_LANGUAGES, type LangId, type VoiceLangId } from "@/lib/languages";
import { setLang, setVoiceLang, useLang, useVoiceLang } from "@/lib/lang-pref";
import { cn } from "@/lib/utils";

const optionLabel = (l: { label: string; native: string }) => (l.native === l.label ? l.label : `${l.label} · ${l.native}`);

// The translation language: pages, Explain, Translate and Ask AI answers.
export function TranslationLanguageSelect({ className, compact }: { className?: string; compact?: boolean }) {
  const lang = useLang();
  return (
    <Select
      label="Translation language"
      className={className}
      compact={compact}
      value={lang}
      onChange={(v) => {
        setLang(v as LangId);
        track("setting_change", { setting: "translation_language", about: v });
      }}
      options={LANGUAGES.map((l) => ({ value: l.id, label: optionLabel(l) }))}
    />
  );
}

// The language Talk (voice) speaks.
export function VoiceLanguageSelect({ className }: { className?: string }) {
  const voice = useVoiceLang();
  return (
    <Select
      label="Voice language"
      className={className}
      value={voice}
      onChange={(v) => {
        setVoiceLang(v as VoiceLangId);
        track("setting_change", { setting: "voice_language", about: v });
      }}
      options={VOICE_LANGUAGES.map((l) => ({ value: l.id, label: optionLabel(l) }))}
    />
  );
}

function Select({
  label,
  value,
  options,
  onChange,
  className,
  compact,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  className?: string;
  compact?: boolean;
}) {
  return (
    <span className={cn("relative inline-flex items-center", className)}>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "w-full cursor-pointer appearance-none rounded-lg border bg-transparent pr-8 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          compact ? "h-7 border-[var(--r-hair,var(--border))] pl-2 text-[13px] text-[var(--r-muted,inherit)]" : "h-11 pl-3 text-[15px]",
        )}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 size-4 opacity-60" />
    </span>
  );
}
