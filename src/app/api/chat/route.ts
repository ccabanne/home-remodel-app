import { NextResponse } from "next/server";
import { z } from "zod";
import { documentCategoryEnum, documentRoomEnum } from "@/db/schema";
import { requireApiSession } from "@/lib/auth";
import { searchSimilarChunks, streamRagAnswer } from "@/lib/rag";

const ChatRequestSchema = z.object({
  question: z.string().trim().min(1, "Question is required").max(4000),
  room: z.enum(documentRoomEnum.enumValues).optional().nullable(),
  category: z.enum(documentCategoryEnum.enumValues).optional().nullable(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      })
    )
    .optional(),
});

export async function POST(request: Request) {
  const { response } = await requireApiSession();
  if (response) return response;

  let parsedBody: z.infer<typeof ChatRequestSchema>;
  try {
    const raw = await request.json();
    const result = ChatRequestSchema.safeParse(raw);
    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid chat request.", details: result.error.flatten() },
        { status: 400 }
      );
    }
    parsedBody = result.data;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    const chunks = await searchSimilarChunks({
      query: parsedBody.question,
      room: parsedBody.room ?? null,
      category: parsedBody.category ?? null,
      limit: 8,
    });

    // Deduplicate citations by documentId while preserving highest similarity.
    const citationMap = new Map<
      string,
      {
        documentId: string;
        title: string;
        blobUrl: string;
        category: string;
        room: string;
        vendor: string | null;
        similarity: number;
        excerpt: string;
      }
    >();

    for (const chunk of chunks) {
      const existing = citationMap.get(chunk.documentId);
      if (!existing || chunk.similarity > existing.similarity) {
        citationMap.set(chunk.documentId, {
          documentId: chunk.documentId,
          title: chunk.title,
          blobUrl: chunk.blobUrl,
          category: chunk.category,
          room: chunk.room,
          vendor: chunk.vendor,
          similarity: Number(chunk.similarity.toFixed(3)),
          excerpt: chunk.content.slice(0, 200),
        });
      }
    }

    const citations = Array.from(citationMap.values()).sort(
      (a, b) => b.similarity - a.similarity
    );

    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        };

        try {
          send({ type: "citations", citations });
          for await (const delta of streamRagAnswer({
            question: parsedBody.question,
            chunks,
            history: parsedBody.history,
          })) {
            send({ type: "delta", text: delta });
          }
          send({ type: "done" });
        } catch (err) {
          console.error("Streaming RAG chat error:", err);
          send({
            type: "error",
            error:
              err instanceof Error
                ? err.message
                : "Failed to stream response from Gemini.",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  } catch (err) {
    console.error("POST /api/chat failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to run RAG search.",
      },
      { status: 500 }
    );
  }
}
