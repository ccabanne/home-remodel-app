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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-accent">
            Project Dossier
          </p>
          <h1 className="mt-1 font-serif text-3xl font-medium tracking-[-0.02em] text-ink">
            Renovation Overview
          </h1>
          <p className="mt-1.5 text-sm text-ink-secondary">
            Concurrent kitchen &amp; master bathroom remodel — single source of
            truth for specs, quotes, and schedule.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/documents"
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-card px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
          >
            <FileText className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Upload PDF</span>
          </Link>
          <Link
            href="/compare"
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-card px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
          >
            <Scale className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Compare Items</span>
          </Link>
          <Link
            href="/timeline"
            className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
          >
            <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
            <span>View Timeline</span>
          </Link>
        </div>
      </div>

      {/* Relocation banner */}
      {relocationRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-terracotta-border bg-terracotta-soft px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm text-terracotta-ink">
            <CalendarRange
              className="h-4 w-4 shrink-0 text-terracotta"
              aria-hidden="true"
            />
            <span>
              <strong>Temporary Relocation Window:</strong>{" "}
              <span className="font-mono text-[13px] tabular-nums">
                {relocationRows
                  .map((r) => formatDateRange(r.startDate, r.endDate))
                  .join(" • ")}
              </span>
            </span>
          </div>
          <Link
            href="/timeline"
            className="inline-flex items-center gap-1 text-xs font-semibold text-terracotta-ink hover:underline"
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
          className="rounded-lg border border-hairline bg-card p-5 shadow-[var(--shadow-card)] transition-colors hover:border-accent-border"
        >
          <p className="text-[11px] font-medium uppercase tracking-[0.09em] text-ink-muted">
            Vault Documents
          </p>
          <p className="mt-1.5 font-serif text-3xl font-medium tracking-tight text-ink tabular-nums">
            {summary.docCount}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Contracts, layouts, specs &amp; emails indexed
          </p>
        </Link>
        <Link
          href="/compare"
          className="rounded-lg border border-hairline bg-card p-5 shadow-[var(--shadow-card)] transition-colors hover:border-accent-border"
        >
          <p className="text-[11px] font-medium uppercase tracking-[0.09em] text-ink-muted">
            Open Decisions
          </p>
          <p className="mt-1.5 font-serif text-3xl font-medium tracking-tight text-ink tabular-nums">
            {summary.itemCount}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Items considering or shortlisted
          </p>
        </Link>
        <Link
          href="/timeline"
          className="rounded-lg border border-hairline bg-card p-5 shadow-[var(--shadow-card)] transition-colors hover:border-accent-border"
        >
          <p className="text-[11px] font-medium uppercase tracking-[0.09em] text-ink-muted">
            Active Milestones
          </p>
          <p className="mt-1.5 font-serif text-3xl font-medium tracking-tight text-ink tabular-nums">
            {summary.milestoneCount}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Planned, in progress, or blocked
          </p>
        </Link>
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-6">
          <section className="rounded-lg border border-hairline bg-card p-5 shadow-[var(--shadow-card)]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-lg font-medium tracking-[-0.01em] text-ink">
                Next Milestones
              </h2>
              <Link
                href="/timeline"
                className="text-xs font-medium text-accent-ink hover:text-accent hover:underline"
              >
                Full timeline →
              </Link>
            </div>
            {upcomingMilestones.length === 0 ? (
              <p className="text-xs text-ink-muted">
                No upcoming milestones scheduled yet.
              </p>
            ) : (
              <ul className="divide-y divide-hairline">
                {upcomingMilestones.map((m) => {
                  const overlap = classifyRelocationOverlap(m, relocationWindows);
                  return (
                    <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          {m.title}
                        </p>
                        <p className="text-xs text-ink-muted">
                          <span className="font-mono text-[11px] tabular-nums">
                            {formatDateRange(m.startDate, m.endDate)}
                          </span>{" "}
                          • {m.room.replace("_", " ")}
                          {m.owner ? ` • ${m.owner}` : ""}
                        </p>
                      </div>
                      {overlap === "inside" || overlap === "overlaps" ? (
                        <span className="shrink-0 rounded-full bg-terracotta-soft px-2 py-0.5 text-[10px] font-medium text-terracotta-ink">
                          {overlap === "inside" ? "In Move Window" : "Overlaps Move"}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-subtle px-2 py-0.5 text-[10px] font-medium capitalize text-ink-secondary">
                          {m.status.replace("_", " ")}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="rounded-lg border border-hairline bg-card p-5 shadow-[var(--shadow-card)]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-lg font-medium tracking-[-0.01em] text-ink">
                Open Appliance &amp; Material Decisions
              </h2>
              <Link
                href="/compare"
                className="text-xs font-medium text-accent-ink hover:text-accent hover:underline"
              >
                Compare all →
              </Link>
            </div>
            {undecidedItems.length === 0 ? (
              <p className="text-xs text-ink-muted">
                No open comparisons yet. Add appliances or finishes in Compare.
              </p>
            ) : (
              <ul className="divide-y divide-hairline">
                {undecidedItems.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">
                        {item.name}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {item.room === "kitchen" ? "Kitchen" : "Master Bath"} •{" "}
                        {item.category} • {item.brandModel}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium capitalize text-accent-ink">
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

          <section className="rounded-lg border border-hairline bg-card p-5 shadow-[var(--shadow-card)]">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-serif text-lg font-medium tracking-[-0.01em] text-ink">
                Recent Vault Documents
              </h2>
              <Link
                href="/documents"
                className="text-xs font-medium text-accent-ink hover:text-accent hover:underline"
              >
                Open vault →
              </Link>
            </div>
            {recentDocs.length === 0 ? (
              <p className="text-xs text-ink-muted">
                Vault is empty. Upload contractor agreements, layout PDFs, or
                appliance specs to power RAG checks.
              </p>
            ) : (
              <ul className="divide-y divide-hairline">
                {recentDocs.map((doc) => (
                  <li key={doc.id} className="flex items-center justify-between gap-3 py-2">
                    <a
                      href={doc.blobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-sm font-medium text-accent-ink hover:text-accent hover:underline"
                    >
                      {doc.title}
                    </a>
                    <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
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
