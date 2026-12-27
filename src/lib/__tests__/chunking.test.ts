import { describe, expect, it } from "vitest";
import {
  chunkText,
  MIN_SELECTABLE_TEXT_CHARS,
  needsMultimodalFallback,
} from "@/lib/chunking";

describe("PDF / email text chunking", () => {
  it("returns empty array for empty or whitespace text", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\t  ")).toEqual([]);
  });

  it("keeps short text in a single chunk", () => {
    const short = "Range opening is 36 inches wide with 600 CFM max duct.";
    expect(chunkText(short, 800, 150)).toEqual([short]);
  });

  it("splits long text into overlapping chunks around 800 chars with ~150 overlap", () => {
    const sentence =
      "Kitchen cabinet opening measures 36 inches wide by 24 inches deep with a 120V/15A circuit. ";
    const longText = sentence.repeat(30); // ~2670 chars

    const chunks = chunkText(longText, 800, 150);
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(800);
      expect(chunk.length).toBeGreaterThan(0);
    }

    // Verify overlap exists between adjacent chunks
    const tail = chunks[0].slice(-60);
    expect(chunks[1]).toContain(tail.trim());
  });

  it("flags drawing-heavy PDFs with minimal selectable text for multimodal fallback", () => {
    expect(needsMultimodalFallback("Page 1")).toBe(true);
    expect(needsMultimodalFallback("a".repeat(MIN_SELECTABLE_TEXT_CHARS - 1))).toBe(true);
    expect(needsMultimodalFallback("a".repeat(MIN_SELECTABLE_TEXT_CHARS))).toBe(false);
    // Multi-page PDF with sparse title blocks (< 80 chars/page) should trigger vision extraction
    expect(needsMultimodalFallback("a".repeat(200), 10)).toBe(true);
    expect(needsMultimodalFallback("a".repeat(1200), 10)).toBe(false);
  });
});
