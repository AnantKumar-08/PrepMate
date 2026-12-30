"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Send, Sparkles, Trash2 } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Textarea from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "preptrack.assistant.chat.v1";
const MAX_STORED_MESSAGES = 40;

const SUGGESTIONS = [
  "What should I study today?",
  "Which subjects need attention?",
  "How was my week?",
  "How can I improve my mock test score?",
  "What should I revise next?",
];

function loadStoredMessages() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item &&
          (item.role === "user" || item.role === "assistant") &&
          typeof item.content === "string" &&
          item.content.trim(),
      )
      .slice(-MAX_STORED_MESSAGES)
      .map((item) => ({ role: item.role, content: item.content }));
  } catch {
    return [];
  }
}

function AssistantBubble({ role, content }) {
  const isUser = role === "user";
  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-xl border px-3.5 py-2.5 text-sm leading-relaxed",
          isUser
            ? "border-accent/30 bg-accent/10 text-cyan-50"
            : "border-line bg-panel-2 text-ink",
        )}
      >
        <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.12em] text-ink-faint">
          {isUser ? "You" : "Assistant"}
        </p>
        <p className="whitespace-pre-line">{content}</p>
      </div>
    </div>
  );
}

export default function AssistantView({ ai, summary = [] }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const textareaRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    setMessages(loadStoredMessages());
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      if (messages.length === 0) {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(messages.slice(-MAX_STORED_MESSAGES)),
        );
      }
    } catch {
      // Storage can be full or blocked. The chat still works in memory.
    }
  }, [messages, loaded]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, pending]);

  const sendMessage = useCallback(
    async (rawText) => {
      const text = String(rawText ?? "").trim();
      if (!text || pending) return;
      setError("");
      setPending(true);
      setInput("");
      setMessages((prev) => [...prev, { role: "user", content: text }]);

      try {
        const response = await fetch("/api/assistant/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            message: text,
            // Keep each earlier message within the server limit (4000 chars).
            history: messages
              .slice(-12)
              .map((item) => ({ role: item.role, content: item.content.slice(0, 4000) })),
          }),
        });
        let data = null;
        try {
          data = await response.json();
        } catch {
          data = null;
        }
        if (!response.ok || !data?.ok) {
          setMessages((prev) => {
            const next = [...prev];
            if (next.length > 0 && next[next.length - 1]?.role === "user") next.pop();
            return next;
          });
          setInput(text);
          setError(data?.message || "The assistant could not answer. Try again.");
          return;
        }
        setMessages((prev) => [...prev, { role: "assistant", content: String(data.reply || "") }]);
      } catch {
        setMessages((prev) => {
          const next = [...prev];
          if (next.length > 0 && next[next.length - 1]?.role === "user") next.pop();
          return next;
        });
        setInput(text);
        setError("Could not reach the assistant. Check your connection and try again.");
      } finally {
        setPending(false);
      }
    },
    [messages, pending],
  );

  function onSubmit(event) {
    event.preventDefault();
    sendMessage(input);
  }

  function onKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent?.isComposing) {
      event.preventDefault();
      sendMessage(input);
    }
  }

  function clearChat() {
    if (pending) return;
    setMessages([]);
    setError("");
  }

  function useSuggestion(text) {
    if (pending) return;
    setInput(text);
    textareaRef.current?.focus();
  }

  return (
    <div>
      <PageHeader
        eyebrow="AI Study Assistant"
        title="AI Study Assistant"
        description="Ask questions about your own progress and get study suggestions."
      />

      {!ai?.configured ? (
        <div
          role="note"
          className="mb-6 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-xs leading-relaxed text-amber-100"
        >
          <p className="font-medium">AI provider is not configured</p>
          <p className="mt-1">{ai?.message}</p>
          <p className="mt-1">
            See SETUP.md section 10 for setup steps for OpenAI, Google Gemini and Anthropic Claude.
            You can still use Analytics, the planner and every other page without an AI key.
          </p>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Chat</CardTitle>
              <CardDescription>
                The assistant reads a summary of your real PrepTrack data. It does not change your
                records.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {ai?.configured ? (
                <Badge variant="accent">
                  {ai.providerLabel} · {ai.model}
                </Badge>
              ) : null}
              {messages.length > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={clearChat}
                  disabled={pending}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear chat
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            {messages.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-panel/40 px-5 py-8 text-center">
                <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-panel-2 text-accent">
                  <Sparkles className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2 className="text-sm font-semibold text-ink">
                  {ai?.configured ? "Ask about your study plan" : "Set up an AI key to chat"}
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-ink-muted">
                  {ai?.configured
                    ? "Pick a question below or type your own. Answers use only your saved goals, tasks, focus sessions, tests, mastery and mistakes."
                    : "Add AI_PROVIDER, AI_API_KEY and AI_MODEL to .env.local, then restart the server. The assistant will then answer questions about your saved data."}
                </p>
                {ai?.configured ? (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    {SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => useSuggestion(suggestion)}
                        className="rounded-lg border border-line bg-panel-2 px-3 py-1.5 text-xs text-ink-muted transition-colors hover:border-accent/60 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              <div
                className="max-h-[26rem] space-y-3 overflow-y-auto rounded-xl border border-line bg-panel/40 p-3"
                role="log"
                aria-label="Chat messages"
                aria-live="polite"
              >
                {messages.map((message, index) => (
                  <AssistantBubble
                    key={`${message.role}-${index}`}
                    role={message.role}
                    content={message.content}
                  />
                ))}
                {pending ? (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-xl border border-line bg-panel-2 px-3.5 py-2.5 text-sm text-ink-muted">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Thinking…
                    </div>
                  </div>
                ) : null}
                <div ref={endRef} />
              </div>
            )}

            {error ? (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm leading-relaxed text-rose-200"
              >
                {error}
              </div>
            ) : null}

            {ai?.configured ? (
              <form onSubmit={onSubmit} className="mt-4 space-y-2">
                <label htmlFor="assistant-message" className="sr-only">
                  Ask the study assistant
                </label>
                <Textarea
                  id="assistant-message"
                  ref={textareaRef}
                  rows={3}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={onKeyDown}
                  placeholder="For example: What should I study today? (Enter sends, Shift+Enter adds a line)"
                  maxLength={2000}
                  disabled={pending}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-ink-faint">
                    Chat history is saved in this browser only. Do not share personal secrets.
                  </p>
                  <Button type="submit" loading={pending} disabled={!input.trim()}>
                    <Send className="h-4 w-4" aria-hidden="true" />
                    {pending ? "Sending…" : "Send"}
                  </Button>
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>What the assistant can see</CardTitle>
            <CardDescription>
              A compact summary of your saved records. No email, name or account id is sent.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {summary.length === 0 ? (
              <p className="text-xs text-ink-faint">No study data saved yet.</p>
            ) : (
              <ul className="grid grid-cols-2 gap-3">
                {summary.map((item) => (
                  <li key={item.label} className="rounded-lg border border-line bg-panel/60 p-3">
                    <p className="text-xs text-ink-faint">{item.label}</p>
                    <p className="mt-0.5 text-lg font-semibold text-ink">{item.value}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
