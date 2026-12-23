"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { calendarDayHref } from "@/components/booking/booking-links";
import { HorizonBanner } from "@/components/calendar/horizon-banner";
import { PriceCalendar } from "@/components/calendar/price-calendar";
import { Kpi, KpiStrip } from "@/components/dashboard/kpi";
import { SuggestionTickets } from "@/components/dashboard/suggestion-tickets";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveUnit } from "@/lib/active-unit";
import { api } from "@/lib/api";
import { monthLabel, monthRange, shortDate, ymd } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { UnitGate } from "@/components/account/unit-gate";

// Feature 026: sin unidades en la cuenta → estado vacío con el camino a Ajustes.
export default function DashboardPage() {
  return (
    <UnitGate>
      <DashboardPageContent />
    </UnitGate>
  );
}

// Bloque del Dashboard: título y enlace "Ver todo" (feature 049), sin caja alrededor.
function Section({ title, href, linkLabel, children }: {
  title: string; href: string; linkLabel: string; children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        <Link href={href} className="inline-flex shrink-0 items-center gap-0.5 rounded-md text-sm font-semibold text-primary hover:underline">
          {linkLabel}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </div>
      {children}
    </section>
  );
}

const ROW = "-mx-2 flex min-h-11 items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-muted";

const REG_TONE: Record<string, "muted" | "warning" | "success" | "danger" | "default"> = {
  none: "warning",
  pending: "warning",
  submitted: "default",
  tra_sent: "success",
  tra_partial: "danger",
  tra_error: "danger",
};

function DashboardPageContent() {
  const { m, lang } = useI18n();
  const [unitTypeId] = useActiveUnit();
  const router = useRouter();
  const now = new Date();
  const { from, to } = monthRange(now.getFullYear(), now.getMonth());

  const calendar = useQuery({
    queryKey: ["calendar", unitTypeId, from, to],
    queryFn: () => api.getCalendar(unitTypeId, from, to),
  });
  const suggestions = useQuery({
    queryKey: ["suggestions"],
    queryFn: () => api.listSuggestions("proposed"),
  });
  const status = useQuery({
    queryKey: ["system-status"],
    queryFn: () => api.getStatus(),
    staleTime: 60_000,
  });
  const kpis = useQuery({
    queryKey: ["month-kpis", unitTypeId, from, to],
    queryFn: () => api.getKpis(unitTypeId, from, to),
    staleTime: 60_000,
  });
  const horizon = useQuery({
    queryKey: ["horizon-status", unitTypeId],
    queryFn: () => api.getHorizonStatus(unitTypeId),
    staleTime: 5 * 60_000,
  });
  // Feature 049: llegadas próximas (con su estado de registro) y mensajes sin leer.
  const registrations = useQuery({
    queryKey: ["registration"],
    queryFn: api.registrations,
    staleTime: 60_000,
  });
  const manual = useQuery({ queryKey: ["manual"], queryFn: api.manualOverview, staleTime: 5 * 60_000 });
  const inbox = useQuery({
    queryKey: ["messages"], queryFn: api.inbox, enabled: manual.data?.channel_mode === "connected",
    staleTime: 60_000, retry: false,
  });
  const deals = useQuery({
    queryKey: ["native-deals"],
    queryFn: () => api.listNativeDeals(),
    staleTime: 60_000,
  });

  const CHANNEL_NAMES: Record<string, string> = {
    booking: "Booking.com",
    airbnb: "Airbnb",
    direct: m.dashboard.direct,
  };
  const channels = status.data?.channels ?? [];

  const days = calendar.data ?? [];
  // Solo días con datos (precio): evita contar días pasados/sin importar como ocupados.
  const withData = days.filter((d) => d.base_price !== null);
  const occupied = withData.filter((d) => d.available === 0).length;
  const occupancy = withData.length ? Math.round((occupied / withData.length) * 100) : 0;
  const promos = days.filter((d) => d.promotions.length > 0).length;

  // Días del mes con deal nativo activo (extremos abiertos = cubren siempre por ese lado).
  const activeDeals = (deals.data?.deals ?? []).filter((d) => d.is_active);
  const nativeDealDates = new Set<string>();
  for (const d of days) {
    if (
      activeDeals.some(
        (deal) =>
          (!deal.date_from || deal.date_from <= d.date) &&
          (!deal.date_to || deal.date_to >= d.date),
      )
    ) {
      nativeDealDates.add(d.date);
    }
  }

  const today = ymd(now);
  const tomorrow = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const weekAhead = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
  const monthParam = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const calendarHref = `/calendar?month=${monthParam}`;
  // Vigentes: las vencidas (todas sus noches ya pasaron) no son accionables.
  const pending = (suggestions.data ?? []).filter((s) => s.date_to >= today);
  const arrivals = (registrations.data?.bookings ?? [])
    .filter((b) => b.check_in >= today && b.check_in <= weekAhead)
    .sort((a, b) => a.check_in.localeCompare(b.check_in))
    .slice(0, 5);
  const arrivalLabel = (d: string) =>
    d === today ? m.dashboard.arrivesToday : d === tomorrow ? m.dashboard.arrivesTomorrow : m.dashboard.arrivesOn(shortDate(d, lang));
  const unread = inbox.data?.unread ?? 0;

  const reserved = kpis.data?.reserved_nights;
  const reservedHint = reserved
    ? [
        `Booking ${reserved.booking}`,
        `Airbnb ${reserved.airbnb}`,
        ...(reserved.direct > 0 ? [`${m.dashboard.direct} ${reserved.direct}`] : []),
      ].join(" · ")
    : undefined;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <h1 className="text-2xl font-bold">{m.dashboard.title}</h1>
      <div className="space-y-3 empty:hidden">
        <HorizonBanner status={horizon.data} />
        {unread > 0 && (
          <Link
            href="/messages"
            className="flex items-center gap-3 rounded-xl bg-primary-subtle px-4 py-3 text-sm text-primary transition-colors hover:underline"
          >
            <MessageSquare size={18} aria-hidden />
            <span className="flex-1 font-semibold">{m.dashboard.unreadMessages(unread)}</span>
            <span className="inline-flex items-center gap-0.5 font-semibold">
              {m.dashboard.reply}
              <ChevronRight size={16} aria-hidden />
            </span>
          </Link>
        )}
      </div>

      {/* Lo primero es la noche que conviene revisar (principio de producto). */}
      <Section title={m.dashboard.recentSuggestions} href="/suggestions" linkLabel={m.dashboard.seeAll}>
        {suggestions.isLoading ? (
          <Skeleton className="h-36 w-full" />
        ) : !pending.length ? (
          <p className="text-sm text-muted-foreground">{m.dashboard.noPendingSuggestions}</p>
        ) : (
          <SuggestionTickets items={pending.slice(0, 5)} />
        )}
      </Section>

      {calendar.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <KpiStrip>
          <Kpi
            label={m.dashboard.occupancy}
            value={`${occupancy}%`}
            hint={m.dashboard.occupiedNights(occupied)}
            href={calendarHref}
            actionLabel={m.dashboard.openCalendar}
          />
          <Kpi
            label={m.dashboard.reservedNights}
            value={String(kpis.data?.total_reserved ?? "—")}
            hint={reservedHint}
            href={calendarHref}
            actionLabel={m.dashboard.openCalendar}
          />
          <Kpi
            label={m.dashboard.blockedNights}
            value={String(kpis.data?.blocked_nights ?? "—")}
            hint={m.dashboard.blockedHint}
            href={calendarHref}
            actionLabel={m.dashboard.openCalendar}
          />
          <Kpi
            label={m.dashboard.pendingSuggestions}
            value={String(pending.length)}
            href="/suggestions"
            actionLabel={m.dashboard.openSuggestions}
          />
          <Kpi
            label={m.dashboard.promoDays}
            value={String(promos)}
            href="/offers"
            actionLabel={m.dashboard.openOffers}
            className="col-span-2 lg:col-span-1"
          />
        </KpiStrip>
      )}

      <div className="grid grid-cols-1 gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Section
          title={monthLabel(now.getFullYear(), now.getMonth())}
          href={calendarHref}
          linkLabel={m.dashboard.open}
        >
          {calendar.isLoading ? (
            <Skeleton className="h-72 w-full" />
          ) : (
            <PriceCalendar
              year={now.getFullYear()}
              month={now.getMonth()}
              days={days}
              selection={null}
              onSelect={(day) => router.push(calendarDayHref(day))}
              nativeDealDates={nativeDealDates}
            />
          )}
        </Section>

        <div className="space-y-8">
          <Section title={m.dashboard.upcomingArrivals} href="/registration" linkLabel={m.dashboard.seeAll}>
            {registrations.isLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : !arrivals.length ? (
              <p className="text-sm text-muted-foreground">{m.dashboard.noUpcoming}</p>
            ) : (
              <ul className="divide-y divide-border border-y border-border text-sm">
                {arrivals.map((b) => (
                  <li key={b.booking_id}>
                    <Link href={`/registration?booking=${b.booking_id}`} className={ROW}>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{b.guest_name || b.ref || "—"}</span>
                        <span className="block text-muted-foreground">
                          {arrivalLabel(b.check_in)} · {CHANNEL_NAMES[b.channel] ?? b.channel}
                        </span>
                      </span>
                      <Badge variant={REG_TONE[b.status ?? "none"] ?? "muted"} className="shrink-0">
                        {m.registration.statuses[b.status ?? "none"]}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title={m.dashboard.channels} href="/onboarding" linkLabel={m.dashboard.manageConnection}>
            {status.isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : !channels.length ? (
              <p className="text-sm text-muted-foreground">{m.dashboard.noChannelData}</p>
            ) : (
              <ul className="divide-y divide-border border-y border-border text-sm">
                {channels.map((c) => {
                  const state = c.is_active ? m.dashboard.connected : m.dashboard.inactive;
                  return (
                    <li key={c.kind}>
                      <Link href="/onboarding" className={ROW}>
                        <span className="flex items-center gap-2.5">
                          <span
                            className={`inline-block h-2 w-2 rounded-full ${
                              c.is_active ? "bg-success" : "bg-muted-foreground/40"
                            }`}
                            title={state}
                          />
                          {CHANNEL_NAMES[c.kind] ?? c.kind}
                          <span className="sr-only">{state}</span>
                        </span>
                        <span className="text-muted-foreground">{m.dashboard.bookings(c.bookings)}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
