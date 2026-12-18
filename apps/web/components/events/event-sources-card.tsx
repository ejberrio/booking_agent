"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { EventSource, EventSourceList } from "@/lib/types";

const KEY = ["event-sources"];

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Feature 055: carteleras y agendas que agrega cada anfitrión (nada fijo en el código). */
export function EventSourcesCard() {
  const { m, lang } = useI18n();
  const t = m.eventsources;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: KEY, queryFn: () => api.listEventSources() });
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const done = (msg: string) => (data: EventSourceList) => {
    qc.setQueryData(KEY, data);
    toast.success(msg);
  };
  const onError = (e: Error) => toast.error(e.message);
  const create = useMutation({
    mutationFn: () => api.createEventSource(url.trim(), label.trim()),
    onSuccess: (d) => { done(t.added)(d); setUrl(""); setLabel(""); },
    onError,
  });
  const read = useMutation({ mutationFn: (id: number) => api.readEventSource(id), onSuccess: done(t.read), onError });
  const remove = useMutation({ mutationFn: (id: number) => api.deleteEventSource(id), onSuccess: done(t.removed), onError });

  const statusText = (s: EventSource) => (s.status === "ok" ? t.status.ok(s.count) : t.status[s.status]);
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(lang, { day: "numeric", month: "short" });
  const d = q.data;
  const full = d ? d.sources.length >= d.max : false;
  return (
    <Card className="space-y-3">
      <div>
        <CardTitle>{t.title}</CardTitle>
        <CardDescription>{t.hint}</CardDescription>
      </div>
      {d && d.sources.length === 0 && <p className="text-xs text-muted-foreground">{t.empty}</p>}
      <ul className="space-y-2">
        {d?.sources.map((s) => (
          <li key={s.id} className="rounded-xl border border-border p-2 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium underline-offset-2 hover:underline">
                  {s.label || host(s.url)}
                </a>
                <p className={`text-xs ${s.status === "blocked" || s.status === "error" ? "text-danger" : "text-muted-foreground"}`}>
                  {statusText(s)}
                  {s.last_read_at ? ` · ${t.lastRead(fmt(s.last_read_at))}` : ""}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" className="h-8 px-2 text-xs" disabled={!s.can_read || read.isPending}
                  onClick={() => read.mutate(s.id)}>
                  {t.readNow}
                </Button>
                <Button variant="ghost" className="h-8 px-2 text-xs text-danger" disabled={remove.isPending}
                  onClick={() => { if (window.confirm(t.confirmRemove)) remove.mutate(s.id); }}>
                  {t.remove}
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {!full && (
        <div className="space-y-2">
          <Input type="url" inputMode="url" placeholder={t.urlPlaceholder} value={url} maxLength={500}
            onChange={(e) => setUrl(e.target.value)} aria-label={t.title} />
          <Input placeholder={t.labelPlaceholder} value={label} maxLength={120}
            onChange={(e) => setLabel(e.target.value)} aria-label={t.labelPlaceholder} />
          <div className="flex items-center justify-between gap-2">
            <Button onClick={() => create.mutate()} disabled={create.isPending || !url.trim()}>
              {create.isPending ? t.adding : t.add}
            </Button>
            {d && <span className="text-xs text-muted-foreground">{t.count(d.sources.length, d.max)}</span>}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t.note}</p>
    </Card>
  );
}
