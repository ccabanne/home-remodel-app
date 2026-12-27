"use client";

import { useEffect, useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import {
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { RagChatPanel } from "@/components/RagChatPanel";

export interface ComparisonItemDTO {
  id: string;
  room: "kitchen" | "master_bath";
  category: string;
  name: string;
  brandModel: string;
  priceUsd: string | null;
  widthIn: string | null;
  depthIn: string | null;
  heightIn: string | null;
  cutoutNotes: string;
  productUrl: string | null;
  specDocumentId: string | null;
  status: "considering" | "shortlisted" | "selected" | "ordered" | "rejected";
  notes: string | null;
  specDocumentTitle: string | null;
  specDocumentUrl: string | null;
}

interface ComparisonTableProps {
  initialItems: ComparisonItemDTO[];
}

const STATUS_BADGE: Record<ComparisonItemDTO["status"], string> = {
  considering: "bg-subtle text-ink-secondary",
  shortlisted: "bg-accent-soft text-accent-ink",
  selected: "bg-sage-soft text-sage-ink",
  ordered: "bg-ink text-card",
  rejected: "bg-danger-soft text-danger",
};

function formatDim(val: string | null): string {
  if (!val) return "—";
  const n = Number(val);
  return Number.isFinite(n) ? `${n % 1 === 0 ? n.toFixed(0) : n.toString()}"` : "—";
}

function formatPrice(val: string | null): string {
  if (!val) return "—";
  const n = Number(val);
  if (!Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

const EMPTY_FORM = {
  id: "",
  room: "kitchen" as "kitchen" | "master_bath",
  category: "Range Hood",
  name: "",
  brandModel: "",
  priceUsd: "",
  widthIn: "",
  depthIn: "",
  heightIn: "",
  cutoutNotes: "",
  productUrl: "",
  specDocumentId: "",
  status: "considering" as ComparisonItemDTO["status"],
  notes: "",
};

function attachLightDismissFallback(dialog: HTMLDialogElement | null) {
  if (!dialog) return () => undefined;
  if ("closedBy" in HTMLDialogElement.prototype) return () => undefined;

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
}

export function ComparisonTable({ initialItems }: ComparisonTableProps) {
  const [items, setItems] = useState<ComparisonItemDTO[]>(initialItems);
  const [roomFilter, setRoomFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [saveSpecToVault, setSaveSpecToVault] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [extractMessage, setExtractMessage] = useState<string | null>(null);

  const [checkItem, setCheckItem] = useState<ComparisonItemDTO | null>(null);
  const [checkKey, setCheckKey] = useState(0);

  const itemDialogRef = useRef<HTMLDialogElement>(null);
  const checkDialogRef = useRef<HTMLDialogElement>(null);
  const specFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const c1 = attachLightDismissFallback(itemDialogRef.current);
    const c2 = attachLightDismissFallback(checkDialogRef.current);
    return () => {
      c1();
      c2();
    };
  }, []);

  const categories = Array.from(new Set(items.map((i) => i.category))).sort();

  const visibleItems = items.filter((item) => {
    if (roomFilter && item.room !== roomFilter) return false;
    if (categoryFilter && item.category !== categoryFilter) return false;
    if (statusFilter && item.status !== statusFilter) return false;
    return true;
  });

  const refreshItems = async () => {
    const res = await fetch("/api/items");
    if (res.ok) {
      const data = await res.json();
      setItems(data.items ?? []);
    }
  };

  const openAddDialog = () => {
    setForm(EMPTY_FORM);
    setFormError(null);
    setExtractMessage(null);
    itemDialogRef.current?.showModal();
  };

  const openEditDialog = (item: ComparisonItemDTO) => {
    setForm({
      id: item.id,
      room: item.room,
      category: item.category,
      name: item.name,
      brandModel: item.brandModel,
      priceUsd: item.priceUsd ?? "",
      widthIn: item.widthIn ?? "",
      depthIn: item.depthIn ?? "",
      heightIn: item.heightIn ?? "",
      cutoutNotes: item.cutoutNotes,
      productUrl: item.productUrl ?? "",
      specDocumentId: item.specDocumentId ?? "",
      status: item.status,
      notes: item.notes ?? "",
    });
    setFormError(null);
    setExtractMessage(null);
    itemDialogRef.current?.showModal();
  };

  const openConstraintCheck = (item: ComparisonItemDTO) => {
    setCheckItem(item);
    setCheckKey((k) => k + 1);
    checkDialogRef.current?.showModal();
  };

  const handleSpecExtract = async (file: File | null) => {
    if (!file) return;
    setExtracting(true);
    setFormError(null);
    setExtractMessage(null);
    try {
      if (file.size > 250 * 1024 * 1024) {
        throw new Error("Spec PDF must be under 250 MB.");
      }

      let directBlobUrl: string | null = null;
      try {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-") || "spec.pdf";
        const blob = await upload(`renovation/${safeName}`, file, {
          access: "public",
          handleUploadUrl: "/api/blob/upload",
          multipart: file.size > 4 * 1024 * 1024,
        });
        directBlobUrl = blob.url;
      } catch (uploadErr) {
        const msg = uploadErr instanceof Error ? uploadErr.message : "";
        const isNotConfigured = msg.includes("not configured") || msg.includes("503");
        if (!isNotConfigured || file.size > 4 * 1024 * 1024) {
          throw uploadErr;
        }
      }

      let res: Response;
      if (directBlobUrl) {
        res = await fetch("/api/items/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            blobUrl: directBlobUrl,
            filename: file.name,
            contentType: file.type || "application/pdf",
            saveToVault: saveSpecToVault,
            room: form.room,
          }),
        });
      } else {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("saveToVault", saveSpecToVault ? "true" : "false");
        fd.append("room", form.room);
        res = await fetch("/api/items/extract", {
          method: "POST",
          body: fd,
        });
      }

      const rawText = await res.text();
      let data: {
        error?: string;
        extracted?: Record<string, unknown>;
        specDocumentId?: string | null;
      } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {
          error: `Server error (${res.status}): ${rawText.slice(0, 140)}`,
        };
      }
      if (!res.ok || !data.extracted) {
        throw new Error(data.error || "Failed to extract spec PDF.");
      }

      const ext = data.extracted as {
        name?: string | null;
        brand_model?: string | null;
        category?: string | null;
        price_usd?: number | null;
        width_in?: number | null;
        depth_in?: number | null;
        height_in?: number | null;
        cutout_notes?: string | null;
      };
      setForm((prev) => ({
        ...prev,
        name: ext.name ?? prev.name,
        brandModel: ext.brand_model ?? prev.brandModel,
        category: ext.category ?? prev.category,
        priceUsd: ext.price_usd != null ? String(ext.price_usd) : prev.priceUsd,
        widthIn: ext.width_in != null ? String(ext.width_in) : prev.widthIn,
        depthIn: ext.depth_in != null ? String(ext.depth_in) : prev.depthIn,
        heightIn: ext.height_in != null ? String(ext.height_in) : prev.heightIn,
        cutoutNotes: ext.cutout_notes ?? prev.cutoutNotes,
        specDocumentId: data.specDocumentId ?? prev.specDocumentId,
      }));
      setExtractMessage(
        data.specDocumentId
          ? "Spec extracted and PDF archived to vault. Review fields before saving."
          : "Spec extracted from PDF. Review fields before saving."
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to extract spec sheet."
      );
    } finally {
      setExtracting(false);
      if (specFileRef.current) specFileRef.current.value = "";
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const isEdit = Boolean(form.id);
      const res = await fetch("/api/items", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: form.id } : {}),
          room: form.room,
          category: form.category.trim(),
          name: form.name.trim(),
          brandModel: form.brandModel.trim(),
          priceUsd: form.priceUsd || null,
          widthIn: form.widthIn || null,
          depthIn: form.depthIn || null,
          heightIn: form.heightIn || null,
          cutoutNotes: form.cutoutNotes.trim(),
          productUrl: form.productUrl.trim() || null,
          specDocumentId: form.specDocumentId || null,
          status: form.status,
          notes: form.notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save item.");
      }
      await refreshItems();
      itemDialogRef.current?.close();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save item.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (
    id: string,
    status: ComparisonItemDTO["status"]
  ) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, status } : i)));
    const res = await fetch("/api/items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) {
      await refreshItems();
    }
  };

  const handleDelete = async (item: ComparisonItemDTO) => {
    if (!window.confirm(`Delete "${item.name}" from the comparison matrix?`)) {
      return;
    }
    const res = await fetch(`/api/items?id=${encodeURIComponent(item.id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    }
  };

  const buildConstraintPrompt = (item: ComparisonItemDTO) => {
    const dims = [
      item.widthIn ? `${Number(item.widthIn)}" wide` : null,
      item.depthIn ? `${Number(item.depthIn)}" deep` : null,
      item.heightIn ? `${Number(item.heightIn)}" high` : null,
    ]
      .filter(Boolean)
      .join(" x ");

    return `Check layout compatibility for candidate ${item.room.replace(
      "_",
      " "
    )} ${item.category}: "${item.name}" (${item.brandModel}). Dimensions: ${
      dims || "not specified"
    }. Cutout & utility notes: ${
      item.cutoutNotes || "none listed"
    }. Flag any conflicts in cutout width, depth, clearance, vent-hood CFM/ducting, electrical, or plumbing against the uploaded layout documents.`;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter items by room"
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="rounded-control border border-input bg-card px-3 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="">All rooms</option>
            <option value="kitchen">Kitchen</option>
            <option value="master_bath">Master Bath</option>
          </select>
          <select
            aria-label="Filter items by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-control border border-input bg-card px-3 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter items by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-control border border-input bg-card px-3 py-1.5 text-sm text-ink focus:border-accent focus:outline-none"
          >
            <option value="">All statuses</option>
            <option value="considering">Considering</option>
            <option value="shortlisted">Shortlisted</option>
            <option value="selected">Selected</option>
            <option value="ordered">Ordered</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        <button
          type="button"
          onClick={openAddDialog}
          className="inline-flex items-center gap-1.5 rounded-button bg-accent px-3.5 py-2 text-sm font-medium text-on-solid transition-colors hover:bg-accent-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Item / Spec PDF</span>
        </button>
      </div>

      {visibleItems.length === 0 ? (
        <div className="rounded-card border border-dashed border-strong bg-card p-10 text-center">
          <p className="text-sm font-medium text-ink">
            No appliances or materials match your filters.
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Add a candidate item manually or auto-fill exact dimensions from a
            spec sheet PDF.
          </p>
          <button
            type="button"
            onClick={openAddDialog}
            className="mt-4 inline-flex items-center gap-1.5 rounded-button border border-accent-border bg-accent-soft px-3.5 py-2 text-xs font-medium text-accent-ink hover:bg-accent-soft-hover"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add First Candidate</span>
          </button>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="comparison-table-caption"
          className="table-wrapper"
        >
          <table className="comparison-table">
            <caption
              id="comparison-table-caption"
              className="visually-hidden"
            >
              Side-by-side appliance and material comparison matrix
            </caption>
            <thead>
              <tr>
                <th scope="col">Item &amp; Model</th>
                <th scope="col">Room / Category</th>
                <th scope="col">Dimensions (W × D × H)</th>
                <th scope="col">Cutout &amp; Utility Notes</th>
                <th scope="col">Price</th>
                <th scope="col">Status</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item) => (
                <tr key={item.id}>
                  <th scope="row" className="font-normal">
                    <div className="font-semibold text-ink">
                      {item.name}
                    </div>
                    <div className="text-xs text-ink-secondary">
                      {item.brandModel}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {item.productUrl && (
                        <a
                          href={item.productUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-ink hover:text-accent hover:underline"
                        >
                          <span>Product</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                      {item.specDocumentUrl && (
                        <a
                          href={item.specDocumentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-accent-ink hover:text-accent hover:underline"
                        >
                          <FileText className="h-3 w-3" aria-hidden="true" />
                          <span>Spec PDF</span>
                        </a>
                      )}
                    </div>
                  </th>
                  <td data-label="Room / Category">
                    <span
                      className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${
                        item.room === "master_bath"
                          ? "bg-sage-soft text-sage-ink"
                          : "bg-kitchen-soft text-kitchen-ink"
                      }`}
                    >
                      {item.room === "kitchen" ? "Kitchen" : "Master Bath"}
                    </span>
                    <div className="mt-1 text-xs font-medium text-ink">
                      {item.category}
                    </div>
                  </td>
                  <td data-label="Dimensions (W × D × H)" className="font-mono tabular-nums whitespace-nowrap">
                    <div className="text-[13px] font-medium text-ink">
                      {formatDim(item.widthIn)} × {formatDim(item.depthIn)} ×{" "}
                      {formatDim(item.heightIn)}
                    </div>
                    <div className="font-sans text-[11px] text-ink-muted">W × D × H</div>
                  </td>
                  <td data-label="Cutout & Utility Notes" className="max-w-xs text-xs leading-relaxed text-ink-secondary">
                    {item.cutoutNotes || "—"}
                    {item.notes && (
                      <p className="mt-1 text-[11px] italic text-ink-muted">
                        {item.notes}
                      </p>
                    )}
                  </td>
                  <td data-label="Price" className="font-mono text-[13px] font-medium text-ink tabular-nums">
                    {formatPrice(item.priceUsd)}
                  </td>
                  <td data-label="Status">
                    <label htmlFor={`status-${item.id}`} className="visually-hidden">
                      Status for {item.name}
                    </label>
                    <select
                      id={`status-${item.id}`}
                      value={item.status}
                      onChange={(e) =>
                        void handleStatusChange(
                          item.id,
                          e.target.value as ComparisonItemDTO["status"]
                        )
                      }
                      className={`rounded-full border border-transparent px-2.5 py-1 text-xs font-medium capitalize focus:border-accent focus:outline-none ${STATUS_BADGE[item.status]}`}
                    >
                      <option value="considering">Considering</option>
                      <option value="shortlisted">Shortlisted</option>
                      <option value="selected">Selected</option>
                      <option value="ordered">Ordered</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </td>
                  <td data-label="Actions">
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => openConstraintCheck(item)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-button border border-accent-border bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-ink whitespace-nowrap hover:bg-accent-soft-hover"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Check Against Layout</span>
                      </button>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditDialog(item)}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-button border border-hairline bg-card px-2 py-1 text-xs text-ink-secondary hover:bg-subtle"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          className="inline-flex items-center justify-center rounded-button border border-hairline bg-card p-1 text-ink-muted hover:bg-danger-soft hover:text-danger"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Item Native Modal Dialog */}
      <dialog
        ref={itemDialogRef}
        aria-labelledby="item-dialog-title"
        className="w-[min(94vw,640px)]"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h1
            id="item-dialog-title"
            className="font-display text-lg text-ink"
          >
            {form.id ? "Edit Comparison Item" : "Add Appliance or Material"}
          </h1>
          <button
            type="button"
            onClick={() => itemDialogRef.current?.close()}
            className="rounded-button p-1 text-ink-muted hover:bg-subtle hover:text-ink"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5">
          {/* Auto-Fill from Spec PDF */}
          <div className="rounded-card border border-accent-border bg-accent-soft/75 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-accent-ink">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Auto-Fill from Spec PDF</span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-ink-secondary">
                <input
                  type="checkbox"
                  checked={saveSpecToVault}
                  onChange={(e) => setSaveSpecToVault(e.target.checked)}
                />
                <span>Also index PDF in vault</span>
              </label>
            </div>
            <p className="mt-1 text-xs text-ink-secondary">
              Upload a spec sheet PDF to auto-extract brand/model, W × D × H,
              price, and cutout/clearance notes for review.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <input
                ref={specFileRef}
                type="file"
                accept=".pdf,application/pdf"
                className="sr-only"
                onChange={(e) =>
                  void handleSpecExtract(e.target.files?.[0] ?? null)
                }
              />
              <button
                type="button"
                disabled={extracting}
                onClick={() => specFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-button border border-accent-border bg-card px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-soft disabled:opacity-60"
              >
                {extracting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    <span>Extracting with Gemini…</span>
                  </>
                ) : (
                  <span>Upload Spec PDF &amp; Extract</span>
                )}
              </button>
              {extractMessage && (
                <span className="text-xs font-medium text-sage-ink">
                  {extractMessage}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="item-room" className="mb-1 block text-xs font-medium text-ink-secondary">
                Room
              </label>
              <select
                id="item-room"
                value={form.room}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    room: e.target.value as "kitchen" | "master_bath",
                  }))
                }
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="kitchen">Kitchen</option>
                <option value="master_bath">Master Bath</option>
              </select>
            </div>
            <div>
              <label htmlFor="item-category" className="mb-1 block text-xs font-medium text-ink-secondary">
                Category
              </label>
              <input
                id="item-category"
                type="text"
                required
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                placeholder="Range Hood, Refrigerator, Vanity, Tile…"
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="item-name" className="mb-1 block text-xs font-medium text-ink-secondary">
                Item Name
              </label>
              <input
                id="item-name"
                type="text"
                required
                autoFocus
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="36-in Under-Cabinet Hood"
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
            <div>
              <label htmlFor="item-brand" className="mb-1 block text-xs font-medium text-ink-secondary">
                Brand / Model
              </label>
              <input
                id="item-brand"
                type="text"
                required
                value={form.brandModel}
                onChange={(e) => setForm((p) => ({ ...p, brandModel: e.target.value }))}
                placeholder="Zephyr ZRM-E36BS"
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label htmlFor="item-width" className="mb-1 block text-xs font-medium text-ink-secondary">
                Width (in)
              </label>
              <input
                id="item-width"
                type="number"
                step="0.01"
                min="0"
                value={form.widthIn}
                onChange={(e) => setForm((p) => ({ ...p, widthIn: e.target.value }))}
                placeholder="36"
                className="w-full rounded-control border border-input bg-card px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
            <div>
              <label htmlFor="item-depth" className="mb-1 block text-xs font-medium text-ink-secondary">
                Depth (in)
              </label>
              <input
                id="item-depth"
                type="number"
                step="0.01"
                min="0"
                value={form.depthIn}
                onChange={(e) => setForm((p) => ({ ...p, depthIn: e.target.value }))}
                placeholder="22"
                className="w-full rounded-control border border-input bg-card px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
            <div>
              <label htmlFor="item-height" className="mb-1 block text-xs font-medium text-ink-secondary">
                Height (in)
              </label>
              <input
                id="item-height"
                type="number"
                step="0.01"
                min="0"
                value={form.heightIn}
                onChange={(e) => setForm((p) => ({ ...p, heightIn: e.target.value }))}
                placeholder="18"
                className="w-full rounded-control border border-input bg-card px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
            <div>
              <label htmlFor="item-price" className="mb-1 block text-xs font-medium text-ink-secondary">
                Price (USD)
              </label>
              <input
                id="item-price"
                type="number"
                step="0.01"
                min="0"
                value={form.priceUsd}
                onChange={(e) => setForm((p) => ({ ...p, priceUsd: e.target.value }))}
                placeholder="1499"
                className="w-full rounded-control border border-input bg-card px-3 py-2 font-mono text-sm text-ink tabular-nums focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>

          <div>
            <label htmlFor="item-cutout" className="mb-1 block text-xs font-medium text-ink-secondary">
              Cutout, Clearance, CFM &amp; Utility Notes
            </label>
            <textarea
              id="item-cutout"
              rows={2}
              value={form.cutoutNotes}
              onChange={(e) => setForm((p) => ({ ...p, cutoutNotes: e.target.value }))}
              placeholder="600 CFM, 6-in round duct, 24–30 in above range, 120V/15A…"
              className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="item-url" className="mb-1 block text-xs font-medium text-ink-secondary">
                Product Link (optional)
              </label>
              <input
                id="item-url"
                type="url"
                value={form.productUrl}
                onChange={(e) => setForm((p) => ({ ...p, productUrl: e.target.value }))}
                placeholder="https://…"
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
            <div>
              <label htmlFor="item-status" className="mb-1 block text-xs font-medium text-ink-secondary">
                Status
              </label>
              <select
                id="item-status"
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    status: e.target.value as ComparisonItemDTO["status"],
                  }))
                }
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="considering">Considering</option>
                <option value="shortlisted">Shortlisted</option>
                <option value="selected">Selected</option>
                <option value="ordered">Ordered</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="item-notes" className="mb-1 block text-xs font-medium text-ink-secondary">
              Notes (optional)
            </label>
            <input
              id="item-notes"
              type="text"
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Finish option, lead time, or showroom note"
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
              onClick={() => itemDialogRef.current?.close()}
              className="rounded-button border border-hairline bg-card px-4 py-2 text-sm font-medium text-ink-secondary hover:bg-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-button bg-accent px-4 py-2 text-sm font-medium text-on-solid hover:bg-accent-hover disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{form.id ? "Save Changes" : "Save Item"}</span>
            </button>
          </div>
        </form>
      </dialog>

      {/* Constraint Check Native Modal Dialog */}
      <dialog
        ref={checkDialogRef}
        aria-labelledby="check-dialog-title"
        className="w-[min(94vw,720px)]"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h1
            id="check-dialog-title"
            className="font-display text-lg text-ink"
          >
            Layout Compatibility Check
            {checkItem ? `: ${checkItem.name}` : ""}
          </h1>
          <button
            type="button"
            onClick={() => checkDialogRef.current?.close()}
            className="rounded-button p-1 text-ink-muted hover:bg-subtle hover:text-ink"
            aria-label="Close constraint check"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-4">
          {checkItem && (
            <RagChatPanel
              key={checkKey}
              initialPrompt={buildConstraintPrompt(checkItem)}
              initialRoom={checkItem.room}
              autoSubmitInitial
              heading={`Checking ${checkItem.brandModel} against vault layouts`}
            />
          )}
        </div>
      </dialog>
    </div>
  );
}
