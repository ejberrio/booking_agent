"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Copy, ExternalLink, IdCard, Link2, Pencil, Send } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { BookingLinks } from "@/components/booking/booking-links";
import { GuestForm, GuestSummary, checkinUrl, emptyGuests } from "@/components/registration/guest-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { SplitHeader, SplitPanel, SplitRow } from "@/components/ui/split-panel";
import { api, type ApiError } from "@/lib/api";
import { channelName } from "@/lib/channel";
import { clock, dayLabel, formatCOP, shortRange } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { GuestData, RegistrationSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

// Registro de huéspedes: TRA del MinCIT (feature 046, #167). El anfitrión revisa y envía; nada sale solo.
const TOKEN_URL = "https://pms.mincit.gov.co/token/";

export default function RegistrationPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <RegistrationContent />
    </Suspense>
  );
}

function statusVariant(s: string | null): "success" | "warning" | "danger" | "muted" {
  if (s === "tra_sent") return "success";
  if (s === "tra_error" || s === "tra_partial") return "danger";
  if (s === "submitted") return "warning";
  return "muted";
}

function RegistrationContent() {
  const { m, lang } = useI18n();
  const t = m.registration;
  const router = useRouter();
  const selected = Number(useSearchParams().get("booking")) || null;
  const q = useQuery({ queryKey: ["registration"], queryFn: api.registrations });
  const open = (id: number | null) => router.replace(id ? `/registration?booking=${id}` : "/registration");

  if (q.isLoading) return <Skeleton className="h-96" />;
  if (q.isError) return <p className="text-sm text-danger">{(q.error as Error).message}</p>;
  const data = q.data;
  if (!data) return null;

  return (
    <div className="@container mx-auto max-w-6xl">
      <div className={cn("mb-4 space-y-4", selected && "hidden @3xl:block")}>
        <div>
          <h1 className="text-2xl font-bold">{t.title}</h1>
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t.intro}</p>
        </div>
        <SetupCard s={data.settings} />
      </div>
      <SplitPanel
        selected={Boolean(selected)}
        className="@3xl:min-h-[24rem]"
        list={
          data.bookings.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">{t.list.empty}</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.bookings.map((b) => (
                <SplitRow
                  key={b.booking_id}
                  title={b.guest_name || "—"}
                  active={b.booking_id === selected}
                  onClick={() => open(b.booking_id)}
                  aside={<Badge variant={statusVariant(b.status)}>{t.statuses[b.status ?? "none"]}</Badge>}
                >
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {[
                      shortRange(b.check_in, b.check_out, lang),
                      channelName(m, b.channel),
                      b.unit,
                    ].filter(Boolean).join(" · ")}
                  </span>
                  {(b.guests || b.foreign) && (
                    <span className="block text-xs text-muted-foreground">
                      {[b.guests ? t.list.guests(b.guests) : null, b.foreign ? t.list.foreign : null].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </SplitRow>
              ))}
            </ul>
          )
        }
        detail={
          selected ? (
            <Detail bookingId={selected} onBack={() => open(null)} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
              <IdCard size={24} aria-hidden />
              <p>{t.detail.pick}</p>
            </div>
          )
        }
      />
    </div>
  );
}

/** La API devuelve "960000.00": a pesos enteros, para que el ".00" no se lea como dos ceros más. */
function pesos(v: string | null): string {
  const n = Number(v);
  return v === null || v === "" || !Number.isFinite(n) ? "" : String(Math.round(n));
}

function SetupCard({ s }: { s: RegistrationSettings }) {
  const { m } = useI18n();
  const t = m.registration.setup;
  const qc = useQueryClient();
  const [rnt, setRnt] = useState(s.rnt ?? "");
  const [name, setName] = useState(s.establishment_name ?? "");
  const [token, setToken] = useState("");
  const [authorize, setAuthorize] = useState(Boolean(s.authorized_at));
  const [open, setOpen] = useState(s.missing.length > 0);

  const save = useMutation({
    mutationFn: async () => {
      if (token.trim()) await api.setSecret("mincit_tra_token", token.trim());
      return api.saveRegistrationSettings({ rnt, establishment_name: name, authorize });
    },
    onSuccess: () => {
      setToken("");
      toast.success(t.saved);
      qc.invalidateQueries({ queryKey: ["registration"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <section className="rounded-2xl border border-border bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left hover:bg-muted @3xl:px-5">
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{t.title}</span>
          {s.missing.length > 0 && (
            <span className="block text-sm text-accent">{t.missing} {s.missing.map((k) => t.missingItems[k] ?? k).join(", ")}.</span>
          )}
          {s.sandbox && <span className="block text-sm text-muted-foreground">{t.sandbox}</span>}
        </span>
        <ChevronDown size={18} aria-hidden className={cn("shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-4 border-t border-border p-4 @3xl:p-5">
          <div className="grid items-end gap-4 @xl:grid-cols-2">
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t.rnt}</span>
              <Input value={rnt} onChange={(e) => setRnt(e.target.value)} inputMode="numeric" maxLength={20} />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t.name}</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            </label>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="flex items-center gap-2 font-medium">
              {t.token}
              <Badge variant={s.has_token ? "success" : "muted"}>{s.has_token ? t.tokenSet : t.tokenMissing}</Badge>
            </span>
            <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off"
              spellCheck={false} maxLength={200} />
            <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              {t.tokenHelp}
              <a href={TOKEN_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
                {t.openToken} <ExternalLink className="h-3 w-3" />
              </a>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={authorize} onChange={(e) => setAuthorize(e.target.checked)} />
            <span>{t.authorize}</span>
          </label>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>{t.save}</Button>
        </div>
      )}
    </section>
  );
}

function Detail({ bookingId, onBack }: { bookingId: number; onBack: () => void }) {
  const { m, lang } = useI18n();
  const t = m.registration;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["registration", bookingId], queryFn: () => api.registration(bookingId) });
  const manual = useQuery({ queryKey: ["manual"], queryFn: api.manualOverview, staleTime: 5 * 60_000 });
  const [data, setData] = useState<GuestData>(emptyGuests);
  const [cost, setCost] = useState("");
  const [errors, setErrors] = useState<Record<string, string[]> | undefined>();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    setData(q.data.data ?? emptyGuests());
    setCost(pesos(q.data.cost_cop ?? q.data.cost_proposed));
    setErrors(undefined);
    setEditing(false);
  }, [q.data]);

  const refresh = (d: unknown) => {
    qc.setQueryData(["registration", bookingId], d);
    qc.invalidateQueries({ queryKey: ["registration"], exact: true });
  };
  const link = useMutation({
    mutationFn: () => api.registrationLink(bookingId),
    onSuccess: async (r) => {
      await copy(checkinUrl(r.token));
      qc.invalidateQueries({ queryKey: ["registration"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const save = useMutation({
    mutationFn: () => api.saveRegistration(bookingId, data, cost.replace(/\D/g, "") || null),
    // Si no hubo cambios, la respuesta es idéntica y el efecto de arriba no corre: se cierra aquí.
    onSuccess: (d) => { refresh(d); setErrors(undefined); setEditing(false); toast.success(t.detail.saved); },
    onError: (e: ApiError) => { setErrors(e.fields); toast.error(e.message); },
  });
  const send = useMutation({
    mutationFn: () => api.sendTra(bookingId),
    onSuccess: (d) => {
      refresh(d);
      if (d.status === "tra_sent") toast.success(t.detail.sent);
      else toast.error(d.tra_error ?? t.statuses[d.status ?? "tra_error"]);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t.link.copied);
    } catch {
      // Sin permiso de portapapeles (p. ej. navegadores integrados): se deja seleccionado para copiarlo a mano.
      const el = document.getElementById("checkin-link") as HTMLInputElement | null;
      el?.focus();
      el?.select();
      toast.message(t.link.copyFailed);
    }
  }

  if (q.isLoading) return <div className="p-5"><Skeleton className="h-72" /></div>;
  if (q.isError) return <p className="p-5 text-sm text-danger">{(q.error as Error).message}</p>;
  const d = q.data;
  if (!d) return null;
  const hasData = Boolean(d.data);

  const costChanged = cost !== pesos(d.cost_cop ?? d.cost_proposed);
  const cancelEdit = () => { setData(d.data ?? emptyGuests()); setErrors(undefined); setEditing(false); };

  return (
    <>
      <SplitHeader
        title={d.guest_name || "—"}
        badge={<Badge variant={statusVariant(d.status)}>{t.statuses[d.status ?? "none"]}</Badge>}
        back={t.detail.back}
        onBack={onBack}
        links={<BookingLinks
            calendar={{ checkIn: d.check_in, unitTypeId: d.unit_type_id }}
            messagesRef={manual.data?.channel_mode === "connected" ? d.ref : null}
          />}
      >
        <p className="text-sm text-muted-foreground">
          {[
            shortRange(d.check_in, d.check_out, lang),
            channelName(m, d.channel),
            d.unit,
            d.filled_by ? (d.filled_by === "guest" ? t.byGuest : t.byHost) : null,
          ].filter(Boolean).join(" · ")}
        </p>
      </SplitHeader>

      <div className="divide-y divide-border">
        {(d.tra_sent_at || d.tra_error) && (
          <div className="space-y-1 p-4 text-sm @3xl:px-5">
            {d.tra_error && <p className="rounded-md bg-danger-subtle px-3 py-2 text-danger">{d.tra_error}</p>}
            {d.tra_sent_at && (
              <>
                <p className="font-medium">{t.detail.sentAt(`${dayLabel(d.tra_sent_at, lang)}, ${clock(d.tra_sent_at, lang)}`)}</p>
                {d.tra_code != null && <p className="text-muted-foreground">{t.detail.code(d.tra_code)}</p>}
                <p className="text-muted-foreground">{t.detail.locked}</p>
              </>
            )}
          </div>
        )}

        {d.editable && (
          <div className="flex flex-wrap items-center gap-2 p-4 @3xl:px-5">
            {d.token ? (
              <>
                <Input
                  id="checkin-link"
                  readOnly
                  value={checkinUrl(d.token)}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-48 flex-1 text-muted-foreground"
                  aria-label={t.link.copy}
                />
                <Button variant="secondary" onClick={() => copy(checkinUrl(d.token!))}>
                  <Copy size={16} aria-hidden /> {t.link.copy}
                </Button>
              </>
            ) : (
              <Button variant="secondary" onClick={() => link.mutate()} disabled={link.isPending}>
                <Link2 size={16} aria-hidden /> {t.link.create}
              </Button>
            )}
          </div>
        )}

        {!hasData && !editing && d.editable && (
          <div className="space-y-3 p-4 @3xl:px-5">
            <p className="text-sm text-muted-foreground">{t.detail.noData}</p>
            <Button variant="secondary" onClick={() => setEditing(true)}><Pencil size={16} aria-hidden /> {t.detail.edit}</Button>
          </div>
        )}

        {editing && d.editable ? (
          <div className="p-4 @3xl:p-5"><GuestForm value={data} onChange={setData} errors={errors} /></div>
        ) : hasData && (
          <div className="space-y-4 p-4 @3xl:p-5">
            <GuestSummary value={d.data!} />
            {d.editable && (
              <Button variant="secondary" onClick={() => setEditing(true)}><Pencil size={16} aria-hidden /> {t.detail.edit}</Button>
            )}
          </div>
        )}

        {d.editable && (hasData || editing) && (
          <div className="space-y-4 p-4 @3xl:p-5">
            <label className="block max-w-sm space-y-1 text-sm">
              <span className="font-medium">{t.detail.cost}</span>
              <Input value={cost ? formatCOP(cost, lang) : ""} inputMode="numeric"
                onChange={(e) => setCost(e.target.value.replace(/\D/g, ""))} />
              <span className="block text-xs text-muted-foreground">{t.detail.costHelp}</span>
            </label>
            <div className="flex flex-wrap gap-2">
              {(editing || costChanged) && (
                <Button onClick={() => save.mutate()} disabled={save.isPending}>{t.detail.save}</Button>
              )}
              {editing && <Button variant="secondary" onClick={cancelEdit}>{m.common.cancel}</Button>}
              {/* Con el costo sin guardar se enviaría el anterior: primero se guarda. */}
              {hasData && !editing && !costChanged && (
                <Button onClick={() => setConfirming(true)} disabled={send.isPending}>
                  <Send size={16} aria-hidden /> {send.isPending ? t.detail.sending : t.detail.send}
                </Button>
              )}
            </div>
          </div>
        )}

        {!d.editable && d.status === "tra_partial" && (
          <div className="p-4 @3xl:p-5">
            <Button onClick={() => send.mutate()} disabled={send.isPending}>
              <Send size={16} aria-hidden /> {send.isPending ? t.detail.sending : t.detail.send}
            </Button>
          </div>
        )}
      </div>

      <Dialog open={confirming} onClose={() => setConfirming(false)}>
        <h2 className="text-lg font-bold">{t.detail.send}</h2>
        <p className="mt-2 text-sm">{t.detail.confirm}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button onClick={() => { setConfirming(false); send.mutate(); }}>
            <Send size={16} aria-hidden /> {t.detail.send}
          </Button>
          <Button variant="secondary" autoFocus onClick={() => setConfirming(false)}>{m.common.cancel}</Button>
        </div>
      </Dialog>
    </>
  );
}
