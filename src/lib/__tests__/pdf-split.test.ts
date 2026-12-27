import { describe, expect, it } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { splitPdfIntoBatches } from "@/lib/pdf-split";

async function makeMultiPagePdf(pageCount: number, linesPerPage = 6): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);

  for (let p = 0; p < pageCount; p++) {
    const page = doc.addPage([612, 792]);
    for (let l = 0; l < linesPerPage; l++) {
      page.drawText(
        `Sheet ${p + 1} line ${l + 1}: Kitchen cabinet clearance 36 in x 24 in x 72 in.`,
        { x: 40, y: 740 - l * 18, size: 12, font }
      );
    }
  }

  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

describe("pdf-lib page-batch splitter", () => {
  it("returns a single batch unchanged when under targetBytes", async () => {
    const pdf = await makeMultiPagePdf(2);
    const batches = await splitPdfIntoBatches(pdf, {
      targetBytes: pdf.length + 1024,
      hardMaxBytes: pdf.length + 4096,
    });
    expect(batches).toHaveLength(1);
    expect(batches[0].buffer).toBe(pdf);
  });

  it("splits a multi-page PDF into contiguous batches covering every page", async () => {
    const pdf = await makeMultiPagePdf(6, 12);
    const half = Math.ceil(pdf.length / 2);
    const batches = await splitPdfIntoBatches(pdf, {
      targetBytes: half,
      hardMaxBytes: Math.ceil(pdf.length * 0.75),
    });

    expect(batches.length).toBeGreaterThanOrEqual(2);
    expect(batches[0].startPage).toBe(1);
    expect(batches[batches.length - 1].endPage).toBe(6);

    let expectedNext = 1;
    for (const batch of batches) {
      expect(batch.totalPages).toBe(6);
      expect(batch.startPage).toBe(expectedNext);
      expect(batch.endPage).toBeGreaterThanOrEqual(batch.startPage);
      expect(batch.buffer.length).toBeLessThanOrEqual(Math.ceil(pdf.length * 0.75));
      expectedNext = batch.endPage + 1;

      const parsed = await PDFDocument.load(batch.buffer);
      expect(parsed.getPageCount()).toBe(batch.endPage - batch.startPage + 1);
    }
  });

  it("throws an actionable error for an oversized single-page PDF", async () => {
    const pdf = await makeMultiPagePdf(1, 10);
    await expect(
      splitPdfIntoBatches(pdf, { targetBytes: 100, hardMaxBytes: 200 })
    ).rejects.toThrow(/Preview|50 MB/i);
  });
});
