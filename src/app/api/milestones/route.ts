import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { milestoneRoomEnum, milestones, milestoneStatusEnum } from "@/db/schema";
import { requireApiSession } from "@/lib/auth";

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format");

const MilestoneCreateSchema = z
  .object({
    title: z.string().trim().min(1, "Title is required").max(160),
    room: z.enum(milestoneRoomEnum.enumValues),
    startDate: isoDateSchema,
    endDate: isoDateSchema.optional().nullable().or(z.literal("")),
    status: z.enum(milestoneStatusEnum.enumValues).default("planned"),
    owner: z.string().trim().max(100).optional().nullable(),
    notes: z.string().trim().max(2000).optional().nullable(),
  })
  .refine(
    (data) => !data.endDate || data.endDate >= data.startDate,
    { message: "End date cannot be earlier than start date", path: ["endDate"] }
  );

const MilestonePatchSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1).max(160).optional(),
  room: z.enum(milestoneRoomEnum.enumValues).optional(),
  startDate: isoDateSchema.optional(),
  endDate: isoDateSchema.optional().nullable().or(z.literal("")),
  status: z.enum(milestoneStatusEnum.enumValues).optional(),
  owner: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export async function GET(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const { searchParams } = new URL(request.url);
    const room = searchParams.get("room");
    const status = searchParams.get("status");

    const filters = [];
    if (
      room &&
      (milestoneRoomEnum.enumValues as readonly string[]).includes(room)
    ) {
      filters.push(
        eq(milestones.room, room as (typeof milestoneRoomEnum.enumValues)[number])
      );
    }
    if (
      status &&
      (milestoneStatusEnum.enumValues as readonly string[]).includes(status)
    ) {
      filters.push(
        eq(
          milestones.status,
          status as (typeof milestoneStatusEnum.enumValues)[number]
        )
      );
    }

    const db = await getDb();
    const rows = await db
      .select()
      .from(milestones)
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(asc(milestones.startDate), asc(milestones.title));

    return NextResponse.json({ milestones: rows });
  } catch (err) {
    console.error("GET /api/milestones failed:", err);
    return NextResponse.json(
      { error: "Failed to load milestones." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const body = await request.json();
    const parsed = MilestoneCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid milestone data.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [created] = await db
      .insert(milestones)
      .values({
        title: parsed.data.title,
        room: parsed.data.room,
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate || null,
        status: parsed.data.status,
        owner: parsed.data.owner || null,
        notes: parsed.data.notes || null,
      })
      .returning();

    return NextResponse.json({ milestone: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/milestones failed:", err);
    return NextResponse.json(
      { error: "Failed to create milestone." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  try {
    const body = await request.json();
    const parsed = MilestonePatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid milestone update.", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { id, ...fields } = parsed.data;
    const db = await getDb();

    if (fields.startDate && fields.endDate && fields.endDate < fields.startDate) {
      return NextResponse.json(
        { error: "End date cannot be earlier than start date." },
        { status: 400 }
      );
    }

    const updateData: Record<string, unknown> = {};
    if (fields.title !== undefined) updateData.title = fields.title;
    if (fields.room !== undefined) updateData.room = fields.room;
    if (fields.startDate !== undefined) updateData.startDate = fields.startDate;
    if (fields.endDate !== undefined) updateData.endDate = fields.endDate || null;
    if (fields.status !== undefined) updateData.status = fields.status;
    if (fields.owner !== undefined) updateData.owner = fields.owner || null;
    if (fields.notes !== undefined) updateData.notes = fields.notes || null;

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json(
        { error: "No fields provided to update." },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(milestones)
      .set(updateData)
      .where(eq(milestones.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Milestone not found." }, { status: 404 });
    }

    return NextResponse.json({ milestone: updated });
  } catch (err) {
    console.error("PATCH /api/milestones failed:", err);
    return NextResponse.json(
      { error: "Failed to update milestone." },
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
        { error: "Valid milestone UUID id is required." },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [deleted] = await db
      .delete(milestones)
      .where(eq(milestones.id, id))
      .returning();

    if (!deleted) {
      return NextResponse.json({ error: "Milestone not found." }, { status: 404 });
    }

    return NextResponse.json({ deleted: deleted.id });
  } catch (err) {
    console.error("DELETE /api/milestones failed:", err);
    return NextResponse.json(
      { error: "Failed to delete milestone." },
      { status: 500 }
    );
  }
}
