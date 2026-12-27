import { NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { requireApiSession } from "@/lib/auth";

export async function POST(request: Request) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      { error: "Vercel Blob client uploads not configured." },
      { status: 503 }
    );
  }

  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid upload request payload." },
      { status: 400 }
    );
  }

  // Enforce authenticated household session for client token generation.
  // Vercel Blob's webhook callback ("blob.upload-completed") is verified via HMAC inside handleUpload.
  if (body?.type !== "blob.upload-completed") {
    const { response } = await requireApiSession();
    if (response) return response;
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async () => {
        const { response } = await requireApiSession();
        if (response) {
          throw new Error("Unauthorized");
        }
        return {
          allowedContentTypes: ["application/pdf", "text/plain"],
          maximumSizeInBytes: 250 * 1024 * 1024, // 250 MB
          addRandomSuffix: true,
        };
      },
      onUploadCompleted: async () => {
        // Document chunking & pgvector embedding run via authenticated /api/documents
        // or /api/items/extract once the browser upload completes.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to handle blob upload.";
    const status = message === "Unauthorized" ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
