import { describe, expect, it } from "vitest";
import { addMonths, upgradeCharge } from "@/lib/billing/dates";
import { toCsv } from "@/lib/csv";
import { newId } from "@/lib/ids";
import { safePath } from "@/lib/paths";
import { hardLimit, nextReset, PLANS, usagePeriod } from "@/lib/plans";
import { looksLikeSpam } from "@/lib/spam";
import { isPublicAddress, parseWebhookUrl } from "@/lib/webhooks";

describe("billing dates", () => {
  it("keeps the end of the month", () => {
    expect(addMonths(new Date("2026-01-31T10:00:00Z"), 1).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(addMonths(new Date("2026-12-15T00:00:00Z"), 1).toISOString()).toBe("2027-01-15T00:00:00.000Z");
  });
  it("charges only the unused part of an upgrade", () => {
    const start = new Date("2026-04-01T00:00:00Z"), end = new Date("2026-05-01T00:00:00Z");
    expect(upgradeCharge(900, 2900, start, end, start)).toBe(2000);
    expect(upgradeCharge(900, 2900, start, end, new Date("2026-04-16T00:00:00Z"))).toBe(1000);
    expect(upgradeCharge(900, 2900, start, end, new Date("2026-06-01T00:00:00Z"))).toBe(0);
  });
  it("counts usage by UTC month", () => {
    expect(usagePeriod(new Date("2026-12-31T23:59:59Z"))).toBe("2026-12");
    expect(nextReset(new Date("2026-12-31T23:59:59Z")).toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(hardLimit(PLANS.free)).toBe(60);
  });
});

describe("safety rules", () => {
  it.each(["//evil.example", "https://evil.example", "/\\evil.example", "javascript:alert(1)", "", null, "/\t/evil.example"])("refuses %j as a path after sign-in", (value) => {
    expect(safePath(value)).toBe("/app");
  });
  it("keeps a normal path", () => expect(safePath("/invite/abc?x=1")).toBe("/invite/abc?x=1"));

  it.each(["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::ffff:10.0.0.1", "fd00::1", "fe80::1", "2002:7f00:1::", "64:ff9b::7f00:1"])("blocks private address %s", (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
  it.each(["8.8.8.8", "2606:4700::1111"])("allows public address %s", (address) => expect(isPublicAddress(address)).toBe(true));

  it.each(["http://example.com", "https://127.0.0.1/x", "https://[::1]/", "https://localhost", "https://db.internal", "https://user:pw@example.com", "https://example.com:8443", "https://2130706433/", "nonsense"])("refuses webhook %s", (url) => {
    expect(parseWebhookUrl(url)).toBeNull();
  });
  it("accepts a normal webhook", () => expect(parseWebhookUrl("https://example.com/hook")).toBe("https://example.com/hook"));

  it("stops spreadsheet formulas in exports", () => {
    const csv = toCsv([{ id: "1", createdAt: new Date(0), status: "new", data: { name: "=HYPERLINK(1)", note: 'He said "hi", ok' } }]);
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain('"He said ""hi"", ok"');
  });
  it("makes unique ids", () => expect(new Set(Array.from({ length: 500 }, () => newId("x", 12))).size).toBe(500));
});

describe("spam rules", () => {
  it("catches the hidden field and link lists", () => {
    expect(looksLikeSpam({ message: "hi" }, "filled")).toBe(true);
    expect(looksLikeSpam({ message: "http://a http://b http://c http://d" }, undefined)).toBe(true);
    expect(looksLikeSpam({ message: "Cheap SEO services at www.x.example" }, "")).toBe(true);
  });
  it("lets normal messages through", () => {
    expect(looksLikeSpam({ message: "Do you ship to Sylhet? See https://example.com/mug" }, undefined)).toBe(false);
    expect(looksLikeSpam({ message: "I am visiting the casino hotel next week" }, undefined)).toBe(false);
  });
});
