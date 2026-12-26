import type { MilestoneRoom, MilestoneStatus } from "@/db/schema";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export interface TimelineMilestoneLike {
  id: string;
  title: string;
  room: MilestoneRoom;
  startDate: string;
  endDate: string | null;
  status: MilestoneStatus;
  owner: string | null;
  notes: string | null;
}

export interface DaySpan {
  startDay: number;
  endDay: number;
}

export type RelocationRelation = "inside" | "overlaps" | "outside" | "none";

export function parseIsoDateToDayNumber(isoDate: string): number {
  const clean = isoDate.slice(0, 10);
  const match = ISO_DATE_RE.exec(clean);
  if (!match) {
    throw new Error(`Invalid ISO date string: "${isoDate}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  return Math.floor(utcMs / MS_PER_DAY);
}

export function dayNumberToIsoDate(dayNumber: number): string {
  const d = new Date(dayNumber * MS_PER_DAY);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatShortDate(isoDate: string): string {
  const clean = isoDate.slice(0, 10);
  const match = ISO_DATE_RE.exec(clean);
  if (!match) return isoDate;
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  return `${MONTH_SHORT[monthIdx] ?? match[2]} ${day}`;
}

export function formatDateRange(
  startDate: string,
  endDate: string | null | undefined
): string {
  const startLabel = formatShortDate(startDate);
  if (!endDate || endDate.slice(0, 10) === startDate.slice(0, 10)) {
    return startLabel;
  }
  return `${startLabel} – ${formatShortDate(endDate)}`;
}

export function milestoneToDaySpan(m: {
  startDate: string;
  endDate: string | null;
}): DaySpan {
  const startDay = parseIsoDateToDayNumber(m.startDate);
  const endDay = m.endDate
    ? Math.max(startDay, parseIsoDateToDayNumber(m.endDate))
    : startDay;
  return { startDay, endDay };
}

export function getRelocationWindows(
  items: Pick<TimelineMilestoneLike, "room" | "startDate" | "endDate">[]
): DaySpan[] {
  return items
    .filter((item) => item.room === "relocation")
    .map(milestoneToDaySpan);
}

export function classifyRelocationOverlap(
  milestone: Pick<TimelineMilestoneLike, "room" | "startDate" | "endDate">,
  relocationWindows: DaySpan[]
): RelocationRelation {
  if (milestone.room === "relocation") {
    return "inside";
  }
  if (relocationWindows.length === 0) {
    return "none";
  }

  const span = milestoneToDaySpan(milestone);

  // Check full containment inside any single relocation window first.
  for (const w of relocationWindows) {
    if (span.startDay >= w.startDay && span.endDay <= w.endDay) {
      return "inside";
    }
  }

  // Check partial overlap with any relocation window.
  for (const w of relocationWindows) {
    if (span.startDay <= w.endDay && span.endDay >= w.startDay) {
      return "overlaps";
    }
  }

  return "outside";
}

export interface TimelineRange {
  minDay: number;
  maxDay: number;
  totalDays: number;
}

export function computeTimelineRange(
  items: Pick<TimelineMilestoneLike, "startDate" | "endDate">[],
  paddingDays = 3
): TimelineRange {
  if (items.length === 0) {
    const today = parseIsoDateToDayNumber(todayIsoDate());
    return {
      minDay: today - 7,
      maxDay: today + 35,
      totalDays: 42,
    };
  }

  let minDay = Infinity;
  let maxDay = -Infinity;
  for (const item of items) {
    const span = milestoneToDaySpan(item);
    if (span.startDay < minDay) minDay = span.startDay;
    if (span.endDay > maxDay) maxDay = span.endDay;
  }

  const paddedMin = minDay - paddingDays;
  const paddedMax = maxDay + paddingDays;
  const totalDays = Math.max(14, paddedMax - paddedMin + 1);

  return {
    minDay: paddedMin,
    maxDay: paddedMin + totalDays - 1,
    totalDays,
  };
}

export function getNextMilestoneStatus(current: MilestoneStatus): MilestoneStatus {
  if (current === "planned") return "in_progress";
  if (current === "in_progress") return "completed";
  if (current === "blocked") return "in_progress";
  return "planned";
}

export function durationDays(
  startDate: string,
  endDate: string | null
): number {
  const span = milestoneToDaySpan({ startDate, endDate });
  return span.endDay - span.startDay + 1;
}
