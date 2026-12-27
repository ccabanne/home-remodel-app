"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  Loader2,
  Send,
  Sparkles,
} from "lucide-react";

export interface RagCitation {
  documentId: string;
  title: string;
  blobUrl: string;
  category: string;
  room: string;
  vendor: string | null;
  similarity: number;
  excerpt: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: RagCitation[];
  error?: boolean;
}

interface RagChatPanelProps {
  compact?: boolean;
  initialPrompt?: string | null;
  initialRoom?: string;
  autoSubmitInitial?: boolean;
  heading?: string;
}

const STARTER_PROMPTS = [
  "What is the range hood cutout width and max CFM allowed in the kitchen layout?",
  "Summarize payment milestones and change-order terms in the contractor agreement.",
  "Are there any clearance or plumbing constraints noted for the master bath vanity?",
];

function renderFormattedText(content: string) {
  return content.split("\n").map((line, i) => {
    const isConflict = /\*\*CONFLICT:\*\*/i.test(line);
    const isMatch = /\*\*MATCH:\*\*/i.test(line);
    const rendered = line.split(/(\*\*[^*]+\*\*)/g).map((part, j) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={j} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <span key={j}>{part}</span>;
    });

    if (isConflict) {
      return (
        <div
          key={i}
          className="my-1.5 flex items-start gap-2 rounded-md border border-terracotta-border bg-terracotta-soft px-2.5 py-1.5 text-terracotta-ink"
        >
          <AlertTriangle
            className="mt-0.5 h-3.5 w-3.5 shrink-0"
            aria-hidden="true"
          />
          <span>{rendered}</span>
        </div>
      );
    }

    if (isMatch) {
      return (
        <div
          key={i}
          className="my-1.5 rounded-md border border-sage-border bg-sage-soft px-2.5 py-1.5 text-sage-ink"
        >
          {rendered}
        </div>
      );
    }

    return (
      <p key={i} className={line.trim() === "" ? "h-2" : "leading-relaxed"}>
        {rendered}
      </p>
    );
  });
}

export function RagChatPanel({
  compact = false,
  initialPrompt = null,
  initialRoom = "",
  autoSubmitInitial = false,
  heading = "Ask the Renovation Vault",
}: RagChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState(initialPrompt ?? "");
  const [roomFilter, setRoomFilter] = useState(initialRoom);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [loading, setLoading] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const autoSubmittedRef = useRef(false);

  const submitQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    const assistantId = `a-${Date.now() + 1}`;
    const historyPayload = messages
      .filter((m) => !m.error)
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", content: "", citations: [] },
    ]);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          room: roomFilter || null,
          category: categoryFilter || null,
          history: historyPayload,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to query the vault.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          const event = JSON.parse(line) as {
            type: "citations" | "delta" | "done" | "error";
            citations?: RagCitation[];
            text?: string;
            error?: string;
          };

          if (event.type === "citations") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, citations: event.citations ?? [] }
                  : m
              )
            );
          } else if (event.type === "delta" && event.text) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + event.text }
                  : m
              )
            );
          } else if (event.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: event.error || "Streaming error.",
                      error: true,
                    }
                  : m
              )
            );
          }
        }
      }
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content:
                  err instanceof Error ? err.message : "Failed to query vault.",
                error: true,
              }
            : m
        )
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoSubmitInitial && initialPrompt && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      void submitQuestion(initialPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSubmitInitial, initialPrompt]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, loading]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      // IME-safe enter-to-submit guard (including Safari keyCode 229 workaround)
      if (e.nativeEvent.isComposing || e.keyCode === 229) {
        return;
      }
      formRef.current?.requestSubmit();
    }
  };

  return (
    <section
      aria-label={heading}
      className="flex flex-col rounded-card border border-hairline bg-card shadow-[var(--shadow-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
          <h2 className="font-display text-base text-ink">{heading}</h2>
        </div>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor="rag-room-filter">
            Filter room scope
          </label>
          <select
            id="rag-room-filter"
            value={roomFilter}
            onChange={(e) => setRoomFilter(e.target.value)}
            className="rounded-control border border-input bg-elevated px-2 py-1 text-xs text-ink focus:border-accent focus:bg-card focus:outline-none focus:ring-2 focus:ring-accent/20"
          >
            <option value="">All rooms</option>
            <option value="kitchen">Kitchen</option>
            <option value="master_bath">Master Bath</option>
            <option value="general">General</option>
          </select>
          <label className="sr-only" htmlFor="rag-cat-filter">
            Filter category scope
          </label>
          <select
            id="rag-cat-filter"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-control border border-input bg-elevated px-2 py-1 text-xs text-ink focus:border-accent focus:bg-card focus:outline-none focus:ring-2 focus:ring-accent/20"
          >
            <option value="">All categories</option>
            <option value="layout">Layouts</option>
            <option value="contract">Contracts</option>
            <option value="appliance_spec">Appliance Specs</option>
            <option value="material_spec">Material Specs</option>
            <option value="email_export">Emails</option>
            <option value="permit">Permits</option>
          </select>
        </div>
      </div>

      <div
        className={`flex-1 space-y-4 overflow-y-auto px-4 py-4 ${
          compact ? "max-h-[280px] min-h-[180px]" : "max-h-[520px] min-h-[340px]"
        }`}
      >
        {messages.length === 0 ? (
          <div className="space-y-3 py-2">
            <p className="text-xs text-ink-muted">
              Query contracts, layout drawings, emails, and appliance specs.
              Responses cite source documents and flag dimension or clearance
              conflicts.
            </p>
            <div className="flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void submitQuestion(prompt)}
                  className="rounded-control border border-hairline bg-elevated px-3 py-1.5 text-left text-xs text-ink-secondary transition-colors hover:border-accent-border hover:bg-accent-soft hover:text-accent-ink"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[92%] rounded-card px-3.5 py-2.5 text-sm ${
                  msg.role === "user"
                    ? "bg-accent text-on-solid"
                    : msg.error
                      ? "border border-danger-border bg-danger-soft text-danger"
                      : "border border-hairline bg-elevated text-ink"
                }`}
              >
                {msg.role === "assistant" ? (
                  msg.content ? (
                    <div className="text-[13.5px]">
                      {renderFormattedText(msg.content)}
                    </div>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      Searching pgvector &amp; analyzing constraints…
                    </span>
                  )
                ) : (
                  <span>{msg.content}</span>
                )}
              </div>

              {msg.citations && msg.citations.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {msg.citations.map((cit) => (
                    <a
                      key={cit.documentId}
                      href={cit.blobUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-accent-border bg-accent-soft px-2.5 py-1 text-[11px] font-medium text-accent-ink hover:bg-accent-soft-hover"
                    >
                      <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="max-w-[200px] truncate">{cit.title}</span>
                      <span className="font-mono tabular-nums opacity-75">
                        {Math.round(cit.similarity * 100)}%
                      </span>
                      <ExternalLink
                        className="h-2.5 w-2.5 shrink-0 opacity-70"
                        aria-hidden="true"
                      />
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={scrollEndRef} />
      </div>

      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(input);
        }}
        className="flex items-end gap-2 border-t border-hairline p-3"
      >
        <div className="flex-1">
          <label htmlFor="rag-chat-input" className="visually-hidden">
            Ask a question about your renovation documents
          </label>
          <textarea
            id="rag-chat-input"
            rows={compact ? 1 : 2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about dimensions, clearances, CFM, or contract terms…"
            className="w-full resize-y rounded-control border border-input bg-elevated px-3 py-2 text-sm text-ink focus:border-accent focus:bg-card focus:outline-none focus:ring-2 focus:ring-accent/20"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-button bg-accent px-3.5 py-2 text-sm font-medium text-on-solid transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Ask</span>
        </button>
      </form>
    </section>
  );
}
