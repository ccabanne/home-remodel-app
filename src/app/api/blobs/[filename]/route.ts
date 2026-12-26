import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/auth";
import { getLocalBlobsDir, isLocalBlobFallbackEnabled } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ filename: string }> }
) {
  if (!isLocalBlobFallbackEnabled()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { response } = await requireApiSession();
  if (response) return response;

  const { filename } = await context.params;
  const safeName = path.basename(decodeURIComponent(filename));
  const fullPath = path.join(getLocalBlobsDir(), safeName);

  if (!fullPath.startsWith(getLocalBlobsDir()) || !fs.existsSync(fullPath)) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const buffer = fs.readFileSync(fullPath);
  const ext = path.extname(safeName).toLowerCase();
  const contentType =
    ext === ".pdf"
      ? "application/pdf"
      : ext === ".txt"
        ? "text/plain; charset=utf-8"
        : "application/octet-stream";

  return new Response(buffer, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${safeName}"`,
    },
  });
}
