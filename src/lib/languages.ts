// The languages a reader can pick, shared by the browser and the server.
// Translation language: what pages, explanations and chat answers are written in.
// Voice language: what the Talk (voice) tutor speaks.

export type LangId = "roman-ur" | "ur" | "hi" | "ar" | "tr" | "id" | "es" | "fr" | "en";
export type VoiceLangId = "ur" | "hi" | "ar" | "en" | "es" | "fr" | "tr" | "id";

export type Language = {
  id: LangId;
  // English name, for menus and analytics.
  label: string;
  // The name in the language itself.
  native: string;
  // Written in Latin letters: then any Urdu/Arabic/Hindi script in the answer is a mistake and is removed.
  latin: boolean;
  // HTML lang attribute of the translated text.
  htmlLang: string;
  // The voice language that fits best.
  voice: VoiceLangId;
  // For the model: what to write.
  target: string;
  // For the model: how it should sound.
  style: string;
  // For the model: which letters to use.
  script: string;
};

export const DEFAULT_LANG: LangId = "roman-ur";

export const LANGUAGES: Language[] = [
  {
    id: "roman-ur",
    label: "Roman Urdu",
    native: "Roman Urdu",
    latin: true,
    htmlLang: "ur-Latn",
    voice: "ur",
    target: "Roman Urdu (Urdu written in Latin letters)",
    style:
      "Write the way young Pakistanis talk in daily life: simple Urdu mixed with common English words (business, customer, offer, price, value, problem, idea, result). Never use heavy, bookish or poetic Urdu.",
    script: "Write ONLY in Latin letters (a-z), never Urdu, Arabic or Hindi script.",
  },
  {
    id: "ur",
    label: "Urdu",
    native: "اردو",
    latin: false,
    htmlLang: "ur",
    voice: "ur",
    target: "Urdu, in Urdu script",
    style:
      "Use simple, everyday Urdu as people speak it in Pakistan. Common English words (business, customer, offer, price) may stay, written in Urdu script. Never use heavy, bookish, Persian or poetic Urdu.",
    script: "Write in Urdu script. Use Latin letters only for names, brand names and numbers.",
  },
  {
    id: "hi",
    label: "Hindi",
    native: "हिन्दी",
    latin: false,
    htmlLang: "hi",
    voice: "hi",
    target: "Hindi, in Devanagari script",
    style:
      "Use simple, everyday Hindi as people speak it, mixed with common English words (business, customer, offer, price). Avoid heavy, formal Sanskrit words (shuddh Hindi).",
    script: "Write in Devanagari script. Use Latin letters only for names, brand names and numbers.",
  },
  {
    id: "ar",
    label: "Arabic",
    native: "العربية",
    latin: false,
    htmlLang: "ar",
    voice: "ar",
    target: "Arabic (simple Modern Standard Arabic)",
    style: "Use simple, clear Modern Standard Arabic that any Arabic reader understands. Avoid classical or literary words.",
    script: "Write in Arabic script. Use Latin letters only for names, brand names and numbers.",
  },
  {
    id: "tr",
    label: "Turkish",
    native: "Türkçe",
    latin: true,
    htmlLang: "tr",
    voice: "tr",
    target: "Turkish",
    style: "Use simple, everyday Turkish with short, clear sentences. Avoid formal or literary words.",
    script: "Write in Turkish only.",
  },
  {
    id: "id",
    label: "Indonesian",
    native: "Bahasa Indonesia",
    latin: true,
    htmlLang: "id",
    voice: "id",
    target: "Indonesian (Bahasa Indonesia)",
    style: "Use simple, everyday Indonesian with short, clear sentences. Avoid formal or literary words.",
    script: "Write in Indonesian only.",
  },
  {
    id: "es",
    label: "Spanish",
    native: "Español",
    latin: true,
    htmlLang: "es",
    voice: "es",
    target: "Spanish",
    style: "Use simple, everyday Spanish with short, clear sentences. Avoid formal or literary words.",
    script: "Write in Spanish only.",
  },
  {
    id: "fr",
    label: "French",
    native: "Français",
    latin: true,
    htmlLang: "fr",
    voice: "fr",
    target: "French",
    style: "Use simple, everyday French with short, clear sentences. Avoid formal or literary words.",
    script: "Write in French only.",
  },
  {
    id: "en",
    label: "Simple English",
    native: "Simple English",
    latin: true,
    htmlLang: "en",
    voice: "en",
    target: "simple English (plain words a 12-year-old understands)",
    style: "Rewrite in plain, simple English: short sentences and common words. Replace every hard word with an easy one.",
    script: "Write in English only.",
  },
];

// ElevenLabs agent language codes used here (a subset of what the SDK accepts).
export type AgentLanguage = "hi" | "ar" | "en" | "es" | "fr" | "tr" | "id";

export type VoiceLanguage = {
  id: VoiceLangId;
  label: string;
  native: string;
  // The ElevenLabs agent language (speech recognition and voice). Spoken Urdu works best with Hindi.
  agent: AgentLanguage;
  // For the agent prompt: how to speak.
  speak: string;
};

export const DEFAULT_VOICE_LANG: VoiceLangId = "ur";
// The language the reading agent is created with; any other one is sent as an override when a call starts.
export const AGENT_BASE_LANGUAGE: AgentLanguage = "hi";

export const VOICE_LANGUAGES: VoiceLanguage[] = [
  { id: "ur", label: "Urdu", native: "اردو", agent: "hi", speak: "simple, everyday Urdu mixed with common English words, the way young people in Karachi or Lahore talk" },
  { id: "hi", label: "Hindi", native: "हिन्दी", agent: "hi", speak: "simple, everyday Hindi mixed with common English words, the way young people in India talk" },
  { id: "ar", label: "Arabic", native: "العربية", agent: "ar", speak: "simple, clear Modern Standard Arabic" },
  { id: "en", label: "English", native: "English", agent: "en", speak: "simple, clear English with short sentences and easy words" },
  { id: "es", label: "Spanish", native: "Español", agent: "es", speak: "simple, everyday Spanish" },
  { id: "fr", label: "French", native: "Français", agent: "fr", speak: "simple, everyday French" },
  { id: "tr", label: "Turkish", native: "Türkçe", agent: "tr", speak: "simple, everyday Turkish" },
  { id: "id", label: "Indonesian", native: "Bahasa Indonesia", agent: "id", speak: "simple, everyday Indonesian" },
];

export const LANG_IDS = LANGUAGES.map((l) => l.id) as [LangId, ...LangId[]];

export function language(id: string | null | undefined): Language {
  return LANGUAGES.find((l) => l.id === id) ?? LANGUAGES[0];
}

export function voiceLanguage(id: string | null | undefined): VoiceLanguage {
  return VOICE_LANGUAGES.find((l) => l.id === id) ?? VOICE_LANGUAGES[0];
}

// Rows saved before languages existed have no language: they are Roman Urdu.
export const rowLang = (lang: string | null | undefined): LangId => language(lang ?? DEFAULT_LANG).id;
