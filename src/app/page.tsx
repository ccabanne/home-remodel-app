import Link from "next/link";
import { asc, desc, eq, ne, sql } from "drizzle-orm";
import {
  ArrowRight,
  CalendarRange,
  FileText,
  Scale,
} from "lucide-react";
import { getDb } from "@/db";
import {
  comparisonItems,
  documentChunks,
  documents,
  milestones,
} from "@/db/schema";
import {
  classifyRelocationOverlap,
  formatDateRange,
  getRelocationWindows,
} from "@/lib/timeline";
import { RagChatPanel } from "@/components/RagChatPanel";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const db = await getDb();

  const [allMilestones, openItems, recentDocs, counts] = await Promise.all([
    db
      .select()
      .from(milestones)
      .orderBy(asc(milestones.startDate), asc(milestones.title)),
    db
      .select()
      .from(comparisonItems)
      .where(ne(comparisonItems.status, "rejected"))
      .orderBy(asc(comparisonItems.room), asc(comparisonItems.category)),
    db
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
      .orderBy(desc(documents.uploadedAt))
      .limit(5),
    db
      .select({
        docCount: sql<number>`(select count(*)::int from documents)`,
        itemCount: sql<number>`(select count(*)::int from comparison_items where status in ('considering','shortlisted'))`,
        milestoneCount: sql<number>`(select count(*)::int from milestones where status != 'completed')`,
      })
      .from(sql`(select 1) as _t`),
  ]);

  const relocationRows = allMilestones.filter((m) => m.room === "relocation");
  const relocationWindows = getRelocationWindows(allMilestones);
  const upcomingMilestones = allMilestones
    .filter((m) => m.room !== "relocation" && m.status !== "completed")
    .slice(0, 5);
  const undecidedItems = openItems
    .filter((i) => i.status === "considering" || i.status === "shortlisted")
    .slice(0, 5);

  const summary = counts[0] ?? {
    docCount: 0,
    itemCount: 0,
    milestoneCount: 0,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#181A1F]">
            Renovation Overview
          </h1>
          <p className="mt-1 text-sm text-[#535862]">
            Concurrent kitchen &amp; master bathroom remodel — single source of
            truth for specs, quotes, and schedule.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/documents"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DD] bg-white px-3 py-1.5 text-xs font-medium text-[#181A1F] hover:bg-[#F3F1EC]"
          >
            <FileText className="h-3.5 w-3.5 text-[#1E4E79]" aria-hidden="true" />
            <span>Upload PDF</span>
          </Link>
          <Link
            href="/compare"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E3DD] bg-white px-3 py-1.5 text-xs font-medium text-[#181A1F] hover:bg-[#F3F1EC]"
          >
            <Scale className="h-3.5 w-3.5 text-[#1E4E79]" aria-hidden="true" />
            <span>Compare Items</span>
          </Link>
          <Link
            href="/timeline"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E4E79] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#173D60]"
          >
            <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View Timeline</span>
          </Link>
        </div>
      </div>

      {/* Relocation banner */}
      {relocationRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F5CBA7] bg-[#FDF2E9] px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm text-[#8A4414]">
            <CalendarRange className="h-4 w-4 shrink-0 text-[#C26D2D]" aria-hidden="true" />
            <span>
              <strong>Temporary Relocation Window:</strong>{" "}
              <span className="tabular-nums">
                {relocationRows
                  .map((r) => formatDateRange(r.startDate, r.endDate))
                  .join(" • ")}
              </span>
            </span>
          </div>
          <Link
            href="/timeline"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A4414] hover:underline"
          >
            <span>See overlaid milestones</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Link
          href="/documents"
          className="rounded-xl border border-[#E5E3DD] bg-white p-4 shadow-xs transition-colors hover:border-[#1E4E79]/40"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-[#6F7580]">
            Vault Documents
          </p>
          <p className="mt-1 text-2xl font-semibold text-[#181A1F] tabular-nums">
            {summary.docCount}
          </p>
          <p className="mt-0.5 text-xs text-[#535862]">
            Contracts, layouts, specs &amp; emails indexed
          </p>
        </Link>
        <Link
          href="/compare"
          className="rounded-xl border border-[#E5E3DD] bg-white p-4 shadow-xs transition-colors hover:border-[#1E4E79]/40"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-[#6F7580]">
            Open Decisions
          </p>
          <p className="mt-1 text-2xl font-semibold text-[#181A1F] tabular-nums">
            {summary.itemCount}
          </p>
          <p className="mt-0.5 text-xs text-[#535862]">
            Items considering or shortlisted
          </p>
        </Link>
        <Link
          href="/timeline"
          className="rounded-xl border border-[#E5E3DD] bg-white p-4 shadow-xs transition-colors hover:border-[#1E4E79]/40"
        >
          <p className="text-xs font-medium uppercase tracking-wide text-[#6F7580]">
            Active Milestones
          </p>
          <p className="mt-1 text-2xl font-semibold text-[#181A1F] tabular-nums">
            {summary.milestoneCount}
          </p>
          <p className="mt-0.5 text-xs text-[#535862]">
            Planned, in progress, or blocked
          </p>
        </Link>
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-6">
          <section className="rounded-xl border border-[#E5E3DD] bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#181A1F]">
                Next Milestones
              </h2>
              <Link
                href="/timeline"
                className="text-xs font-medium text-[#1E4E79] hover:underline"
              >
                Full timeline →
              </Link>
            </div>
            {upcomingMilestones.length === 0 ? (
              <p className="text-xs text-[#6F7580]">
                No upcoming milestones scheduled yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#E5E3DD]">
                {upcomingMilestones.map((m) => {
                  const overlap = classifyRelocationOverlap(m, relocationWindows);
                  return (
                    <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#181A1F]">
                          {m.title}
                        </p>
                        <p className="text-xs text-[#6F7580] tabular-nums">
                          {formatDateRange(m.startDate, m.endDate)} •{" "}
                          {m.room.replace("_", " ")}
                          {m.owner ? ` • ${m.owner}` : ""}
                        </p>
                      </div>
                      {overlap === "inside" || overlap === "overlaps" ? (
                        <span className="shrink-0 rounded-full bg-[#FDF2E9] px-2 py-0.5 text-[10px] font-medium text-[#8A4414]">
                          {overlap === "inside" ? "In Move Window" : "Overlaps Move"}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-[#F3F1EC] px-2 py-0.5 text-[10px] font-medium capitalize text-[#535862]">
                          {m.status.replace("_", " ")}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-[#E5E3DD] bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#181A1F]">
                Open Appliance &amp; Material Decisions
              </h2>
              <Link
                href="/compare"
                className="text-xs font-medium text-[#1E4E79] hover:underline"
              >
                Compare all →
              </Link>
            </div>
            {undecidedItems.length === 0 ? (
              <p className="text-xs text-[#6F7580]">
                No open comparisons yet. Add appliances or finishes in Compare.
              </p>
            ) : (
              <ul className="divide-y divide-[#E5E3DD]">
                {undecidedItems.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#181A1F]">
                        {item.name}
                      </p>
                      <p className="text-xs text-[#6F7580]">
                        {item.room === "kitchen" ? "Kitchen" : "Master Bath"} •{" "}
                        {item.category} • {item.brandModel}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#EAF1F7] px-2 py-0.5 text-[10px] font-medium capitalize text-[#1E4E79]">
                      {item.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="space-y-6 lg:col-span-6">
          <RagChatPanel compact heading="Quick RAG Ask" />

          <section className="rounded-xl border border-[#E5E3DD] bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#181A1F]">
                Recent Vault Documents
              </h2>
              <Link
                href="/documents"
                className="text-xs font-medium text-[#1E4E79] hover:underline"
              >
                Open vault →
              </Link>
            </div>
            {recentDocs.length === 0 ? (
              <p className="text-xs text-[#6F7580]">
                Vault is empty. Upload contractor agreements, layout PDFs, or
                appliance specs to power RAG checks.
              </p>
            ) : (
              <ul className="divide-y divide-[#E5E3DD]">
                {recentDocs.map((doc) => (
                  <li key={doc.id} className="flex items-center justify-between gap-3 py-2">
                    <a
                      href={doc.blobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-sm font-medium text-[#1E4E79] hover:underline"
                    >
                      {doc.title}
                    </a>
                    <span className="shrink-0 text-[11px] text-[#6F7580] tabular-nums">
                      {doc.chunkCount} chunks
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
