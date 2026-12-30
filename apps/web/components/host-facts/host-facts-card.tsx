"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm";
import { ROWS, SettingsBlock } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { HostFactList } from "@/lib/types";
import { cn } from "@/lib/utils";

const AREA =
  "w-full rounded-xl border border-field bg-card px-3.5 py-2 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm";

/** Feature 054: datos fijos que la IA usa al sugerir respuestas a huéspedes. */
export function HostFactsCard() {
  const { m } = useI18n();
  const t = m.hostfacts;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["host-facts"], queryFn: () => api.listHostFacts() });
  const [draft, setDraft] = useState("");
  const [ask, confirmDialog] = useConfirm();
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const done = (msg: string) => (data: HostFactList) => {
    qc.setQueryData(["host-facts"], data);
    toast.success(msg);
  };
  const onError = (e: Error) => toast.error(e.message);
  const create = useMutation({
    mutationFn: () => api.createHostFact(draft.trim()),
    onSuccess: (d) => { done(t.added)(d); setDraft(""); },
    onError,
  });
  const update = useMutation({
    mutationFn: (e: { id: number; text: string }) => api.updateHostFact(e.id, e.text.trim()),
    onSuccess: (d) => { done(t.updated)(d); setEditing(null); },
    onError,
  });
  const remove = useMutation({ mutationFn: (id: number) => api.deleteHostFact(id), onSuccess: done(t.removed), onError });

  const d = q.data;
  const maxLen = d?.max_len ?? 300;
  const full = d ? d.facts.length >= d.max : false;
  return (
    <SettingsBlock title={t.title} hint={t.hint}>
      {d && d.facts.length === 0 && <p className="text-sm text-muted-foreground">{t.empty}</p>}
      <ul className={cn(ROWS, "empty:hidden")}>
        {d?.facts.map((f) => (
          <li key={f.id} className="py-2.5">
            {editing?.id === f.id ? (
              <div className="space-y-2">
                <textarea className={AREA} rows={2} maxLength={maxLen} value={editing.text}
                  onChange={(e) => setEditing({ id: f.id, text: e.target.value })} aria-label={t.edit} />
                <div className="flex gap-2">
                  <Button onClick={() => update.mutate(editing)} disabled={update.isPending || !editing.text.trim()}>
                    {t.save}
                  </Button>
                  <Button variant="secondary" onClick={() => setEditing(null)}>{t.cancel}</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-x-3">
                <span className="min-w-0 flex-1 basis-64 whitespace-pre-wrap py-2 [overflow-wrap:anywhere]">{f.text}</span>
                <div className="-mx-2 flex shrink-0">
                  <Button variant="ghost" className="px-2" onClick={() => setEditing({ id: f.id, text: f.text })}>
                    {t.edit}
                  </Button>
                  <Button variant="ghost" className="px-2 text-danger hover:bg-danger-subtle" disabled={remove.isPending}
                    onClick={() => ask({ text: t.confirmRemove, action: t.remove, danger: true, run: () => remove.mutate(f.id) })}>
                    {t.remove}
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {!full && (
        <div className="space-y-2">
          <textarea className={AREA} rows={2} maxLength={maxLen} placeholder={t.placeholder} value={draft}
            onChange={(e) => setDraft(e.target.value)} aria-label={t.title} />
          <div className="flex items-center justify-between gap-2">
            <Button onClick={() => create.mutate()} disabled={create.isPending || !draft.trim()}>{t.add}</Button>
            {d && <span className="text-xs text-muted-foreground">{t.count(d.facts.length, d.max)}</span>}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t.noSecrets}</p>
      {confirmDialog}
    </SettingsBlock>
  );
}
