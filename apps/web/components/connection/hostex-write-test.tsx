"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, SELECT } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { ROWS } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { channelName } from "@/lib/channel";
import { formatMoney, rangeLabel, ymd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { trServer } from "@/lib/i18n/server-messages";
import type { HostexAction, HostexDemoDay, HostexDemoWrite, HostexScenario } from "@/lib/types";

/** Qué se puede probar y con qué respuestas de Hostex (igual que `SCENARIOS` en la API). */
const SCENARIOS: Record<HostexAction, HostexScenario[]> = {
  price: ["ok", "slow", "partial", "currency"],
  min_stay: ["ok", "slow", "partial", "stricter"],
  block: ["ok", "slow", "rejected"],
  open: ["ok", "booked", "slow"],
};
const ACTIONS = Object.keys(SCENARIOS) as HostexAction[];
const BADGE = {
  confirmed: "success", pending: "warning", rejected: "danger", not_sent: "danger", skipped: "muted",
  stricter: "warning", occupied: "warning",
} as const;

const inDays = (n: number) => {
  const d = new Date();
  return ymd(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + n)));
};

/** Features 065 y 066: probar los envíos contra un Hostex de ejemplo. Solo en el ambiente de pruebas. */
export function HostexWriteTest() {
  const { m, lang } = useI18n();
  const t = m.hostex.writeTest;
  const [action, setAction] = useState<HostexAction>("price");
  const [price, setPrice] = useState("350000");
  const [minNights, setMinNights] = useState("3");
  const [from, setFrom] = useState(() => inDays(7));
  const [to, setTo] = useState(() => inDays(9));
  const [scenario, setScenario] = useState<HostexScenario>("ok");
  const send = useMutation({
    mutationFn: () =>
      api.hostexDemoWrite({
        action, scenario, date_from: from, date_to: to,
        ...(action === "price" && { price: Number(price) }),
        ...(action === "min_stay" && { nights: Number(minNights) }),
      }),
    onError: (e: Error) => toast.error(e.message),
  });
  // Un resultado de otros datos confundiría: cambiar algo lo quita.
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    send.reset();
  };
  const pickAction = edit((a: HostexAction) => {
    setAction(a);
    setScenario("ok");
  });
  const missing = !from || !to || (action === "price" && !Number(price)) || (action === "min_stay" && !Number(minNights));

  return (
    <section className="space-y-4 border-t border-border pt-4">
      <div>
        <h3 className="font-bold">{t.title}</h3>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t.hint}</p>
      </div>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t.action}>
            <select className={SELECT} value={action} onChange={(e) => pickAction(e.target.value as HostexAction)}>
              {ACTIONS.map((a) => <option key={a} value={a}>{t.actions[a]}</option>)}
            </select>
          </Field>
          <Field label={t.scenario}>
            <select className={SELECT} value={scenario} onChange={(e) => edit(setScenario)(e.target.value as HostexScenario)}>
              {SCENARIOS[action].map((s) => <option key={s} value={s}>{t.scenarios[s]}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {action === "price" && (
            <Field label={t.price}><MoneyInput value={price} onValue={edit(setPrice)} required /></Field>
          )}
          {action === "min_stay" && (
            <Field label={t.minNights}>
              <Input
                type="number" inputMode="numeric" min={1} max={30} value={minNights}
                onChange={(e) => edit(setMinNights)(e.target.value)} required
              />
            </Field>
          )}
          <Field label={t.from}>
            <Input type="date" value={from} min={inDays(0)} onChange={(e) => edit(setFrom)(e.target.value)} required />
          </Field>
          <Field label={t.to}>
            <Input type="date" value={to} min={from} onChange={(e) => edit(setTo)(e.target.value)} required />
          </Field>
        </div>
        <Button type="submit" disabled={missing || send.isPending}>{send.isPending ? t.sending : t.send}</Button>
      </form>
      <div aria-live="polite">{send.data && <Result r={send.data} lang={lang} />}</div>
    </section>
  );
}

/** Noches seguidas a las que les pasó lo mismo, en una sola fila. */
function grouped(days: HostexDemoDay[]): (HostexDemoDay & { to: string })[] {
  const out: (HostexDemoDay & { to: string })[] = [];
  for (const d of days) {
    const last = out[out.length - 1];
    if (last && last.status === d.status && last.before === d.before && last.after === d.after) last.to = d.date;
    else out.push({ ...d, to: d.date });
  }
  return out;
}

function headline(r: HostexDemoWrite): "confirmed" | "partial" | "pending" | "occupied" | "stricter" {
  const seen = new Set([...r.listings, ...r.days].map((x) => x.status));
  if (r.confirmed) return "confirmed";
  if (seen.has("rejected") || seen.has("not_sent")) return "partial";
  return seen.has("pending") ? "pending" : seen.has("occupied") ? "occupied" : "stricter";
}

function Result({ r, lang }: { r: HostexDemoWrite; lang: ReturnType<typeof useI18n>["lang"] }) {
  const { m } = useI18n();
  const t = m.hostex.writeTest;
  if (!r.sent) {
    return (
      <div className="rounded-md bg-accent-subtle px-3 py-2 text-sm text-accent">
        <p className="font-semibold">{t.notSent}</p>
        <p className="mt-0.5">{trServer(r.detail, lang)}</p>
      </div>
    );
  }
  const head = headline(r);
  const stay = r.action === "min_stay";
  const value = (v: string, currency: string | null) => (stay ? t.stay(Number(v)) : formatMoney(v, currency, lang));
  const door = (open: boolean) => (open ? t.isOpen : t.isClosed);
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">{head === "confirmed" ? t.confirmed[r.action](r.nights) : t[head]}</p>
      <ul className={ROWS}>
        {r.listings.map((x, i) => (
          <li key={i} className="space-y-0.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span>
                {channelName(m, x.channel)}
                {x.ratio && !stay && <span className="text-xs text-muted-foreground"> · {m.hostex.ratio(x.ratio)}</span>}
              </span>
              <Badge variant={BADGE[x.status]}>{t.status[x.status]}</Badge>
            </div>
            <p className="tabular-nums text-muted-foreground">
              {x.sent
                ? t.change(value(x.before, x.currency), value(x.sent, x.currency), value(x.after, x.currency))
                : (stay ? t.untouchedStay : t.untouched)(value(x.after, x.currency))}
            </p>
            {x.detail && <p className="text-xs text-danger">{trServer(x.detail, lang)}</p>}
          </li>
        ))}
        {grouped(r.days).map((d) => (
          <li key={d.date} className="space-y-0.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span>{rangeLabel(d.date, d.to, lang)}</span>
              <Badge variant={BADGE[d.status]}>{t.status[d.status]}</Badge>
            </div>
            <p className="text-muted-foreground">{t.night(door(d.before), door(d.after))}</p>
          </li>
        ))}
      </ul>
      {/* Si un canal lo rechazó, la causa ya está en su fila. */}
      {r.detail && head !== "partial" && <p className="text-sm text-muted-foreground">{trServer(r.detail, lang)}</p>}
      {/* Con un canal rechazado no se dice «sin diferencias»: la sincronización lee solo el de referencia. */}
      {r.read_back && head !== "partial" && (
        <p className="text-sm text-muted-foreground">
          {(r.matches ? t.matches : t.differs)(formatMoney(r.read_back, "COP", lang))}
        </p>
      )}
    </div>
  );
}
