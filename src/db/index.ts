import fs from "node:fs";
import path from "node:path";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type AppDatabase = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as typeof globalThis & {
  __renovationDbPromise?: Promise<AppDatabase>;
  __renovationPgClient?: ReturnType<typeof postgres>;
};

const BOOTSTRAP_SQL = `
CREATE EXTENSION IF NOT EXISTS vector;

DO $$ BEGIN
  CREATE TYPE "public"."document_category" AS ENUM('contract', 'layout', 'appliance_spec', 'material_spec', 'email_export', 'permit');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "public"."document_room" AS ENUM('kitchen', 'master_bath', 'general');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "public"."comparison_room" AS ENUM('kitchen', 'master_bath');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "public"."comparison_status" AS ENUM('considering', 'shortlisted', 'selected', 'ordered', 'rejected');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "public"."milestone_room" AS ENUM('kitchen', 'master_bath', 'relocation', 'general');
EXCEPTION WHEN duplicate_object THEN null; END $$;

DO $$ BEGIN
  CREATE TYPE "public"."milestone_status" AS ENUM('planned', 'in_progress', 'blocked', 'completed');
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "category" "document_category" NOT NULL,
  "room" "document_room" NOT NULL,
  "vendor" text,
  "blob_url" text NOT NULL,
  "uploaded_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "document_chunks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "document_id" uuid NOT NULL REFERENCES "documents"("id") ON DELETE cascade,
  "chunk_index" integer NOT NULL,
  "content" text NOT NULL,
  "embedding" vector(768) NOT NULL
);

CREATE INDEX IF NOT EXISTS "document_chunks_document_id_idx" ON "document_chunks" ("document_id");
CREATE INDEX IF NOT EXISTS "document_chunks_embedding_hnsw_idx" ON "document_chunks" USING hnsw ("embedding" vector_cosine_ops);

CREATE TABLE IF NOT EXISTS "comparison_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "room" "comparison_room" NOT NULL,
  "category" text NOT NULL,
  "name" text NOT NULL,
  "brand_model" text NOT NULL,
  "price_usd" numeric(12, 2),
  "width_in" numeric(8, 2),
  "depth_in" numeric(8, 2),
  "height_in" numeric(8, 2),
  "cutout_notes" text DEFAULT '' NOT NULL,
  "product_url" text,
  "spec_document_id" uuid REFERENCES "documents"("id") ON DELETE set null,
  "status" "comparison_status" DEFAULT 'considering' NOT NULL,
  "notes" text
);

CREATE INDEX IF NOT EXISTS "comparison_items_room_idx" ON "comparison_items" ("room");
CREATE INDEX IF NOT EXISTS "comparison_items_status_idx" ON "comparison_items" ("status");

CREATE TABLE IF NOT EXISTS "milestones" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "room" "milestone_room" NOT NULL,
  "start_date" date NOT NULL,
  "end_date" date,
  "status" "milestone_status" DEFAULT 'planned' NOT NULL,
  "owner" text,
  "notes" text
);

CREATE INDEX IF NOT EXISTS "milestones_start_date_idx" ON "milestones" ("start_date");
CREATE INDEX IF NOT EXISTS "milestones_room_idx" ON "milestones" ("room");
`;

async function createDatabase(): Promise<AppDatabase> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL environment variable is not set.");
  }

  if (process.env.NODE_ENV !== "production" && url.startsWith("pglite://")) {
    const rawDir = url.slice("pglite://".length) || "./.local-db";
    const resolvedDir = path.resolve(process.cwd(), rawDir);
    fs.mkdirSync(resolvedDir, { recursive: true });

    const [{ PGlite }, { vector }, { drizzle: drizzlePglite }] =
      await Promise.all([
        import("@electric-sql/pglite"),
        import("@electric-sql/pglite/vector"),
        import("drizzle-orm/pglite"),
      ]);

    const pglite = new PGlite(resolvedDir, {
      extensions: { vector },
    });
    await pglite.waitReady;
    await pglite.exec(BOOTSTRAP_SQL);

    return drizzlePglite(pglite, { schema }) as unknown as AppDatabase;
  }

  const client =
    globalForDb.__renovationPgClient ??
    postgres(url, {
      prepare: false,
      max: 10,
    });
  globalForDb.__renovationPgClient = client;

  return drizzlePostgres(client, { schema });
}

export async function getDb(): Promise<AppDatabase> {
  if (!globalForDb.__renovationDbPromise) {
    globalForDb.__renovationDbPromise = createDatabase().catch((err) => {
      globalForDb.__renovationDbPromise = undefined;
      throw err;
    });
  }
  return globalForDb.__renovationDbPromise;
}
