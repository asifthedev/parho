"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_LANG, DEFAULT_VOICE_LANG, language, voiceLanguage, type LangId, type VoiceLangId } from "./languages";

// The reader's language choices, kept on this device. Every component using the hooks updates together.

const LANG_KEY = "parho:lang";
const VOICE_KEY = "parho:voice-lang";
const EVENT = "parho:lang-change";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const getLang = (): LangId => language(read(LANG_KEY) ?? DEFAULT_LANG).id;

// With no voice choice saved, the voice follows the translation language.
export const getVoiceLang = (): VoiceLangId => {
  const saved = read(VOICE_KEY);
  return saved ? voiceLanguage(saved).id : language(getLang()).voice;
};

export function setLang(id: LangId) {
  write(LANG_KEY, id);
}

export function setVoiceLang(id: VoiceLangId) {
  write(VOICE_KEY, id);
}

export const useLang = () => useSyncExternalStore(subscribe, getLang, () => DEFAULT_LANG);
export const useVoiceLang = () => useSyncExternalStore(subscribe, getVoiceLang, () => DEFAULT_VOICE_LANG);
