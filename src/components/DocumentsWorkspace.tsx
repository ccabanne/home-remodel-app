"use client";

import { useState } from "react";
import { ExternalLink, FileText, Search, Trash2 } from "lucide-react";
import {
  DocumentUploader,
  type UploadedDocumentSummary,
} from "@/components/DocumentUploader";
import { RagChatPanel } from "@/components/RagChatPanel";

interface DocumentsWorkspaceProps {
  initialDocuments: UploadedDocumentSummary[];
}

const CATEGORY_LABELS: Record<string, string> = {
  contract: "Contract",
  layout: "Layout",
  appliance_spec: "Appliance Spec",
  material_spec: "Material Spec",
  email_export: "Email",
  permit: "Permit",
};

const ROOM_LABELS: Record<string, string> = {
  kitchen: "Kitchen",
  master_bath: "Master Bath",
  general: "General",
};

export function DocumentsWorkspace({
  initialDocuments,
}: DocumentsWorkspaceProps) {
  const [docs, setDocs] = useState<UploadedDocumentSummary[]>(initialDocuments);
  const [roomFilter, setRoomFilter] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [search, setSearch] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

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
    </div>
  );
}
