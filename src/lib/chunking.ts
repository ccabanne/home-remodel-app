export const DEFAULT_CHUNK_SIZE = 800;
export const DEFAULT_CHUNK_OVERLAP = 150;
export const MIN_SELECTABLE_TEXT_CHARS = 120;

export function normalizeDocumentText(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function needsMultimodalFallback(
  extractedText: string,
  pageCount: number = 1
): boolean {
  const normalized = normalizeDocumentText(extractedText);
  if (normalized.length < MIN_SELECTABLE_TEXT_CHARS) {
    return true;
  }
  // Multi-page architectural/design PDFs often have sparse title blocks per page
  // while key dimensions and notes live inside vector drawings or raster renders.
  if (pageCount >= 2 && normalized.length / pageCount < 80) {
    return true;
  }
  return false;
}

/**
 * Splits normalized text into overlapping chunks (~800 chars, ~150 overlap)
 * preferring paragraph, sentence, or whitespace boundaries while guaranteeing
 * strictly forward progress.
 */
export function chunkText(
  rawText: string,
  chunkSize: number = DEFAULT_CHUNK_SIZE,
  overlap: number = DEFAULT_CHUNK_OVERLAP
): string[] {
  const text = normalizeDocumentText(rawText);
  if (!text) return [];
  if (chunkSize <= 0) {
    throw new Error("chunkSize must be positive");
  }
  const safeOverlap = Math.max(0, Math.min(overlap, chunkSize - 1));

  if (text.length <= chunkSize) {
    return [text];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);

    if (end < text.length) {
      const window = text.slice(start, end);
      const minBreak = Math.floor(chunkSize * 0.55);

      const paragraphBreak = window.lastIndexOf("\n\n");
      const sentenceBreak = Math.max(
        window.lastIndexOf(". "),
        window.lastIndexOf(".\n"),
        window.lastIndexOf("; ")
      );
      const spaceBreak = window.lastIndexOf(" ");

      if (paragraphBreak >= minBreak) {
        end = start + paragraphBreak;
      } else if (sentenceBreak >= minBreak) {
        end = start + sentenceBreak + 1;
      } else if (spaceBreak >= minBreak) {
        end = start + spaceBreak;
      }
    }

    const slice = text.slice(start, end).trim();
    if (slice) {
      chunks.push(slice);
    }

    if (end >= text.length) {
      break;
    }

    const nextStart = end - safeOverlap;
    start = nextStart > start ? nextStart : end;
  }

  return chunks;
}
