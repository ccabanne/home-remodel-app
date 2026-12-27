"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarRange,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
  AlertOctagon,
} from "lucide-react";
import {
  classifyRelocationOverlap,
  computeTimelineRange,
  dayNumberToIsoDate,
  durationDays,
  formatDateRange,
  formatShortDate,
  getNextMilestoneStatus,
  getRelocationWindows,
  milestoneToDaySpan,
  parseIsoDateToDayNumber,
  todayIsoDate,
  type TimelineMilestoneLike,
} from "@/lib/timeline";
import type { MilestoneRoom, MilestoneStatus } from "@/db/schema";

interface TimelineViewProps {
  initialMilestones: TimelineMilestoneLike[];
}

const ROOM_ORDER: Array<{ key: MilestoneRoom; label: string; barColor: string }> = [
  { key: "relocation", label: "Relocation Window", barColor: "bg-terracotta" },
  { key: "kitchen", label: "Kitchen", barColor: "bg-kitchen" },
  { key: "master_bath", label: "Master Bath", barColor: "bg-sage" },
  { key: "general", label: "General / Permits", barColor: "bg-ink-secondary" },
];

const STATUS_META: Record<
  MilestoneStatus,
  { label: string; className: string; icon: typeof Circle }
> = {
  planned: {
    label: "Planned",
    className: "bg-subtle text-ink-secondary",
    icon: Circle,
  },
  in_progress: {
    label: "In Progress",
    className: "bg-accent-soft text-accent-ink",
    icon: Clock,
  },
  blocked: {
    label: "Blocked",
    className: "bg-danger-soft text-danger",
    icon: AlertOctagon,
  },
  completed: {
    label: "Completed",
    className: "bg-sage-soft text-sage-ink",
    icon: CheckCircle2,
  },
};

const EMPTY_FORM = {
  id: "",
  title: "",
  room: "kitchen" as MilestoneRoom,
  startDate: todayIsoDate(),
  endDate: "",
  status: "planned" as MilestoneStatus,
  owner: "Contractor",
  notes: "",
};

export function TimelineView({ initialMilestones }: TimelineViewProps) {
  const [milestones, setMilestones] =
    useState<TimelineMilestoneLike[]>(initialMilestones);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener("pointerdown", onDown);
    dialog.addEventListener("pointerup", onUp);
    return () => {
      dialog.removeEventListener("pointerdown", onDown);
      dialog.removeEventListener("pointerup", onUp);
    };
  }, []);

  const relocationWindows = getRelocationWindows(milestones);
  const range = computeTimelineRange(milestones, 4);
  const todayDay = parseIsoDateToDayNumber(todayIsoDate());
  const todayPct =
    todayDay >= range.minDay && todayDay <= range.maxDay
      ? ((todayDay - range.minDay) / range.totalDays) * 100
      : null;

  const toPctLeft = (day: number) =>
    Math.max(0, Math.min(100, ((day - range.minDay) / range.totalDays) * 100));
  const toPctWidth = (startDay: number, endDay: number) => {
    const span = Math.max(1, endDay - startDay + 1);
    return Math.max(2.2, Math.min(100, (span / range.totalDays) * 100));
  };

  // Build ~6 evenly spaced ruler tick labels
  const tickCount = 6;
  const ticks = Array.from({ length: tickCount }, (_, idx) => {
    const day =
      range.minDay + Math.round((idx / (tickCount - 1)) * (range.totalDays - 1));
    return {
      day,
      label: formatShortDate(dayNumberToIsoDate(day)),
      leftPct: (idx / (tickCount - 1)) * 100,
    };
  });

  const refreshMilestones = async () => {
    const res = await fetch("/api/milestones");
    if (res.ok) {
      const data = await res.json();
      setMilestones(data.milestones ?? []);
    }
  };

  const openAdd = (presetRoom: MilestoneRoom = "kitchen") => {
    setForm({ ...EMPTY_FORM, room: presetRoom });
    setFormError(null);
    dialogRef.current?.showModal();
  };

  const openEdit = (m: TimelineMilestoneLike) => {
    setForm({
      id: m.id,
      title: m.title,
      room: m.room,
      startDate: m.startDate.slice(0, 10),
      endDate: m.endDate ? m.endDate.slice(0, 10) : "",
      status: m.status,
      owner: m.owner ?? "",
      notes: m.notes ?? "",
    });
    setFormError(null);
    dialogRef.current?.showModal();
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.endDate && form.endDate < form.startDate) {
      setFormError("End date cannot be earlier than start date.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch("/api/milestones", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          title: form.title.trim(),
          room: form.room,
          startDate: form.startDate,
          endDate: form.endDate || null,
          status: form.status,
          owner: form.owner.trim() || null,
          notes: form.notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save milestone.");
      }
      await refreshMilestones();
      dialogRef.current?.close();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to save milestone."
      );
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (id: string, status: MilestoneStatus) => {
    setMilestones((prev) =>
      prev.map((m) => (m.id === id ? { ...m, status } : m))
    );
    const res = await fetch("/api/milestones", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) {
      await refreshMilestones();
    }
  };

  const handleDelete = async (m: TimelineMilestoneLike) => {
    if (!window.confirm(`Delete milestone "${m.title}"?`)) return;
    const res = await fetch(
      `/api/milestones?id=${encodeURIComponent(m.id)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setMilestones((prev) => prev.filter((item) => item.id !== m.id));
    }
  };

  return (
    <div className="space-y-5">
      {/* Relocation Summary Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-terracotta-border bg-terracotta-soft px-4 py-3.5">
        <div className="flex items-start gap-2.5">
          <CalendarRange
            className="mt-0.5 h-5 w-5 shrink-0 text-terracotta"
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-semibold text-terracotta-ink">
              Temporary Relocation Window
            </p>
            {relocationWindows.length > 0 ? (
              <p className="text-xs text-terracotta-ink/90">
                <span className="font-mono tabular-nums">
                  {relocationWindows
                    .map((w) => {
                      const s = dayNumberToIsoDate(w.startDay);
                      const e = dayNumberToIsoDate(w.endDay);
                      return `${formatDateRange(s, e)} (${w.endDay - w.startDay + 1} days)`;
                    })
                    .join(" • ")}
                </span>
                {" — shaded vertically across every room track below."}
              </p>
            ) : (
              <p className="text-xs text-terracotta-ink/90">
                No relocation window set yet. Add a milestone with room{" "}
                <strong>Relocation</strong> to highlight it across the timeline.
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {relocationWindows.length === 0 && (
            <button
              type="button"
              onClick={() => openAdd("relocation")}
              className="rounded-button border border-terracotta-border bg-card px-3 py-1.5 text-xs font-medium text-terracotta-ink hover:bg-terracotta-soft"
            >
              Set Relocation Dates
            </button>
          )}
          <button
            type="button"
            onClick={() => openAdd("kitchen")}
            className="inline-flex items-center gap-1.5 rounded-button bg-accent px-3.5 py-2 text-xs font-medium text-on-solid transition-colors hover:bg-accent-hover"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Milestone</span>
          </button>
        </div>
      </div>

      {/* Horizontal Gantt-style Timeline */}
      <section
        aria-label="Renovation Gantt Timeline"
        className="overflow-x-auto rounded-card border border-hairline bg-card shadow-[var(--shadow-card)]"
      >
        <div className="min-w-[780px]">
          {/* Header ruler */}
          <div className="grid grid-cols-12 border-b border-hairline bg-subtle">
            <div className="col-span-4 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-secondary">
              Milestone &amp; Status
            </div>
            <div className="relative col-span-8 px-2 py-2.5">
              <div className="relative h-4">
                {ticks.map((t, i) => (
                  <span
                    key={t.day}
                    className={`absolute top-0 font-mono text-[11px] font-medium text-ink-muted tabular-nums ${
                      i === ticks.length - 1
                        ? "-translate-x-full"
                        : i === 0
                          ? ""
                          : "-translate-x-1/2"
                    }`}
                    style={{ left: `${t.leftPct}%` }}
                  >
                    {t.label}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Room Groups */}
          {milestones.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-ink-muted">
              No milestones scheduled yet. Click <strong>Add Milestone</strong>{" "}
              to map demolition, rough-in, cabinetry, and inspection dates.
            </div>
          ) : (
            ROOM_ORDER.map((group) => {
              const groupItems = milestones.filter((m) => m.room === group.key);
              if (groupItems.length === 0) return null;

              return (
                <div key={group.key} className="border-b border-hairline last:border-b-0">
                  <div className="grid grid-cols-12 bg-elevated">
                    <div className="col-span-4 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-secondary">
                      {group.label} ({groupItems.length})
                    </div>
                    <div className="relative col-span-8 h-7">
                      {relocationWindows.map((w, idx) => (
                        <div
                          key={idx}
                          className="relocation-band-pattern pointer-events-none absolute inset-y-0"
                          style={{
                            left: `${toPctLeft(w.startDay)}%`,
                            width: `${toPctWidth(w.startDay, w.endDay)}%`,
                          }}
                          aria-hidden="true"
                        />
                      ))}
                      {todayPct !== null && (
                        <div
                          className="pointer-events-none absolute inset-y-0 w-px bg-danger/75"
                          style={{ left: `${todayPct}%` }}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </div>

                  {groupItems.map((m) => {
                    const span = milestoneToDaySpan(m);
                    const overlap = classifyRelocationOverlap(
                      m,
                      relocationWindows
                    );
                    const meta = STATUS_META[m.status];
                    const StatusIcon = meta.icon;
                    const days = durationDays(m.startDate, m.endDate);

                    return (
                      <div
                        key={m.id}
                        className="grid grid-cols-12 items-stretch border-t border-hairline/70 hover:bg-elevated/70"
                      >
                        <div className="col-span-4 flex flex-col justify-center gap-1 px-4 py-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-sm font-medium text-ink leading-snug">
                              {m.title}
                            </span>
                            <div className="flex shrink-0 items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => openEdit(m)}
                                className="rounded-button p-1 text-ink-muted hover:bg-subtle hover:text-ink"
                                aria-label={`Edit ${m.title}`}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDelete(m)}
                                className="rounded-button p-1 text-ink-muted hover:bg-danger-soft hover:text-danger"
                                aria-label={`Delete ${m.title}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="font-mono text-ink-muted tabular-nums">
                              {formatDateRange(m.startDate, m.endDate)} ({days}d)
                            </span>
                            {m.owner && (
                              <span className="text-ink-muted">• {m.owner}</span>
                            )}
                            {m.room !== "relocation" && overlap !== "none" && (
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  overlap === "inside"
                                    ? "bg-terracotta-soft text-terracotta-ink"
                                    : overlap === "overlaps"
                                      ? "bg-danger-soft text-danger"
                                      : "bg-subtle text-ink-secondary"
                                }`}
                              >
                                {overlap === "inside"
                                  ? "Inside Relocation"
                                  : overlap === "overlaps"
                                    ? "Overlaps Move"
                                    : "Outside Move"}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void updateStatus(
                                  m.id,
                                  getNextMilestoneStatus(m.status)
                                )
                              }
                              title="Click to cycle status (Planned → In Progress → Completed)"
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity hover:opacity-85 ${meta.className}`}
                            >
                              <StatusIcon className="h-3 w-3" aria-hidden="true" />
                              <span>{meta.label}</span>
                            </button>
                            <select
                              aria-label={`Status dropdown for ${m.title}`}
                              value={m.status}
                              onChange={(e) =>
                                void updateStatus(
                                  m.id,
                                  e.target.value as MilestoneStatus
                                )
                              }
                              className="rounded-control border border-input bg-card px-1.5 py-0.5 text-[10px] text-ink-secondary focus:border-accent focus:outline-none"
                            >
                              <option value="planned">Planned</option>
                              <option value="in_progress">In Progress</option>
                              <option value="blocked">Blocked</option>
                              <option value="completed">Completed</option>
                            </select>
                          </div>
                        </div>

                        <div className="relative col-span-8 flex items-center px-2 py-3">
                          {/* Vertical relocation highlight bands */}
                          {relocationWindows.map((w, idx) => (
                            <div
                              key={idx}
                              data-relocation-band="true"
                              className="relocation-band-pattern pointer-events-none absolute inset-y-0"
                              style={{
                                left: `${toPctLeft(w.startDay)}%`,
                                width: `${toPctWidth(w.startDay, w.endDay)}%`,
                              }}
                              aria-hidden="true"
                            />
                          ))}
                          {todayPct !== null && (
                            <div
                              className="pointer-events-none absolute inset-y-0 w-px bg-danger/75"
                              style={{ left: `${todayPct}%` }}
                              aria-hidden="true"
                            />
                          )}

                          {/* Milestone bar */}
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            style={{
                              left: `${toPctLeft(span.startDay)}%`,
                              width: `${toPctWidth(span.startDay, span.endDay)}%`,
                            }}
                            title={`${m.title}: ${formatDateRange(m.startDate, m.endDate)}`}
                            className={`absolute z-10 h-7 overflow-hidden rounded-bar px-2 text-left text-[11px] font-medium text-on-solid shadow-2xs transition-opacity hover:opacity-90 ${
                              m.status === "blocked"
                                ? "bg-danger"
                                : group.barColor
                            } ${m.status === "completed" ? "opacity-75" : ""}`}
                          >
                            <span className="block truncate leading-7">
                              {m.title}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Add / Edit Milestone Dialog */}
      <dialog
        ref={dialogRef}
        aria-labelledby="milestone-dialog-title"
        className="w-[min(94vw,520px)]"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h1
            id="milestone-dialog-title"
            className="font-display text-lg text-ink"
          >
            {form.id ? "Edit Milestone" : "Add Timeline Milestone"}
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-button p-1 text-ink-muted hover:bg-subtle hover:text-ink"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5">
          <div>
            <label
              htmlFor="ms-title"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Milestone Title
            </label>
            <input
              id="ms-title"
              type="text"
              required
              autoFocus
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. Kitchen Demolition & Haul-Away"
              className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="ms-room"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Track / Room
              </label>
              <select
                id="ms-room"
                value={form.room}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    room: e.target.value as MilestoneRoom,
                  }))
                }
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="kitchen">Kitchen</option>
                <option value="master_bath">Master Bath</option>
                <option value="relocation">Relocation Window</option>
                <option value="general">General / Permits</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="ms-status"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Status
              </label>
              <select
                id="ms-status"
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    status: e.target.value as MilestoneStatus,
                  }))
                }
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="planned">Planned</option>
                <option value="in_progress">In Progress</option>
                <option value="blocked">Blocked</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="ms-start"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Start Date
              </label>
              <input
                id="ms-start"
                type="date"
                required
                value={form.startDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, startDate: e.target.value }))
                }
                className="w-full rounded-control border border-input bg-card px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
            <div>
              <label
                htmlFor="ms-end"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                End Date (optional)
              </label>
              <input
                id="ms-end"
                type="date"
                value={form.endDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, endDate: e.target.value }))
                }
                className="w-full rounded-control border border-input bg-card px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="ms-owner"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Owner (optional)
            </label>
            <input
              id="ms-owner"
              type="text"
              value={form.owner}
              onChange={(e) => setForm((p) => ({ ...p, owner: e.target.value }))}
              placeholder="Century Bay Builders, Divino Arc, Homeowner…"
              className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <div>
            <label
              htmlFor="ms-notes"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Notes (optional)
            </label>
            <textarea
              id="ms-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Inspection requirements, water shutoff window, Airbnb check-out…"
              className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-danger">
              {formError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-button border border-hairline bg-card px-4 py-2 text-sm font-medium text-ink-secondary hover:bg-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-button bg-accent px-4 py-2 text-sm font-medium text-on-solid hover:bg-accent-hover disabled:opacity-60"
            >
              {saving && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>{form.id ? "Save Changes" : "Save Milestone"}</span>
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
