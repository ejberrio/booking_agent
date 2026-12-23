"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { useEffect, useRef, useState } from "react";
import { PriceCalendar } from "@/components/calendar/price-calendar";
import { RangeEditor } from "@/components/calendar/range-editor";
import { DayInfoPanel } from "@/components/calendar/day-info-panel";
import { DirectBookingForm } from "@/components/calendar/direct-booking-form";
import { MinStayRangeForm } from "@/components/min-stay/min-stay-card";
import { ExtendPricesDialog } from "@/components/calendar/extend-prices-dialog";
import { HorizonBanner } from "@/components/calendar/horizon-banner";
import { OffersPanel } from "@/components/calendar/offers-panel";
import { PanelSection } from "@/components/calendar/panel-section";
import { SelectionSummary } from "@/components/calendar/selection-summary";
import { SuggestionPanel } from "@/components/calendar/suggestion-panel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveUnit } from "@/lib/active-unit";
import { api } from "@/lib/api";
import { monthLabel, monthRange, ymd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { NativeDeal, Suggestion } from "@/lib/types";
import { UnitGate } from "@/components/account/unit-gate";

function dealCoversDay(deal: NativeDeal, day: string): boolean {
  // Extremos abiertos: sin fecha = cubre por ese lado.
  return (!deal.date_from || deal.date_from <= day) && (!deal.date_to || deal.date_to >= day);
}

// Feature 026: sin unidades en la cuenta → estado vacío con el camino a Ajustes.
export default function CalendarPage() {
  return (
    <UnitGate>
      <CalendarPageContent />
    </UnitGate>
  );
}

function CalendarPageContent() {
  const { m } = useI18n();
  const [unitTypeId, setUnitTypeId] = useActiveUnit();
  const qc = useQueryClient();
  const now = new Date();
  const [ym, setYm] = useState({ year: now.getFullYear(), month: now.getMonth() });
  const [selection, setSelection] = useState<{ from: string; to: string } | null>(null);
  const { from, to } = monthRange(ym.year, ym.month);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["calendar", unitTypeId, from, to],
    queryFn: () => api.getCalendar(unitTypeId, from, to),
  });
  const offsets = useQuery({
    queryKey: ["channel-offsets"],
    queryFn: () => api.getChannelOffsets(),
    staleTime: 5 * 60_000,
  });
  const suggestions = useQuery({
    queryKey: ["suggestions"],
    queryFn: () => api.listSuggestions("proposed"),
  });
  const deals = useQuery({
    queryKey: ["native-deals"],
    queryFn: () => api.listNativeDeals(),
    staleTime: 60_000,
  });
  const promotions = useQuery({
    queryKey: ["promotions", unitTypeId],
    queryFn: () => api.listPromotions(unitTypeId),
    staleTime: 60_000,
  });
  const bookings = useQuery({
    queryKey: ["bookings", unitTypeId, from, to],
    queryFn: () => api.listBookings(unitTypeId, from, to),
    staleTime: 60_000,
  });
  const notes = useQuery({
    queryKey: ["calendar-notes", unitTypeId],
    queryFn: () => api.listCalendarNotes(unitTypeId),
  });
  // Horizonte de precios + diálogo "Extender precios" (feature 023). `?extend=1` lo abre.
  const horizon = useQuery({
    queryKey: ["horizon-status", unitTypeId],
    queryFn: () => api.getHorizonStatus(unitTypeId),
    staleTime: 5 * 60_000,
  });
  const [extendOpen, setExtendOpen] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("extend") === "1") setExtendOpen(true);
    // `?month=YYYY-MM` (p. ej. desde un aviso de reserva en el celular, feature 025).
    const month = /^(\d{4})-(\d{2})$/.exec(params.get("month") ?? "");
    if (month) setYm({ year: Number(month[1]), month: Number(month[2]) - 1 });
    // Feature 050: `?day=YYYY-MM-DD` deja el día seleccionado (con sus reservas y notas) y
    // `?unit=<id>` abre esa unidad (p. ej. desde un aviso o desde Mensajes/Registro).
    const unit = Number(params.get("unit"));
    if (unit > 0) setUnitTypeId(unit);
    const day = /^(\d{4})-(\d{2})-\d{2}$/.exec(params.get("day") ?? "");
    if (day) {
      setYm({ year: Number(day[1]), month: Number(day[2]) - 1 });
      setSelection({ from: day[0], to: day[0] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir la página
  }, []);
  // En celular el panel queda debajo del calendario: al elegir una fecha se asoma.
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panelRef.current;
    if (!selection || !el || window.matchMedia("(min-width: 1024px)").matches) return;
    const hidden = el.getBoundingClientRect().top - window.innerHeight + 260;
    if (hidden > 0) {
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollBy({ top: hidden, behavior: calm ? "auto" : "smooth" });
    }
  }, [selection, isLoading]);
  const manual = useQuery({ queryKey: ["manual"], queryFn: api.manualOverview, staleTime: 5 * 60_000 });

  // Sugerencias vigentes (proposed y con al menos un día no pasado) por fecha.
  const today = ymd(new Date());
  const suggestionsByDate = new Map<string, Suggestion[]>();
  for (const s of suggestions.data ?? []) {
    if (s.date_to < today) continue; // vencida: no genera marcador
    for (let d = new Date(`${s.date_from}T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = ymd(d);
      if (key > s.date_to) break;
      if (key >= today) suggestionsByDate.set(key, [...(suggestionsByDate.get(key) ?? []), s]);
    }
  }
  const suggestionDates = new Set(suggestionsByDate.keys());

  // Días del mes visible cubiertos por deals nativos ACTIVOS (extremos abiertos).
  const activeDeals = (deals.data?.deals ?? []).filter((d) => d.is_active);
  const nativeDealDates = new Set<string>();
  if (activeDeals.length) {
    const { from: mFrom, to: mTo } = monthRange(ym.year, ym.month);
    for (let d = new Date(`${mFrom}T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = ymd(d);
      if (key > mTo) break;
      if (activeDeals.some((deal) => dealCoversDay(deal, key))) nativeDealDates.add(key);
    }
  }
  const dealsOfDay = (day: string) => activeDeals.filter((d) => dealCoversDay(d, day));
  const promosOfDay = (day: string) =>
    (promotions.data?.promotions ?? []).filter(
      (p) => p.status !== "retired" && p.first_night <= day && p.last_night >= day,
    );

  // Reservas cuya NOCHE es el día (el día de salida no ocupa) y notas del rango.
  const bookingsOfNight = (day: string) =>
    (bookings.data?.bookings ?? []).filter((b) => b.check_in <= day && day < b.check_out);
  const allNotes = notes.data?.notes ?? [];
  const notesCovering = (fromD: string, toD: string) =>
    allNotes.filter((n) => n.date_from <= toD && n.date_to >= fromD);
  // Sincronización manual con el Channel Manager (cancelaciones, reservas nuevas…).
  const syncNow = useMutation({
    mutationFn: () => api.importRemote(),
    onSuccess: (r) => {
      toast.success(m.calendar.synced(r.created, r.updated, r.issues));
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Noches reservadas del mes visible (el día de salida no ocupa).
  const bookedDates = new Set<string>();
  for (const b of bookings.data?.bookings ?? []) {
    for (let d = new Date(`${b.check_in}T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = ymd(d);
      if (key >= b.check_out) break;
      bookedDates.add(key);
    }
  }

  const noteDates = new Set<string>();
  if (allNotes.length) {
    const { from: mFrom, to: mTo } = monthRange(ym.year, ym.month);
    for (let d = new Date(`${mFrom}T00:00:00Z`); ; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = ymd(d);
      if (key > mTo) break;
      if (allNotes.some((n) => n.date_from <= key && n.date_to >= key)) noteDates.add(key);
    }
  }

  // Precio efectivo por canal del día seleccionado (solo si hay offsets ≠ 0;
  // con 0/null el panel queda exactamente igual que antes).
  const CHANNEL_NAMES: Record<string, string> = { booking: "Booking.com", airbnb: "Airbnb" };
  const activeOffsets = (offsets.data?.offsets ?? []).filter((o) => o.offset_pct);
  const selectedDay = selection
    ? (data ?? []).find((d) => d.date === selection.from)
    : undefined;
  const channelPrices =
    activeOffsets.length && selectedDay?.base_price
      ? [
          { name: "Booking.com", value: Number(selectedDay.base_price), note: "" },
          ...activeOffsets.map((o) => ({
            name: CHANNEL_NAMES[o.channel] ?? o.channel,
            value: Math.round(Number(selectedDay.base_price) * (1 + (o.offset_pct ?? 0) / 100)),
            note: ` (${(o.offset_pct ?? 0) > 0 ? "+" : ""}${o.offset_pct}%)`,
          })),
        ]
      : null;

  function move(delta: number) {
    setSelection(null);
    setYm((s) => {
      const d = new Date(s.year, s.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }

  const singleDay = selection !== null && selection.from === selection.to;
  const dayBookings = singleDay ? bookingsOfNight(selection.from) : [];
  const daySuggestions = singleDay ? (suggestionsByDate.get(selection.from) ?? []) : [];
  const dayInfo = selection && (
    <DayInfoPanel
      unitTypeId={unitTypeId}
      selection={selection}
      bookings={dayBookings}
      notes={notesCovering(selection.from, selection.to)}
      canMessage={manual.data?.channel_mode === "connected"}
    />
  );

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{m.calendar.title}</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setExtendOpen(true)}>
            <CalendarPlus size={16} aria-hidden /> {m.extension.extendCta}
          </Button>
          <Button
            variant="secondary"
            onClick={() => syncNow.mutate()}
            disabled={syncNow.isPending}
            title={m.calendar.syncTitle}
          >
            <RefreshCw size={16} className={syncNow.isPending ? "animate-spin" : ""} aria-hidden />
            {m.calendar.sync}
          </Button>
        </div>
      </div>

      <HorizonBanner status={horizon.data} onExtend={() => setExtendOpen(true)} />
      {extendOpen && horizon.data && (
        <ExtendPricesDialog
          open
          unitTypeId={unitTypeId}
          defaultUntil={horizon.data.default_until}
          maxUntil={horizon.data.max_until}
          onClose={() => setExtendOpen(false)}
        />
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_23rem]">
        <Card className="p-3 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <Button
              variant="ghost"
              className="h-10 w-10 px-0"
              aria-label={m.calendar.prevMonth}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={20} aria-hidden />
            </Button>
            <h2 className="text-lg font-bold" aria-live="polite">
              {monthLabel(ym.year, ym.month)}
            </h2>
            <Button
              variant="ghost"
              className="h-10 w-10 px-0"
              aria-label={m.calendar.nextMonth}
              onClick={() => move(1)}
            >
              <ChevronRight size={20} aria-hidden />
            </Button>
          </div>
          {isError ? (
            <>
              <p className="text-sm text-danger">{m.calendar.loadError}</p>
              <Button className="mt-2" onClick={() => refetch()}>
                {m.common.retry}
              </Button>
            </>
          ) : isLoading ? (
            <Skeleton className="h-80 w-full sm:h-[30rem]" />
          ) : (
            <PriceCalendar
              year={ym.year}
              month={ym.month}
              days={data ?? []}
              selection={selection}
              onSelect={(f, t) => setSelection({ from: f, to: t })}
              suggestionDates={suggestionDates}
              nativeDealDates={nativeDealDates}
              noteDates={noteDates}
              bookedDates={bookedDates}
            />
          )}
        </Card>

        {/* Un solo panel para lo elegido, con lo más usado arriba. */}
        {!isLoading && !isError && (
          <div ref={panelRef} className="scroll-mt-20 md:scroll-mt-4">
            <Card className="divide-y divide-border p-0">
              {selection ? (
                <>
                  <SelectionSummary
                    selection={selection}
                    days={(data ?? []).filter((d) => d.date >= selection.from && d.date <= selection.to)}
                    isBooked={(d) => bookedDates.has(d)}
                    channelPrices={channelPrices}
                  />
                  {daySuggestions.length > 0 && (
                    <SuggestionPanel date={selection.from} suggestions={daySuggestions} />
                  )}
                  {dayBookings.length > 0 && dayInfo}
                  <RangeEditor unitTypeId={unitTypeId} selection={selection} onApplied={() => refetch()} />
                  <DirectBookingForm unitTypeId={unitTypeId} selection={selection} />
                  <MinStayRangeForm unitTypeId={unitTypeId} selection={selection} />
                  {singleDay && (
                    <OffersPanel
                      promotions={promosOfDay(selection.from)}
                      deals={dealsOfDay(selection.from)}
                    />
                  )}
                  {dayBookings.length === 0 && dayInfo}
                </>
              ) : (
                <PanelSection title={m.calendar.selectTitle}>
                  <p className="text-sm text-muted-foreground">{m.calendar.selectHint}</p>
                </PanelSection>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
