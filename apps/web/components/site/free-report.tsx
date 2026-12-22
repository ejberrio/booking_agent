"use client";

import type { Municipality } from "@/components/site/municipality-picker";
import { formatCOP } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { LOCALE, type Lang } from "@/lib/i18n/core";

export type ReportEvent = {
  name: string;
  start_date: string;
  end_date: string;
  relevance: "high" | "medium" | "low";
  kind: string;
  location: string | null;
  base_price: string;
  suggested_price: string;
  pct: number;
};

export type ReportResponse = {
  token: string;
  municipality: Municipality;
  status: "ok" | "no_events" | "budget_exhausted";
  events: ReportEvent[];
  total_events: number;
  registration: { open: boolean; full: boolean };
};

export const REPORT_KEY = "sl_report";

export function formatDates(ev: { start_date: string; end_date: string }, lang: Lang): string {
  const f = new Intl.DateTimeFormat(LOCALE[lang], { weekday: "short", day: "numeric", month: "short" });
  const d = (s: string) => f.format(new Date(`${s}T12:00:00`));
  return ev.end_date && ev.end_date !== ev.start_date ? `${d(ev.start_date)} – ${d(ev.end_date)}` : d(ev.start_date);
}

const REL_STYLE = {
  high: "bg-danger-subtle text-danger",
  medium: "bg-accent-subtle text-accent",
  low: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
};

export function EventRow({ ev }: { ev: ReportEvent }) {
  const { m, lang } = useI18n();
  const t = m.pub.report;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div className="min-w-0 space-y-1">
        <p className="text-xs text-muted-foreground">{formatDates(ev, lang)}</p>
        <p className="font-medium leading-snug">{ev.name}</p>
        <span className={`inline-block rounded px-1.5 py-0.5 text-[11px] ${REL_STYLE[ev.relevance]}`}>
          {t.rel[ev.relevance]}
        </span>
      </div>
      <div className="text-right">
        <p className="text-xs text-muted-foreground">{t.suggested}</p>
        <p className="text-lg font-semibold">
          {formatCOP(ev.suggested_price, lang)}
          {ev.pct > 0 && <span className="ml-1 text-xs font-medium text-success">+{ev.pct}%</span>}
        </p>
        <p className="text-xs text-muted-foreground">{t.from(formatCOP(ev.base_price, lang))}</p>
      </div>
    </li>
  );
}
