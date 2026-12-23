"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PanelSection } from "@/components/calendar/panel-section";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { formatCOP } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const digits = (v: string) => v.replace(/\D/g, "");

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function nightsBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Feature 052: reserva hecha fuera de las plataformas, con lo que pagaron por la estancia. */
export function DirectBookingForm({
  unitTypeId,
  selection,
}: {
  unitTypeId: number;
  selection: { from: string; to: string };
}) {
  const { m, lang } = useI18n();
  const t = m.calendar.direct;
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [checkIn, setCheckIn] = useState(selection.from);
  const [checkOut, setCheckOut] = useState(addDays(selection.to, 1));
  const [amount, setAmount] = useState("");
  const [cleaning, setCleaning] = useState("");
  const [guest, setGuest] = useState("");

  // La selección del calendario son NOCHES: la salida es el día después de la última.
  useEffect(() => {
    setCheckIn(selection.from);
    setCheckOut(addDays(selection.to, 1));
  }, [selection.from, selection.to]);

  const prof = useQuery({
    queryKey: ["profitability", unitTypeId],
    queryFn: () => api.profitability(unitTypeId),
    enabled: open,
    staleTime: 5 * 60_000,
  });
  const defaultCleaning = prof.data?.settings.cleaning_per_stay;
  const nights = nightsBetween(checkIn, checkOut);

  const save = useMutation({
    mutationFn: () =>
      api.createDirectBooking({
        unit_type_id: unitTypeId,
        check_in: checkIn,
        check_out: checkOut,
        amount: Number(amount),
        cleaning_cost: cleaning === "" ? null : Number(cleaning),
        guest_name: guest.trim() || null,
      }),
    onSuccess: (r) => {
      toast.success(t.saved(r.closed_nights));
      if (r.note) toast(r.note);
      setOpen(false);
      setAmount("");
      setCleaning("");
      setGuest("");
      for (const key of ["bookings", "calendar", "month-kpis", "profitability", "horizon-status"]) {
        qc.invalidateQueries({ queryKey: [key] });
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const submit = () => {
    if (nights < 1) return toast.error(t.invalidDates);
    if (amount === "") return toast.error(t.needAmount);
    save.mutate();
  };

  if (!open) {
    return (
      <PanelSection>
        <Button variant="secondary" className="w-full" onClick={() => setOpen(true)}>
          <CalendarPlus size={16} aria-hidden /> {t.open}
        </Button>
      </PanelSection>
    );
  }

  return (
    <PanelSection title={t.title}>
      <p className="text-sm text-muted-foreground">{t.hint}</p>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-1 xl:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t.checkIn}</span>
          <Input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">{t.checkOut}</span>
          <Input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
        </label>
      </div>
      {nights >= 1 && <p className="text-xs text-muted-foreground">{t.nights(nights)}</p>}
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t.amount}</span>
        <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(digits(e.target.value))}
          placeholder="700000" />
        {amount && <span className="text-muted-foreground">{formatCOP(Number(amount), lang)}</span>}
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t.cleaning}</span>
        <Input inputMode="numeric" value={cleaning} onChange={(e) => setCleaning(digits(e.target.value))} />
        <span className="text-muted-foreground">
          {t.cleaningHint(defaultCleaning != null ? formatCOP(defaultCleaning, lang) : "")}
        </span>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="font-medium">{t.guest}</span>
        <Input value={guest} maxLength={200} onChange={(e) => setGuest(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <Button onClick={submit} disabled={save.isPending}>{t.save}</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>{m.common.cancel}</Button>
      </div>
    </PanelSection>
  );
}
