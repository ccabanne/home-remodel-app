import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { extractSpecFromPdf } from "@/lib/extractor";
import { ingestDocument } from "@/lib/rag";
import {
  deleteFileBlob,
  fetchBlobBuffer,
  isAllowedBlobUrl,
  MAX_BLOB_BYTES,
} from "@/lib/storage";
import type { DocumentRoom } from "@/db/schema";

export const maxDuration = 300;

export async function POST(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const reqContentType = request.headers.get("content-type") ?? "";

    let buffer: Buffer;
    let filename: string;
    let mimeType = "application/pdf";
    let saveToVault = false;
    let room: DocumentRoom = "kitchen";
    let vendor: string | null = null;
    let existingBlobUrl: string | undefined;

    if (reqContentType.includes("application/json")) {
      const body = (await request.json()) as Record<string, unknown>;
      const blobUrl =
        typeof body.blobUrl === "string" ? body.blobUrl.trim() : "";
      if (!blobUrl || !isAllowedBlobUrl(blobUrl)) {
        return NextResponse.json(
          { error: "A valid Vercel Blob PDF URL is required." },
          { status: 400 }
        );
      }
      filename =
        typeof body.filename === "string" && body.filename.trim()
          ? body.filename.trim()
          : "spec-sheet.pdf";
      mimeType =
        typeof body.contentType === "string" && body.contentType.trim()
          ? body.contentType.trim()
          : "application/pdf";
      saveToVault = body.saveToVault === true || body.saveToVault === "true";
      room = body.room === "master_bath" ? "master_bath" : "kitchen";
      vendor =
        typeof body.vendor === "string" && body.vendor.trim()
          ? body.vendor.trim()
          : null;
      existingBlobUrl = blobUrl;
      buffer = await fetchBlobBuffer(blobUrl, MAX_BLOB_BYTES);
    } else {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "A product spec PDF file is required." },
          { status: 400 }
        );
      }
      if (file.size === 0 || file.size > MAX_BLOB_BYTES) {
        return NextResponse.json(
          { error: "PDF file must be non-empty and under 250 MB." },
          { status: 400 }
        );
      }
      filename = file.name;
      mimeType = file.type || "application/pdf";
      saveToVault = String(formData.get("saveToVault") ?? "false") === "true";
      const roomParam = String(formData.get("room") ?? "kitchen");
      room = roomParam === "master_bath" ? "master_bath" : "kitchen";
      vendor = formData.get("vendor")
        ? String(formData.get("vendor")).trim()
        : null;
      buffer = Buffer.from(await file.arrayBuffer());
    }

    const extracted = await extractSpecFromPdf(buffer, filename);

    let specDocumentId: string | null = null;
    let specDocumentUrl: string | null = null;

    if (saveToVault) {
      const title =
        extracted.name ||
        extracted.brand_model ||
        filename.replace(/\.pdf$/i, "");
      const ingested = await ingestDocument({
        title: `${title} Spec Sheet`,
        category: "appliance_spec",
        room,
        vendor: vendor || extracted.brand_model?.split(" ")[0] || null,
        filename,
        contentType: mimeType,
        buffer,
        existingBlobUrl,
      });
      specDocumentId = ingested.document.id;
      specDocumentUrl = ingested.document.blobUrl;
    } else if (existingBlobUrl) {
      // Temporary upload used only for form auto-fill; clean up so Blob doesn't leak.
      await deleteFileBlob(existingBlobUrl);
    }

    return NextResponse.json({
      extracted,
      specDocumentId,
      specDocumentUrl,
    });
  } catch (err) {
    console.error("POST /api/items/extract failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to extract specs from PDF.",
      },
      { status: 500 }
    );
  }
}
