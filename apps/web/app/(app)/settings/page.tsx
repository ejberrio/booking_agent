"use client";

import { Check, ChevronDown, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AccountCard } from "@/components/account/account-card";
import { DigestCard } from "@/components/account/digest-card";
import { OfflineCard } from "@/components/offline/offline-card";
import { DataCard } from "@/components/account/data-card";
import { UsageCard } from "@/components/account/usage-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { MinStayCard } from "@/components/min-stay/min-stay-card";
import { AreaEventsCard } from "@/components/events/area-events-card";
import { EventSourcesCard } from "@/components/events/event-sources-card";
import { HostFactsCard } from "@/components/host-facts/host-facts-card";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { PriceChange } from "@/components/ui/price-change";
import { ROWS, SettingsBlock, SettingsGroup } from "@/components/ui/settings-block";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveUnit, useUnits } from "@/lib/active-unit";
import { api } from "@/lib/api";
import { dateWithYear, formatCOP, rangeLabel, stamp } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/messages";
import { trServer } from "@/lib/i18n/server-messages";
import type { OffsetPreview, Poi, SecretStatus, SecretTestResult, WebhookStatus } from "@/lib/types";

const CHANNEL_NAMES: Record<string, string> = { booking: "Booking.com", airbnb: "Airbnb" };

/** Avisos de la vista previa del ajuste por canal: el conocido se traduce aquí; el resto, vía trServer. */
function offsetWarning(w: string, t: Messages["settings"]["offsets"]): string {
  const inactive = /^el canal (\w+) está inactivo: /.exec(w);
  if (inactive) return t.inactiveWarning(CHANNEL_NAMES[inactive[1]] ?? inactive[1]);
  return trServer(w);
}

function ChannelOffsetsCard() {
  const { m } = useI18n();
  const t = m.settings.offsets;
  const qc = useQueryClient();
  const offsets = useQuery({
    queryKey: ["channel-offsets"],
    queryFn: () => api.getChannelOffsets(),
  });
  const [editing, setEditing] = useState<string | null>(null);
  const [pct, setPct] = useState("");
  const [preview, setPreview] = useState<OffsetPreview | null>(null);

  const previewM = useMutation({
    mutationFn: () =>
      api.previewChannelOffset({ channel: editing!, offset_pct: Number(pct) }),
    onSuccess: setPreview,
    onError: (e: Error) => toast.error(e.message),
  });
  const applyM = useMutation({
    mutationFn: () =>
      api.applyChannelOffset({
        channel: editing!,
        offset_pct: Number(pct),
        fingerprint: preview!.fingerprint,
      }),
    onSuccess: (r) => {
      if (r.verified)
        toast.success(t.applied(CHANNEL_NAMES[r.channel] ?? r.channel, String(r.offset_pct)));
      else toast.warning(t.appliedUnverified(r.issue ? trServer(r.issue) : t.checkIssues));
      setEditing(null);
      setPreview(null);
      setPct("");
      qc.invalidateQueries({ queryKey: ["channel-offsets"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <SettingsBlock title={t.title} hint={t.description}>
      {offsets.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <ul className={ROWS}>
          {(offsets.data?.offsets ?? []).map((o) => (
            <li key={o.channel} className="py-2">
              <div className="flex items-center justify-between">
                <span>
                  {CHANNEL_NAMES[o.channel] ?? o.channel}
                  {!o.is_active && (
                    <span className="ml-2 text-xs text-muted-foreground">{t.inactive}</span>
                  )}
                </span>
                <span className="flex min-h-10 items-center gap-3">
                  <strong className="tabular-nums">
                    {o.offset_pct ? `${o.offset_pct > 0 ? "+" : ""}${o.offset_pct}%` : "0%"}
                  </strong>
                  {o.supported ? (
                    <Button
                      variant="ghost"
                      className="-mr-2 px-2"
                      onClick={() => {
                        setEditing(o.channel);
                        setPct(String(o.offset_pct ?? 0));
                        setPreview(null);
                      }}
                    >
                      {m.common.edit}
                    </Button>
                  ) : (
                    <span
                      className="text-xs text-muted-foreground"
                      title={t.basePriceHint}
                    >
                      {t.basePrice}
                    </span>
                  )}
                </span>
              </div>
              {editing === o.channel && (
                <div className="space-y-4 pb-3 pt-1">
                  <Field label={t.range}>
                    <span className="flex gap-2">
                      <Input
                        type="number"
                        className="w-28"
                        value={pct}
                        onChange={(e) => {
                          setPct(e.target.value);
                          setPreview(null); // la propuesta era para el valor anterior
                        }}
                      />
                      <Button onClick={() => previewM.mutate()} disabled={previewM.isPending || pct === ""}>
                        {t.preview}
                      </Button>
                    </span>
                  </Field>
                  {preview && (
                    <div className="space-y-1.5">
                      <p>
                        {preview.current_pct ?? "0"}% → <strong>{preview.new_pct}%</strong>
                      </p>
                      <p>
                        {t.example}{" "}
                        <PriceChange from={preview.example.base} to={preview.example.effective} />
                      </p>
                      {preview.warnings.map((w) => (
                        <p key={w} className="flex gap-2 text-accent">
                          <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
                          {offsetWarning(w, t)}
                        </p>
                      ))}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {preview && (
                      <Button onClick={() => applyM.mutate()} disabled={applyM.isPending}>
                        {t.apply}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditing(null);
                        setPreview(null);
                      }}
                    >
                      {m.common.cancel}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </SettingsBlock>
  );
}

function sourceLabel(s: SecretStatus, t: Messages["settings"]["secrets"]): string {
  if (s.unreadable) return t.sourceUnreadable;
  if (s.source === "app") return `${t.sourceApp}${s.updated_at ? ` · ${dateWithYear(s.updated_at.slice(0, 10))}` : ""}`;
  if (s.source === "env") return t.sourceEnv;
  return t.notConfigured;
}

/** Gestión write-only de secretos (feature 017): el valor nunca se muestra ni
 *  se puede recuperar; solo estado + pista de los últimos 4 caracteres. */
function SecretsCard() {
  const { m } = useI18n();
  const t = m.settings.secrets;
  // Guías, nombres y servicios por secreto (los desconocidos caen al texto del servidor).
  const help: Record<string, string | undefined> = t.help;
  const labels: Record<string, string | undefined> = t.labels;
  const services: Record<string, string | undefined> = t.services;
  const qc = useQueryClient();
  const secrets = useQuery({ queryKey: ["secrets"], queryFn: () => api.listSecrets() });
  const audit = useQuery({ queryKey: ["secrets-audit"], queryFn: () => api.listSecretAudit() });
  const [values, setValues] = useState<Record<string, string>>({});
  const [testResults, setTestResults] = useState<Record<string, SecretTestResult>>({});
  const [ask, confirmDialog] = useConfirm();

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["secrets"] });
    qc.invalidateQueries({ queryKey: ["secrets-audit"] });
  };
  const onError = (e: Error) => toast.error(e.message);

  const save = useMutation({
    mutationFn: (name: string) => api.setSecret(name, values[name] ?? ""),
    onSuccess: (_r, name) => {
      toast.success(t.saved);
      setValues((v) => ({ ...v, [name]: "" })); // write-only: el campo se limpia
      refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (name: string) => api.deleteSecret(name),
    onSuccess: () => {
      toast(t.removed);
      refresh();
    },
    onError,
  });
  // Beds24: el host pega el código de invitación y el servidor lo canjea por el
  // refresh token (que nunca llega al navegador).
  const [inviteCode, setInviteCode] = useState("");
  const redeem = useMutation({
    mutationFn: () => api.redeemBeds24Invite(inviteCode),
    onSuccess: () => {
      toast.success(t.redeemed);
      setInviteCode("");
      setTestResults((prev) => ({
        ...prev,
        beds24_refresh_token: { ok: true, detail: t.newTokenSaved },
      }));
      refresh();
    },
    onError,
  });
  const test = useMutation({
    mutationFn: (name: string) => api.testSecret(name),
    onSuccess: (r, name) => setTestResults((prev) => ({ ...prev, [name]: r })),
    onError,
  });

  return (
    <SettingsBlock title={t.title} hint={t.description}>
      {secrets.isLoading ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <div className={ROWS}>
          {/* Plegadas con <details>: el valor a medio pegar no se pierde al cerrar. */}
          {(secrets.data?.secrets ?? []).map((s) => {
            const name = labels[s.name] ?? s.label;
            const result = testResults[s.name];
            const pasteValue = (
              <Field label={t.newValue}>
                <span className="flex gap-2">
                  <Input
                    type="password"
                    autoComplete="off"
                    placeholder={t.newValuePlaceholder}
                    value={values[s.name] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [s.name]: e.target.value }))}
                  />
                  <Button
                    onClick={() => save.mutate(s.name)}
                    disabled={save.isPending || !(values[s.name] ?? "").trim()}
                  >
                    {m.common.save}
                  </Button>
                </span>
              </Field>
            );
            return (
              <details key={s.name} className="group/secret">
                <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold">{name}</span>
                      <Badge variant={s.configured ? "success" : "warning"}>
                        {s.configured ? t.configured(s.hint) : t.notConfigured}
                      </Badge>
                    </span>
                    <span className={`block text-xs ${s.unreadable ? "text-danger" : "text-muted-foreground"}`}>
                      {services[s.name] ?? s.service} · {sourceLabel(s, t)}
                    </span>
                  </span>
                  <ChevronDown size={16} className="shrink-0 text-muted-foreground transition-transform group-open/secret:rotate-180" aria-hidden />
                </summary>
                <div className="space-y-4 pb-5 pt-1">
                  {s.name === "beds24_refresh_token" ? (
                    <>
                      {/* Feature 044: el camino normal es el asistente; el token a mano queda en «Avanzado». */}
                      <Link href="/onboarding" className="inline-block">
                        <Button>{t.beds24Wizard}</Button>
                      </Link>
                      <Field label={t.invite} hint={t.inviteHelp}>
                        <span className="flex gap-2">
                          <Input
                            type="password"
                            autoComplete="off"
                            value={inviteCode}
                            onChange={(e) => setInviteCode(e.target.value)}
                          />
                          <Button
                            variant="secondary"
                            onClick={() => redeem.mutate()}
                            disabled={redeem.isPending || !inviteCode.trim()}
                          >
                            {t.redeem}
                          </Button>
                        </span>
                      </Field>
                      <details>
                        <summary className="min-h-10 cursor-pointer py-2 font-semibold text-muted-foreground">{t.advanced}</summary>
                        {pasteValue}
                      </details>
                    </>
                  ) : (
                    pasteValue
                  )}
                  {help[s.name] && <p className="max-w-prose text-xs text-muted-foreground">{help[s.name]}</p>}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="secondary" onClick={() => test.mutate(s.name)} disabled={test.isPending}>
                      {t.test}
                    </Button>
                    {s.source === "app" && (
                      <Button
                        variant="ghost"
                        className="px-2 text-danger hover:bg-danger-subtle"
                        onClick={() => ask({ text: t.confirmRemove(name), action: t.remove, danger: true, run: () => remove.mutate(s.name) })}
                        disabled={remove.isPending}
                      >
                        {t.remove}
                      </Button>
                    )}
                    {result && (
                      <span className={`inline-flex items-start gap-1.5 ${result.ok ? "text-success" : "text-danger"}`}>
                        {result.ok ? <Check size={16} className="mt-0.5 shrink-0" aria-hidden /> : <X size={16} className="mt-0.5 shrink-0" aria-hidden />}
                        {trServer(result.detail)}
                      </span>
                    )}
                  </div>
                </div>
              </details>
            );
          })}
        </div>
      )}

      {(audit.data?.entries.length ?? 0) > 0 && (
        <div>
          <p className="text-sm font-semibold">{t.recentChanges}</p>
          <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
            {audit.data!.entries.slice(0, 6).map((e, i) => (
              <li key={i}>
                {stamp(e.changed_at)} · {labels[e.name] ?? e.name} ·{" "}
                {e.action === "set" ? t.auditSet(e.hint) : t.auditDeleted}
              </li>
            ))}
          </ul>
        </div>
      )}
      {confirmDialog}
    </SettingsBlock>
  );
}

/** POIs que dirigen las búsquedas del scan (feature 018). Dato local. */
function PoisCard() {
  const { m } = useI18n();
  const t = m.settings.pois;
  const qc = useQueryClient();
  const pois = useQuery({ queryKey: ["pois"], queryFn: () => api.listPois() });
  const empty = { name: "", note: "", from: "", to: "" };
  const [form, setForm] = useState(empty);

  const refresh = () => qc.invalidateQueries({ queryKey: ["pois"] });
  const onError = (e: Error) => toast.error(e.message);

  const create = useMutation({
    mutationFn: () =>
      api.createPoi({
        name: form.name.trim(),
        note: form.note.trim() || null,
        date_from: form.from || null,
        date_to: form.to || null,
      }),
    onSuccess: () => {
      toast.success(t.added);
      setForm(empty);
      refresh();
    },
    onError,
  });
  const toggle = useMutation({
    mutationFn: (p: Poi) => api.updatePoi(p.id, { is_active: !p.is_active }),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deletePoi(id),
    onSuccess: refresh,
    onError,
  });

  const vigencia = (p: Poi) =>
    !p.date_from && !p.date_to
      ? t.always
      : p.date_from && p.date_to
        ? rangeLabel(p.date_from, p.date_to)
        : `${p.date_from ? dateWithYear(p.date_from) : "…"} – ${p.date_to ? dateWithYear(p.date_to) : "…"}`;

  return (
    <SettingsBlock title={t.title} hint={t.description}>
      {pois.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        !!pois.data?.pois.length && (
          <ul className={ROWS}>
            {pois.data.pois.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-3 py-2.5">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {p.name}
                    {!p.is_active && <Badge variant="muted">{t.inactive}</Badge>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {vigencia(p)}
                    {p.note ? ` · ${p.note}` : ""}
                  </p>
                </div>
                <div className="-mx-2 flex">
                  <Button variant="ghost" className="px-2" onClick={() => toggle.mutate(p)}>
                    {p.is_active ? t.deactivate : t.reactivate}
                  </Button>
                  <Button
                    variant="ghost"
                    className="px-2 text-danger hover:bg-danger-subtle"
                    onClick={() => remove.mutate(p.id)}
                  >
                    {t.remove}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )
      )}
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <Field label={t.nameLabel}>
          <Input placeholder={t.namePlaceholder} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label={t.noteLabel}>
          <Input placeholder={t.notePlaceholder} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        <Field label={t.fromLabel}>
          <Input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        </Field>
        <Field label={t.toLabel}>
          <Input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
        </Field>
      </div>
      <Button onClick={() => create.mutate()} disabled={create.isPending || !form.name.trim()}>
        {t.add}
      </Button>
    </SettingsBlock>
  );
}

/** Configuración del escaneo diario (feature 018). */
function ScanConfigCard() {
  const { m } = useI18n();
  const t = m.settings.scan;
  const qc = useQueryClient();
  const cfg = useQuery({ queryKey: ["scan-config"], queryFn: () => api.getScanConfig() });
  const [zone, setZone] = useState<string | null>(null);
  const [queries, setQueries] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () =>
      api.updateScanConfig({
        ...(zone !== null ? { zone: zone.trim() || null } : {}),
        ...(queries !== null ? { queries_per_scan: Number(queries) } : {}),
      }),
    onSuccess: () => {
      toast.success(t.saved);
      setZone(null);
      setQueries(null);
      qc.invalidateQueries({ queryKey: ["scan-config"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <SettingsBlock
      title={t.title}
      hint={
        <>
          {t.effectiveZone} <strong>{cfg.data?.effective_zone ?? "…"}</strong> · {t.queriesPerRun}{" "}
          <strong>{cfg.data?.queries_per_scan ?? "…"}</strong> {t.freeQuota}
        </>
      }
    >
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <Field label={t.zoneLabel}>
          <Input
            placeholder={t.zonePlaceholder}
            value={zone ?? cfg.data?.zone ?? ""}
            onChange={(e) => setZone(e.target.value)}
          />
        </Field>
        <Field label={t.queriesPlaceholder}>
          <Input
            type="number"
            value={queries ?? String(cfg.data?.queries_per_scan ?? "")}
            onChange={(e) => setQueries(e.target.value)}
          />
        </Field>
      </div>
      <Button onClick={() => save.mutate()} disabled={save.isPending || (zone === null && queries === null)}>
        {m.common.save}
      </Button>
    </SettingsBlock>
  );
}

const WEBHOOK_VARIANT: Record<WebhookStatus["status"], "success" | "warning" | "muted"> = {
  unconfigured: "muted",
  never: "warning",
  active: "success",
  idle: "warning",
};

function CopyRow({ value, secret }: { value: string; secret?: boolean }) {
  const { m } = useI18n();
  return (
    <div className="flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-2 text-xs">
        {value}
      </code>
      <Button
        variant="secondary"
        className="shrink-0 px-3"
        onClick={() =>
          navigator.clipboard
            .writeText(value)
            .then(() => toast.success(secret ? m.settings.webhooks.lineCopied : m.common.copied))
            .catch(() => toast.error(m.common.copyFailed))
        }
      >
        {m.common.copy}
      </Button>
    </div>
  );
}

/** Reservas en tiempo real (feature 020): estado de los avisos de Beds24, clave y guía. */
function WebhooksCard() {
  const { m } = useI18n();
  const t = m.settings.webhooks;
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ["webhook-status"],
    queryFn: () => api.getWebhookStatus(),
    refetchInterval: 60_000,
  });
  // La línea con la clave solo vive en memoria de esta pantalla: no se vuelve a mostrar.
  const [line, setLine] = useState<string | null>(null);
  const generate = useMutation({
    mutationFn: () => api.generateWebhookKey(),
    onSuccess: (r) => {
      setLine(r.header_line);
      qc.invalidateQueries({ queryKey: ["webhook-status"] });
      qc.invalidateQueries({ queryKey: ["secrets"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const st = status.data;
  const state = st ? { label: t.states[st.status], variant: WEBHOOK_VARIANT[st.status] } : null;

  const [ask, confirmDialog] = useConfirm();
  const onGenerate = () => {
    if (st?.configured) {
      ask({ text: t.confirmRegenerate, action: t.generateNew, danger: true, run: () => generate.mutate() });
    } else generate.mutate();
  };

  return (
    <SettingsBlock
      title={t.title}
      hint={t.description}
      badge={state && <Badge variant={state.variant}>{state.label}</Badge>}
    >
      {status.isLoading ? (
        <Skeleton className="h-16 w-full" />
      ) : st ? (
        <>
          {st.configured && (
            <p className="text-sm text-muted-foreground">
              {t.lastNotice}{" "}
              {st.last_accepted_at ? stamp(st.last_accepted_at) : t.noneYet} ·{" "}
              {t.stats(st.counts_7d.accepted, st.counts_7d.rejected, st.counts_7d.failed)}
            </p>
          )}

          {line ? (
            <div className="space-y-2 rounded-md bg-accent-subtle p-3">
              <p className="text-sm font-semibold text-accent">{t.copyNow}</p>
              <CopyRow value={line} secret />
            </div>
          ) : (
            <Button variant={st.configured ? "secondary" : "primary"} onClick={onGenerate} disabled={generate.isPending}>
              {st.configured ? t.generateNew : t.generate}
            </Button>
          )}

          <details open={st.status !== "active"} className="text-sm">
          <summary className="min-h-10 cursor-pointer py-2 font-semibold">{t.howTo}</summary>
          <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
            <li>{t.step1}</li>
            <li>
              {t.step2Open} <strong>Settings → Properties → Access</strong>{t.step2Section}{" "}
              <strong>Booking Webhook</strong>.
            </li>
            <li>
              <strong>Webhook Version</strong>: 2.
            </li>
            <li>
              <strong>URL</strong>:
              <CopyRow value={st.endpoint_url} />
            </li>
            <li>
              <strong>Custom Header</strong>
              {t.step5Paste} <code>{st.header_name}:</code>
              {t.step5Press} <strong>Save</strong>.
            </li>
            <li>{t.step6(t.states.active)}</li>
          </ol>
          </details>
        </>
      ) : (
        <p className="text-sm text-danger">{t.loadError}</p>
      )}
      {confirmDialog}
    </SettingsBlock>
  );
}

/** Precio mínimo por noche (feature 022): piso de las promociones de sugerencias. */
function MinPriceCard() {
  const { m } = useI18n();
  const t = m.settings.minPrice;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["min-price"], queryFn: () => api.getMinPrice() });
  const [value, setValue] = useState("");
  const save = useMutation({
    mutationFn: (v: number | null) => api.putMinPrice(v),
    onSuccess: (r) => {
      toast.success(r.min_price ? t.saved : t.removed);
      setValue("");
      qc.invalidateQueries({ queryKey: ["min-price"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const current = q.data?.min_price;
  const parsed = Number(value);
  return (
    <SettingsBlock id="precio-minimo" title={t.title} hint={t.description}>
      <p className="text-sm font-semibold">{current ? t.current(formatCOP(current)) : t.none}</p>
      <div className="flex flex-wrap gap-2">
        <MoneyInput
          className="w-40"
          aria-label={t.title}
          placeholder={t.placeholder}
          value={value}
          onValue={setValue}
        />
        <Button onClick={() => save.mutate(parsed)} disabled={save.isPending || !parsed}>
          {m.common.save}
        </Button>
        {current && (
          <Button
            variant="secondary"
            onClick={() => save.mutate(null)}
            disabled={save.isPending}
          >
            {t.remove}
          </Button>
        )}
      </div>
    </SettingsBlock>
  );
}

function PushCard() {
  const { m } = useI18n();
  const t = m.settings.push;
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["push-status"], queryFn: () => api.pushStatus() });
  const devices = useQuery({ queryKey: ["push-devices"], queryFn: () => api.listPushDevices() });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["push-devices"] });
    qc.invalidateQueries({ queryKey: ["push-status"] });
  };
  const update = useMutation({
    mutationFn: (v: { id: number; notify_bookings?: boolean; notify_suggestions?: boolean }) =>
      api.updatePushDevice(v.id, v),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deletePushDevice(id),
    onSuccess: refresh,
    onError: (e: Error) => toast.error(e.message),
  });
  const test = useMutation({
    mutationFn: () => api.testPush(),
    onSuccess: (r) => {
      if (!r.configured) toast.warning(t.testNotConfigured);
      else if (r.failed && !r.sent) toast.error(t.testResult(r.sent, r.failed));
      else toast.success(t.testResult(r.sent, r.failed));
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const list = devices.data ?? [];
  const [ask, confirmDialog] = useConfirm();

  return (
    <SettingsBlock
      title={t.title}
      hint={t.description}
      badge={
        status.data && (
          <Badge variant={status.data.configured ? "success" : "warning"}>
            {status.data.configured ? t.configured : m.settings.secrets.notConfigured}
          </Badge>
        )
      }
    >
      {status.data && !status.data.configured && (
        <p className="rounded-md bg-accent-subtle px-3 py-2 text-sm text-accent">{t.notConfigured}</p>
      )}
      {devices.isLoading ? (
        <Skeleton className="h-12 w-full" />
      ) : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.noDevices}</p>
      ) : (
        <ul className={ROWS}>
          {list.map((d) => (
            <li key={d.id} className="py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {d.model || (d.platform === "ios" ? "iPhone" : "Android")}
                  {d.app_version && (
                    <span className="ml-1 font-normal text-muted-foreground">· {t.androidVersion(d.app_version)}</span>
                  )}
                </span>
                <Button
                  variant="ghost"
                  className="-mr-2 px-2 text-danger hover:bg-danger-subtle"
                  onClick={() => ask({ text: t.confirmRemove, action: t.remove, danger: true, run: () => remove.mutate(d.id) })}
                >
                  {t.remove}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {t.lastSeen(stamp(d.last_seen_at))}
                {!d.enabled && <span className="text-accent"> · {t.disabled}</span>}
              </p>
              <div className="flex flex-wrap gap-x-5">
                <label className="flex min-h-10 items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={d.notify_bookings}
                    onChange={(e) => update.mutate({ id: d.id, notify_bookings: e.target.checked })}
                  />
                  {t.bookings}
                </label>
                <label className="flex min-h-10 items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={d.notify_suggestions}
                    onChange={(e) => update.mutate({ id: d.id, notify_suggestions: e.target.checked })}
                  />
                  {t.suggestions}
                </label>
              </div>
              {d.last_error && d.enabled && <p className="mt-1 text-danger">{trServer(d.last_error)}</p>}
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" onClick={() => test.mutate()} disabled={test.isPending || list.length === 0}>
        {t.test}
      </Button>
      {confirmDialog}
    </SettingsBlock>
  );
}

const GROUPS = ["account", "prices", "replies", "events", "phone", "connection", "keys", "data"] as const;

export default function SettingsPage() {
  const { m } = useI18n();
  const t = m.settings;
  const [unitTypeId] = useActiveUnit();
  const units = useUnits();
  const unit = units.data?.find((u) => u.id === unitTypeId);
  const test = useMutation({ mutationFn: () => api.testConnection() });

  // Enlaces directos (#precio-minimo): los tramos crecen al llegar sus datos, así que se vuelve a
  // bajar cuando terminan de cargar.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    const go = () => document.getElementById(id)?.scrollIntoView();
    go();
    const timer = setTimeout(go, 700);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-bold">{t.title}</h1>
      <div className="mt-5 grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label={t.sections} className="lg:sticky lg:top-8 lg:self-start">
          <ul className="flex flex-wrap gap-x-5 lg:flex-col">
            {GROUPS.map((g) => (
              <li key={g}>
                <a href={`#${g}`} className="inline-flex min-h-10 items-center text-sm font-semibold text-primary hover:underline">
                  {t.groups[g]}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {/* Todo queda montado: aquí hay una clave que solo se muestra una vez y campos a medio llenar. */}
        <div className="min-w-0 space-y-9">
          <SettingsGroup id="account" title={t.groups.account}>
            <AccountCard />
            <UsageCard />
            {unit && (
              <SettingsBlock title={t.prefs.title} hint={t.prefs.activeUnit(unit.name)} />
            )}
          </SettingsGroup>

          <SettingsGroup id="prices" title={t.groups.prices}>
            <MinPriceCard />
            <MinStayCard />
            <ChannelOffsetsCard />
          </SettingsGroup>

          <SettingsGroup id="replies" title={t.groups.replies}>
            <HostFactsCard />
          </SettingsGroup>

          <SettingsGroup id="events" title={t.groups.events}>
            <AreaEventsCard />
            <EventSourcesCard />
            <PoisCard />
            <ScanConfigCard />
          </SettingsGroup>

          <SettingsGroup id="phone" title={t.groups.phone}>
            <PushCard />
            <DigestCard />
          </SettingsGroup>

          <SettingsGroup id="connection" title={t.groups.connection}>
            <OfflineCard />
            <SettingsBlock title={t.beds24.title} hint={t.beds24.description}>
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="secondary" onClick={() => test.mutate()} disabled={test.isPending}>
                  {t.beds24.check}
                </Button>
                {test.data && (
                  <Badge variant={test.data.status === "connected" ? "success" : "warning"}>
                    {t.beds24.status[test.data.status] ?? test.data.status}
                  </Badge>
                )}
              </div>
            </SettingsBlock>
            <WebhooksCard />
          </SettingsGroup>

          <SettingsGroup id="keys" title={t.groups.keys}>
            <SecretsCard />
            <SettingsBlock title={t.llm.title} hint={t.llm.description} />
          </SettingsGroup>

          <SettingsGroup id="data" title={t.groups.data}>
            <DataCard />
          </SettingsGroup>
        </div>
      </div>
    </div>
  );
}
