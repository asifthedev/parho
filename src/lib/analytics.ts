// Google Analytics 4 events, for product numbers and the case study.
// Privacy: never send names, emails, book titles, selected text or chat messages. Only counts, sizes, timings and choices.
// Without NEXT_PUBLIC_GA_ID nothing is loaded and every call here does nothing.

type Value = string | number | boolean | undefined;

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

export const GA_ID = process.env.NEXT_PUBLIC_GA_ID?.trim() || "";

export function track(name: string, params: Record<string, Value> = {}) {
  if (!GA_ID || typeof window === "undefined" || !window.gtag) return;
  try {
    window.gtag("event", name, params);
  } catch {}
}

// The app is one URL with several screens; each screen counts as its own page in reports.
export function trackScreen(screen: "sign_in" | "setup_keys" | "library" | "reader" | "settings" | "admin" | "signups_closed" | "home") {
  if (typeof window === "undefined") return;
  track("page_view", {
    page_title: screen,
    page_location: `${window.location.origin}/${screen}`,
    page_path: `/${screen}`,
  });
}

// Links visits of one account across devices. The internal account id, never the email.
export function identify(userId: string, props: { is_admin?: boolean; has_voice_key?: boolean } = {}) {
  if (!GA_ID || typeof window === "undefined" || !window.gtag) return;
  try {
    window.gtag("config", GA_ID, { user_id: userId, send_page_view: false });
    window.gtag("set", "user_properties", props);
  } catch {}
}

// Seconds since `start` (from performance.now()), one decimal.
export const secondsSince = (start: number) => Math.round((performance.now() - start) / 100) / 10;

// Rough error kind for reports, without the message itself.
export function errorKind(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  if (/offline|failed to fetch|network/i.test(m)) return "offline";
  if (/quota|429|rate/i.test(m)) return "quota";
  if (/key/i.test(m)) return "api_key";
  if (/busy|503|overloaded/i.test(m)) return "busy";
  if (/timeout|504|didn't answer/i.test(m)) return "timeout";
  return "other";
}
