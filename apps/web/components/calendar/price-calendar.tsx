"use client";

import { Percent, StickyNote, Tag } from "lucide-react";
import { useMemo, useState } from "react";
import type { CalendarDay } from "@/lib/types";
import { formatCOP, shortDate, weekdayShortNames, ymd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface Props {
  year: number;
  month: number; // 0-11
  days: CalendarDay[];
  selection: { from: string; to: string } | null;
  onSelect: (from: string, to: string) => void;
  suggestionDates?: Set<string>;
  nativeDealDates?: Set<string>;
  noteDates?: Set<string>;
  /** Noches con reserva confirmada (de /bookings); prima sobre el inventario. */
  bookedDates?: Set<string>;
}

export function PriceCalendar({
  year,
  month,
  days,
  selection,
  onSelect,
  suggestionDates,
  nativeDealDates,
  noteDates,
  bookedDates,
}: Props) {
  const { m, lang } = useI18n();
  const weekdays = weekdayShortNames(lang);
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const [dragStart, setDragStart] = useState<string | null>(null);
  const [dragEnd, setDragEnd] = useState<string | null>(null);

  const prices = days
    .map((d) => (d.effective_price ? Number(d.effective_price) : null))
    .filter((p): p is number => p !== null);
  const min = prices.length ? Math.min(...prices) : 0;
  const max = prices.length ? Math.max(...prices) : 1;

  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Lunes=0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => ymd(new Date(Date.UTC(year, month, i + 1)))),
  ];

  function inRange(date: string): boolean {
    const a = dragStart ?? selection?.from;
    const b = dragEnd ?? selection?.to;
    if (!a || !b) return false;
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    return date >= lo && date <= hi;
  }

  function commit() {
    if (dragStart && dragEnd) {
      const lo = dragStart < dragEnd ? dragStart : dragEnd;
      const hi = dragStart < dragEnd ? dragEnd : dragStart;
      onSelect(lo, hi);
    }
    setDragStart(null);
    setDragEnd(null);
  }

  const today = todayLocal();

  return (
    <div
      // Los tamaños dependen del ancho del calendario, no del de la ventana.
      className="@container select-none"
      onPointerUp={commit}
      onPointerLeave={commit}
      onPointerCancel={() => {
        // Un deslizamiento para bajar la página no es una selección.
        setDragStart(null);
        setDragEnd(null);
      }}
    >
      <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground @md:gap-1.5">
        {weekdays.map((w, i) => (
          <div key={i} className="truncate">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 @md:gap-1.5">
        {cells.map((date, i) => {
          if (!date) return <div key={i} />;
          const d = byDate.get(date);
          const eff = d?.effective_price ? Number(d.effective_price) : null;
          const ratio = eff !== null && max > min ? (eff - min) / (max - min) : 0;
          const selected = inRange(date);
          const blocked = d?.is_blocked === true;
          // Reservada si hay una reserva confirmada esa noche (fuente: reservas, también
          // para días pasados) o si el canal reporta 0 unidades sin bloqueo manual.
          const reserved =
            !blocked && (bookedDates?.has(date) === true || (!!d && d.available === 0));
          // Amarillo solo si todavía se puede vender (igual que en Sugerencias).
          const suggested = !blocked && !reserved && suggestionDates?.has(date) === true;
          const marks = [
            d?.promotions.length ? MARKS.promotion : null,
            nativeDealDates?.has(date) ? MARKS.deal : null,
            noteDates?.has(date) ? MARKS.note : null,
          ].filter((x) => x !== null);
          const state = blocked
            ? m.calendar.legendBlocked
            : reserved
              ? m.calendar.legendBooked
              : eff !== null
                ? m.calendar.stateFree
                : m.calendar.stateNoData;
          const label = [
            shortDate(date, lang),
            state,
            eff !== null ? formatCOP(eff, lang) : null,
            suggested ? m.calendar.legendSuggestion : null,
            ...marks.map((k) => m.calendar[k.label]),
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <button
              key={date}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={selected}
              aria-current={date === today ? "date" : undefined}
              onPointerDown={() => {
                setDragStart(date);
                setDragEnd(date);
              }}
              onPointerEnter={() => dragStart && setDragEnd(date)}
              // Teclado (Enter o espacio): el puntero ya selecciona al soltar.
              onClick={(e) => e.detail === 0 && onSelect(date, date)}
              style={
                !blocked && !reserved && eff !== null
                  ? {
                      backgroundColor: `color-mix(in srgb, var(--primary) ${Math.round(ratio * 24)}%, var(--card))`,
                    }
                  : undefined
              }
              className={cn(
                "flex aspect-[3/4] min-w-0 flex-col justify-between rounded-md border p-1 text-left tabular-nums @md:aspect-square @md:p-1.5",
                blocked
                  ? "border-transparent bg-blocked text-muted-foreground"
                  : reserved
                    ? "border-transparent bg-booked text-booked-foreground"
                    : "border-border hover:border-primary",
                selected && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
              )}
            >
              <span
                className={cn(
                  "flex h-4 min-w-[1.125rem] @md:h-[1.125rem] items-center justify-center self-start rounded px-1 text-xs",
                  suggested
                    ? "bg-highlight font-bold text-highlight-foreground"
                    : date === today
                      ? "font-bold ring-1 ring-current"
                      : "-ml-1",
                )}
              >
                {Number(date.slice(8))}
              </span>
              <span className="self-center text-xs font-bold leading-none @md:text-sm @xl:text-[0.9375rem]">
                {eff !== null ? (
                  <>
                    <span className="hidden @md:inline">$</span>
                    {Math.round(eff / 1000)}k
                  </>
                ) : (
                  "—"
                )}
              </span>
              <span className="flex h-3 items-center gap-0.5 self-center @md:gap-1">
                {marks.map(({ Icon, label: k }) => (
                  <Icon key={k} className="h-2.5 w-2.5 @md:h-3 @md:w-3" strokeWidth={2.5} aria-hidden />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <LegendItem swatch="border border-field bg-card">{m.calendar.legendFree}</LegendItem>
        <LegendItem swatch="bg-booked">{m.calendar.legendBooked}</LegendItem>
        <LegendItem swatch="bg-blocked">{m.calendar.legendBlocked}</LegendItem>
        {suggestionDates && suggestionDates.size > 0 ? (
          <LegendItem swatch="bg-highlight">{m.calendar.legendSuggestion}</LegendItem>
        ) : null}
        <LegendItem mark={MARKS.promotion}>{m.calendar.legendPromotion}</LegendItem>
        {nativeDealDates && nativeDealDates.size > 0 ? (
          <LegendItem mark={MARKS.deal}>{m.calendar.legendNativeDeal}</LegendItem>
        ) : null}
        {noteDates && noteDates.size > 0 ? (
          <LegendItem mark={MARKS.note}>{m.calendar.legendNote}</LegendItem>
        ) : null}
        <li>{m.calendar.legendNoData}</li>
      </ul>
    </div>
  );
}

// Marcas que no piden atención: íconos con forma propia, sin color (el amarillo es solo
// para la sugerencia pendiente).
const MARKS = {
  promotion: { Icon: Tag, label: "legendPromotion" },
  deal: { Icon: Percent, label: "legendNativeDeal" },
  note: { Icon: StickyNote, label: "legendNote" },
} as const;

function LegendItem({
  swatch,
  mark,
  children,
}: {
  swatch?: string;
  mark?: (typeof MARKS)[keyof typeof MARKS];
  children: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-1.5">
      {mark ? (
        <mark.Icon className="h-3 w-3 text-foreground" strokeWidth={2.5} aria-hidden />
      ) : (
        <span className={cn("h-3.5 w-3.5 rounded-sm", swatch)} aria-hidden />
      )}
      {children}
    </li>
  );
}

/** Hoy en la zona horaria del navegador (ymd usa UTC y de noche ya sería mañana). */
function todayLocal(): string {
  const n = new Date();
  return ymd(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())));
}
