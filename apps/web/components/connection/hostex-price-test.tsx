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
import { formatMoney, ymd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { trServer } from "@/lib/i18n/server-messages";
import type { HostexDemoPrice, HostexScenario } from "@/lib/types";

const SCENARIOS: HostexScenario[] = ["ok", "slow", "partial", "currency"];
const BADGE = {
  confirmed: "success", pending: "warning", rejected: "danger", not_sent: "danger", skipped: "muted",
} as const;

const inDays = (n: number) => {
  const d = new Date();
  return ymd(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + n)));
};

/** Feature 065: probar el envío de precios contra un Hostex de ejemplo. Solo en el ambiente de pruebas. */
export function HostexPriceTest() {
  const { m, lang } = useI18n();
  const t = m.hostex.priceTest;
  const [price, setPrice] = useState("350000");
  const [from, setFrom] = useState(() => inDays(7));
  const [to, setTo] = useState(() => inDays(9));
  const [scenario, setScenario] = useState<HostexScenario>("ok");
  const send = useMutation({
    mutationFn: () => api.hostexDemoPrice({ price: Number(price), date_from: from, date_to: to, scenario }),
    onError: (e: Error) => toast.error(e.message),
  });
  // Un resultado de otros datos confundiría: cambiar algo lo quita.
  const edit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    send.reset();
  };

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
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t.price}><MoneyInput value={price} onValue={edit(setPrice)} required /></Field>
          <Field label={t.from}>
            <Input type="date" value={from} min={inDays(0)} onChange={(e) => edit(setFrom)(e.target.value)} required />
          </Field>
          <Field label={t.to}>
            <Input type="date" value={to} min={from} onChange={(e) => edit(setTo)(e.target.value)} required />
          </Field>
        </div>
        <Field label={t.scenario}>
          <select className={SELECT} value={scenario} onChange={(e) => edit(setScenario)(e.target.value as HostexScenario)}>
            {SCENARIOS.map((s) => <option key={s} value={s}>{t.scenarios[s]}</option>)}
          </select>
        </Field>
        <Button type="submit" disabled={!Number(price) || !from || !to || send.isPending}>
          {send.isPending ? t.sending : t.send}
        </Button>
      </form>
      <div aria-live="polite">{send.data && <Result r={send.data} lang={lang} />}</div>
    </section>
  );
}

function Result({ r, lang }: { r: HostexDemoPrice; lang: ReturnType<typeof useI18n>["lang"] }) {
  const { m } = useI18n();
  const t = m.hostex.priceTest;
  if (!r.sent) {
    return (
      <div className="rounded-md bg-accent-subtle px-3 py-2 text-sm text-accent">
        <p className="font-semibold">{t.notSent}</p>
        <p className="mt-0.5">{trServer(r.detail, lang)}</p>
      </div>
    );
  }
  const partial = r.listings.some((x) => x.status === "rejected" || x.status === "not_sent");
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">
        {partial ? t.partial : r.confirmed ? t.confirmed(r.nights) : t.pending}
      </p>
      <ul className={ROWS}>
        {r.listings.map((x, i) => (
          <li key={i} className="space-y-0.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span>
                {channelName(m, x.channel)}
                {x.ratio && <span className="text-xs text-muted-foreground"> · {m.hostex.ratio(x.ratio)}</span>}
              </span>
              <Badge variant={BADGE[x.status]}>{t.status[x.status]}</Badge>
            </div>
            <p className="tabular-nums text-muted-foreground">
              {x.sent
                ? t.change(formatMoney(x.before, x.currency, lang), formatMoney(x.sent, x.currency, lang),
                    formatMoney(x.after, x.currency, lang))
                : t.untouched(formatMoney(x.after, x.currency, lang))}
            </p>
            {x.detail && <p className="text-xs text-danger">{trServer(x.detail, lang)}</p>}
          </li>
        ))}
      </ul>
      {/* Con un canal rechazado no se dice «sin diferencias»: la sincronización lee solo el de referencia. */}
      {!partial && (
        <p className="text-sm text-muted-foreground">
          {(r.matches ? t.matches : t.differs)(formatMoney(r.read_back ?? null, "COP", lang))}
        </p>
      )}
    </div>
  );
}
