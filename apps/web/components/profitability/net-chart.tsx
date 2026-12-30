"use client";

import { useState } from "react";
import { formatCOP, monthLabel, monthTick } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { ProfitabilityMonth } from "@/lib/types";
import { cn } from "@/lib/utils";

const HEIGHT = 176;

/** Neto por mes con la línea del arriendo. Una sola serie: lo que queda sobre la línea supera el
 *  arriendo. Los meses negativos bajan del cero. La tabla de abajo tiene los mismos números. */
export function NetChart({ months, rent }: { months: ProfitabilityMonth[]; rent: number | null }) {
  const { m, lang } = useI18n();
  const t = m.profitability;
  const [active, setActive] = useState<number | null>(null);
  const top = Math.max(1, rent ?? 0, ...months.map((r) => r.net));
  const bottom = Math.min(0, ...months.map((r) => r.net));
  const span = (top - bottom) * 1.04;
  const y = (v: number) => ((v - bottom) / span) * HEIGHT;
  const shown = active != null ? months[active] : null;
  const name = (key: string) => {
    const [yy, mm] = key.split("-").map(Number);
    return monthLabel(yy, mm - 1, lang);
  };

  return (
    <figure className="space-y-3">
      <figcaption className="flex min-h-10 flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {shown ? (
          <span className="text-sm text-foreground">
            {name(shown.month)}: <strong className="tabular-nums">{formatCOP(shown.net, lang)}</strong>
            {shown.vs_rent != null && (
              <span className="text-muted-foreground">
                {" · "}{shown.vs_rent >= 0 ? t.better : t.worse}
              </span>
            )}
          </span>
        ) : (
          <>
            <Key className="bg-primary">{t.net}</Key>
            {months.some((r) => r.future) && <Key className="border border-primary bg-primary-subtle">{t.future}</Key>}
            {rent != null && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-dashed border-foreground" aria-hidden />
                {t.rentLine}
              </span>
            )}
          </>
        )}
      </figcaption>
      <div aria-hidden onMouseLeave={() => setActive(null)}>
        <div className="relative flex" style={{ height: HEIGHT }}>
          {months.map((r, i) => (
            <div
              key={r.month}
              className={cn("relative h-full flex-1", active === i && "bg-muted")}
              onMouseEnter={() => setActive(i)}
              onClick={() => setActive(active === i ? null : i)}
            >
              <div
                className={cn(
                  "absolute left-1/2 w-[70%] max-w-7 -translate-x-1/2",
                  r.net >= 0 ? "rounded-t" : "rounded-b",
                  r.net < 0 ? "bg-danger" : r.future ? "border border-primary bg-primary-subtle" : "bg-primary",
                )}
                style={{ bottom: y(Math.min(0, r.net)), height: Math.max(r.net === 0 ? 0 : 2, y(Math.abs(r.net)) - y(0)) }}
              />
            </div>
          ))}
          <div className="pointer-events-none absolute inset-x-0 border-t border-field" style={{ bottom: y(0) }} />
          {rent != null && (
            <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-foreground" style={{ bottom: y(rent) }} />
          )}
        </div>
        <div className="mt-1.5 flex text-xs text-muted-foreground">
          {/* En celular no caben los 16 nombres: uno sí y uno no. */}
          {months.map((r, i) => (
            <span key={r.month} className={cn("min-w-0 flex-1 text-center", i % 2 && "invisible @2xl:visible")}>
              {monthTick(r.month, lang).slice(0, 3)}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

function Key({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("h-3 w-3 rounded-sm", className)} aria-hidden />
      {children}
    </span>
  );
}
