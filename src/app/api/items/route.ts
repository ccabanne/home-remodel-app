import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  comparisonItems,
  comparisonRoomEnum,
  comparisonStatusEnum,
  documents,
} from "@/db/schema";
import { requireApiSession } from "@/lib/auth";

const optionalNumericString = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === null || val === undefined || val === "") return null;
    const n = typeof val === "number" ? val : Number(val);
    return Number.isFinite(n) ? n.toFixed(2) : null;
  });

const ItemCreateSchema = z.object({
  room: z.enum(comparisonRoomEnum.enumValues),
  category: z.string().trim().min(1, "Category is required").max(80),
  name: z.string().trim().min(1, "Name is required").max(160),
  brandModel: z.string().trim().min(1, "Brand / model is required").max(160),
  priceUsd: optionalNumericString,
  widthIn: optionalNumericString,
  depthIn: optionalNumericString,
  heightIn: optionalNumericString,
  cutoutNotes: z.string().trim().max(2000).default(""),
  productUrl: z
    .string()
    .trim()
    .url("Must be a valid URL")
    .optional()
    .nullable()
    .or(z.literal("")),
  specDocumentId: z.string().uuid().optional().nullable().or(z.literal("")),
  status: z.enum(comparisonStatusEnum.enumValues).default("considering"),
  notes: z.string().trim().max(2000).optional().nullable(),
});

const ItemPatchSchema = ItemCreateSchema.partial().extend({
  id: z.string().uuid(),
});

export async function GET(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const { searchParams } = new URL(request.url);
    const room = searchParams.get("room");
    const category = searchParams.get("category")?.trim();
    const status = searchParams.get("status");

    const filters = [];
    if (
      room &&
      (comparisonRoomEnum.enumValues as readonly string[]).includes(room)
    ) {
      filters.push(
        eq(comparisonItems.room, room as (typeof comparisonRoomEnum.enumValues)[number])
      );
    }
    if (category) {
      filters.push(eq(comparisonItems.category, category));
    }
    if (
      status &&
      (comparisonStatusEnum.enumValues as readonly string[]).includes(status)
    ) {
      filters.push(
        eq(
          comparisonItems.status,
          status as (typeof comparisonStatusEnum.enumValues)[number]
        )
      );
    }

    const db = await getDb();
    const rows = await db
      .select({
        id: comparisonItems.id,
        room: comparisonItems.room,
        category: comparisonItems.category,
        name: comparisonItems.name,
        brandModel: comparisonItems.brandModel,
        priceUsd: comparisonItems.priceUsd,
        widthIn: comparisonItems.widthIn,
        depthIn: comparisonItems.depthIn,
        heightIn: comparisonItems.heightIn,
        cutoutNotes: comparisonItems.cutoutNotes,
        productUrl: comparisonItems.productUrl,
        specDocumentId: comparisonItems.specDocumentId,
        status: comparisonItems.status,
        notes: comparisonItems.notes,
        specDocumentTitle: documents.title,
        specDocumentUrl: documents.blobUrl,
      })
      .from(comparisonItems)
      .leftJoin(documents, eq(comparisonItems.specDocumentId, documents.id))
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(
        asc(comparisonItems.room),
        asc(comparisonItems.category),
        asc(comparisonItems.name)
      );

    return NextResponse.json({ items: rows });
  } catch (err) {
    console.error("GET /api/items failed:", err);
    return NextResponse.json(
      { error: "Failed to load comparison items." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const body = await request.json();
    const parsed = ItemCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid item data.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [created] = await db
      .insert(comparisonItems)
      .values({
        room: parsed.data.room,
        category: parsed.data.category,
        name: parsed.data.name,
        brandModel: parsed.data.brandModel,
        priceUsd: parsed.data.priceUsd,
        widthIn: parsed.data.widthIn,
        depthIn: parsed.data.depthIn,
        heightIn: parsed.data.heightIn,
        cutoutNotes: parsed.data.cutoutNotes,
        productUrl: parsed.data.productUrl || null,
        specDocumentId: parsed.data.specDocumentId || null,
        status: parsed.data.status,
        notes: parsed.data.notes || null,
      })
      .returning();

    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/items failed:", err);
    return NextResponse.json(
      { error: "Failed to create comparison item." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const body = await request.json();
    const parsed = ItemPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid item update.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, ...fields } = parsed.data;
    const updateData: Record<string, unknown> = {};
    if (fields.room !== undefined) updateData.room = fields.room;
    if (fields.category !== undefined) updateData.category = fields.category;
    if (fields.name !== undefined) updateData.name = fields.name;
    if (fields.brandModel !== undefined) updateData.brandModel = fields.brandModel;
    if (fields.priceUsd !== undefined) updateData.priceUsd = fields.priceUsd;
    if (fields.widthIn !== undefined) updateData.widthIn = fields.widthIn;
    if (fields.depthIn !== undefined) updateData.depthIn = fields.depthIn;
    if (fields.heightIn !== undefined) updateData.heightIn = fields.heightIn;
    if (fields.cutoutNotes !== undefined) updateData.cutoutNotes = fields.cutoutNotes;
    if (fields.productUrl !== undefined) updateData.productUrl = fields.productUrl || null;
    if (fields.specDocumentId !== undefined)
      updateData.specDocumentId = fields.specDocumentId || null;
    if (fields.status !== undefined) updateData.status = fields.status;
    if (fields.notes !== undefined) updateData.notes = fields.notes || null;

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: "No fields provided to update." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [updated] = await db
      .update(comparisonItems)
      .set(updateData)
      .where(eq(comparisonItems.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Item not found." }, { status: 404 });
    }

    return NextResponse.json({ item: updated });
  } catch (err) {
    console.error("PATCH /api/items failed:", err);
    return NextResponse.json(
      { error: "Failed to update comparison item." },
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
        { error: "Valid item UUID id is required." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [deleted] = await db
      .delete(comparisonItems)
      .where(eq(comparisonItems.id, id))
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: "Item not found." }, { status: 404 });
    }

    return NextResponse.json({ deleted: deleted.id });
  } catch (err) {
    console.error("DELETE /api/items failed:", err);
    return NextResponse.json(
      { error: "Failed to delete comparison item." },
      { status: 500 }
    );
  }
}
