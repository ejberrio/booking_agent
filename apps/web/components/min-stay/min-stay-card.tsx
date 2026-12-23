"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PanelSection } from "@/components/calendar/panel-section";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { MinStayOverview } from "@/lib/types";

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 2);

function refreshAll(qc: ReturnType<typeof useQueryClient>) {
  for (const key of ["min-stay", "calendar"]) qc.invalidateQueries({ queryKey: [key] });
}

/** Feature 053: mínimo por defecto de una unidad y sus fechas especiales. */
export function MinStayUnit({ unitTypeId, name }: { unitTypeId: number; name?: string }) {
  const { m } = useI18n();
  const t = m.minstay;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["min-stay", unitTypeId], queryFn: () => api.getMinStay(unitTypeId) });
  const [value, setValue] = useState("");
  useEffect(() => {
    if (q.data?.default != null) setValue(String(q.data.default));
  }, [q.data?.default]);
  const save = useMutation({
    mutationFn: () => api.setMinStayDefault({ unit_type_id: unitTypeId, nights: Number(value) }),
    onSuccess: (r) => {
      toast.success(t.savedDefault(r.nights, r.kept_exceptions));
      if (r.manual) toast(t.manual);
      else if (!r.verified) toast.warning(t.unverified);
      refreshAll(qc);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const d: MinStayOverview | undefined = q.data;
  const max = d?.max_nights ?? 30;
  const submit = () => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > max) return toast.error(t.invalid(max));
    save.mutate();
  };
  return (
    <div className="space-y-2">
      {name && <p className="text-sm font-semibold">{name}</p>}
      <div className="flex items-end gap-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t.default}</span>
          <Input inputMode="numeric" className="w-24" value={value} onChange={(e) => setValue(digits(e.target.value))}
            placeholder={d?.default == null ? "2" : undefined} />
        </label>
        <Button onClick={submit} disabled={save.isPending || !value || Number(value) === d?.default}>
          {t.save}
        </Button>
        {d?.default == null && !q.isLoading && <span className="pb-2 text-xs text-muted-foreground">{t.unknown}</span>}
      </div>
      <div className="text-xs">
        <p className="font-medium">{t.exceptions}</p>
        {d && d.exceptions.length === 0 ? (
          <p className="text-muted-foreground">{t.noExceptions}</p>
        ) : (
          <ul className="text-muted-foreground">
            {d?.exceptions.slice(0, 12).map((r) => (
              <li key={r.from}>
                {r.from === r.to ? r.from : `${r.from} → ${r.to}`}: {t.nights(r.nights)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function MinStayCard() {
  const { m } = useI18n();
  const t = m.minstay;
  const units = useQuery({ queryKey: ["units"], queryFn: () => api.listUnits() });
  if (!units.data?.length) return null;
  const many = units.data.length > 1;
  return (
    <Card className="space-y-3">
      <div>
        <CardTitle>{t.title}</CardTitle>
        <CardDescription>{t.hint}</CardDescription>
      </div>
      {units.data.map((u) => (
        <MinStayUnit key={u.id} unitTypeId={u.id} name={many ? u.name : undefined} />
      ))}
      <p className="text-xs text-muted-foreground">{t.bookingNote}</p>
    </Card>
  );
}

/** Calendario: estadía mínima solo para las noches seleccionadas (conciertos, eventos…). */
export function MinStayRangeForm({ unitTypeId, selection }: {
  unitTypeId: number;
  selection: { from: string; to: string };
}) {
  const { m } = useI18n();
  const t = m.minstay;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["min-stay", unitTypeId], queryFn: () => api.getMinStay(unitTypeId) });
  const [value, setValue] = useState("");
  const d = q.data;
  const inSel = (d?.exceptions ?? []).filter((r) => r.to >= selection.from && r.from <= selection.to);
  const values = new Set(inSel.map((r) => r.nights));
  const fullyCovered = inSel.some((r) => r.from <= selection.from && r.to >= selection.to);
  if (!fullyCovered && d?.default != null) values.add(d.default);
  const currentTxt = values.size ? [...values].sort((a, b) => a - b).map(t.nights).join(" / ") : t.unknown;
  const apply = useMutation({
    mutationFn: () => api.setMinStayRange({
      unit_type_id: unitTypeId, nights: Number(value), date_from: selection.from, date_to: selection.to,
    }),
    onSuccess: (r) => {
      toast.success(t.savedRange(r.nights, r.days));
      if (r.manual) toast(t.manual);
      else if (!r.verified) toast.warning(t.unverified);
      setValue("");
      refreshAll(qc);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const max = d?.max_nights ?? 30;
  const submit = () => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 1 || n > max) return toast.error(t.invalid(max));
    apply.mutate();
  };
  return (
    <PanelSection title={t.range}>
      <div className="space-y-1 text-sm">
        <p>{t.current(currentTxt)}</p>
        <p className="text-muted-foreground">{t.rangeHint}</p>
      </div>
      <div className="flex items-end gap-2">
        <Input inputMode="numeric" className="w-24" value={value} onChange={(e) => setValue(digits(e.target.value))}
          placeholder="1" aria-label={t.range} />
        <Button variant="secondary" onClick={submit} disabled={apply.isPending || !value}>{t.apply}</Button>
      </div>
    </PanelSection>
  );
}
