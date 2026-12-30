"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { dateWithYear, formatCOP, monthLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { trServer } from "@/lib/i18n/server-messages";
import type { ExtensionParams, ExtensionResult } from "@/lib/types";
import { useManagerName } from "@/lib/use-manager";

interface Props {
  open: boolean;
  unitTypeId: number;
  defaultUntil?: string;
  maxUntil?: string;
  onClose: () => void;
}

type Override = { price?: number | null; included: boolean };

/** Mensaje de la API cuando la huella no coincide (llega ya traducido por req()). */
const STALE_ES = "la vista previa quedó desactualizada; vuelve a previsualizar";

const STATUS_CLASS = {
  applied: "text-success",
  skipped: "text-muted-foreground",
  failed: "text-danger",
} as const;

function label(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return monthLabel(y, m - 1);
}

/** Extender precios (feature 023): plantilla por mes editable → vista previa → confirmación reforzada. */
export function ExtendPricesDialog({ open, unitTypeId, defaultUntil, maxUntil, onClose }: Props) {
  const { m } = useI18n();
  const t = m.extension;
  const cm = useManagerName();
  const qc = useQueryClient();
  const [until, setUntil] = useState(defaultUntil ?? "");
  const [weekendPct, setWeekendPct] = useState(0);
  const [openClosed, setOpenClosed] = useState(true);
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [ack, setAck] = useState(false);
  const [staleNote, setStaleNote] = useState(false);

  const draft: ExtensionParams = {
    unit_type_id: unitTypeId,
    ...(until ? { until } : {}),
    weekend_pct: weekendPct,
    open_closed: openClosed,
    ...(Object.keys(overrides).length
      ? { months: Object.entries(overrides).map(([month, o]) => ({ month, ...o })) }
      : {}),
  };
  const [committed, setCommitted] = useState<ExtensionParams>(draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(committed);

  const preview = useQuery({
    queryKey: ["extension-preview", committed],
    queryFn: () => api.previewExtension(committed),
    enabled: open,
    gcTime: 0,
    staleTime: 0,
  });
  const apply = useMutation({
    mutationFn: () => api.applyExtension(committed, preview.data?.fingerprint ?? ""),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["calendar"] });
      qc.invalidateQueries({ queryKey: ["horizon-status"] });
    },
    onError: (e: Error) => {
      if (e.message === trServer(STALE_ES)) {
        setStaleNote(true);
        setAck(false);
        preview.refetch();
      }
    },
  });

  const close = () => {
    apply.reset();
    setAck(false);
    setStaleNote(false);
    onClose();
  };
  const setOverride = (month: string, patch: Partial<Override>, current: Override) =>
    setOverrides((o) => ({ ...o, [month]: { ...current, ...o[month], ...patch } }));

  const data = preview.data;
  const result = apply.data;

  return (
    <Dialog open={open} onClose={close} className="max-w-3xl">
      <h2 className="text-lg font-bold">{result ? t.resultTitle : t.title}</h2>
      {result ? (
        <ResultView result={result} />
      ) : (
        <>
          <p className="mt-1 text-sm text-muted-foreground">{t.intro}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">{t.until}</span>
              <Input
                type="date"
                value={until}
                max={maxUntil}
                onChange={(e) => setUntil(e.target.value)}
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="text-muted-foreground">{t.weekendPct}</span>
              <Input
                type="number"
                min={0}
                max={50}
                value={weekendPct}
                onChange={(e) => setWeekendPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
              />
            </label>
            <label className="flex items-start gap-2 text-sm sm:pt-6">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={openClosed}
                onChange={(e) => setOpenClosed(e.target.checked)}
              />
              <span>
                {t.openClosed}
                <span className="block text-muted-foreground">{t.openClosedHint}</span>
              </span>
            </label>
          </div>

          {preview.isLoading ? (
            <Skeleton className="mt-3 h-48 w-full" />
          ) : preview.isError ? (
            <p className="mt-3 text-sm text-danger">{(preview.error as Error).message}</p>
          ) : data && data.months.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{t.nothing}</p>
          ) : data ? (
            <>
              <div className="mt-3 max-h-[45vh] overflow-y-auto rounded-md border border-border">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-card text-left text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1.5 font-medium">{t.include}</th>
                      <th className="px-2 py-1.5 font-medium">{t.colMonth}</th>
                      <th className="px-2 py-1.5 font-medium">{t.colPrice}</th>
                      <th className="hidden px-2 py-1.5 font-medium sm:table-cell">{t.colNights}</th>
                      <th className="hidden px-2 py-1.5 font-medium sm:table-cell">{t.colDetail}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.months.map((mo) => {
                      const current: Override = {
                        price: mo.price === null ? null : Number(mo.price),
                        included: mo.included,
                      };
                      const ov = { ...current, ...overrides[mo.month] };
                      const detail = (
                        <span className="flex flex-col gap-0.5">
                          {mo.weekday_price !== null && <span>{formatCOP(mo.weekday_price)}</span>}
                          {mo.weekend_price !== null && mo.weekend_price !== mo.weekday_price && (
                            <span>{t.weekendShort(formatCOP(mo.weekend_price))}</span>
                          )}
                          {mo.to_open > 0 && <span className="text-success">{t.toOpen(mo.to_open)}</span>}
                          {mo.kept_closed > 0 && (
                            <span className="text-muted-foreground">{t.keptClosed(mo.kept_closed)}</span>
                          )}
                          {mo.clipped_min > 0 && (
                            <span className="text-accent">{t.clippedMin(mo.clipped_min)}</span>
                          )}
                          {mo.clipped_max > 0 && (
                            <span className="text-accent">{t.clippedMax(mo.clipped_max)}</span>
                          )}
                        </span>
                      );
                      return (
                        <tr
                          key={mo.month}
                          className={`border-t border-border align-top ${ov.included ? "" : "text-muted-foreground"}`}
                        >
                          <td className="px-2 py-1.5">
                            <input
                              type="checkbox"
                              checked={ov.included}
                              aria-label={`${t.include} ${label(mo.month)}`}
                              onChange={(e) => setOverride(mo.month, { included: e.target.checked }, current)}
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <span className="whitespace-nowrap">{label(mo.month)}</span>
                            {/* En celular no caben cinco columnas: noches y detalle van aquí. */}
                            <span className="mt-0.5 block text-xs sm:hidden">
                              {m.common.nights(mo.nights)}
                              {detail}
                            </span>
                          </td>
                          <td className="px-2 py-1.5">
                            <Input
                              type="number"
                              min={1}
                              step={1000}
                              className="h-9 w-[5.5rem] px-2 sm:w-28 sm:px-3.5"
                              value={ov.price ?? ""}
                              disabled={!ov.included}
                              onChange={(e) =>
                                setOverride(
                                  mo.month,
                                  { price: e.target.value === "" ? null : Number(e.target.value) },
                                  current,
                                )
                              }
                            />
                            {mo.proposed_price !== null && (
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                {t.proposed(formatCOP(mo.proposed_price))}
                              </span>
                            )}
                          </td>
                          <td className="hidden px-2 py-1.5 sm:table-cell">{mo.nights}</td>
                          <td className="hidden px-2 py-1.5 sm:table-cell">
                            {detail}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                {data.closed_priced > 0 && data.first_closed_priced && (
                  <p className="text-accent">
                    {t.closedPricedNote(data.closed_priced, dateWithYear(data.first_closed_priced), cm)}
                  </p>
                )}
                <p>{data.min_price ? t.minNote(formatCOP(data.min_price)) : t.noMin}</p>
                <p className="text-sm text-foreground">{t.totals(data.total_nights, data.total_to_open)}</p>
              </div>
            </>
          ) : null}

          {dirty && <p className="mt-2 text-xs text-accent">{t.editedHint}</p>}
          {staleNote && <p className="mt-2 text-xs text-accent">{t.stale(cm)}</p>}
          {apply.isError && apply.error.message !== trServer(STALE_ES) && (
            <p className="mt-2 text-xs text-danger">{apply.error.message}</p>
          )}

          {data && data.total_nights > 0 && !dirty && (
            <label className="mt-3 flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} />
              <span>{t.confirmCheck(data.total_nights)}</span>
            </label>
          )}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              {t.cancel}
            </Button>
            <Button
              variant="secondary"
              disabled={!dirty || preview.isFetching}
              onClick={() => {
                setAck(false);
                setStaleNote(false);
                setCommitted(draft);
              }}
            >
              {t.refresh}
            </Button>
            <Button
              disabled={!data || data.total_nights === 0 || dirty || !ack || apply.isPending || preview.isFetching}
              onClick={() => apply.mutate()}
            >
              {t.confirm}
            </Button>
          </div>
        </>
      )}
      {result && (
        <div className="mt-4 flex justify-end">
          <Button onClick={close}>{t.close}</Button>
        </div>
      )}
    </Dialog>
  );
}

function ResultView({ result }: { result: ExtensionResult }) {
  const { m } = useI18n();
  const t = m.extension;
  const cm = useManagerName();
  const statusLabel = { applied: t.statusApplied, failed: t.statusFailed, skipped: t.statusSkipped };
  return (
    <>
      <p className="mt-1 text-sm">{t.resultSummary(result.applied_nights, result.opened_nights)}</p>
      {result.not_opened_nights > 0 && (
        <div className="mt-3 rounded-md bg-accent-subtle p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold text-accent">
            <AlertTriangle size={16} className="shrink-0" aria-hidden /> {t.notOpenedTitle}
          </p>
          <p className="mt-1 text-muted-foreground">{t.notOpenedText(result.not_opened_nights, cm)}</p>
        </div>
      )}
      <ul className="mt-3 space-y-1 text-xs">
        {result.months.map((r) => (
          <li key={r.month} className="flex flex-wrap gap-2">
            <span className="w-32">{label(r.month)}</span>
            <span className={STATUS_CLASS[r.status]}>{statusLabel[r.status]}</span>
            {r.status === "applied" && (
              <span className="text-muted-foreground">{t.resultSummary(r.nights, r.opened)}</span>
            )}
            {r.not_opened > 0 && <span className="text-accent">{t.monthNotOpened(r.not_opened)}</span>}
            {r.detail && r.not_opened === 0 && (
              <span className={r.status === "applied" ? "text-accent" : "text-danger"}>
                {trServer(r.detail)}
              </span>
            )}
          </li>
        ))}
      </ul>
      {result.failed_months > 0 && <p className="mt-2 text-xs text-accent">{t.failedNote}</p>}
    </>
  );
}
