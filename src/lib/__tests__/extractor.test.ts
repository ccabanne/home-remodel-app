import { describe, expect, it } from "vitest";
import { parseExtractedSpec, parseLooseNumber } from "@/lib/extractor";

describe("Structured spec JSON extractor", () => {
  it("parses loose numeric strings with quotes, units, and currency symbols", () => {
    expect(parseLooseNumber('36"')).toBe(36);
    expect(parseLooseNumber("24.5 in")).toBe(24.5);
    expect(parseLooseNumber("$2,199.50")).toBe(2199.5);
    expect(parseLooseNumber(null)).toBeNull();
    expect(parseLooseNumber("N/A")).toBeNull();
  });

  it("parses fenced JSON returned by Gemini into validated spec shape", () => {
    const raw = [
      "```json",
      JSON.stringify({
        name: "Tempest I Under-Cabinet Hood",
        brand_model: "Zephyr AK7036BS",
        category: "Range Hood",
        price_usd: "$1,499",
        width_in: '35.75"',
        depth_in: "22.5 in",
        height_in: 18,
        cutout_notes: "650 CFM, 6-in round vertical duct, 24-30 in above range",
      }),
      "```",
    ].join("\n");

    const parsed = parseExtractedSpec(raw);
    expect(parsed).toEqual({
      name: "Tempest I Under-Cabinet Hood",
      brand_model: "Zephyr AK7036BS",
      category: "Range Hood",
      price_usd: 1499,
      width_in: 35.75,
      depth_in: 22.5,
      height_in: 18,
      cutout_notes: "650 CFM, 6-in round vertical duct, 24-30 in above range",
    });
  });

  it("handles missing or nullable dimensions safely", () => {
    const parsed = parseExtractedSpec({
      name: "Zellige Porcelain Tile",
      brand_model: "Clé White 4x4",
      category: "Tile",
      width_in: null,
      depth_in: "",
      height_in: undefined,
    });
    expect(parsed.width_in).toBeNull();
    expect(parsed.depth_in).toBeNull();
    expect(parsed.height_in).toBeNull();
    expect(parsed.price_usd).toBeNull();
  });
});
