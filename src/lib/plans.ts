import { contactLink } from "./plan-flags";

// Parho's plans and the cost model behind them. The landing page reads these numbers.
//
// Unit costs (USD, Nov 2026 list prices, standard paid tier):
//   Gemini 3.5 Flash-Lite: $0.30 / 1M input tokens, $2.50 / 1M output tokens (output includes thinking).
//   Gemini 3.5 Flash:      $1.50 / 1M input tokens, $9.00 / 1M output tokens.
//   ElevenLabs Agents:     $0.08 per call minute, plus a small LLM cost.
//   Cloudflare R2:         $0.015 per GB-month.
//
// One translated page = draft (Flash-Lite) + review (Flash) + fix (Flash-Lite):
//   draft   2,200 in + 1,500 out  ->  $0.0007 + $0.0038 = $0.0044
//   review  2,000 in + 1,200 out  ->  $0.0030 + $0.0108 = $0.0138
//   fix     3,600 in + 1,500 out  ->  $0.0011 + $0.0038 = $0.0049
//   total                                               ~ $0.023, rounded up to $0.025
// One word lookup, Explain or Ask AI answer (Flash-Lite): ~1,500-4,000 in + ~500 out ~ $0.002.
// One Talk minute: $0.08 + ~$0.005 LLM ~ $0.085.
// A 250-page book translated cover to cover ~ $6.25.

export const UNIT_COST = {
  page: 0.025,
  ask: 0.002,
  voiceMinute: 0.085,
  storageGbMonth: 0.015,
};

export type Plan = {
  id: "free" | "reader" | "scholar";
  name: string;
  // USD per month; 0 = free.
  price: number;
  tagline: string;
  pages: number | null;
  asks: number | null;
  voiceMinutes: number | null;
  storageMb: number;
  features: string[];
  cta: string;
  highlight?: boolean;
};

// Worst-case cost if a reader uses the whole allowance.
export function planCost(p: Plan): number {
  return (
    (p.pages ?? 0) * UNIT_COST.page +
    (p.asks ?? 0) * UNIT_COST.ask +
    (p.voiceMinutes ?? 0) * UNIT_COST.voiceMinute +
    (p.storageMb / 1024) * UNIT_COST.storageGbMonth
  );
}

// Share of the price left after the worst-case cost, before card fees.
export const planMargin = (p: Plan) => (p.price > 0 ? 1 - planCost(p) / p.price : 0);

export const PLANS: Plan[] = [
  {
    // Worst case: 10 x 0.025 + 2 x 0.085 = $0.42 a month per free reader.
    id: "free",
    name: "Free",
    price: 0,
    tagline: "Try Parho on your own book. No card, no keys.",
    pages: 10,
    asks: null,
    voiceMinutes: 2,
    storageMb: 100,
    features: ["10 translated pages a month", "2 minutes of Talk", "Click any word, Explain, Ask AI", "9 translation languages", "100 MB library"],
    cta: "Start free",
  },
  {
    // Worst case: 120 x 0.025 + 400 x 0.002 + 15 x 0.085 = $5.08 -> 58% margin at $12.
    id: "reader",
    name: "Reader",
    price: 12,
    tagline: "No keys, no setup. For one or two books a month.",
    pages: 120,
    asks: 400,
    voiceMinutes: 15,
    storageMb: 500,
    features: ["120 translated pages a month", "400 word lookups and AI answers", "15 minutes of Talk", "No API keys needed", "500 MB library"],
    cta: "Get Reader",
    highlight: true,
  },
  {
    // Worst case: 300 x 0.025 + 1,000 x 0.002 + 40 x 0.085 = $12.93 -> 55% margin at $29.
    id: "scholar",
    name: "Scholar",
    price: 29,
    tagline: "For students and heavy readers who study every day.",
    pages: 300,
    asks: 1000,
    voiceMinutes: 40,
    storageMb: 2048,
    features: ["300 translated pages a month", "1,000 word lookups and AI answers", "40 minutes of Talk", "Everything in Reader", "2 GB library"],
    cta: "Get Scholar",
  },
];

export type PlanId = Plan["id"];

export function planById(id: string | null | undefined): Plan {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}

export const ENTERPRISE = {
  title: "Schools, academies and teams",
  text: "Shared books for a class, your own limits, invoices and a setup call. We build a plan around how your people read.",
  cta: "Talk to us",
  // WhatsApp to the site owner (NEXT_PUBLIC_DEVELOPER_CONTACT), or null when none is set.
  href: contactLink("Hi, I'd like to know about a Parho plan for my team."),
};

// "Get Reader" and similar buttons: WhatsApp to the site owner until online payments exist.
export const planLink = (p: Plan) => contactLink(`Hi, I'd like the Parho ${p.name} plan ($${p.price}/month).`);
