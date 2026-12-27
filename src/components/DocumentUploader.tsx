"use client";

import { useRef, useState } from "react";
import { upload } from "@vercel/blob/client";
import {
  CheckCircle2,
  FileUp,
  Loader2,
  Mail,
  Upload,
  AlertCircle,
} from "lucide-react";

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  const raw = await res.text();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {
      error: res.ok
        ? "Unexpected non-JSON response from server."
        : `Server error (${res.status}): ${raw.slice(0, 140)}`,
    };
  }
}

function sanitizeUploadName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "-") || "document.pdf";
}

export interface UploadedDocumentSummary {
  id: string;
  title: string;
  category: string;
  room: string;
  vendor: string | null;
  blobUrl: string;
  uploadedAt: string;
  chunkCount: number;
}

interface DocumentUploaderProps {
  onUploaded?: (doc: UploadedDocumentSummary, usedFallback: boolean) => void;
}

const CATEGORIES = [
  { value: "contract", label: "Contractor Agreement" },
  { value: "layout", label: "Layout / Plan PDF" },
  { value: "appliance_spec", label: "Appliance Spec Sheet" },
  { value: "material_spec", label: "Material / Finish Spec" },
  { value: "email_export", label: "Email Thread" },
  { value: "permit", label: "Permit / Inspection" },
];

const ROOMS = [
  { value: "kitchen", label: "Kitchen" },
  { value: "master_bath", label: "Master Bath" },
  { value: "general", label: "General" },
];

export function DocumentUploader({ onUploaded }: DocumentUploaderProps) {
  const [mode, setMode] = useState<"file" | "email">("file");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("layout");
  const [room, setRoom] = useState("kitchen");
  const [vendor, setVendor] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [emailText, setEmailText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusLabel, setStatusLabel] = useState("Uploading…");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleModeSwitch = (next: "file" | "email") => {
    setMode(next);
    setError(null);
    setSuccess(null);
    if (next === "email" && category === "layout") {
      setCategory("email_export");
    } else if (next === "file" && category === "email_export") {
      setCategory("layout");
    }
  };

  const handleFileSelect = (selected: File | null) => {
    if (!selected) return;
    setFile(selected);
    setError(null);
    setSuccess(null);
    if (!title.trim()) {
      setTitle(selected.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setUploading(true);

    try {
      let res: Response;
      if (mode === "file") {
        if (!file) {
          setError("Select or drop a PDF file before uploading.");
          setUploading(false);
          return;
        }
        const resolvedTitle = title.trim() || file.name.replace(/\.[^.]+$/, "");
        const resolvedContentType = file.type || "application/pdf";

        if (file.size > 250 * 1024 * 1024) {
          setError("File must be under 250 MB.");
          setUploading(false);
          return;
        }

        // Upload directly from browser to Vercel Blob (bypasses 4.5 MB Serverless body limit)
        let directBlobUrl: string | null = null;
        try {
          setStatusLabel("Uploading PDF to storage…");
          const blob = await upload(
            `renovation/${sanitizeUploadName(file.name)}`,
            file,
            {
              access: "public",
              handleUploadUrl: "/api/blob/upload",
              multipart: file.size > 4 * 1024 * 1024,
            }
          );
          directBlobUrl = blob.url;
        } catch (uploadErr) {
          const msg = uploadErr instanceof Error ? uploadErr.message : "";
          const isNotConfigured = msg.includes("not configured") || msg.includes("503");
          if (!isNotConfigured || file.size > 4 * 1024 * 1024) {
            throw uploadErr;
          }
        }

        setStatusLabel(
          file.size > 40 * 1024 * 1024
            ? "Extracting pages & indexing into vault…"
            : "Extracting & indexing into vault…"
        );
        if (directBlobUrl) {
          res = await fetch("/api/documents", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              blobUrl: directBlobUrl,
              filename: file.name,
              contentType: resolvedContentType,
              title: resolvedTitle,
              category,
              room,
              vendor: vendor.trim() || null,
            }),
          });
        } else {
          const formData = new FormData();
          formData.append("file", file);
          formData.append("title", resolvedTitle);
          formData.append("category", category);
          formData.append("room", room);
          if (vendor.trim()) formData.append("vendor", vendor.trim());
          res = await fetch("/api/documents", {
            method: "POST",
            body: formData,
          });
        }
      } else {
        if (!title.trim()) {
          setError("Enter a title for the email thread.");
          setUploading(false);
          return;
        }
        if (!emailText.trim()) {
          setError("Paste the email thread text to index.");
          setUploading(false);
          return;
        }
        setStatusLabel("Indexing email thread…");
        res = await fetch("/api/documents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            category,
            room,
            vendor: vendor.trim() || null,
            text: emailText.trim(),
          }),
        });
      }

      const data = await parseJsonSafe(res);
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string" ? data.error : "Upload failed."
        );
      }

      const summary: UploadedDocumentSummary = {
        ...(data.document as UploadedDocumentSummary),
        chunkCount: typeof data.chunkCount === "number" ? data.chunkCount : 1,
      };
      setSuccess(
        `Indexed "${summary.title}" into ${summary.chunkCount} vector chunk${summary.chunkCount === 1 ? "" : "s"}${
          data.usedMultimodalFallback ? " (via multimodal layout extraction)" : ""
        }.`
      );
      setTitle("");
      setVendor("");
      setFile(null);
      setEmailText("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      onUploaded?.(summary, Boolean(data.usedMultimodalFallback));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload document.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <section
      aria-labelledby="uploader-heading"
      className="rounded-card border border-hairline bg-card p-5 shadow-[var(--shadow-card)]"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="uploader-heading"
          className="font-display text-lg text-ink"
        >
          Add to Document Vault
        </h2>
        <div
          className="inline-flex rounded-control border border-hairline bg-subtle p-0.5 text-xs font-medium"
          role="tablist"
          aria-label="Upload mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "file"}
            onClick={() => handleModeSwitch("file")}
            className={`inline-flex items-center gap-1.5 rounded-button px-2.5 py-1 transition-colors ${
              mode === "file"
                ? "bg-card text-ink shadow-2xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
            <span>PDF File</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "email"}
            onClick={() => handleModeSwitch("email")}
            className={`inline-flex items-center gap-1.5 rounded-button px-2.5 py-1 transition-colors ${
              mode === "email"
                ? "bg-card text-ink shadow-2xs"
                : "text-ink-secondary hover:text-ink"
            }`}
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Paste Email</span>
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {mode === "file" ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) handleFileSelect(dropped);
            }}
            className={`flex flex-col items-center justify-center rounded-card border-2 border-dashed px-4 py-6 text-center transition-colors ${
              dragging
                ? "border-accent bg-accent-soft"
                : "border-strong bg-elevated hover:border-accent/60"
            }`}
          >
            <Upload
              className="mb-2 h-6 w-6 text-accent"
              aria-hidden="true"
            />
            <p className="text-sm font-medium text-ink">
              {file ? file.name : "Drop a PDF here or choose a file"}
            </p>
            <p className="mt-0.5 text-xs text-ink-muted">
              {file
                ? `${(file.size / 1024).toFixed(1)} KB • Ready to chunk & embed`
                : "Contracts, architectural layouts, permits, or appliance specs (max 250 MB)"}
            </p>
            <input
              ref={fileInputRef}
              id="doc-file"
              type="file"
              accept=".pdf,application/pdf,text/plain"
              className="sr-only"
              onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-3 rounded-button border border-hairline bg-card px-3 py-1.5 text-xs font-medium text-ink hover:bg-subtle"
            >
              {file ? "Change file" : "Browse PDF"}
            </button>
          </div>
        ) : (
          <div>
            <label
              htmlFor="email-thread-text"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Email Thread Text
            </label>
            <textarea
              id="email-thread-text"
              rows={5}
              required
              value={emailText}
              onChange={(e) => setEmailText(e.target.value)}
              placeholder="Paste the Gmail thread with Century Bay Builders or Divino Arc..."
              className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
            <span className="field-error">
              Paste the email content to index it into the vault.
            </span>
          </div>
        )}

        <div>
          <label
            htmlFor="doc-title"
            className="mb-1 block text-xs font-medium text-ink-secondary"
          >
            Document Title
          </label>
          <input
            id="doc-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required={mode === "email"}
            placeholder="e.g. Divino Arc Kitchen Layout Rev 3"
            className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
          <span className="field-error">Enter a document title.</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="doc-room"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Room
            </label>
            <select
              id="doc-room"
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              className="w-full rounded-control border border-input bg-card px-2.5 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            >
              {ROOMS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="doc-category"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Category
            </label>
            <select
              id="doc-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-control border border-input bg-card px-2.5 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="doc-vendor"
              className="mb-1 block text-xs font-medium text-ink-secondary"
            >
              Vendor (optional)
            </label>
            <input
              id="doc-vendor"
              type="text"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              placeholder="Century Bay Builders"
              className="w-full rounded-control border border-input bg-card px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-control border border-danger-border bg-danger-soft px-3 py-2 text-xs text-danger"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-control border border-sage-border bg-sage-soft px-3 py-2 text-xs text-sage-ink"
          >
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{success}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={uploading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-button bg-accent px-4 py-2 text-sm font-medium text-on-solid transition-colors hover:bg-accent-hover disabled:opacity-60"
        >
          {uploading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{statusLabel}</span>
            </>
          ) : (
            <>
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload &amp; Index into Vault</span>
            </>
          )}
        </button>
      </form>
    </section>
  );
}
