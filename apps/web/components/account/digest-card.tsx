"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { SettingsBlock } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

/** Resumen semanal por correo (feature 030): activar o desactivar. */
export function DigestCard() {
  const { m } = useI18n();
  const t = m.pub.digest;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["digest"], queryFn: api.digest });
  const set = useMutation({
    mutationFn: api.setDigest,
    onSuccess: (d) => qc.setQueryData(["digest"], d),
    onError: (e: Error) => toast.error(e.message),
  });
  if (!q.data?.available) return null;
  const on = q.data.enabled;
  return (
    <SettingsBlock title={t.title} hint={t.text}>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input type="checkbox" className="h-4 w-4" checked={on} disabled={set.isPending}
          onChange={(e) => set.mutate(e.target.checked)} />
        {t.receive}
      </label>
    </SettingsBlock>
  );
}
