import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { documentChunks, documents } from "@/db/schema";
import { DocumentsWorkspace } from "@/components/DocumentsWorkspace";

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const db = await getDb();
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
    .groupBy(documents.id)
    .orderBy(desc(documents.uploadedAt));

  const serialized = rows.map((row) => ({
    ...row,
    uploadedAt:
      row.uploadedAt instanceof Date
        ? row.uploadedAt.toISOString()
        : String(row.uploadedAt),
  }));

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#181A1F]">
          Document &amp; Email Vault
        </h1>
        <p className="mt-1 text-sm text-[#535862]">
          Upload PDFs or paste contractor email threads. Files are stored in
          Vercel Blob, chunked into ~800-character segments, and embedded into{" "}
          <code>pgvector</code> for natural-language constraint checks.
        </p>
      </div>
      <DocumentsWorkspace initialDocuments={serialized} />
    </div>
  );
}
