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
