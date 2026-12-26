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
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#181A1F]">
          Appliance &amp; Material Comparison
        </h1>
        <p className="mt-1 text-sm text-[#535862]">
          Compare exact dimensions (W × D × H), cutout clearances, CFM, pricing,
          and status side-by-side. Auto-fill specs from any PDF and run one-click
          compatibility checks against uploaded layouts.
        </p>
      </div>
      <ComparisonTable initialItems={rows} />
    </div>
  );
}
