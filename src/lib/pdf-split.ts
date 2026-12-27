import { PDFDocument } from "pdf-lib";

export const GEMINI_TARGET_PDF_BYTES = 35 * 1024 * 1024; // 35 MB target per batch
export const GEMINI_HARD_PDF_BYTES = 48 * 1024 * 1024; // 48 MB ceiling (under Gemini's 50 MB limit)

export interface PdfPageBatch {
  buffer: Buffer;
  startPage: number; // 1-indexed inclusive
  endPage: number; // 1-indexed inclusive
  totalPages: number;
}

export interface SplitPdfOptions {
  targetBytes?: number;
  hardMaxBytes?: number;
}

/**
 * Lazily splits a large PDF into Gemini-safe page batches under `hardMaxBytes`.
 * Yields one batch buffer at a time to keep serverless memory usage bounded.
 */
export async function* iteratePdfBatches(
  buffer: Buffer,
  options: SplitPdfOptions = {}
): AsyncGenerator<PdfPageBatch> {
  const targetBytes = options.targetBytes ?? GEMINI_TARGET_PDF_BYTES;
  const hardMaxBytes = options.hardMaxBytes ?? GEMINI_HARD_PDF_BYTES;

  if (buffer.length <= targetBytes) {
    yield {
      buffer,
      startPage: 1,
      endPage: 1,
      totalPages: 1,
    };
    return;
  }

  const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();

  if (totalPages <= 1) {
    if (buffer.length > hardMaxBytes) {
      const mb = (buffer.length / (1024 * 1024)).toFixed(1);
      throw new Error(
        `This single-page PDF is ${mb} MB, which exceeds Gemini's 50 MB per-PDF limit. Export a reduced-size copy in Preview (File -> Export -> Quartz Filter: Reduce File Size) and re-upload.`
      );
    }
    yield {
      buffer,
      startPage: 1,
      endPage: Math.max(1, totalPages),
      totalPages: Math.max(1, totalPages),
    };
    return;
  }

  const avgBytesPerPage = buffer.length / totalPages;
  const initialPagesPerBatch = Math.max(
    1,
    Math.min(totalPages, Math.floor((targetBytes * 0.75) / avgBytesPerPage))
  );

  let cursor = 0;
  while (cursor < totalPages) {
    let batchLen = Math.min(initialPagesPerBatch, totalPages - cursor);
    let savedBytes: Uint8Array | null = null;

    while (batchLen >= 1) {
      const indices: number[] = [];
      for (let i = cursor; i < cursor + batchLen; i++) {
        indices.push(i);
      }

      const subDoc = await PDFDocument.create();
      const copied = await subDoc.copyPages(srcDoc, indices);
      for (const page of copied) {
        subDoc.addPage(page);
      }
      const bytes = await subDoc.save({ useObjectStreams: true });

      if (bytes.byteLength <= hardMaxBytes) {
        savedBytes = bytes;
        break;
      }

      if (batchLen === 1) {
        const mb = (bytes.byteLength / (1024 * 1024)).toFixed(1);
        throw new Error(
          `Page ${cursor + 1} alone is ${mb} MB, which exceeds Gemini's 50 MB per-PDF limit. Export a reduced-size copy in Preview (File -> Export -> Quartz Filter: Reduce File Size) and re-upload.`
        );
      }

      batchLen = Math.max(1, Math.floor(batchLen / 2));
    }

    if (!savedBytes) {
      throw new Error(`Failed to split PDF batch starting at page ${cursor + 1}.`);
    }

    yield {
      buffer: Buffer.from(savedBytes),
      startPage: cursor + 1,
      endPage: cursor + batchLen,
      totalPages,
    };

    cursor += batchLen;
  }
}

export async function splitPdfIntoBatches(
  buffer: Buffer,
  options: SplitPdfOptions = {}
): Promise<PdfPageBatch[]> {
  const batches: PdfPageBatch[] = [];
  for await (const batch of iteratePdfBatches(buffer, options)) {
    batches.push(batch);
  }
  return batches;
}
