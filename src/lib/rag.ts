import { createPartFromUri, GoogleGenAI, type Part } from "@google/genai";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  documentChunks,
  documents,
  type DocumentCategory,
  type DocumentRoom,
  type DocumentRow,
} from "@/db/schema";
import { chunkText, needsMultimodalFallback } from "@/lib/chunking";
import { iteratePdfBatches } from "@/lib/pdf-split";
import { deleteFileBlob, uploadFileBlob } from "@/lib/storage";

export const EMBEDDING_DIMENSION = 768;
export const EMBEDDING_MODEL =
  process.env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-001";
export const CHAT_MODEL =
  process.env.GEMINI_CHAT_MODEL ?? "gemini-4-neon";

export function isLocalAiMockEnabled(): boolean {
  return (
    process.env.NODE_ENV !== "production" &&
    process.env.LOCAL_AI_MOCK === "true" &&
    !process.env.GEMINI_API_KEY
  );
}

function getGenAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add it to your environment to use Gemini embeddings and Q&A."
    );
  }
  return new GoogleGenAI({ apiKey });
}

/**
 * Deterministic unit-normalized 768-d hash embedding used ONLY in local dev mock mode
 * so real pgvector cosine similarity (<=>) can be exercised without a live API key.
 */
export function buildMockEmbedding(text: string): number[] {
  const vec = new Array<number>(EMBEDDING_DIMENSION).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9."]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const hashAdd = (key: string, weight: number) => {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const idx = Math.abs(h) % EMBEDDING_DIMENSION;
    const sign = (h & 1) === 0 ? 1 : -1;
    vec[idx] += sign * weight;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    hashAdd(`t:${tok}`, 1.0);
    if (tok.length >= 4) {
      for (let j = 0; j <= tok.length - 3; j++) {
        hashAdd(`g:${tok.slice(j, j + 3)}`, 0.35);
      }
    }
    if (i + 1 < tokens.length) {
      hashAdd(`b:${tok}_${tokens[i + 1]}`, 0.65);
    }
  }

  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm === 0) {
    vec[0] = 1;
    return vec;
  }
  for (let i = 0; i < vec.length; i++) vec[i] = vec[i] / norm;
  return vec;
}

export function toVectorLiteral(embedding: number[]): string {
  return `[${embedding.map((n) => (Number.isFinite(n) ? n.toFixed(6) : "0")).join(",")}]`;
}

export async function embedText(text: string): Promise<number[]> {
  if (isLocalAiMockEnabled()) {
    return buildMockEmbedding(text);
  }

  const ai = getGenAiClient();
  const response = await ai.models.embedContent({
    model: EMBEDDING_MODEL,
    contents: text,
    config: {
      outputDimensionality: EMBEDDING_DIMENSION,
    },
  });

  const values = response.embeddings?.[0]?.values;
  if (!values || values.length === 0) {
    throw new Error("Gemini returned an empty embedding vector.");
  }
  return values;
}

export async function extractRawPdfData(
  buffer: Buffer
): Promise<{ text: string; numpages: number }> {
  // Import the internal parser directly to skip pdf-parse's debug fixture loader.
  const pdfParseModule = (await import("pdf-parse/lib/pdf-parse.js")) as unknown as
    | ((data: Buffer) => Promise<{ text: string; numpages: number }>)
    | { default: (data: Buffer) => Promise<{ text: string; numpages: number }> };

  const pdfParse =
    typeof pdfParseModule === "function"
      ? pdfParseModule
      : pdfParseModule.default;

  const parsed = await pdfParse(buffer);
  return {
    text: parsed.text ?? "",
    numpages: parsed.numpages ?? 1,
  };
}

export async function extractRawPdfText(buffer: Buffer): Promise<string> {
  const data = await extractRawPdfData(buffer);
  return data.text;
}

const INLINE_PDF_MAX_BYTES = 12 * 1024 * 1024; // 12 MB inline limit; larger PDFs use Gemini Files API

/**
 * Provides a Gemini PDF content Part using inline base64 for smaller PDFs (<= 12 MB)
 * and the Gemini Files API (with automatic cleanup) for larger design PDFs.
 */
export async function withGeminiPdfPart<T>(
  ai: GoogleGenAI,
  buffer: Buffer,
  displayName: string,
  fn: (part: Part) => Promise<T>
): Promise<T> {
  if (buffer.length <= INLINE_PDF_MAX_BYTES) {
    return fn({
      inlineData: {
        mimeType: "application/pdf",
        data: buffer.toString("base64"),
      },
    });
  }

  const uploaded = await ai.files.upload({
    file: new Blob([new Uint8Array(buffer)], { type: "application/pdf" }),
    config: {
      mimeType: "application/pdf",
      displayName,
    },
  });

  try {
    let activeFile = uploaded;
    let attempts = 0;
    while (activeFile.state === "PROCESSING" && activeFile.name && attempts < 20) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      activeFile = await ai.files.get({ name: activeFile.name });
      attempts++;
    }
    if (!activeFile.uri || activeFile.state === "FAILED") {
      throw new Error("Gemini failed to process the uploaded PDF file.");
    }
    return await fn(
      createPartFromUri(activeFile.uri, activeFile.mimeType ?? "application/pdf")
    );
  } finally {
    if (uploaded.name) {
      await ai.files.delete({ name: uploaded.name }).catch(() => undefined);
    }
  }
}

export async function extractPdfTextWithFallback(
  buffer: Buffer,
  title: string
): Promise<{ text: string; usedMultimodalFallback: boolean }> {
  let rawText = "";
  let pageCount = 1;
  try {
    const parsed = await extractRawPdfData(buffer);
    rawText = parsed.text;
    pageCount = parsed.numpages;
  } catch (err) {
    console.warn("pdf-parse failed, attempting multimodal fallback:", err);
  }

  if (!needsMultimodalFallback(rawText, pageCount)) {
    return { text: rawText, usedMultimodalFallback: false };
  }

  if (isLocalAiMockEnabled()) {
    return {
      text: rawText.trim() || `Layout PDF uploaded: ${title}. Visual drawing with minimal selectable text.`,
      usedMultimodalFallback: true,
    };
  }

  const ai = getGenAiClient();
  const sections: string[] = [];

  for await (const batch of iteratePdfBatches(buffer)) {
    const isMultiBatch = batch.totalPages > 1 && (batch.startPage > 1 || batch.endPage < batch.totalPages);
    const batchLabel = isMultiBatch
      ? `${title} (pages ${batch.startPage}-${batch.endPage})`
      : title;

    const response = await withGeminiPdfPart(ai, batch.buffer, batchLabel, (pdfPart) =>
      ai.models.generateContent({
        model: CHAT_MODEL,
        contents: [
          {
            role: "user",
            parts: [
              pdfPart,
              {
                text: [
                  `Extract all textual notes, measurements, dimensions (W x D x H), clearances, cutout callouts, CFM/venting requirements, plumbing/electrical notes, and vendor/model labels from this renovation PDF titled "${batchLabel}".`,
                  "Preserve exact numbers and units (inches, feet, CFM, amps, volts).",
                  "Format clearly with headings so each section is searchable for layout constraint checks.",
                ].join("\n"),
              },
            ],
          },
        ],
      })
    );

    const batchText = response.text?.trim() ?? "";
    if (batchText) {
      sections.push(
        isMultiBatch
          ? `## Pages ${batch.startPage}–${batch.endPage}\n${batchText}`
          : batchText
      );
    }
  }

  const summary = sections.join("\n\n").trim();
  return {
    text: summary || rawText,
    usedMultimodalFallback: true,
  };
}

export interface IngestDocumentInput {
  title: string;
  category: DocumentCategory;
  room: DocumentRoom;
  vendor?: string | null;
  filename: string;
  contentType: string;
  buffer: Buffer;
  preExtractedText?: string;
  existingBlobUrl?: string;
}

export interface IngestDocumentResult {
  document: DocumentRow;
  chunkCount: number;
  usedMultimodalFallback: boolean;
}

export async function ingestDocument(
  input: IngestDocumentInput
): Promise<IngestDocumentResult> {
  const uploadedFresh = !input.existingBlobUrl;
  const blobUrl = input.existingBlobUrl
    ? input.existingBlobUrl
    : (await uploadFileBlob(input.filename, input.buffer, input.contentType)).url;

  let text = input.preExtractedText ?? "";
  let usedMultimodalFallback = false;

  if (!text) {
    if (input.contentType === "application/pdf" || input.filename.toLowerCase().endsWith(".pdf")) {
      const extracted = await extractPdfTextWithFallback(input.buffer, input.title);
      text = extracted.text;
      usedMultimodalFallback = extracted.usedMultimodalFallback;
    } else {
      text = input.buffer.toString("utf8");
    }
  }

  const chunks = chunkText(text);
  const chunksToStore =
    chunks.length > 0 ? chunks : [`Document: ${input.title}`];

  let embeddedChunks: Array<{
    chunkIndex: number;
    content: string;
    embedding: number[];
  }>;
  try {
    embeddedChunks = [];
    const CONCURRENCY = 4;
    for (let i = 0; i < chunksToStore.length; i += CONCURRENCY) {
      const slice = chunksToStore.slice(i, i + CONCURRENCY);
      const batch = await Promise.all(
        slice.map(async (content, offset) => ({
          chunkIndex: i + offset,
          content,
          embedding: await embedText(content),
        }))
      );
      embeddedChunks.push(...batch);
    }
  } catch (err) {
    if (uploadedFresh) {
      await deleteFileBlob(blobUrl);
    }
    throw err;
  }

  const db = await getDb();

  const [doc] = await db
    .insert(documents)
    .values({
      title: input.title,
      category: input.category,
      room: input.room,
      vendor: input.vendor?.trim() || null,
      blobUrl,
    })
    .returning();

  await db.insert(documentChunks).values(
    embeddedChunks.map((chunk) => ({
      documentId: doc.id,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      embedding: chunk.embedding,
    }))
  );

  return {
    document: doc,
    chunkCount: embeddedChunks.length,
    usedMultimodalFallback,
  };
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  title: string;
  category: DocumentCategory;
  room: DocumentRoom;
  vendor: string | null;
  blobUrl: string;
  similarity: number;
}

export async function searchSimilarChunks(params: {
  query: string;
  room?: DocumentRoom | null;
  category?: DocumentCategory | null;
  limit?: number;
}): Promise<RetrievedChunk[]> {
  const db = await getDb();
  const limit = Math.min(Math.max(params.limit ?? 8, 1), 20);
  const queryEmbedding = await embedText(params.query);
  const vecLiteral = toVectorLiteral(queryEmbedding);

  const filters = [];
  if (params.room === "kitchen" || params.room === "master_bath") {
    // Always include "general" (all-rooms) documents in room-scoped queries & layout checks.
    filters.push(inArray(documents.room, [params.room, "general"]));
  } else if (params.room === "general") {
    filters.push(eq(documents.room, "general"));
  }
  if (params.category) filters.push(eq(documents.category, params.category));

  const distanceExpr = sql<number>`${documentChunks.embedding} <=> ${vecLiteral}::vector`;

  const rows = await db
    .select({
      chunkId: documentChunks.id,
      documentId: documentChunks.documentId,
      chunkIndex: documentChunks.chunkIndex,
      content: documentChunks.content,
      title: documents.title,
      category: documents.category,
      room: documents.room,
      vendor: documents.vendor,
      blobUrl: documents.blobUrl,
      distance: distanceExpr,
    })
    .from(documentChunks)
    .innerJoin(documents, eq(documentChunks.documentId, documents.id))
    .where(filters.length > 0 ? and(...filters) : undefined)
    .orderBy(distanceExpr)
    .limit(limit);

  return rows.map((row) => ({
    chunkId: row.chunkId,
    documentId: row.documentId,
    chunkIndex: row.chunkIndex,
    content: row.content,
    title: row.title,
    category: row.category,
    room: row.room,
    vendor: row.vendor,
    blobUrl: row.blobUrl,
    similarity: Math.max(0, 1 - Number(row.distance ?? 1)),
  }));
}

export interface ChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

const RAG_SYSTEM_PROMPT = `You are the private Home Renovation Command Center assistant for a concurrent Kitchen and Master Bathroom remodel.
Answer the user's question ONLY using the provided vault document excerpts below.

Strict rules:
1. Cite the exact source document title in square brackets like [Document Title] for every factual claim, dimension, clearance, or contract term.
2. Explicitly check and flag ANY dimension, cutout, clearance, vent-hood CFM, duct size, electrical, or plumbing conflicts between the user's question/candidate appliance and the layout/contract documents. Begin conflict callouts with "**CONFLICT:**" and compatible checks with "**MATCH:**" or "**NOTE:**".
3. If the provided excerpts do not contain enough information to answer confidently, say so clearly and specify which document or measurement is missing. Do NOT invent measurements.
4. Keep answers crisp, structured, and easy to scan with bullet points when comparing numbers.`;

function buildContextBlock(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) {
    return "No relevant documents were found in the vault.";
  }
  return chunks
    .map(
      (c, i) =>
        `--- Excerpt ${i + 1} ---\nDocument Title: ${c.title}\nRoom: ${c.room}\nCategory: ${c.category}\nVendor: ${c.vendor ?? "N/A"}\nSimilarity: ${(c.similarity * 100).toFixed(0)}%\nContent:\n${c.content}`
    )
    .join("\n\n");
}

function buildMockRagResponse(question: string, chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) {
    return "No matching documents were found in your vault. Upload a layout PDF, contractor agreement, or appliance spec sheet first so I can check constraints.";
  }

  const lines: string[] = [];
  const topTitles = Array.from(new Set(chunks.slice(0, 4).map((c) => `[${c.title}]`)));
  lines.push(`Based on your uploaded vault documents (${topTitles.join(", ")}):`);
  lines.push("");

  const qCfm = /(\d{3,4})\s*cfm/i.exec(question);
  const qWidth = /(\d+(?:\.\d+)?)\s*(?:in|"|inches)?\s*(?:wide|w\b)/i.exec(question);
  const constraintChunks = chunks.filter(
    (c) => c.category === "layout" || c.category === "contract" || c.category === "permit"
  );
  const compareChunks = constraintChunks.length > 0 ? constraintChunks : chunks;
  const compareTitle = `[${compareChunks[0].title}]`;
  const contextText = compareChunks.map((c) => c.content).join("\n");
  const docCfm = /(\d{3,4})\s*cfm/i.exec(contextText);
  const docWidth = /(?:opening|width|cutout)[^.\n]{0,30}?(\d+(?:\.\d+)?)\s*(?:in|"|inches)/i.exec(
    contextText
  );

  if (qWidth && docWidth) {
    const qVal = Number(qWidth[1]);
    const dVal = Number(docWidth[1]);
    if (qVal > dVal) {
      lines.push(
        `- **CONFLICT:** Requested width (${qVal}") exceeds the layout opening (${dVal}") referenced in ${compareTitle}.`
      );
    } else {
      lines.push(
        `- **MATCH:** Requested width (${qVal}") fits within the ${dVal}" layout opening in ${compareTitle}.`
      );
    }
  }

  if (qCfm && docCfm) {
    const qVal = Number(qCfm[1]);
    const dVal = Number(docCfm[1]);
    if (qVal > dVal) {
      lines.push(
        `- **CONFLICT:** Requested airflow (${qVal} CFM) exceeds the ${dVal} CFM limit/makeup-air threshold noted in ${compareTitle}.`
      );
    } else {
      lines.push(
        `- **MATCH:** Requested airflow (${qVal} CFM) is within the ${dVal} CFM specification in ${compareTitle}.`
      );
    }
  }

  lines.push("");
  lines.push("**Relevant Excerpts Found:**");
  for (const c of chunks.slice(0, 3)) {
    const snippet = c.content.replace(/\s+/g, " ").slice(0, 220);
    lines.push(`- [${c.title}] (${c.room.replace("_", " ")}): "${snippet}${c.content.length > 220 ? "…" : ""}"`);
  }
  lines.push("");
  lines.push("_Note: Local AI mock mode is active. Connect GEMINI_API_KEY for full Gemini 4 Neon reasoning._");

  return lines.join("\n");
}

export async function* streamRagAnswer(params: {
  question: string;
  chunks: RetrievedChunk[];
  history?: ChatHistoryMessage[];
}): AsyncGenerator<string> {
  if (isLocalAiMockEnabled()) {
    const full = buildMockRagResponse(params.question, params.chunks);
    const words = full.split(/(\s+)/);
    for (let i = 0; i < words.length; i += 6) {
      yield words.slice(i, i + 6).join("");
    }
    return;
  }

  const ai = getGenAiClient();
  const contextBlock = buildContextBlock(params.chunks);

  const historyLines = (params.history ?? [])
    .slice(-6)
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
    .join("\n");

  const promptParts = [
    historyLines ? `Recent conversation:\n${historyLines}\n` : "",
    `Vault document excerpts:\n${contextBlock}\n`,
    `User question:\n${params.question}`,
  ]
    .filter(Boolean)
    .join("\n");

  const responseStream = await ai.models.generateContentStream({
    model: CHAT_MODEL,
    contents: promptParts,
    config: {
      systemInstruction: RAG_SYSTEM_PROMPT,
      temperature: 0.2,
    },
  });

  for await (const chunk of responseStream) {
    if (chunk.text) {
      yield chunk.text;
    }
  }
}
