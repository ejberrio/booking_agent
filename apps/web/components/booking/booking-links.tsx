"use client";

import { CalendarDays, IdCard, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";

/** Feature 050: el calendario abierto en la unidad y la primera noche de una estancia. */
export function calendarDayHref(checkIn: string, unitTypeId?: number | null): string {
  const url = `/calendar?month=${checkIn.slice(0, 7)}&day=${checkIn}`;
  return unitTypeId ? `${url}&unit=${unitTypeId}` : url;
}

/** Saltos entre las pantallas de una misma reserva (calendario, registro, mensajes). */
export function BookingLinks({
  calendar,
  registrationId,
  messagesRef,
}: {
  calendar?: { checkIn: string; unitTypeId?: number | null };
  registrationId?: number;
  messagesRef?: string | null;
}) {
  const { m } = useI18n();
  const cls =
    "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-primary transition hover:bg-primary-subtle";
  return (
    <div className="flex flex-wrap gap-1">
      {calendar && (
        <Link href={calendarDayHref(calendar.checkIn, calendar.unitTypeId)} className={cls}>
          <CalendarDays size={14} aria-hidden /> {m.common.goCalendar}
        </Link>
      )}
      {registrationId != null && (
        <Link href={`/registration?booking=${registrationId}`} className={cls}>
          <IdCard size={14} aria-hidden /> {m.common.goRegistration}
        </Link>
      )}
      {messagesRef && (
        <Link href={`/messages?booking=${encodeURIComponent(messagesRef)}`} className={cls}>
          <MessageSquare size={14} aria-hidden /> {m.common.goMessages}
        </Link>
      )}
    </div>
  );
}
