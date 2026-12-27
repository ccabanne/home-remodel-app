import { asc } from "drizzle-orm";
import { getDb } from "@/db";
import { milestones } from "@/db/schema";
import { TimelineView } from "@/components/TimelineView";

export const dynamic = "force-dynamic";

export default async function TimelinePage() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(milestones)
    .orderBy(asc(milestones.startDate), asc(milestones.title));

  return (
    <div className="space-y-6">
      <div className="border-b border-hairline pb-5">
        <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-accent">
          Schedule &amp; Move Window
        </p>
        <h1 className="mt-1 font-serif text-3xl font-medium tracking-[-0.02em] text-ink">
          Milestone &amp; Relocation Timeline
        </h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          Track demolition, rough-in, cabinetry, and inspections across the
          kitchen and master bath, visually overlaid on your temporary relocation
          window.
        </p>
      </div>
      <TimelineView initialMilestones={rows} />
    </div>
  );
}
