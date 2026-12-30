"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { ROWS, SettingsBlock } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { EventFlagList } from "@/lib/types";

const FLAGS = ["event-flags"];

function iso(d: Date) {
  return d.toISOString().slice(0, 10);
}

/** Feature 057: eventos de la zona con "Está mal", y los marcados con "Deshacer". */
export function AreaEventsCard() {
  const { m, lang } = useI18n();
  const t = m.eventflags;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const today = new Date();
  const to = new Date(today.getTime() + 90 * 86400000);
  const events = useQuery({
    queryKey: ["area-events", iso(today)],
    queryFn: () => api.listEvents(iso(today), iso(to)),
    enabled: open,
  });
  const flags = useQuery({ queryKey: FLAGS, queryFn: () => api.listEventFlags() });
  const after = (msg: string) => (data: EventFlagList) => {
    qc.setQueryData(FLAGS, data);
    qc.invalidateQueries({ queryKey: ["area-events"] });
    qc.invalidateQueries({ queryKey: ["suggestions"] });
    toast.success(msg);
  };
  const onError = (e: Error) => toast.error(e.message);
  const flag = useMutation({ mutationFn: (id: number) => api.flagEvent({ event_id: id }), onSuccess: after(t.flagged), onError });
  const restore = useMutation({ mutationFn: (id: number) => api.unflagEvent(id), onSuccess: after(t.restored), onError });

  const fmt = (d: string) =>
    new Date(`${d}T12:00:00`).toLocaleDateString(lang, { weekday: "short", day: "numeric", month: "short" });
  const hidden = flags.data?.flags ?? [];
  return (
    <SettingsBlock title={t.title} hint={t.hint}>
      <Button variant="secondary" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? t.hide : t.show}
      </Button>
      {open && events.data && events.data.length === 0 && (
        <p className="text-sm text-muted-foreground">{t.empty}</p>
      )}
      {open && !!events.data?.length && (
        <ul className={ROWS}>
          {events.data.map((e) => (
            <li key={e.id} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="font-semibold [overflow-wrap:anywhere]">{e.name}</p>
                <p className="text-xs text-muted-foreground">
                  {fmt(e.start_date)}
                  {e.end_date !== e.start_date ? ` – ${fmt(e.end_date)}` : ""}
                  {e.venue ? ` · ${e.venue}` : ""} · {t.relevance[e.relevance] ?? e.relevance}
                </p>
              </div>
              <Button variant="ghost" className="-mr-2 shrink-0 px-2 text-danger hover:bg-danger-subtle" disabled={flag.isPending}
                onClick={() => ask({ text: t.confirm(e.name), action: t.wrong, danger: true, run: () => flag.mutate(e.id) })}>
                {t.wrong}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {hidden.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold">{t.hiddenTitle}</p>
          <ul className={ROWS}>
            {hidden.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 py-1 text-muted-foreground">
                <span className="min-w-0 line-through">
                  {f.name} · {fmt(f.start_date)}
                </span>
                <Button variant="ghost" className="-mr-2 shrink-0 px-2" disabled={restore.isPending}
                  onClick={() => restore.mutate(f.id)}>
                  {t.restore}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {confirmDialog}
    </SettingsBlock>
  );
}
