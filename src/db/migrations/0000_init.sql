-- Initial schema for Home Renovation Command Center (PostgreSQL + pgvector)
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
