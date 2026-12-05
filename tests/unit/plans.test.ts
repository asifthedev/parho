import { describe, expect, it } from "vitest";
import { PLANS, planById, planCost, planMargin } from "@/lib/plans";

describe("plans", () => {
  it("has the free limits: 10 pages, 2 minutes of Talk, 100 MB", () => {
    const free = planById("free");
    expect(free.price).toBe(0);
    expect(free.pages).toBe(10);
    expect(free.voiceMinutes).toBe(2);
    expect(free.storageMb).toBe(100);
  });

  it("falls back to Free for unknown plans", () => {
    expect(planById("gold").id).toBe("free");
    expect(planById(null).id).toBe("free");
  });

  it("keeps every paid plan above 50% margin even at full use", () => {
    for (const p of PLANS.filter((p) => p.price > 0)) expect(planMargin(p)).toBeGreaterThan(0.5);
  });

  it("costs under 50 cents a month per free reader at full use", () => {
    expect(planCost(planById("free"))).toBeLessThan(0.5);
  });
});
