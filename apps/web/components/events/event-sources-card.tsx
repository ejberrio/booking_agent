"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ROWS, SettingsBlock } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { EventSource, EventSourceList } from "@/lib/types";
import { cn } from "@/lib/utils";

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
  const [ask, confirmDialog] = useConfirm();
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
    <SettingsBlock title={t.title} hint={t.hint}>
      {d && d.sources.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}
      <ul className={cn(ROWS, "empty:hidden")}>
        {d?.sources.map((s) => (
          <li key={s.id} className="py-2.5">
            <div className="flex flex-wrap items-start justify-between gap-x-3">
              <div className="min-w-0 flex-1 basis-56">
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline-offset-2 hover:underline">
                  {s.label || host(s.url)}
                </a>
                <p className={`text-xs ${s.status === "blocked" || s.status === "error" ? "text-danger" : "text-muted-foreground"}`}>
                  {statusText(s)}
                  {s.last_read_at ? ` · ${t.lastRead(fmt(s.last_read_at))}` : ""}
                </p>
              </div>
              <div className="-mx-2 flex shrink-0">
                <Button variant="ghost" className="px-2" disabled={!s.can_read || read.isPending}
                  onClick={() => read.mutate(s.id)}>
                  {t.readNow}
                </Button>
                <Button variant="ghost" className="px-2 text-danger hover:bg-danger-subtle" disabled={remove.isPending}
                  onClick={() => ask({ text: t.confirmRemove, action: t.remove, danger: true, run: () => remove.mutate(s.id) })}>
                  {t.remove}
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {!full && (
        <div className="space-y-4">
          <Field label={t.urlLabel}>
            <Input type="url" inputMode="url" placeholder={t.urlPlaceholder} value={url} maxLength={500}
              onChange={(e) => setUrl(e.target.value)} />
          </Field>
          <Field label={t.nameLabel}>
            <Input placeholder={t.labelPlaceholder} value={label} maxLength={120}
              onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <div className="flex items-center justify-between gap-2">
            <Button onClick={() => create.mutate()} disabled={create.isPending || !url.trim()}>
              {create.isPending ? t.adding : t.add}
            </Button>
            {d && <span className="text-xs text-muted-foreground">{t.count(d.sources.length, d.max)}</span>}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t.note}</p>
      {confirmDialog}
    </SettingsBlock>
  );
}
