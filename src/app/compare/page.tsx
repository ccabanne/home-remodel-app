import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { comparisonItems, documents } from "@/db/schema";
import { ComparisonTable } from "@/components/ComparisonTable";

export const dynamic = "force-dynamic";

export default async function ComparePage() {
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
    .orderBy(
      asc(comparisonItems.room),
      asc(comparisonItems.category),
      asc(comparisonItems.name)
    );

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-5">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-accent">
          Specifications &amp; Sourcing
        </p>
        <h1 className="mt-1 font-serif text-3xl font-medium tracking-[-0.02em] text-ink">
          Appliance &amp; Material Comparison
        </h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Compare exact dimensions (W × D × H), cutout clearances, CFM, pricing,
          and status side-by-side. Auto-fill specs from any PDF and run one-click
          compatibility checks against uploaded layouts.
        </p>
      </div>
      <ComparisonTable initialItems={rows} />
    </div>
  );
}
