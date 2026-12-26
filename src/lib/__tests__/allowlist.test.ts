import { describe, expect, it } from "vitest";
import { isEmailAllowed, parseAllowedEmails } from "@/lib/allowlist";

describe("ALLOWED_EMAILS allowlist gate", () => {
  it("fails closed when ALLOWED_EMAILS is empty or undefined", () => {
    expect(isEmailAllowed("alice@gmail.com", "")).toBe(false);
    expect(isEmailAllowed("alice@gmail.com", "   ")).toBe(false);
    expect(isEmailAllowed("alice@gmail.com", undefined)).toBe(false);
    expect(parseAllowedEmails("")).toEqual(new Set());
  });

  it("matches allowed emails case-insensitively with surrounding whitespace", () => {
    const raw = " Alice@Gmail.com , bob@example.com  ";
    expect(isEmailAllowed("alice@gmail.com", raw)).toBe(true);
    expect(isEmailAllowed("  BOB@EXAMPLE.COM ", raw)).toBe(true);
  });

  it("rejects unauthorized or empty emails", () => {
    const raw = "alice@gmail.com,bob@example.com";
    expect(isEmailAllowed("stranger@gmail.com", raw)).toBe(false);
    expect(isEmailAllowed("", raw)).toBe(false);
    expect(isEmailAllowed(null, raw)).toBe(false);
    expect(isEmailAllowed(undefined, raw)).toBe(false);
  });
});
