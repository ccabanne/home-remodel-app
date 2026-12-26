import {
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

export const documentCategoryEnum = pgEnum("document_category", [
  "contract",
  "layout",
  "appliance_spec",
  "material_spec",
  "email_export",
  "permit",
]);

export const documentRoomEnum = pgEnum("document_room", [
  "kitchen",
  "master_bath",
  "general",
]);

export const comparisonRoomEnum = pgEnum("comparison_room", [
  "kitchen",
  "master_bath",
]);

export const comparisonStatusEnum = pgEnum("comparison_status", [
  "considering",
  "shortlisted",
  "selected",
  "ordered",
  "rejected",
]);

export const milestoneRoomEnum = pgEnum("milestone_room", [
  "kitchen",
  "master_bath",
  "relocation",
  "general",
]);

export const milestoneStatusEnum = pgEnum("milestone_status", [
  "planned",
  "in_progress",
  "blocked",
  "completed",
]);

export const documents = pgTable("documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  category: documentCategoryEnum("category").notNull(),
  room: documentRoomEnum("room").notNull(),
  vendor: text("vendor"),
  blobUrl: text("blob_url").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const documentChunks = pgTable(
  "document_chunks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: 768 }).notNull(),
  },
  (table) => [
    index("document_chunks_document_id_idx").on(table.documentId),
    index("document_chunks_embedding_hnsw_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops")
    ),
  ]
);

export const comparisonItems = pgTable(
  "comparison_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    room: comparisonRoomEnum("room").notNull(),
    category: text("category").notNull(),
    name: text("name").notNull(),
    brandModel: text("brand_model").notNull(),
    priceUsd: numeric("price_usd", { precision: 12, scale: 2 }),
    widthIn: numeric("width_in", { precision: 8, scale: 2 }),
    depthIn: numeric("depth_in", { precision: 8, scale: 2 }),
    heightIn: numeric("height_in", { precision: 8, scale: 2 }),
    cutoutNotes: text("cutout_notes").notNull().default(""),
    productUrl: text("product_url"),
    specDocumentId: uuid("spec_document_id").references(() => documents.id, {
      onDelete: "set null",
    }),
    status: comparisonStatusEnum("status").notNull().default("considering"),
    notes: text("notes"),
  },
  (table) => [
    index("comparison_items_room_idx").on(table.room),
    index("comparison_items_status_idx").on(table.status),
  ]
);

export const milestones = pgTable(
  "milestones",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: text("title").notNull(),
    room: milestoneRoomEnum("room").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    status: milestoneStatusEnum("status").notNull().default("planned"),
    owner: text("owner"),
    notes: text("notes"),
  },
  (table) => [
    index("milestones_start_date_idx").on(table.startDate),
    index("milestones_room_idx").on(table.room),
  ]
);

export type DocumentCategory = (typeof documentCategoryEnum.enumValues)[number];
export type DocumentRoom = (typeof documentRoomEnum.enumValues)[number];
export type ComparisonRoom = (typeof comparisonRoomEnum.enumValues)[number];
export type ComparisonStatus = (typeof comparisonStatusEnum.enumValues)[number];
export type MilestoneRoom = (typeof milestoneRoomEnum.enumValues)[number];
export type MilestoneStatus = (typeof milestoneStatusEnum.enumValues)[number];

export type DocumentRow = typeof documents.$inferSelect;
export type NewDocumentRow = typeof documents.$inferInsert;
export type DocumentChunkRow = typeof documentChunks.$inferSelect;
export type ComparisonItemRow = typeof comparisonItems.$inferSelect;
export type NewComparisonItemRow = typeof comparisonItems.$inferInsert;
export type MilestoneRow = typeof milestones.$inferSelect;
export type NewMilestoneRow = typeof milestones.$inferInsert;
