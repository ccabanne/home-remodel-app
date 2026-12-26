import { describe, expect, it } from "vitest";
import {
  classifyRelocationOverlap,
  computeTimelineRange,
  dayNumberToIsoDate,
  durationDays,
  formatDateRange,
  getNextMilestoneStatus,
  getRelocationWindows,
  parseIsoDateToDayNumber,
} from "@/lib/timeline";

describe("Timeline date math and relocation overlap classification", () => {
  it("round-trips YYYY-MM-DD dates without timezone drift", () => {
    const day = parseIsoDateToDayNumber("2027-03-14"); // US DST transition day
    expect(dayNumberToIsoDate(day)).toBe("2027-03-14");
    expect(dayNumberToIsoDate(day + 1)).toBe("2027-03-15");
    expect(durationDays("2027-03-14", "2027-03-20")).toBe(7);
  });

  it("classifies milestones as inside, overlaps, outside, or none", () => {
    const relocation = [
      { room: "relocation" as const, startDate: "2027-02-01", endDate: "2027-02-28" },
    ];
    const windows = getRelocationWindows(relocation);

    expect(
      classifyRelocationOverlap(
        { room: "kitchen", startDate: "2027-02-03", endDate: "2027-02-10" },
        windows
      )
    ).toBe("inside");

    expect(
      classifyRelocationOverlap(
        { room: "master_bath", startDate: "2027-01-28", endDate: "2027-02-05" },
        windows
      )
    ).toBe("overlaps");

    expect(
      classifyRelocationOverlap(
        { room: "kitchen", startDate: "2027-03-05", endDate: "2027-03-10" },
        windows
      )
    ).toBe("outside");

    expect(
      classifyRelocationOverlap(
        { room: "kitchen", startDate: "2027-02-03", endDate: null },
        []
      )
    ).toBe("none");
  });

  it("computes padded timeline range and formats date labels", () => {
    const range = computeTimelineRange(
      [
        { startDate: "2027-02-01", endDate: "2027-02-10" },
        { startDate: "2027-02-15", endDate: "2027-02-25" },
      ],
      3
    );
    expect(dayNumberToIsoDate(range.minDay)).toBe("2027-01-29");
    expect(range.totalDays).toBeGreaterThanOrEqual(31);
    expect(formatDateRange("2027-02-01", "2027-02-28")).toBe("Feb 1 – Feb 28");
    expect(formatDateRange("2027-02-01", null)).toBe("Feb 1");
  });

  it("cycles milestone status correctly", () => {
    expect(getNextMilestoneStatus("planned")).toBe("in_progress");
    expect(getNextMilestoneStatus("in_progress")).toBe("completed");
    expect(getNextMilestoneStatus("blocked")).toBe("in_progress");
    expect(getNextMilestoneStatus("completed")).toBe("planned");
  });
});
