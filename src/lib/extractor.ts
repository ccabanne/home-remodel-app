import { z } from "zod";
import { GoogleGenAI } from "@google/genai";
import {
  CHAT_MODEL,
  extractPdfTextWithFallback,
  extractRawPdfText,
  isLocalAiMockEnabled,
  withGeminiPdfPart,
} from "@/lib/rag";
import { GEMINI_HARD_PDF_BYTES } from "@/lib/pdf-split";

export const ExtractedSpecSchema = z.object({
  name: z.string().nullable().default(null),
  brand_model: z.string().nullable().default(null),
  category: z.string().nullable().default(null),
  price_usd: z.number().nonnegative().nullable().default(null),
  width_in: z.number().positive().nullable().default(null),
  depth_in: z.number().positive().nullable().default(null),
  height_in: z.number().positive().nullable().default(null),
  cutout_notes: z.string().nullable().default(null),
});

export type ExtractedSpec = z.infer<typeof ExtractedSpecSchema>;

/**
 * Parses a numeric value from numbers or strings containing units like `36"`, `24.5 in`, or `$2,199.00`.
 */
export function parseLooseNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[$,]/g, "").trim();
    const match = /-?\d+(?:\.\d+)?/.exec(cleaned);
    if (!match) return null;
    const num = Number(match[0]);
    return Number.isFinite(num) ? num : null;
  }
  return null;
}

/**
 * Parses Gemini structured JSON output (tolerating markdown code fences and unit-suffixed strings).
 */
export function parseExtractedSpec(raw: unknown): ExtractedSpec {
  let obj: Record<string, unknown>;

  if (typeof raw === "string") {
    let text = raw.trim();
    const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
    if (fenceMatch) {
      text = fenceMatch[1].trim();
    }
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Expected JSON object from spec extractor.");
    }
    obj = parsed as Record<string, unknown>;
  } else if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  } else {
    throw new Error("Expected JSON string or object from spec extractor.");
  }

  const normalizeStr = (val: unknown): string | null => {
    if (typeof val !== "string") return null;
    const trimmed = val.trim();
    return trimmed ? trimmed : null;
  };

  const widthRaw = parseLooseNumber(obj.width_in ?? obj.widthIn ?? obj.width);
  const depthRaw = parseLooseNumber(obj.depth_in ?? obj.depthIn ?? obj.depth);
  const heightRaw = parseLooseNumber(obj.height_in ?? obj.heightIn ?? obj.height);
  const priceRaw = parseLooseNumber(obj.price_usd ?? obj.priceUsd ?? obj.price);

  return ExtractedSpecSchema.parse({
    name: normalizeStr(obj.name),
    brand_model: normalizeStr(obj.brand_model ?? obj.brandModel ?? obj.model),
    category: normalizeStr(obj.category),
    price_usd: priceRaw !== null && priceRaw >= 0 ? priceRaw : null,
    width_in: widthRaw !== null && widthRaw > 0 ? widthRaw : null,
    depth_in: depthRaw !== null && depthRaw > 0 ? depthRaw : null,
    height_in: heightRaw !== null && heightRaw > 0 ? heightRaw : null,
    cutout_notes: normalizeStr(
      obj.cutout_notes ?? obj.cutoutNotes ?? obj.clearance_notes
    ),
  });
}

function mockExtractSpecFromText(text: string, filename: string): ExtractedSpec {
  const cleanName = filename.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim();

  const brandMatch = /(?:Brand\s*\/?\s*Model|Model)\s*[:\-]\s*([^\n]+)/i.exec(text);
  const categoryMatch = /Category\s*[:\-]\s*([^\n]+)/i.exec(text);
  const nameMatch = /(?:Product\s*Name|Item|Title)\s*[:\-]\s*([^\n]+)/i.exec(text);
  const widthMatch = /Width\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:in|inches|")?/i.exec(text);
  const depthMatch = /Depth\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:in|inches|")?/i.exec(text);
  const heightMatch = /Height\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*(?:in|inches|")?/i.exec(text);
  const priceMatch = /(?:Price|MSRP)\s*[:\-]?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(text);

  const notesParts: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (/(cfm|clearance|cutout|duct|vent|voltage|amp|electrical|plumbing|gas|water|rough-?in)/i.test(t)) {
      notesParts.push(t);
    }
  }

  return parseExtractedSpec({
    name: nameMatch?.[1]?.trim() || cleanName || null,
    brand_model: brandMatch?.[1]?.trim() || null,
    category: categoryMatch?.[1]?.trim() || null,
    price_usd: priceMatch?.[1] ?? null,
    width_in: widthMatch?.[1] ?? null,
    depth_in: depthMatch?.[1] ?? null,
    height_in: heightMatch?.[1] ?? null,
    cutout_notes: notesParts.slice(0, 6).join(" | ") || null,
  });
}

export async function extractSpecFromPdf(
  buffer: Buffer,
  filename: string
): Promise<ExtractedSpec> {
  if (isLocalAiMockEnabled()) {
    const text = await extractRawPdfText(buffer);
    return mockExtractSpecFromText(text, filename);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const ai = new GoogleGenAI({ apiKey });
  const schemaPrompt = [
    `Extract appliance or renovation material specifications from "${filename}".`,
    "Return a single JSON object with these exact keys:",
    "- name (string or null): short product name",
    "- brand_model (string or null): brand and exact model number",
    "- category (string or null): e.g. Range Hood, Refrigerator, Range, Dishwasher, Vanity, Tile, Faucet",
    "- price_usd (number or null): MSRP or quoted USD price if present",
    "- width_in (number or null): overall width in inches",
    "- depth_in (number or null): overall depth in inches",
    "- height_in (number or null): overall height in inches",
    "- cutout_notes (string or null): concise summary of cutout dimensions, clearances, duct/CFM, electrical/plumbing requirements",
    "Use null for any value not explicitly stated in the PDF. Output ONLY valid JSON.",
  ].join("\n");

  const response =
    buffer.length <= GEMINI_HARD_PDF_BYTES
      ? await withGeminiPdfPart(ai, buffer, filename, (pdfPart) =>
          ai.models.generateContent({
            model: CHAT_MODEL,
            contents: [{ role: "user", parts: [pdfPart, { text: schemaPrompt }] }],
            config: { responseMimeType: "application/json" },
          })
        )
      : await (async () => {
          const { text: extractedText } = await extractPdfTextWithFallback(
            buffer,
            filename
          );
          return ai.models.generateContent({
            model: CHAT_MODEL,
            contents: `${schemaPrompt}\n\nExtracted PDF contents:\n${extractedText}`,
            config: { responseMimeType: "application/json" },
          });
        })();

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned an empty response during spec extraction.");
  }

  return parseExtractedSpec(text);
}
