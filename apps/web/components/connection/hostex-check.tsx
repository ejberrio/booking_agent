"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { HostexSwitchTest } from "@/components/connection/hostex-switch-test";
import { HostexWriteTest } from "@/components/connection/hostex-write-test";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ROWS } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { channelName } from "@/lib/channel";
import { formatMoney, shortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { trServer } from "@/lib/i18n/server-messages";
import type { Lang } from "@/lib/i18n/core";
import type { HostexListing, HostexProperty } from "@/lib/types";

// Versión nueva de Hostex: Settings → API & webhooks.
const HOSTEX_URL = "https://app.hostex.ai/";

/** Feature 063: qué recibiría StayLever desde Hostex. Solo lectura y solo para el administrador. */
export function HostexCheck() {
  const { m, lang } = useI18n();
  const t = m.hostex;
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: api.me, staleTime: 5 * 60_000 });
  const admin = Boolean(me.data?.user.is_platform_admin);
  const status = useQuery({ queryKey: ["hostex"], queryFn: api.hostexStatus, enabled: admin });
  const [token, setToken] = useState("");
  const check = useMutation({
    mutationFn: (value: string | null) => api.checkHostex(value),
    onSuccess: () => {
      setToken("");
      qc.invalidateQueries({ queryKey: ["hostex"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!admin || !status.data) return null;
  const { sandbox, has_token: saved } = status.data;
  const report = check.data;

  const form = (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (token.trim()) check.mutate(token.trim());
      }}
    >
      <Field label={t.tokenLabel} hint={t.tokenHint}>
        <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off"
          spellCheck={false} />
      </Field>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button type="submit" variant={saved ? "secondary" : undefined} disabled={!token.trim() || check.isPending}>
          {check.isPending ? t.checking : t.check}
        </Button>
        <a href={HOSTEX_URL} target="_blank" rel="noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
          {t.open} <ExternalLink size={14} aria-hidden />
        </a>
      </div>
    </form>
  );

  return (
    <Card className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">{t.title}</h2>
          <Badge variant="muted">{t.badge}</Badge>
        </div>
        <CardDescription className="mt-1 max-w-prose">{t.hint}</CardDescription>
      </div>
      {sandbox && <p className="rounded-md bg-accent-subtle px-3 py-2 text-sm text-accent">{t.sandbox}</p>}
      {saved ? (
        <>
          <Button onClick={() => check.mutate(null)} disabled={check.isPending}>
            {check.isPending ? t.checking : t.recheck}
          </Button>
          <details className="text-sm">
            <summary className="min-h-10 cursor-pointer py-2 font-semibold text-muted-foreground">{t.otherToken}</summary>
            {form}
          </details>
        </>
      ) : (
        form
      )}

      {report && (
        <div className="space-y-5 border-t border-border pt-4" aria-live="polite">
          {report.unread.length > 0 && (
            <div className="rounded-md bg-accent-subtle px-3 py-2 text-sm text-accent">
              <p className="font-semibold">{t.unreadTitle}</p>
              <ul className="mt-1 space-y-0.5">
                {report.unread.map((u) => <li key={u.part}>{t.parts[u.part] ?? u.part}: {trServer(u.detail, lang)}</li>)}
              </ul>
            </div>
          )}
          {report.channels && <div>
            <h3 className="text-sm font-semibold">{t.channelsTitle}</h3>
            {report.channels.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">{t.noChannels}</p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {report.channels.map((c, i) => (
                  <li key={i} className="flex items-center gap-2">
                    {channelName(m, c.channel)}
                    <Badge variant={c.status === "active" ? "success" : "warning"}>
                      {t.channelStatus[c.status] ?? t.channelStatus.unknown}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </div>}
          {report.properties.length === 0 && <p className="text-sm text-muted-foreground">{t.noProperties}</p>}
          {report.properties.map((p) => <Property key={p.id} p={p} days={report.window_nights} />)}
        </div>
      )}
      {sandbox && <HostexWriteTest />}
      {sandbox && <HostexSwitchTest />}
    </Card>
  );
}

function Property({ p, days }: { p: HostexProperty; days: number }) {
  const { m, lang } = useI18n();
  const t = m.hostex;
  const b = p.bookings;
  return (
    <section className="space-y-3">
      <h3 className="font-bold">
        {p.name} {p.currency && <span className="text-xs font-normal text-muted-foreground">· {p.currency}</span>}
      </h3>
      {p.listings.length > 0 && (
        <div>
          <p className="text-sm font-semibold">{t.pricesTitle(days)}</p>
          <ul className={`mt-1 ${ROWS}`}>
            {p.listings.map((x, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
                <span>
                  {channelName(m, x.channel)}
                  <span className="text-xs text-muted-foreground">
                    {" "}· {x.currency ?? t.noCurrency}{x.reference && p.listings.length > 1 && ` · ${t.reference}`}
                  </span>
                </span>
                <span className="tabular-nums">{range(x, lang)}</span>
                <span className="w-full text-xs text-muted-foreground">
                  {t.priced(x.priced, x.nights)}
                  {x.readonly ? ` · ${t.readonly}` : x.ratio && ` · ${t.ratio(x.ratio)}`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ul className="space-y-1 text-sm">
        {p.nights > 0 && <li>{t.free(p.free_nights, p.nights)}</li>}
        {b && <li>{t.upcoming(b.upcoming)}{b.next_check_in && `, ${t.next(shortDate(b.next_check_in, lang))}`}</li>}
        {b && (
          <li className="text-muted-foreground">
            {t.past(b.past)} · {t.cancelled(b.cancelled)} · {t.withAmount(b.with_amount, b.upcoming + b.past)}
          </li>
        )}
      </ul>
      {p.flags.length > 0 && (
        <ul className="space-y-1.5 text-sm text-accent">
          {p.flags.map((f) => (
            <li key={f} className="flex gap-2">
              <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {t.flags[f] ?? f}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function range(x: HostexListing, lang: Lang): string {
  if (!x.min_price) return "—";
  const low = formatMoney(x.min_price, x.currency, lang);
  return x.min_price === x.max_price ? low : `${low} – ${formatMoney(x.max_price, x.currency, lang)}`;
}
