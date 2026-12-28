"use client";

import type { PendingAction } from "@/lib/types";
import { TriangleAlert } from "lucide-react";
import { formatNumber, shortRange } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Lang } from "@/lib/i18n/core";

function money(v: string | null, lang: Lang): string {
  if (v === null) return "—";
  const n = Number(v);
  return Number.isFinite(n) ? formatNumber(n, lang) : v;
}

/** Tabla de la propuesta del asistente (feature 032): tramos, antes → después, omitidas. */
export function ActionPreview({ action }: { action: PendingAction }) {
  const { m, lang } = useI18n();
  const t = m.chat.preview;
  const p = action.preview;
  if (!p?.rows?.length) return null;
  const skipped = Object.entries(p.totals?.skipped ?? {}).filter(([, n]) => n > 0);
  const rows = p.rows.slice(0, 12);
  return (
    <div className="space-y-2 text-sm">
      <table className="w-full text-left tabular-nums">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th className="pb-1 pr-2 font-medium">{t.dates}</th>
            <th className="pb-1 pr-2 text-right font-medium">{t.nights}</th>
            <th className="pb-1 pr-2 text-right font-medium">{t.before}</th>
            <th className="pb-1 text-right font-medium">{t.after}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.from}-${r.to}-${r.new}`} className="border-t border-border">
              <td className="py-1.5 pr-2">{shortRange(r.from, r.to, lang)}</td>
              <td className="py-1.5 pr-2 text-right">{r.nights}</td>
              <td className="py-1.5 pr-2 text-right text-muted-foreground">{money(r.old, lang)}</td>
              <td className="py-1.5 text-right font-bold">
                {money(r.new, lang)}
                {r.note && <span className="block text-xs font-normal text-muted-foreground">{r.note}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.rows.length > rows.length && (
        <p className="text-muted-foreground">+{p.rows.length - rows.length}…</p>
      )}
      <p className="text-muted-foreground">
        {p.totals ? t.affected(p.totals.affected) : null}
        {p.currency ? ` · ${p.currency}` : ""}
      </p>
      {skipped.length > 0 && (
        <p className="text-muted-foreground">
          {t.skipped}: {skipped.map(([k, n]) => `${n} ${t.reasons[k] ?? k}`).join(", ")}
        </p>
      )}
      {(p.warnings ?? []).map((w) => (
        <Warning key={w}>{w}</Warning>
      ))}
      {action.reinforced && <Warning>{t.bigChange}</Warning>}
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-accent">
      <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> <span>{children}</span>
    </p>
  );
}
