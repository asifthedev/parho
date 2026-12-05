import { afterEach, describe, expect, it, vi } from "vitest";
import { isAdminEmail } from "@/lib/admin";

describe("admin emails", () => {
  it("ignores unverified emails unless allowed", () => {
    expect(isAdminEmail("a@x.com", false, "a@x.com", false)).toBe(false);
    expect(isAdminEmail("a@x.com", false, "a@x.com", true)).toBe(true);
    expect(isAdminEmail("b@x.com", true, "a@x.com", true)).toBe(false);
  });
});

describe("contact links", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("builds a WhatsApp link from any phone format", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEVELOPER_CONTACT", "+92 300 123-4567");
    const { contactLink } = await import("@/lib/plan-flags");
    expect(contactLink("Hi there")).toBe("https://wa.me/923001234567?text=Hi%20there");
  });

  it("returns null without a contact number", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEVELOPER_CONTACT", "");
    const { contactLink } = await import("@/lib/plan-flags");
    expect(contactLink("Hi")).toBeNull();
  });
});

describe("billing switch", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("is on unless turned off", async () => {
    vi.stubEnv("NEXT_PUBLIC_PARHO_BILLING", "");
    expect((await import("@/lib/plan-flags")).BILLING_ENABLED).toBe(true);
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_PARHO_BILLING", "off");
    expect((await import("@/lib/plan-flags")).BILLING_ENABLED).toBe(false);
  });
});
