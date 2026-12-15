"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { formatCOP } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { BookingView } from "@/lib/types";

const digits = (v: string) => v.replace(/\D/g, "");
const intStr = (v: string | null) => (v == null ? "" : String(Math.round(Number(v))));

/** Feature 052: lo pagado de una reserva directa, editar y cancelar (reabriendo sus noches). */
export function DirectBookingActions({ booking }: { booking: BookingView }) {
  const { m, lang } = useI18n();
  const t = m.calendar.direct;
  const qc = useQueryClient();
  const [mode, setMode] = useState<"view" | "edit" | "cancel">("view");
  const [amount, setAmount] = useState(intStr(booking.amount));
  const [cleaning, setCleaning] = useState(intStr(booking.cleaning_cost));
  const [guest, setGuest] = useState(booking.guest_name ?? "");
  const [reopen, setReopen] = useState(true);

  const refresh = () => {
    for (const key of ["bookings", "calendar", "month-kpis", "profitability", "horizon-status"]) {
      qc.invalidateQueries({ queryKey: [key] });
    }
  };
  const update = useMutation({
    mutationFn: () =>
      api.updateBooking(booking.id, {
        amount: Number(amount || 0),
        cleaning_cost: cleaning === "" ? null : Number(cleaning),
        guest_name: guest.trim() || null,
      }),
    onSuccess: () => {
      toast.success(t.updated);
      setMode("view");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const cancel = useMutation({
    mutationFn: () => api.cancelDirectBooking(booking.id, reopen),
    onSuccess: () => {
      toast(t.cancelled);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const money = (v: string | null) => formatCOP(Number(v ?? 0), lang);

  if (mode === "edit") {
    return (
      <div className="space-y-2 pt-1">
        <label className="block space-y-1">
          <span className="font-medium">{t.amount}</span>
          <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(digits(e.target.value))} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">{t.cleaning}</span>
          <Input inputMode="numeric" value={cleaning} onChange={(e) => setCleaning(digits(e.target.value))} />
        </label>
        <label className="block space-y-1">
          <span className="font-medium">{t.guest}</span>
          <Input value={guest} maxLength={200} onChange={(e) => setGuest(e.target.value)} />
        </label>
        <div className="flex gap-2">
          <Button onClick={() => update.mutate()} disabled={update.isPending || amount === ""}>
            {m.common.save}
          </Button>
          <Button variant="ghost" onClick={() => setMode("view")}>{m.common.cancel}</Button>
        </div>
      </div>
    );
  }

  if (mode === "cancel") {
    return (
      <div className="space-y-2 pt-1">
        <p className="font-medium">{t.cancelConfirm}</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={reopen} onChange={(e) => setReopen(e.target.checked)} />
          {t.reopen}
        </label>
        <div className="flex gap-2">
          <Button variant="danger" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
            {t.cancel}
          </Button>
          <Button variant="ghost" onClick={() => setMode("view")}>{t.keep}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1 pt-1">
      <p className="font-semibold text-foreground">
        {t.paid(money(booking.amount))}
        {booking.cleaning_cost != null && (
          <span className="font-normal text-muted-foreground"> · {t.cleaningOf(money(booking.cleaning_cost))}</span>
        )}
      </p>
      <div className="flex gap-1">
        <Button variant="ghost" className="h-7 px-2 text-xs" onClick={() => setMode("edit")}>{t.edit}</Button>
        <Button variant="ghost" className="h-7 px-2 text-xs text-danger" onClick={() => setMode("cancel")}>
          {t.cancel}
        </Button>
      </div>
    </div>
  );
}
