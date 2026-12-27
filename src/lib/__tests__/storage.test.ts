import { describe, expect, it } from "vitest";
import { isAllowedBlobUrl } from "@/lib/storage";

describe("isAllowedBlobUrl SSRF guard", () => {
  it("accepts valid HTTPS Vercel Blob URLs", () => {
    expect(
      isAllowedBlobUrl(
        "https://abc123.public.blob.vercel-storage.com/renovation/kitchen-plan.pdf"
      )
    ).toBe(true);
    expect(
      isAllowedBlobUrl(
        "https://store123.blob.vercel-storage.com/renovation/spec.pdf"
      )
    ).toBe(true);
  });

  it("rejects non-HTTPS URLs, lookalike domains, and internal addresses", () => {
    expect(
      isAllowedBlobUrl(
        "http://abc123.public.blob.vercel-storage.com/renovation/plan.pdf"
      )
    ).toBe(false);
    expect(isAllowedBlobUrl("http://169.254.169.254/latest/meta-data/")).toBe(
      false
    );
    expect(
      isAllowedBlobUrl("https://evil.com/.blob.vercel-storage.com/file.pdf")
    ).toBe(false);
    expect(
      isAllowedBlobUrl("https://fakeblob.vercel-storage.com.evil.com/file.pdf")
    ).toBe(false);
    expect(isAllowedBlobUrl("not-a-url")).toBe(false);
  });
});
