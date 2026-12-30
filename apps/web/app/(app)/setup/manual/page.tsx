"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

// Modo sin conexión (feature 029): el anfitrión crea su apartamento a mano.
export default function ManualSetupPage() {
  const { m } = useI18n();
  const t = m.offline.setup;
  const router = useRouter();
  const qc = useQueryClient();
  const [f, setF] = useState({
    name: "", city: "", currency: "COP", weekday: "", weekend: "",
    airbnb_url: "", airbnb_ical: "", booking_url: "", booking_ical: "",
  });
  const [busy, setBusy] = useState(false);
  // Feature 030: si la cuenta viene del informe gratis, se prellenan municipio y precios.
  const report = useQuery({ queryKey: ["my-report"], queryFn: api.myReport, retry: false });
  const [prefilled, setPrefilled] = useState(false);
  useEffect(() => {
    const r = report.data;
    if (!r || prefilled) return;
    setPrefilled(true);
    const digits = (v: string | null) => (v ? String(Math.round(Number(v))) : "");
    setF((cur) => ({
      ...cur,
      city: cur.city || r.city,
      currency: r.currency || cur.currency,
      weekday: cur.weekday || digits(r.weekday_price),
      weekend: cur.weekend || digits(r.weekend_price),
    }));
  }, [report.data, prefilled]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });
  const num = (v: string) => Number(v.replace(/[^\d]/g, ""));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createManualApartment({
        name: f.name, city: f.city, currency: f.currency.toUpperCase(),
        weekday_price: num(f.weekday),
        weekend_price: f.weekend ? num(f.weekend) : undefined,
        airbnb_url: f.airbnb_url || undefined, airbnb_ical: f.airbnb_ical || undefined,
        booking_url: f.booking_url || undefined, booking_ical: f.booking_ical || undefined,
      });
      toast.success(t.created);
      await qc.invalidateQueries();
      router.push("/");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.description}</p>
        {prefilled && (
          <p className="mt-1 text-sm text-muted-foreground">
            {m.pub.app.prefilled}{" "}
            <Link href="/report" className="font-semibold text-primary hover:underline">{m.pub.app.seeReport}</Link>
          </p>
        )}
      </div>
      <Card>
        <form onSubmit={submit} className="space-y-4">
          <Field label={t.name}>
            <Input value={f.name} onChange={set("name")} required maxLength={200} />
          </Field>
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
            <Field label={t.city}><Input value={f.city} onChange={set("city")} required maxLength={120} /></Field>
            <Field label={t.currency}>
              <Input value={f.currency} onChange={set("currency")} maxLength={3} required />
            </Field>
          </div>
          <Field label={t.weekday}>
            <MoneyInput value={f.weekday} onValue={(v) => setF({ ...f, weekday: v })} required />
          </Field>
          <Field label={t.weekend}>
            <MoneyInput value={f.weekend} onValue={(v) => setF({ ...f, weekend: v })} />
          </Field>
          <div className="space-y-4 border-t border-border pt-4">
            <div>
              <h2 className="font-bold">{t.listings}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{t.listingsHint}</p>
            </div>
            {([
              ["airbnb_url", t.airbnbUrl], ["airbnb_ical", t.airbnbIcal],
              ["booking_url", t.bookingUrl], ["booking_ical", t.bookingIcal],
            ] as const).map(([k, label]) => (
              <Field key={k} label={label}>
                <Input type="text" inputMode="url" autoCapitalize="none" placeholder="https://" value={f[k]} onChange={set(k)} />
              </Field>
            ))}
            <p className="text-xs text-muted-foreground">{t.icalHelp}</p>
          </div>
          <Button type="submit" className="w-full" disabled={busy || !f.name || !f.city || !num(f.weekday)}>
            {busy ? t.creating : t.submit}
          </Button>
        </form>
      </Card>
    </div>
  );
}
