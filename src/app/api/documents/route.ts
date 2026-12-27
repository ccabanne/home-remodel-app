import { NextResponse } from "next/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  documentCategoryEnum,
  documentChunks,
  documentRoomEnum,
  documents,
} from "@/db/schema";
import { requireApiSession } from "@/lib/auth";
import { ingestDocument } from "@/lib/rag";
import { deleteFileBlob, fetchBlobBuffer, isAllowedBlobUrl, MAX_BLOB_BYTES } from "@/lib/storage";

export const maxDuration = 300;

const DocumentMetaSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  category: z.enum(documentCategoryEnum.enumValues),
  room: z.enum(documentRoomEnum.enumValues),
  vendor: z.string().trim().max(120).optional().nullable(),
});

const DocumentPatchSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1, "Title is required").max(200).optional(),
  category: z.enum(documentCategoryEnum.enumValues).optional(),
  room: z.enum(documentRoomEnum.enumValues).optional(),
  vendor: z.string().trim().max(120).optional().nullable(),
});

const MAX_UPLOAD_BYTES = MAX_BLOB_BYTES; // 250 MB

export async function GET(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const { searchParams } = new URL(request.url);
    const room = searchParams.get("room");
    const category = searchParams.get("category");
    const q = searchParams.get("q")?.trim().toLowerCase() ?? "";

    const db = await getDb();
    const filters = [];
    if (
      room &&
      (documentRoomEnum.enumValues as readonly string[]).includes(room)
    ) {
      filters.push(eq(documents.room, room as (typeof documentRoomEnum.enumValues)[number]));
    }
    if (
      category &&
      (documentCategoryEnum.enumValues as readonly string[]).includes(category)
    ) {
      filters.push(
        eq(documents.category, category as (typeof documentCategoryEnum.enumValues)[number])
      );
    }

    const rows = await db
      .select({
        id: documents.id,
        title: documents.title,
        category: documents.category,
        room: documents.room,
        vendor: documents.vendor,
        blobUrl: documents.blobUrl,
        uploadedAt: documents.uploadedAt,
        chunkCount: sql<number>`count(${documentChunks.id})::int`,
      })
      .from(documents)
      .leftJoin(documentChunks, eq(documentChunks.documentId, documents.id))
      .where(filters.length > 0 ? and(...filters) : undefined)
      .groupBy(documents.id)
      .orderBy(desc(documents.uploadedAt));

    const filtered = q
      ? rows.filter(
          (row) =>
            row.title.toLowerCase().includes(q) ||
            (row.vendor ?? "").toLowerCase().includes(q)
        )
      : rows;

    return NextResponse.json({ documents: filtered });
  } catch (err) {
    console.error("GET /api/documents failed:", err);
    return NextResponse.json(
      { error: "Failed to load documents." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      const rawMeta = {
        title: String(formData.get("title") ?? "").trim(),
        category: String(formData.get("category") ?? "layout"),
        room: String(formData.get("room") ?? "general"),
        vendor: formData.get("vendor")
          ? String(formData.get("vendor")).trim()
          : null,
      };

      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "A PDF or text file is required." },
          { status: 400 }
        );
      }

      if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "File must be non-empty and under 250 MB." },
          { status: 400 }
        );
      }

      const fallbackTitle = file.name.replace(/\.[^.]+$/, "");
      const meta = DocumentMetaSchema.safeParse({
        ...rawMeta,
        title: rawMeta.title || fallbackTitle,
      });
      if (!meta.success) {
        return NextResponse.json(
          { error: "Invalid document metadata.", details: meta.error.flatten() },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await ingestDocument({
        title: meta.data.title,
        category: meta.data.category,
        room: meta.data.room,
        vendor: meta.data.vendor,
        filename: file.name,
        contentType: file.type || "application/pdf",
        buffer,
      });

      return NextResponse.json(result, { status: 201 });
    }

    // JSON payload for direct Vercel Blob uploads or pasted email threads
    const body = (await request.json()) as Record<string, unknown>;
    const meta = DocumentMetaSchema.safeParse({
      title: body.title,
      category: body.category ?? "email_export",
      room: body.room ?? "general",
      vendor: typeof body.vendor === "string" ? body.vendor : null,
    });

    if (!meta.success) {
      return NextResponse.json(
        { error: "Invalid document metadata.", details: meta.error.flatten() },
        { status: 400 }
      );
    }

    if (typeof body.blobUrl === "string" && body.blobUrl.trim()) {
      const blobUrl = body.blobUrl.trim();
      if (!isAllowedBlobUrl(blobUrl)) {
        return NextResponse.json(
          { error: "Invalid blob URL. Only Vercel Blob HTTPS URLs are allowed." },
          { status: 400 }
        );
      }
      const filename =
        typeof body.filename === "string" && body.filename.trim()
          ? body.filename.trim()
          : `${meta.data.title}.pdf`;
      const mimeType =
        typeof body.contentType === "string" && body.contentType.trim()
          ? body.contentType.trim()
          : "application/pdf";

      const buffer = await fetchBlobBuffer(blobUrl, MAX_UPLOAD_BYTES);
      try {
        const result = await ingestDocument({
          title: meta.data.title,
          category: meta.data.category,
          room: meta.data.room,
          vendor: meta.data.vendor,
          filename,
          contentType: mimeType,
          buffer,
          existingBlobUrl: blobUrl,
        });
        return NextResponse.json(result, { status: 201 });
      } catch (err) {
        await deleteFileBlob(blobUrl);
        throw err;
      }
    }

    const textContent = typeof body.text === "string" ? body.text.trim() : "";
    if (!textContent) {
      return NextResponse.json(
        { error: "Email or document text content is required." },
        { status: 400 }
      );
    }

    const safeSlug = meta.data.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60);

    const result = await ingestDocument({
      title: meta.data.title,
      category: meta.data.category,
      room: meta.data.room,
      vendor: meta.data.vendor,
      filename: `${safeSlug || "email-thread"}.txt`,
      contentType: "text/plain; charset=utf-8",
      buffer: Buffer.from(textContent, "utf8"),
      preExtractedText: textContent,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    console.error("POST /api/documents failed:", err);
    const message =
      err instanceof Error ? err.message : "Failed to ingest document.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const body = await request.json();
    const parsed = DocumentPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid document metadata update.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, ...fields } = parsed.data;
    const updateData: Record<string, unknown> = {};
    if (fields.title !== undefined) updateData.title = fields.title;
    if (fields.category !== undefined) updateData.category = fields.category;
    if (fields.room !== undefined) updateData.room = fields.room;
    if (fields.vendor !== undefined) {
      updateData.vendor = fields.vendor?.trim() || null;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: "No fields provided to update." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [updated] = await db
      .update(documents)
      .set(updateData)
      .where(eq(documents.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }

    return NextResponse.json({ document: updated });
  } catch (err) {
    console.error("PATCH /api/documents failed:", err);
    return NextResponse.json(
      { error: "Failed to update document metadata." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id || !z.string().uuid().safeParse(id).success) {
      return NextResponse.json(
        { error: "Valid document UUID id is required." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [deleted] = await db
      .delete(documents)
      .where(eq(documents.id, id))
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }

    await deleteFileBlob(deleted.blobUrl);
    return NextResponse.json({ deleted: deleted.id });
  } catch (err) {
    console.error("DELETE /api/documents failed:", err);
    return NextResponse.json(
      { error: "Failed to delete document." },
      { status: 500 }
    );
  }
}
