"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { BookingLinks } from "@/components/booking/booking-links";
import { DirectBookingActions } from "@/components/calendar/direct-booking-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PanelSection } from "@/components/calendar/panel-section";
import type { BookingView, CalendarNote } from "@/lib/types";
import { api } from "@/lib/api";
import { shortRange } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

interface Props {
  unitTypeId: number;
  selection: { from: string; to: string };
  bookings: BookingView[]; // reservas cuya noche cae en el día seleccionado (solo si es un día)
  notes: CalendarNote[]; // notas que cubren la selección
  canMessage?: boolean; // feature 050: canal conectado → enlace a Mensajes
}

/** Detalle del día/rango seleccionado (feature 016): reservas (solo lectura) y
 *  notas del host (memoria local — nunca tocan el Channel Manager). */
export function DayInfoPanel({ unitTypeId, selection, bookings, notes, canMessage }: Props) {
  const { m, lang } = useI18n();
  const CHANNEL_NAMES: Record<string, string> = {
    booking: "Booking.com",
    airbnb: "Airbnb",
    direct: m.calendar.channelDirect,
  };
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["calendar-notes"] });
  const onError = (e: Error) => toast.error(e.message);

  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");

  const create = useMutation({
    mutationFn: () =>
      api.createCalendarNote({
        unit_type_id: unitTypeId,
        date_from: selection.from,
        date_to: selection.to,
        text: draft,
      }),
    onSuccess: () => {
      toast.success(m.calendar.noteSaved);
      setDraft("");
      refresh();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: (id: number) => api.updateCalendarNote(id, { text: editText }),
    onSuccess: () => {
      setEditingId(null);
      refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteCalendarNote(id),
    onSuccess: () => {
      toast(m.calendar.noteDeleted);
      refresh();
    },
    onError,
  });

  const singleDay = selection.from === selection.to;
  const rangeLabel = shortRange(selection.from, selection.to, lang);

  return (
    <>
      {singleDay && bookings.length > 0 && (
        <PanelSection title={m.calendar.bookingsHeader(bookings.length)}>
          <div className="space-y-4">
            {bookings.map((b) => (
              <div key={b.id} className="space-y-1 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words font-semibold">
                    {b.guest_name ?? <span className="text-muted-foreground">{m.calendar.noGuestName}</span>}
                  </span>
                  <Badge variant={b.source === "host" ? "default" : "muted"}>
                    {b.source === "host" ? m.calendar.direct.badge : (CHANNEL_NAMES[b.channel] ?? b.channel)}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  {shortRange(b.check_in, b.check_out, lang)} · {m.common.nights(b.nights)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {m.calendar.bookingStatus[b.status] ?? b.status}
                  {b.external_ref && b.source !== "host" ? ` · ${m.calendar.ref} ${b.external_ref}` : ""}
                </p>
                {b.source === "host" && <DirectBookingActions booking={b} />}
                <div className="-mx-2 pt-1">
                  <BookingLinks
                    registrationId={b.id}
                    messagesRef={canMessage && b.channel !== "direct" ? b.external_ref : null}
                  />
                </div>
              </div>
            ))}
          </div>
        </PanelSection>
      )}

      <PanelSection title={m.calendar.notesHeader}>
      {notes.length > 0 && (
        <div className="space-y-2">
          {notes.map((n) => (
            <div key={n.id} className="space-y-1 rounded-md bg-muted p-3 text-sm">
              {editingId === n.id ? (
                <>
                  <textarea
                    className="w-full rounded-xl border border-field bg-card px-3 py-2 text-sm"
                    rows={2}
                    maxLength={500}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button onClick={() => update.mutate(n.id)} disabled={update.isPending}>
                      {m.common.save}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => setEditingId(null)}
                    >
                      {m.common.cancel}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <p>{n.text}</p>
                  <p className="text-xs text-muted-foreground">
                    {shortRange(n.date_from, n.date_to, lang)}
                  </p>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      className="h-9 px-2"
                      onClick={() => {
                        setEditingId(n.id);
                        setEditText(n.text);
                      }}
                    >
                      {m.common.edit}
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-9 px-2"
                      onClick={() => remove.mutate(n.id)}
                      disabled={remove.isPending}
                    >
                      {m.calendar.deleteNote}
                    </Button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      <textarea
        className="w-full rounded-xl border border-field bg-card px-3 py-2 text-sm"
        rows={2}
        maxLength={500}
        aria-label={m.calendar.notesHeader}
        placeholder={m.calendar.notePlaceholder(rangeLabel)}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <Button
        variant="secondary"
        onClick={() => create.mutate()}
        disabled={create.isPending || !draft.trim()}
      >
        {m.calendar.saveNote}
      </Button>
      </PanelSection>
    </>
  );
}
