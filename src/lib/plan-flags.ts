// Build-time switches, shared by the browser and the server (NEXT_PUBLIC_* values are fixed when the app is built).

// Plans and monthly limits. On by default; NEXT_PUBLIC_PARHO_BILLING=off turns them off for self-hosting,
// so every reader has unlimited pages and Talk and the home page shows no pricing.
export const BILLING_ENABLED = process.env.NEXT_PUBLIC_PARHO_BILLING !== "off";

// Readers' own Gemini and ElevenLabs keys. Off by default: everyone uses the server's keys.
// NEXT_PUBLIC_ALLOW_USER_KEYS=true lets readers add their own (requests on their own keys are not counted).
export const USER_KEYS_ENABLED = process.env.NEXT_PUBLIC_ALLOW_USER_KEYS === "true";

// The site owner's WhatsApp number (any format), for paid plans, team plans and "Report it" links.
const CONTACT_DIGITS = (process.env.NEXT_PUBLIC_DEVELOPER_CONTACT ?? "").replace(/[^\d]/g, "");

// A WhatsApp link with a first message filled in, or null when no contact number is set.
export function contactLink(text: string): string | null {
  return CONTACT_DIGITS ? `https://wa.me/${CONTACT_DIGITS}?text=${encodeURIComponent(text)}` : null;
}
