"use client";

import { ArrowRight, Building2, Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { ENTERPRISE, PLANS, planLink } from "@/lib/plans";
import { UPGRADE_EVENT, type UpgradeReason } from "@/lib/upgrade";


const COPY: Record<UpgradeReason["reason"], (left?: number) => { title: string; text: string }> = {
  pages: () => ({ title: "You’ve used this month’s pages", text: "Your translated pages for this month are done. Pick a bigger plan to keep translating." }),
  voice: () => ({ title: "Your Talk time is up", text: "You’ve used this month’s minutes of Talk. Pick a bigger plan to keep talking." }),
  almost: (left) =>
    left != null && left <= 2
      ? { title: `Only ${left} ${left === 1 ? "page" : "pages"} left this month`, text: "Enjoying Parho? A plan gives you more pages and Talk time every month." }
      : { title: "Get more from Parho", text: "More translated pages and Talk time every month, no keys needed." },
};

export default function UpgradeDialog() {
  const [reason, setReason] = useState<UpgradeReason | null>(null);

  useEffect(() => {
    const on = (e: Event) => {
      const detail = (e as CustomEvent<UpgradeReason>).detail;
      setReason(detail);
      track("upgrade_shown", { reason: detail.reason });
    };
    window.addEventListener(UPGRADE_EVENT, on);
    return () => window.removeEventListener(UPGRADE_EVENT, on);
  }, []);

  useEffect(() => {
    if (!reason) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setReason(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reason]);

  if (!reason) return null;
  const { title, text } = COPY[reason.reason](reason.left);
  const paid = PLANS.filter((p) => p.price > 0);

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="upgrade-title" className="fixed inset-0 z-[100] flex items-center justify-center bg-[#14112A]/50 p-4" onClick={() => setReason(null)}>
      <div className="w-full max-w-[720px] rounded-[24px] bg-white p-7 shadow-[0_30px_60px_-35px_rgba(30,20,60,0.4)] sm:p-9" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[12.5px] font-semibold tracking-[0.08em] text-[#6C5CE7] uppercase">Upgrade</p>
            <h2 id="upgrade-title" className="mt-2 text-[28px] leading-tight font-medium tracking-[-0.045em] text-[#1A1A1A]">
              {title}
            </h2>
            <p className="mt-2 max-w-[48ch] text-[15px] leading-[1.6] text-[#5F5F5B]">{text}</p>
          </div>
          <button type="button" aria-label="Close" onClick={() => setReason(null)} className="rounded-lg p-1.5 text-[#8A8A86] hover:bg-[#F6F6F4]">
            <X className="size-5" />
          </button>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-2">
          {paid.map((p) => (
            <div key={p.id} className={`flex flex-col rounded-[18px] border p-5 ${p.highlight ? "border-[#6C5CE7]" : "border-[#ECEAE5]"}`}>
              <div className="flex items-center justify-between">
                <span className="text-[16px] font-semibold tracking-[-0.03em]">{p.name}</span>
                {p.highlight && <span className="rounded-full bg-[#F1EEFD] px-2 py-0.5 text-[11.5px] font-semibold text-[#4535B8]">Most popular</span>}
              </div>
              <p className="mt-3 flex items-baseline gap-1">
                <span className="text-[36px] leading-none font-medium tracking-[-0.045em]">${p.price}</span>
                <span className="text-[13.5px] text-[#8A8A86]">/ month</span>
              </p>
              <ul className="mt-4 flex flex-1 flex-col gap-2">
                {p.features.slice(0, 3).map((f) => (
                  <li key={f} className="flex items-start gap-2 text-[14px]">
                    <Check className="mt-0.5 size-4 flex-none text-[#6C5CE7]" strokeWidth={2.5} />
                    {f}
                  </li>
                ))}
              </ul>
              <a
                href={planLink(p) ?? undefined}
                target="_blank"
                rel="noreferrer"
                onClick={() => track("upgrade_click", { plan: p.id, reason: reason.reason })}
                className={`group mt-5 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[12px] text-[15px] font-semibold transition active:scale-[0.98] ${
                  p.highlight ? "bg-[#6C5CE7] text-white hover:bg-[#5B4BD6]" : "border-[1.5px] border-[#6C5CE7] text-[#4535B8] hover:bg-[#F1EEFD]"
                }`}
              >
                Get {p.name} <ArrowRight className="size-4 transition-transform group-hover:translate-x-[3px]" />
              </a>
            </div>
          ))}
        </div>

        {ENTERPRISE.href && (
        <a
          href={ENTERPRISE.href}
          target="_blank"
          rel="noreferrer"
          onClick={() => track("enterprise_contact", { from: "upgrade" })}
          className="mt-4 flex items-center gap-3 rounded-[14px] border border-[#ECEAE5] px-4 py-3 text-[14px] text-[#5F5F5B] hover:bg-[#F6F6F4]"
        >
          <Building2 className="size-4 flex-none text-[#4535B8]" />
          <span className="flex-1">For a school, academy or team? Talk to us about a custom plan.</span>
          <ArrowRight className="size-4" />
        </a>
        )}
        <p className="mt-4 text-center text-[12.5px] text-[#8A8A86]">Plans are set up for you on WhatsApp while online payments are on the way.</p>
      </div>
    </div>
  );
}
