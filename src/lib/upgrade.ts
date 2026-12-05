"use client";

// Asks the app to show the upgrade dialog (UpgradeDialog listens for this event).
// "pages" / "voice": the month's allowance is used up. "almost": a gentle heads-up near the end.
export type UpgradeReason = { reason: "pages" | "voice" | "almost"; left?: number; manual?: boolean };

export const UPGRADE_EVENT = "parho:upgrade";

export function showUpgrade(detail: UpgradeReason) {
  // The heads-up shows once per browser session; the hard stops show every time.
  if (detail.reason === "almost" && !detail.manual) {
    try {
      if (sessionStorage.getItem("parho:upgrade-almost")) return;
      sessionStorage.setItem("parho:upgrade-almost", "1");
    } catch {}
  }
  window.dispatchEvent(new CustomEvent<UpgradeReason>(UPGRADE_EVENT, { detail }));
}

export type PageUsage = { used: number; limit: number | null };

// After a translated page: nudge when 2 or fewer pages are left this month.
export function nudgeForPages(usage: PageUsage | undefined) {
  if (!usage || usage.limit == null) return;
  const left = usage.limit - usage.used;
  if (left <= 0) showUpgrade({ reason: "pages" });
  else if (left <= 2) showUpgrade({ reason: "almost", left });
}
