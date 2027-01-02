"use client";

import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ROWS } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { channelName } from "@/lib/channel";
import { formatMoney, rangeLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { trServer } from "@/lib/i18n/server-messages";
import type { HostexDemoSwitch, HostexStay, HostexSwitchCase } from "@/lib/types";

const BADGE = { number: "success", dates: "success", new: "muted", kept: "warning" } as const;

/** Feature 067: qué pasa con las reservas al cambiar a Hostex. Solo en el ambiente de pruebas. */
export function HostexSwitchTest() {
  const { m } = useI18n();
  const t = m.hostex.switchTest;
  const run = useMutation({ mutationFn: api.hostexDemoSwitch, onError: (e: Error) => toast.error(e.message) });
  return (
    <section className="space-y-4 border-t border-border pt-4">
      <div>
        <h3 className="font-bold">{t.title}</h3>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t.hint}</p>
      </div>
      <Button onClick={() => run.mutate()} disabled={run.isPending}>{run.isPending ? t.running : t.run}</Button>
      <div aria-live="polite">{run.data && <Result r={run.data} />}</div>
    </section>
  );
}

function Result({ r }: { r: HostexDemoSwitch }) {
  const { m, lang } = useI18n();
  const t = m.hostex.switchTest;
  const added = r.cases.filter((c) => c.result === "new").length;
  const money = (v: string) => formatMoney(v, "COP", lang);
  const same = Number(r.past_income_before) === Number(r.past_income_after);
  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="font-semibold">
          {(r.bookings_after === r.bookings_before + added ? t.summary : t.duplicated)(r.bookings_before, r.bookings_after)}
        </p>
        <p className="mt-0.5 text-muted-foreground">
          {same ? t.income(money(r.past_income_after)) : t.incomeChanged(money(r.past_income_before), money(r.past_income_after))}
        </p>
      </div>
      <ul className={ROWS}>{r.cases.map((c) => <Case key={c.case} c={c} />)}</ul>
      {r.notices.length > 0 && (
        <div className="rounded-md bg-accent-subtle px-3 py-2 text-accent">
          <p className="font-semibold">{t.notices}</p>
          {r.notices.map((n) => <p key={n} className="mt-0.5">{trServer(n, lang)}</p>)}
        </div>
      )}
    </div>
  );
}

function Case({ c }: { c: HostexSwitchCase }) {
  const { m, lang } = useI18n();
  const t = m.hostex.switchTest;
  const dates = (s: HostexStay) => rangeLabel(s.check_in, s.check_out, lang);
  const now = dates(c.after);
  const before = c.before && dates(c.before);
  return (
    <li className="space-y-0.5 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span>{t.cases[c.case]}</span>
        <Badge variant={BADGE[c.result]}>{t.results[c.result]}</Badge>
      </div>
      <p className="text-muted-foreground">
        {channelName(m, c.channel)} · {now}
        {before && before !== now && ` (${t.was(before)})`}
        {c.after.status === "cancelled" && ` · ${t.nowCancelled}`}
        {` · ${formatMoney(c.after.amount, "COP", lang)}`}
      </p>
      <p className="text-xs text-muted-foreground">{c.alert ? t.alerts[c.alert] : t.noAlert}</p>
    </li>
  );
}
