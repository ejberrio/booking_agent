"use client";

import { useQuery } from "@tanstack/react-query";
import { History, MessageSquarePlus, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ActionPreview } from "@/components/chat/action-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useChat } from "@/lib/chat-store";
import { whenShort } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** La IA a veces marca **negritas**: se muestran como tales. El resto queda como texto. */
function withBold(text: string) {
  return text.split(/\*\*([^*\n]+)\*\*/).map((x, i) => (i % 2 ? <strong key={i}>{x}</strong> : x));
}

/** Chat del asistente. Lo usan la sección Chat y el panel flotante con el MISMO estado (feature 024). */
export function ChatPanel({ compact = false }: { compact?: boolean }) {
  const { m: msgs, lang } = useI18n();
  const t = msgs.chat;
  const chat = useChat();
  const [input, setInput] = useState("");
  const [showRecent, setShowRecent] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const recent = useQuery({
    queryKey: ["chat-conversations"],
    queryFn: () => api.listConversations(20),
    enabled: showRecent,
    staleTime: 0,
  });

  // Siempre mostrar lo último.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [chat.messages.length, chat.busy]);

  async function send(text: string) {
    if (!text.trim() || chat.busy) return;
    setInput("");
    await chat.send(text);
  }

  return (
    <div
      className={cn(
        "flex flex-col bg-card",
        compact ? "h-full" : "h-[calc(100dvh-9rem)] min-h-96 rounded-2xl border border-border md:h-[calc(100dvh-7.5rem)]",
      )}
    >
      <div className="flex items-center justify-end gap-1 border-b border-border px-3 py-2">
        <button
          type="button"
          onClick={() => setShowRecent((v) => !v)}
          className={cn(
            "inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-primary hover:bg-primary-subtle",
            showRecent && "bg-primary-subtle",
          )}
          aria-expanded={showRecent}
        >
          <History size={16} aria-hidden /> {t.recent}
        </button>
        <button
          type="button"
          onClick={() => {
            chat.newConversation();
            setShowRecent(false);
          }}
          disabled={chat.busy}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-primary hover:bg-primary-subtle disabled:opacity-50"
        >
          <MessageSquarePlus size={16} aria-hidden /> {t.newConversation}
        </button>
      </div>

      {showRecent && (
        <div className="max-h-64 overflow-y-auto border-b border-border p-2">
          {recent.isLoading ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">{t.loading}</p>
          ) : (recent.data ?? []).length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">{t.noRecent}</p>
          ) : (
            <ul className="space-y-0.5">
              {(recent.data ?? []).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={chat.busy}
                    onClick={async () => {
                      await chat.openConversation(c.id);
                      setShowRecent(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted",
                      c.id === chat.conversationId && "bg-primary-subtle",
                    )}
                  >
                    <span className="truncate">
                      {c.title || t.untitled}
                      {c.id === chat.conversationId && (
                        <span className="ml-1 text-xs text-muted-foreground">· {t.current}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{whenShort(c.updated_at, lang)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {chat.loading ? (
          <p className="text-sm text-muted-foreground">{t.loading}</p>
        ) : (
          [{ role: "agent" as const, text: t.greeting }, ...chat.messages].map((m, i) => (
            <div key={i} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "whitespace-pre-wrap rounded-xl px-3.5 py-2 text-sm [overflow-wrap:anywhere]",
                  compact ? "max-w-[90%]" : "max-w-[80%]",
                  m.role === "user" ? "bg-primary text-primary-foreground" : "bg-muted",
                )}
              >
                {m.role === "user" ? m.text : withBold(m.text)}
              </div>
            </div>
          ))
        )}
        {/* Conversación vacía: ejemplos que se copian al campo; se envían solo si el anfitrión quiere. */}
        {!chat.loading && !chat.busy && chat.messages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {t.examples.map((x) => (
              <Button key={x} type="button" variant="secondary" className="text-left font-medium"
                onClick={() => { setInput(x); inputRef.current?.focus(); }}>
                {x}
              </Button>
            ))}
          </div>
        )}
        {chat.busy && (
          <div role="status" className="text-sm text-muted-foreground">
            {chat.tool ? t.running : t.thinking}
          </div>
        )}
        {chat.pendingActionId !== null && !chat.busy && (
          <div className="space-y-3 rounded-xl border border-primary/50 p-3.5">
            {chat.pendingAction && <ActionPreview action={chat.pendingAction} />}
            {/* Feature 032: confirman o cancelan directo, sin pasar por la IA ni gastar cuota. */}
            <div className="flex gap-2">
              <Button onClick={() => void chat.resolve(true)}>{msgs.common.confirm}</Button>
              <Button variant="secondary" onClick={() => void chat.resolve(false)}>
                {msgs.common.cancel}
              </Button>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="flex gap-2 border-t border-border p-3"
      >
        <Input
          ref={inputRef}
          className="text-base sm:text-sm"
          aria-label={t.placeholder}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t.placeholder}
          disabled={chat.busy}
          autoFocus={compact}
        />
        <Button type="submit" disabled={chat.busy} aria-label={t.send} title={t.send}>
          <Send size={16} />
        </Button>
      </form>
    </div>
  );
}
