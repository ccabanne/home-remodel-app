import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { del, put } from "@vercel/blob";

const LOCAL_BLOB_PREFIX = "/api/blobs/";

export function isLocalBlobFallbackEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.LOCAL_STORAGE_FALLBACK === "true" &&
    !process.env.BLOB_READ_WRITE_TOKEN
  );
}

export function getLocalBlobsDir(): string {
  return path.resolve(process.cwd(), ".local-blobs");
}

export const MAX_BLOB_BYTES = 250 * 1024 * 1024; // 250 MB

export function isAllowedBlobUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host.endsWith(".public.blob.vercel-storage.com") ||
      host.endsWith(".blob.vercel-storage.com")
    );
  } catch {
    return false;
  }
}

export async function fetchBlobBuffer(
  blobUrl: string,
  maxBytes: number = MAX_BLOB_BYTES
): Promise<Buffer> {
  if (!isAllowedBlobUrl(blobUrl)) {
    throw new Error("Invalid blob URL host. Only Vercel Blob HTTPS URLs are allowed.");
  }

  const res = await fetch(blobUrl);
  if (!res.ok) {
    throw new Error(`Failed to fetch uploaded file from storage (${res.status}).`);
  }

  const contentLength = Number(res.headers.get("content-length") ?? 0);
  if (contentLength > maxBytes) {
    throw new Error("Uploaded file exceeds the 250 MB maximum size.");
  }

  const arrayBuffer = await res.arrayBuffer();
  if (arrayBuffer.byteLength === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (arrayBuffer.byteLength > maxBytes) {
    throw new Error("Uploaded file exceeds the 250 MB maximum size.");
  }

  return Buffer.from(arrayBuffer);
}

function sanitizeFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "-");
  return base || "document.bin";
}

export async function uploadFileBlob(
  filename: string,
  data: Buffer | Uint8Array | string,
  contentType: string
): Promise<{ url: string; pathname: string }> {
  const safeName = sanitizeFilename(filename);
  const buffer =
    typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);

  if (isLocalBlobFallbackEnabled()) {
    const dir = getLocalBlobsDir();
    fs.mkdirSync(dir, { recursive: true });
    const storedName = `${crypto.randomUUID().slice(0, 8)}-${safeName}`;
    fs.writeFileSync(path.join(dir, storedName), buffer);
    return {
      url: `${LOCAL_BLOB_PREFIX}${encodeURIComponent(storedName)}`,
      pathname: storedName,
    };
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error(
      "BLOB_READ_WRITE_TOKEN is not configured. Set it in your environment to upload files to Vercel Blob."
    );
  }

  const blob = await put(`renovation/${safeName}`, buffer, {
    access: "public",
    addRandomSuffix: true,
    contentType,
  });

  return {
    url: blob.url,
    pathname: blob.pathname,
  };
}

export async function deleteFileBlob(blobUrl: string): Promise<void> {
  if (!blobUrl) return;

  if (blobUrl.startsWith(LOCAL_BLOB_PREFIX)) {
    if (!isLocalBlobFallbackEnabled()) return;
    const rawName = decodeURIComponent(blobUrl.slice(LOCAL_BLOB_PREFIX.length));
    const safeName = path.basename(rawName);
    const fullPath = path.join(getLocalBlobsDir(), safeName);
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
    return;
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    await del(blobUrl);
  } catch (err) {
    console.error("Failed to delete blob from Vercel Blob:", err);
  }
}
