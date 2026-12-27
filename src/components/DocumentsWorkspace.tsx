"use client";

import { useEffect, useRef, useState } from "react";
import {
  ExternalLink,
  FileText,
  Loader2,
  Pencil,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  DocumentUploader,
  type UploadedDocumentSummary,
} from "@/components/DocumentUploader";
import { RagChatPanel } from "@/components/RagChatPanel";

interface DocumentsWorkspaceProps {
  initialDocuments: UploadedDocumentSummary[];
}

const CATEGORY_OPTIONS = [
  { value: "contract", label: "Contractor Agreement" },
  { value: "layout", label: "Layout / Plan PDF" },
  { value: "appliance_spec", label: "Appliance Spec Sheet" },
  { value: "material_spec", label: "Material / Finish Spec" },
  { value: "email_export", label: "Email Thread" },
  { value: "permit", label: "Permit / Inspection" },
];

const CATEGORY_LABELS: Record<string, string> = {
  contract: "Contract",
  layout: "Layout",
  appliance_spec: "Appliance Spec",
  material_spec: "Material Spec",
  email_export: "Email",
  permit: "Permit",
};

const ROOM_OPTIONS = [
  { value: "kitchen", label: "Kitchen" },
  { value: "master_bath", label: "Master Bath" },
  { value: "general", label: "General (All Rooms)" },
];

const ROOM_LABELS: Record<string, string> = {
  kitchen: "Kitchen",
  master_bath: "Master Bath",
  general: "General",
};

const EMPTY_EDIT_FORM = {
  id: "",
  title: "",
  room: "general",
  category: "layout",
  vendor: "",
};

export function DocumentsWorkspace({
  initialDocuments,
}: DocumentsWorkspaceProps) {
  const [docs, setDocs] = useState<UploadedDocumentSummary[]>(initialDocuments);
  const [roomFilter, setRoomFilter] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [editForm, setEditForm] = useState(EMPTY_EDIT_FORM);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const editDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = editDialogRef.current;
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

  const visibleDocs = docs.filter((doc) => {
    if (roomFilter && doc.room !== roomFilter) return false;
    if (catFilter && doc.category !== catFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        doc.title.toLowerCase().includes(q) ||
        (doc.vendor ?? "").toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openEditDialog = (doc: UploadedDocumentSummary) => {
    setEditForm({
      id: doc.id,
      title: doc.title,
      room: doc.room,
      category: doc.category,
      vendor: doc.vendor ?? "",
    });
    setEditError(null);
    editDialogRef.current?.showModal();
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm.title.trim()) {
      setEditError("Document title is required.");
      return;
    }
    setSavingEdit(true);
    setEditError(null);
    try {
      const res = await fetch("/api/documents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editForm.id,
          title: editForm.title.trim(),
          room: editForm.room,
          category: editForm.category,
          vendor: editForm.vendor.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update document tags.");
      }

      setDocs((prev) =>
        prev.map((d) =>
          d.id === editForm.id
            ? {
                ...d,
                title: data.document.title,
                room: data.document.room,
                category: data.document.category,
                vendor: data.document.vendor,
              }
            : d
        )
      );
      editDialogRef.current?.close();
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : "Failed to update document tags."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (id: string, title: string) => {
    if (!window.confirm(`Delete "${title}" and all its vector chunks?`)) {
      return;
    }
    setDeletingId(id);
    try {
      const res = await fetch(`/api/documents?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDocs((prev) => prev.filter((d) => d.id !== id));
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-5">
        <DocumentUploader
          onUploaded={(newDoc) => {
            setDocs((prev) => [newDoc, ...prev]);
          }}
        />

        <section
          aria-labelledby="vault-list-heading"
          className="rounded-card border border-hairline bg-card p-5 shadow-[var(--shadow-card)]"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2
              id="vault-list-heading"
              className="font-display text-lg text-ink"
            >
              Indexed Documents ({visibleDocs.length})
            </h2>
          </div>

          <div className="mb-3 space-y-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-ink-muted"
                aria-hidden="true"
              />
              <label htmlFor="vault-search" className="visually-hidden">
                Search vault documents
              </label>
              <input
                id="vault-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search title or vendor…"
                className="w-full rounded-control border border-input bg-elevated py-1.5 pr-3 pl-8 text-xs text-ink focus:border-accent focus:bg-card focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
            <div className="flex gap-2">
              <select
                aria-label="Filter documents by room"
                value={roomFilter}
                onChange={(e) => setRoomFilter(e.target.value)}
                className="flex-1 rounded-control border border-input bg-elevated px-2 py-1 text-xs text-ink focus:border-accent focus:bg-card focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">All rooms</option>
                <option value="kitchen">Kitchen</option>
                <option value="master_bath">Master Bath</option>
                <option value="general">General</option>
              </select>
              <select
                aria-label="Filter documents by category"
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                className="flex-1 rounded-control border border-input bg-elevated px-2 py-1 text-xs text-ink focus:border-accent focus:bg-card focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                <option value="">All categories</option>
                <option value="contract">Contract</option>
                <option value="layout">Layout</option>
                <option value="appliance_spec">Appliance Spec</option>
                <option value="material_spec">Material Spec</option>
                <option value="email_export">Email</option>
                <option value="permit">Permit</option>
              </select>
            </div>
          </div>

          {visibleDocs.length === 0 ? (
            <p className="rounded-card border border-dashed border-strong bg-elevated px-4 py-8 text-center text-xs text-ink-muted">
              No documents match your filter. Upload a PDF or email thread above.
            </p>
          ) : (
            <ul className="divide-y divide-hairline">
              {visibleDocs.map((doc) => (
                <li key={doc.id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <a
                      href={doc.blobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium text-accent-ink hover:text-accent hover:underline"
                    >
                      <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{doc.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                    </a>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                      <span
                        className={`rounded px-1.5 py-0.5 font-medium ${
                          doc.room === "master_bath"
                            ? "bg-sage-soft text-sage-ink"
                            : doc.room === "kitchen"
                              ? "bg-kitchen-soft text-kitchen-ink"
                              : "bg-subtle text-ink-secondary"
                        }`}
                      >
                        {ROOM_LABELS[doc.room] ?? doc.room}
                      </span>
                      <span className="rounded bg-subtle px-1.5 py-0.5 font-medium text-ink-secondary">
                        {CATEGORY_LABELS[doc.category] ?? doc.category}
                      </span>
                      {doc.vendor && <span>{doc.vendor}</span>}
                      <span className="font-mono tabular-nums">
                        • {doc.chunkCount} chunk{doc.chunkCount === 1 ? "" : "s"}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => openEditDialog(doc)}
                      className="rounded-button p-1.5 text-ink-muted hover:bg-subtle hover:text-ink"
                      title="Edit tags"
                      aria-label={`Edit tags for ${doc.title}`}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === doc.id}
                      onClick={() => void handleDelete(doc.id, doc.title)}
                      className="rounded-button p-1.5 text-ink-muted hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                      title="Delete document"
                      aria-label={`Delete ${doc.title}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="lg:col-span-7">
        <div className="lg:sticky lg:top-22">
          <RagChatPanel heading="Vault Q&A & Constraint Checker" />
        </div>
      </div>

      {/* Edit Document Tags Native Modal Dialog */}
      <dialog
        ref={editDialogRef}
        aria-labelledby="edit-doc-dialog-title"
        className="w-[min(94vw,480px)]"
        {...({ closedby: "any" } as Record<string, string>)}
      >
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h1
            id="edit-doc-dialog-title"
            className="font-display text-lg text-ink"
          >
            Edit Document Tags
          </h1>
          <button
            type="button"
            onClick={() => editDialogRef.current?.close()}
            className="rounded-button p-1 text-ink-muted hover:bg-subtle hover:text-ink"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSaveEdit} className="space-y-4 p-5">
          <div>
            <label
              htmlFor="edit-doc-title"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Document Title
            </label>
            <input
              id="edit-doc-title"
              type="text"
              required
              autoFocus
              value={editForm.title}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, title: e.target.value }))
              }
              className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="edit-doc-room"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Room
              </label>
              <select
                id="edit-doc-room"
                value={editForm.room}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, room: e.target.value }))
                }
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                {ROOM_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="edit-doc-category"
                className="mb-1 block text-xs font-medium text-ink-secondary"
              >
                Category
              </label>
              <select
                id="edit-doc-category"
                value={editForm.category}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, category: e.target.value }))
                }
                className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="edit-doc-vendor"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Vendor (optional)
            </label>
            <input
              id="edit-doc-vendor"
              type="text"
              value={editForm.vendor}
              onChange={(e) =>
                setEditForm((p) => ({ ...p, vendor: e.target.value }))
              }
              placeholder="Century Bay Builders, Divino Arc…"
              className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>

          <p className="text-[11px] text-ink-muted">
            Updating tags does not re-upload or re-embed the PDF. Documents
            tagged <strong>General (All Rooms)</strong> are automatically
            included in both Kitchen and Master Bath RAG checks.
          </p>

          {editError && (
            <p role="alert" className="text-xs font-medium text-danger">
              {editError}
            </p>
          )}

          <div className="flex justify-end gap-2 border-t border-hairline pt-4">
            <button
              type="button"
              onClick={() => editDialogRef.current?.close()}
              className="rounded-button border border-hairline bg-card px-4 py-2 text-sm font-medium text-ink-secondary hover:bg-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="inline-flex items-center gap-1.5 rounded-button bg-accent px-4 py-2 text-sm font-medium text-on-solid hover:bg-accent-hover disabled:opacity-60"
            >
              {savingEdit && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              <span>Save Tags</span>
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
