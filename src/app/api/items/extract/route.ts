import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { extractSpecFromPdf } from "@/lib/extractor";
import { ingestDocument } from "@/lib/rag";
import type { DocumentRoom } from "@/db/schema";

const MAX_SPEC_PDF_BYTES = 20 * 1024 * 1024;

export async function POST(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "A product spec PDF file is required." },
        { status: 400 }
      );
    }
    if (file.size === 0 || file.size > MAX_SPEC_PDF_BYTES) {
      return NextResponse.json(
        { error: "PDF file must be non-empty and under 20 MB." },
        { status: 400 }
      );
    }

    const saveToVault = String(formData.get("saveToVault") ?? "false") === "true";
    const roomParam = String(formData.get("room") ?? "kitchen");
    const room: DocumentRoom =
      roomParam === "master_bath" ? "master_bath" : "kitchen";
    const vendor = formData.get("vendor")
      ? String(formData.get("vendor")).trim()
      : null;

    const buffer = Buffer.from(await file.arrayBuffer());
    const extracted = await extractSpecFromPdf(buffer, file.name);

    let specDocumentId: string | null = null;
    let specDocumentUrl: string | null = null;

    if (saveToVault) {
      const title =
        extracted.name ||
        extracted.brand_model ||
        file.name.replace(/\.pdf$/i, "");
      const ingested = await ingestDocument({
        title: `${title} Spec Sheet`,
        category: "appliance_spec",
        room,
        vendor: vendor || extracted.brand_model?.split(" ")[0] || null,
        filename: file.name,
        contentType: file.type || "application/pdf",
        buffer,
      });
      specDocumentId = ingested.document.id;
      specDocumentUrl = ingested.document.blobUrl;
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
