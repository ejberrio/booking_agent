"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { HostexCheck } from "@/components/connection/hostex-check";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { Field, SELECT } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { stamp } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Beds24Rooms } from "@/lib/types";
import { managerName } from "@/lib/use-manager";
import { cn } from "@/lib/utils";

// Asistente «Conectar Beds24» (feature 044, #150): generar código → pegar → elegir → importar.
const BEDS24_URL = "https://beds24.com/control3.php";
const GUIDE = {
  airbnb: "https://wiki.beds24.com/index.php/Connect_Airbnb_Account",
  booking: "https://wiki.beds24.com/index.php/Booking.com:_Synchronise_bookings_prices_availability",
};
const READ = ["bookings", "bookings-personal", "inventory", "properties", "channels"];
const WRITE = ["bookings-personal", "inventory", "channels"];  // bookings-personal: responder mensajes (045)

type Step = 1 | 2 | 3 | 4;

export default function ConnectPage() {
  const { m, lang } = useI18n();
  const t = m.connection;
  const qc = useQueryClient();
  const info = useQuery({ queryKey: ["connection"], queryFn: api.connection });
  const [step, setStep] = useState<Step | null>(null);
  const [code, setCode] = useState("");
  const [rooms, setRooms] = useState<Beds24Rooms | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [links, setLinks] = useState<Record<number, string>>({});

  const fromRooms = (r: Beds24Rooms) => {
    setRooms(r);
    const sel = r.properties.flatMap((p) => p.rooms.filter((x) => x.selected).map((x) => x.id));
    setPicked(new Set(sel));
    // Modo sin conexión: propone asociar cada apartamento con una habitación, en orden.
    setLinks(Object.fromEntries((r.manual_units ?? []).map((u, i) => [u.id, sel[i] ?? ""])));
  };
  const redeem = useMutation({
    mutationFn: () => api.redeemConnection(code.trim()),
    onSuccess: (r) => {
      fromRooms(r);
      setCode("");
      setStep(3);
      qc.invalidateQueries({ queryKey: ["connection"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const loadRooms = useMutation({
    mutationFn: api.beds24Rooms,
    onSuccess: (r) => {
      fromRooms(r);
      setStep(3);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const importRemote = useMutation({
    mutationFn: () => api.importRemote(),
    onError: () => toast.error(t.step4.failed),
    onSettled: () => qc.invalidateQueries(),
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!rooms) throw new Error(t.step3.none);
      const allIds = rooms.properties.filter((p) => !p.taken).flatMap((p) => p.rooms.map((r) => r.id));
      const ids = allIds.filter((id) => picked.has(id));
      if (ids.length === 0) throw new Error(t.step3.none);
      const manual = rooms.manual_units ?? [];
      if (manual.length > 0) {
        const chosen = manual.map((u) => links[u.id]);
        if (chosen.some((r) => !r || !picked.has(r)) || new Set(chosen).size !== chosen.length) {
          throw new Error(t.link.missing);
        }
        await api.linkManual(ids, links);
        return;
      }
      await api.saveBeds24Selection(ids.length === allIds.length ? null : ids);
    },
    onSuccess: () => {
      setStep(4);
      importRemote.mutate();
      qc.invalidateQueries({ queryKey: ["connection"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (info.isLoading) return <Skeleton className="h-96" />;
  const c = info.data;
  if (!c) return null;

  if (c.provider && c.provider !== "beds24") {
    // Feature 064: el asistente es de Beds24; con otro canal solo se muestra el estado.
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <h1 className="text-2xl font-bold">{t.other(managerName(c))}</h1>
        <Card className="space-y-2">
          <Badge variant={c.status === "connected" ? "success" : "warning"}>{t.statuses[c.status]}</Badge>
          {c.reason === "plan" && <p className="text-sm">{t.banner.plan(managerName(c))}</p>}
          {c.last_verified_at && (
            <CardDescription>{t.connected.since(stamp(c.last_verified_at, lang))}</CardDescription>
          )}
        </Card>
        <HostexCheck />
      </div>
    );
  }

  const connected = c.mode !== "manual" && c.status === "connected" && c.has_token;
  const current: Step = step ?? (connected ? 4 : 1);
  const toggle = (id: string) =>
    setPicked((old) => {
      const n = new Set(old);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        {!(connected && step === null) && (
          <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t.intro}</p>
        )}
      </div>
      {c.sandbox && <p className="rounded-md bg-accent-subtle px-3 py-2 text-sm text-accent">{t.sandbox}</p>}

      {/* Los pasos solo mientras se conecta; ya conectado estorban. */}
      {!(connected && step === null) && (
        <ol className="grid grid-cols-4 gap-2 text-sm">
          {t.steps.map((label, i) => (
            <li key={label} aria-current={current === i + 1 ? "step" : undefined}
              className={cn("border-t-4 pt-2", i + 1 <= current ? "border-primary" : "border-border",
                current === i + 1 ? "font-semibold" : "text-muted-foreground")}>
              <span className="tabular-nums">{i + 1}</span>
              <span className={cn("ml-1.5", current !== i + 1 && "sr-only sm:not-sr-only sm:ml-1.5")}>{label}</span>
            </li>
          ))}
        </ol>
      )}

      {connected && step === null && (
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold">{t.connected.title}</h2>
            <Badge variant="success">{t.statuses.connected}</Badge>
          </div>
          {c.last_verified_at && (
            <CardDescription>{t.connected.since(stamp(c.last_verified_at, lang))}</CardDescription>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => loadRooms.mutate()} disabled={loadRooms.isPending}>{t.connected.change}</Button>
            <Button variant="secondary" onClick={() => { setStep(4); importRemote.mutate(); }}>
              {t.connected.reimport}
            </Button>
            <Button variant="secondary" onClick={() => setStep(1)}>{t.connected.reconnect}</Button>
          </div>
        </Card>
      )}

      {current === 1 && (!connected || step === 1) && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">{t.step1.title}</h2>
          <a href={BEDS24_URL} target="_blank" rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
            {t.step1.open} <ExternalLink size={14} aria-hidden />
          </a>
          <p className="text-sm">{t.step1.path}</p>
          <p className="text-sm text-muted-foreground">{t.step1.perms}</p>
          <div className="grid gap-5 sm:grid-cols-2">
            <PermList title={t.step1.read} items={READ} copy={t.step1.copy} copied={t.step1.copied} />
            <PermList title={t.step1.write} items={WRITE} copy={t.step1.copy} copied={t.step1.copied} />
          </div>
          <p className="text-sm text-accent">{t.step1.expires}</p>
          <details className="border-y border-border text-sm">
            <summary className="min-h-11 cursor-pointer py-3 font-semibold">{t.guideTitle}</summary>
            <ul className="list-disc space-y-2 pl-5 text-muted-foreground">
              {t.guideItems.map((g) => <li key={g}>{g}</li>)}
            </ul>
            <div className="flex flex-wrap gap-x-5 gap-y-1 py-3">
              <a href={GUIDE.airbnb} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">{t.guideLinks.airbnb}</a>
              <a href={GUIDE.booking} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">{t.guideLinks.booking}</a>
            </div>
          </details>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => setStep(2)}>{t.step1.next}</Button>
            {connected && <Button variant="secondary" onClick={() => setStep(null)}>{m.common.cancel}</Button>}
          </div>
        </Card>
      )}

      {current === 2 && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">{t.step2.title}</h2>
          <Field label={t.step2.placeholder}>
            <Input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" spellCheck={false}
              autoCapitalize="none" />
          </Field>
          <div className="flex gap-2">
            <Button onClick={() => redeem.mutate()} disabled={!code.trim() || redeem.isPending}>
              {redeem.isPending ? t.step2.validating : t.step2.validate}
            </Button>
            <Button variant="secondary" onClick={() => setStep(1)}>{t.step2.back}</Button>
          </div>
        </Card>
      )}

      {current === 3 && rooms && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">{t.step3.title}</h2>
          <CardDescription>{t.step3.hint}</CardDescription>
          <ul className="divide-y divide-border border-y border-border">
            {rooms.properties.map((p) => (
              <li key={p.id} className={cn("py-3", p.taken && "text-muted-foreground")}>
                <p className="text-sm font-semibold">
                  {p.name} <span className="text-xs font-normal text-muted-foreground">· {p.currency}</span>
                </p>
                {p.taken && <p className="text-xs text-accent">{t.step3.taken}</p>}
                <div className="mt-1">
                  {p.rooms.map((r) => (
                    <label key={r.id} className="flex min-h-10 items-center gap-2 text-sm">
                      <input type="checkbox" className="h-4 w-4 shrink-0" disabled={p.taken} checked={!p.taken && picked.has(r.id)}
                        onChange={() => toggle(r.id)} />
                      <span>{r.name}</span>
                      <span className="text-xs text-muted-foreground">· {t.step3.units(r.units)}</span>
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {(rooms.manual_units ?? []).length > 0 && (
            <div className="space-y-3">
              <h3 className="font-bold">{t.link.title}</h3>
              <p className="text-sm text-muted-foreground">{t.link.hint}</p>
              {(rooms.manual_units ?? []).map((u) => (
                <Field key={u.id} label={u.name}>
                  <select className={SELECT}
                    value={links[u.id] ?? ""} onChange={(e) => setLinks((l) => ({ ...l, [u.id]: e.target.value }))}>
                    <option value="">{t.link.pick}</option>
                    {rooms.properties.filter((p) => !p.taken).flatMap((p) => p.rooms
                      .filter((r) => picked.has(r.id))
                      .map((r) => <option key={r.id} value={r.id}>{p.name} · {r.name}</option>))}
                  </select>
                </Field>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => save.mutate()} disabled={save.isPending || picked.size === 0}>{t.step3.save}</Button>
            {connected && <Button variant="secondary" onClick={() => setStep(null)}>{m.common.cancel}</Button>}
          </div>
        </Card>
      )}

      {current === 4 && step === 4 && (
        <Card className="space-y-4">
          <h2 className="text-lg font-bold">{t.step4.title}</h2>
          {importRemote.isPending && <p className="text-sm text-muted-foreground">{t.step4.running}</p>}
          {importRemote.data && <p className="text-sm">{t.step4.done(importRemote.data.created)}</p>}
          {importRemote.isError && <p className="text-sm text-danger">{t.step4.failed}</p>}
          {!importRemote.isPending && (
            <Link href="/" className="inline-block"><Button>{t.step4.go}</Button></Link>
          )}
        </Card>
      )}

      {step === null && <HostexCheck />}
    </div>
  );
}

function PermList({ title, items, copy, copied }: { title: string; items: string[]; copy: string; copied: string }) {
  const [done, setDone] = useState(false);
  return (
    <div>
      <div className="flex items-center justify-between border-b border-border">
        <span className="text-sm font-semibold">{title}</span>
        <button type="button" className="inline-flex min-h-9 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(items.join(", "));
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            } catch {
              /* sin portapapeles: el texto está a la vista */
            }
          }}>
          {done ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {done ? copied : copy}
        </button>
      </div>
      <ul className="mt-2 space-y-0.5 text-sm">
        {items.map((i) => <li key={i}><code>{i}</code></li>)}
      </ul>
    </div>
  );
}
