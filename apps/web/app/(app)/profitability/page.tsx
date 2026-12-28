"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { Fragment, useEffect, useState } from "react";
import { toast } from "sonner";
import { UnitGate } from "@/components/account/unit-gate";
import { Kpi, KpiStrip } from "@/components/dashboard/kpi";
import { NetChart } from "@/components/profitability/net-chart";
import { Button } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveUnit } from "@/lib/active-unit";
import { api } from "@/lib/api";
import { formatCOP, monthLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Profitability, ProfitabilityMonth } from "@/lib/types";
import { cn } from "@/lib/utils";

// Rentabilidad mensual (feature 042): renta corta frente a un arriendo tradicional.
export default function ProfitabilityPage() {
  return (
    <UnitGate>
      <ProfitabilityContent />
    </UnitGate>
  );
}

const toNum = (v: string) => (v === "" ? null : Number(v));

function ProfitabilityContent() {
  const { m, lang } = useI18n();
  const t = m.profitability;
  const [unitTypeId] = useActiveUnit();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["profitability", unitTypeId], queryFn: () => api.profitability(unitTypeId) });
  const [rent, setRent] = useState("");
  const [fixed, setFixed] = useState("");
  const [cleaning, setCleaning] = useState("");

  useEffect(() => {
    const s = q.data?.settings;
    if (!s) return;
    setRent(s.reference_rent != null ? String(s.reference_rent) : "");
    setFixed(s.fixed_costs != null ? String(s.fixed_costs) : "");
    setCleaning(s.cleaning_per_stay != null ? String(s.cleaning_per_stay) : "");
  }, [q.data?.settings]);

  const save = useMutation({
    mutationFn: () =>
      api.saveProfitabilitySettings({
        unit_type_id: unitTypeId, reference_rent: toNum(rent), fixed_costs: toNum(fixed),
        cleaning_per_stay: toNum(cleaning),
      }),
    onSuccess: (data) => {
      qc.setQueryData(["profitability", unitTypeId], data);
      toast.success(t.saved);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading) return <Skeleton className="h-96" />;
  const d = q.data;
  if (!d) return null;
  const s = d.summary;
  const money = (v: number | null | undefined) => (v == null ? "·" : formatCOP(v, lang));
  const label = (key: string) => {
    const [y, mo] = key.split("-").map(Number);
    return monthLabel(y, mo - 1, lang);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t.intro}</p>
      </div>

      <KpiStrip className="lg:grid-cols-4">
        <Kpi label={t.netAvg} value={money(s.net_monthly_avg)} hint={t.last12} />
        {/* Feature 050: sin arriendo de referencia, la tarjeta lleva a llenarlo. */}
        <Kpi
          label={t.vsRent}
          value={s.rent_monthly == null ? "·" : money(s.net_monthly_avg - s.rent_monthly)}
          hint={s.rent_monthly == null ? t.noRent : `${money(s.rent_monthly)} / ${m.profitability.month.toLowerCase()}`}
          href={s.rent_monthly == null ? "#profit-settings" : undefined}
        />
        <Kpi label={t.occupancy} value={`${s.occupancy} %`} hint={t.last12} href="/calendar" />
        <Kpi
          label={t.breakeven}
          value={s.breakeven_nights == null ? "·" : String(s.breakeven_nights)}
          hint={s.breakeven_nights == null ? t.noRent : t.breakevenHint(s.breakeven_nights)}
          href={s.breakeven_nights == null ? "#profit-settings" : undefined}
        />
      </KpiStrip>

      <Card className="space-y-4 @container">
        <h2 className="text-lg font-bold">{t.byMonth}</h2>
        {d.months.every((r) => r.nights === 0) ? (
          <p className="text-sm text-muted-foreground">{t.empty}</p>
        ) : (
          <NetChart months={d.months} rent={s.rent_monthly} />
        )}

        {/* Ancho: tabla completa. Celular: una fila por mes que se abre con el detalle. */}
        <table className="hidden w-full text-sm tabular-nums @[52rem]:table">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-2 pr-2 font-medium">{t.month}</th>
              <th className="px-2 py-2 text-right font-medium">{t.nights}</th>
              <th className="px-2 py-2 text-right font-medium">{t.gross}</th>
              <th className="px-2 py-2 text-right font-medium">{t.commission}</th>
              <th className="px-2 py-2 text-right font-medium">{t.costs}</th>
              <th className="px-2 py-2 text-right font-medium">{t.net}</th>
              <th className="py-2 pl-2 text-right font-medium">{t.diff}</th>
            </tr>
          </thead>
          <tbody>
            {d.months.map((r) => (
              <tr key={r.month} className="border-t border-border">
                <td className="py-2 pr-2">
                  <Link href={`/calendar?month=${r.month}`} className="font-semibold text-primary hover:underline">
                    {label(r.month)}
                  </Link>
                  <MonthTags r={r} />
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right">
                  {r.nights} <span className="text-muted-foreground">({r.occupancy} %)</span>
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right">{money(r.gross)}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right">{money(r.commission)}</td>
                <td className="whitespace-nowrap px-2 py-2 text-right" title={r.utilities_estimated ? t.utilitiesEst : undefined}>
                  {money(r.cleaning + r.fixed + r.utilities)}
                  {r.utilities_estimated && <span className="text-muted-foreground">*</span>}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right font-semibold">{money(r.net)}</td>
                <td className={cn("whitespace-nowrap py-2 pl-2 text-right", tone(r.vs_rent))}>{money(r.vs_rent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="divide-y divide-border border-y border-border text-sm tabular-nums @[52rem]:hidden">
          {d.months.map((r) => (
            <li key={r.month}>
              <details className="group">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-2 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0">
                    <span className="block font-semibold">{label(r.month)}</span>
                    <span className="block text-xs text-muted-foreground">
                      {m.common.nights(r.nights)} ({r.occupancy} %)<MonthTags r={r} />
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-semibold">
                    {money(r.net)}
                    <ChevronDown size={16} className="text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
                  </span>
                </summary>
                <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 pb-3">
                  {([
                    [t.gross, money(r.gross), ""],
                    [t.commission, money(r.commission), ""],
                    [t.costs, `${money(r.cleaning + r.fixed + r.utilities)}${r.utilities_estimated ? "*" : ""}`, ""],
                    [t.net, money(r.net), "font-semibold"],
                    [t.diff, money(r.vs_rent), tone(r.vs_rent)],
                  ] as const).map(([k, v, c]) => (
                    <Fragment key={k}>
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className={cn("text-right", c)}>{v}</dd>
                    </Fragment>
                  ))}
                  <dd className="col-span-2 pt-1">
                    <Link href={`/calendar?month=${r.month}`} className="font-semibold text-primary hover:underline">
                      {m.common.goCalendar}
                    </Link>
                  </dd>
                </dl>
              </details>
            </li>
          ))}
        </ul>
        <p className="max-w-prose text-xs text-muted-foreground">
          {t.costsHint} {d.months.some((r) => r.utilities_estimated) && <>* {t.utilitiesEst}. </>}
          {s.estimated && <>{t.estimatedHint} </>}
          {t.usdNote}
        </p>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card id="profit-settings" className="scroll-mt-20 space-y-4">
          <div>
            <h2 className="text-lg font-bold">{t.settingsTitle}</h2>
            <CardDescription>{t.settingsHint}</CardDescription>
          </div>
          {([
            [t.rent, rent, setRent],
            [t.fixed, fixed, setFixed],
            [t.cleaning, cleaning, setCleaning],
          ] as const).map(([lbl, val, set]) => (
            <Field key={lbl} label={lbl}>
              <MoneyInput value={val} onValue={set} />
            </Field>
          ))}
          <Button onClick={() => save.mutate()} disabled={save.isPending}>{t.save}</Button>
        </Card>
        <UtilitiesCard unitTypeId={unitTypeId} bills={d.utility_bills} />
      </div>
    </div>
  );
}

const tone = (v: number | null) => (v == null ? "" : v >= 0 ? "text-success" : "text-danger");

function MonthTags({ r }: { r: ProfitabilityMonth }) {
  const { m } = useI18n();
  const t = m.profitability;
  return (
    <span className="text-xs font-normal text-muted-foreground">
      {r.estimated && ` · ${t.estimated}`}
      {r.future && ` · ${t.future}`}
    </span>
  );
}

// Feature 052: facturas de servicios mes a mes (agua-energía-gas e internet).
function UtilitiesCard({ unitTypeId, bills }: { unitTypeId: number; bills: Profitability["utility_bills"] }) {
  const { m, lang } = useI18n();
  const t = m.profitability;
  const qc = useQueryClient();
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const [utilities, setUtilities] = useState("");
  const [internet, setInternet] = useState("");
  useEffect(() => {
    const of = (kind: string) => bills.find((b) => b.month === month && b.kind === kind)?.amount;
    const u = of("utilities");
    const i = of("internet");
    setUtilities(u != null ? String(u) : "");
    setInternet(i != null ? String(i) : "");
  }, [month, bills]);
  const save = useMutation({
    mutationFn: () =>
      api.saveUtilities({
        unit_type_id: unitTypeId, month,
        utilities: utilities === "" ? null : Number(utilities),
        internet: internet === "" ? null : Number(internet),
      }),
    onSuccess: (data) => {
      qc.setQueryData(["profitability", unitTypeId], data);
      toast.success(t.utilitiesSaved);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const byMonth = new Map<string, { utilities?: number; internet?: number }>();
  for (const b of bills) byMonth.set(b.month, { ...byMonth.get(b.month), [b.kind]: b.amount });
  const label = (key: string) => {
    const [y, mo] = key.split("-").map(Number);
    return monthLabel(y, mo - 1, lang);
  };
  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{t.utilitiesTitle}</h2>
        <CardDescription>{t.utilitiesHint}</CardDescription>
      </div>
      <Field label={t.utilitiesMonth}>
        <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.utilitiesBill}><MoneyInput value={utilities} onValue={setUtilities} /></Field>
        <Field label={t.internetBill}><MoneyInput value={internet} onValue={setInternet} /></Field>
      </div>
      <Button onClick={() => save.mutate()} disabled={save.isPending}>{t.save}</Button>
      {byMonth.size === 0 ? (
        <p className="text-sm text-muted-foreground">{t.utilitiesNone}</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border text-sm">
          {[...byMonth.entries()].slice(0, 12).map(([key, v]) => (
            <li key={key}>
              <button type="button" onClick={() => setMonth(key)} aria-current={key === month ? "true" : undefined}
                className={cn("w-full px-2 py-2.5 text-left transition-colors",
                  key === month ? "bg-primary-subtle" : "hover:bg-muted")}>
                <span className="block font-semibold">{label(key)}</span>
                <span className="block text-xs text-muted-foreground">
                  {v.utilities != null && `${t.utilitiesBill}: ${formatCOP(v.utilities, lang)}`}
                  {v.utilities != null && v.internet != null && " · "}
                  {v.internet != null && `${t.internetBill}: ${formatCOP(v.internet, lang)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
