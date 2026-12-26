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
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#181A1F]">
          Milestone &amp; Relocation Timeline
        </h1>
        <p className="mt-1 text-sm text-[#535862]">
          Track demolition, rough-in, cabinetry, and inspections across the
          kitchen and master bath, visually overlaid on your temporary relocation
          window.
        </p>
      </div>
      <TimelineView initialMilestones={rows} />
    </div>
  );
}
