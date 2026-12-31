import type { Messages } from "@/lib/i18n/messages";

/** Nombre visible del canal de una reserva ("Booking.com", "Airbnb", "Directo"). */
export function channelName(m: Messages, kind: string): string {
  return { booking: "Booking.com", airbnb: "Airbnb", vrbo: "Vrbo", direct: m.calendar.channelDirect }[kind] ?? kind;
}
