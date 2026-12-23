"use client";

import { PanelSection } from "@/components/calendar/panel-section";
import { Badge } from "@/components/ui/badge";
import { formatCOP, shortRange } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { CalendarDay } from "@/lib/types";

export interface ChannelPrice {
  name: string;
  value: number;
  note: string;
}

/** Encabezado del panel: qué fechas elegiste, cómo están y a cuánto. */
export function SelectionSummary({
  selection,
  days,
  isBooked,
  channelPrices,
}: {
  selection: { from: string; to: string };
  days: CalendarDay[]; // solo los días elegidos
  isBooked: (day: string) => boolean;
  channelPrices: ChannelPrice[] | null;
}) {
  const { m, lang } = useI18n();
  const nights =
    Math.round(
      (Date.parse(`${selection.to}T00:00:00Z`) - Date.parse(`${selection.from}T00:00:00Z`)) / 86_400_000,
    ) + 1;
  const prices = days.flatMap((d) => (d.effective_price ? [Number(d.effective_price)] : []));
  const lo = prices.length ? Math.min(...prices) : null;
  const hi = prices.length ? Math.max(...prices) : null;
  // Con una promoción activa la noche se vende a menos que su precio base: se dicen los dos.
  const base = days.length === 1 && days[0].base_price ? Number(days[0].base_price) : null;
  const states = new Set(
    days.map((d) =>
      d.is_blocked ? "blocked" : isBooked(d.date) || d.available === 0 ? "booked" : "free",
    ),
  );
  const state = states.size === 1 ? [...states][0] : null;
  const weekday = new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" }).format(
    new Date(`${selection.from}T00:00:00Z`),
  );
  return (
    <PanelSection>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold leading-tight">{shortRange(selection.from, selection.to, lang)}</h2>
          <p className="text-sm text-muted-foreground">{nights === 1 ? weekday : m.common.nights(nights)}</p>
        </div>
        {state && (
          <Badge variant={state === "booked" ? "success" : state === "blocked" ? "muted" : "default"}>
            {state === "booked"
              ? m.calendar.legendBooked
              : state === "blocked"
                ? m.calendar.legendBlocked
                : m.calendar.stateFree}
          </Badge>
        )}
      </div>
      {lo !== null && hi !== null && (
        <p className={`font-price leading-none tabular-nums ${lo === hi ? "text-4xl" : "text-2xl"}`}>
          {lo === hi ? formatCOP(lo, lang) : `${formatCOP(lo, lang)} – ${formatCOP(hi, lang)}`}
        </p>
      )}
      {base !== null && base !== lo && days[0].promotions.length > 0 && (
        <p className="text-sm text-muted-foreground">{m.calendar.basePrice(formatCOP(base, lang))}</p>
      )}
      {channelPrices && (
        <div className="space-y-1 text-sm">
          <h3 className="font-semibold">{m.calendar.channelPrice}</h3>
          <ul className="space-y-0.5 text-muted-foreground">
            {channelPrices.map((c) => (
              <li key={c.name} className="flex justify-between gap-2">
                <span>
                  {c.name}
                  {c.note}
                </span>
                <strong className="tabular-nums text-foreground">{formatCOP(c.value, lang)}</strong>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{m.calendar.airbnbCurrencyNote}</p>
        </div>
      )}
    </PanelSection>
  );
}
