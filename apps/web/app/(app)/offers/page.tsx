"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ExternalLink, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm";
import { Field, SELECT } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PriceChange } from "@/components/ui/price-change";
import { Skeleton } from "@/components/ui/skeleton";
import { useActiveUnit } from "@/lib/active-unit";
import { api, type PromotionInput } from "@/lib/api";
import { dateWithYear, formatCOP, rangeLabel } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useManagerName } from "@/lib/use-manager";
import { trServer } from "@/lib/i18n/server-messages";
import { EXTERNAL_LINKS } from "@/lib/links";
import type { Lang } from "@/lib/i18n/core";
import type { Messages } from "@/lib/i18n/messages";
import type { NativeDeal, NativeDealInput, PromotionPreview } from "@/lib/types";
import { UnitGate } from "@/components/account/unit-gate";

// Feature 026: sin unidades en la cuenta → estado vacío con el camino a Ajustes.
export default function OffersPage() {
  return (
    <UnitGate>
      <OffersPageContent />
    </UnitGate>
  );
}

function OffersPageContent() {
  const { m, lang } = useI18n();
  const t = m.offers;
  const cm = useManagerName();
  const isBeds24 = cm === "Beds24"; // las páginas de deals enlazadas son de Beds24
  const [unitTypeId] = useActiveUnit();
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["promotions", unitTypeId],
    queryFn: () => api.listPromotions(unitTypeId),
  });

  const [ask, confirmDialog] = useConfirm();
  const [form, setFields] = useState({
    name: "",
    first_night: "",
    last_night: "",
    discount_pct: "",
    min_nights: "",
  });
  // Alcance de canales: ambos marcados = todos (null); una selección parcial limita.
  const [scope, setChannels] = useState<{ booking: boolean; airbnb: boolean }>({
    booking: true,
    airbnb: true,
  });
  const [preview, setPreview] = useState<PromotionPreview | null>(null);
  // La propuesta vale para los datos con los que se pidió: al cambiarlos hay que volver a verla.
  const setForm = (f: typeof form) => {
    setFields(f);
    setPreview(null);
  };
  const setScope = (v: typeof scope) => {
    setChannels(v);
    setPreview(null);
  };

  const refresh = () => qc.invalidateQueries({ queryKey: ["promotions", unitTypeId] });

  const scopeList = (): string[] | null => {
    const selected = (["booking", "airbnb"] as const).filter((c) => scope[c]);
    return selected.length === 2 ? null : selected;
  };
  const scopeLabel = (s: string[] | null | undefined) =>
    !s || s.length === 2
      ? t.allChannels
      : t.onlyChannels(s.map((c) => (c === "booking" ? "Booking.com" : "Airbnb")));

  const buildInput = (): PromotionInput => ({
    unit_type_id: unitTypeId,
    name: form.name.trim(),
    first_night: form.first_night,
    last_night: form.last_night,
    discount_pct: form.discount_pct ? Number(form.discount_pct) : null,
    min_nights: form.min_nights ? Number(form.min_nights) : null,
    channels_scope: scopeList(),
  });

  const previewM = useMutation({
    mutationFn: () => api.previewPromotion(buildInput()),
    onSuccess: setPreview,
    onError: (e: Error) => toast.error(e.message),
  });

  const applyM = useMutation({
    mutationFn: () =>
      api.applyPromotion({
        ...buildInput(),
        fingerprint: preview!.fingerprint,
        confirm_overlap: preview!.warnings.some((w) => w.includes("solapa")),
      }),
    onSuccess: (r) => {
      if (r.status === "published") toast.success(t.createdPublished);
      else toast.warning(t.savedNotPublished(r.issue ? trServer(r.issue) : t.checkIssues));
      setPreview(null);
      setForm({ name: "", first_night: "", last_night: "", discount_pct: "", min_nights: "" });
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const retireM = useMutation({
    mutationFn: (id: number) => api.retirePromotion(id),
    onSuccess: () => {
      toast(t.retired);
      refresh();
    },
    onError: () => toast.error(t.retireFailed),
  });

  const active = data?.promotions.filter((p) => p.status !== "retired" && !p.finished) ?? [];
  const retired = data?.promotions.filter((p) => p.status === "retired" || p.finished) ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6 @container">
      <h1 className="text-2xl font-bold">{t.title}</h1>
      {/* Lo que ya está vigente primero; crear, al lado. En celular: lista, crear, deals. */}
      <div className="grid items-start gap-6 @3xl:grid-cols-[minmax(0,1fr)_21rem] @3xl:grid-rows-[auto_1fr]">
        <Card>
          <h2 className="text-lg font-bold">{t.myPromotions}</h2>
          {isLoading ? (
            <Skeleton className="mt-3 h-16 w-full" />
          ) : !active.length && !retired.length ? (
            <CardDescription className="mt-2">
              {t.emptyBefore}{" "}
              <Link className="font-semibold text-primary hover:underline" href="/chat">{t.emptyLink}</Link>
              {t.emptyAfter}
            </CardDescription>
          ) : (
            <>
              {active.length > 0 ? (
                <ul className="mt-3 divide-y divide-border border-y border-border text-sm">
                  {active.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-3">
                      <div className="min-w-0 flex-1 basis-56 space-y-0.5">
                        <p className="flex flex-wrap items-center gap-2 font-semibold">
                          <span className="[overflow-wrap:anywhere]">{p.name}</span>
                          {p.source === "suggestion" && <Badge>{t.fromSuggestions}</Badge>}
                          {p.status === "sync_error" && <Badge variant="danger">{t.notPublished}</Badge>}
                        </p>
                        <p>
                          {rangeLabel(p.first_night, p.last_night, lang)}
                          {" · "}
                          <PriceChange from={p.base_price} to={p.price} />
                        </p>
                        <p className="text-muted-foreground">
                          {[
                            p.saving && t.savingInline(formatCOP(p.saving, lang)),
                            p.min_nights && t.minInline(p.min_nights),
                            scopeLabel(p.channels_scope),
                          ].filter(Boolean).join(" · ")}
                        </p>
                        {p.no_free_nights && <p className="text-accent">{t.noFreeNights}</p>}
                      </div>
                      <Button
                        variant="ghost"
                        className="-mx-2 px-2 text-danger hover:bg-danger-subtle"
                        onClick={() => ask({ text: t.confirmRetire(p.name), action: t.retire, danger: true, run: () => retireM.mutate(p.id) })}
                        disabled={retireM.isPending}
                      >
                        {t.retire}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <CardDescription className="mt-2">{t.noneActive}</CardDescription>
              )}
              {retired.length > 0 && (
                <details className="group mt-3 text-sm">
                  <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 font-semibold text-muted-foreground [&::-webkit-details-marker]:hidden">
                    {t.past(retired.length)}
                    <ChevronDown size={16} className="transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <ul className="divide-y divide-border border-y border-border text-muted-foreground">
                    {retired.map((p) => (
                      <li key={p.id} className="py-2">
                        {p.name} · {rangeLabel(p.first_night, p.last_night, lang)}{" "}
                        {p.status === "retired" ? t.retiredTag : t.finishedTag}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </Card>

        <Card className="@3xl:col-start-2 @3xl:row-span-2 @3xl:row-start-1">
          <h2 className="text-lg font-bold">{t.createTitle}</h2>
          <CardDescription className="mt-1">{t.createDesc}</CardDescription>
          <div className="mt-4 grid grid-cols-2 items-end gap-x-3 gap-y-4">
            <Field label={t.name} className="col-span-2">
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder={t.namePlaceholder}
              />
            </Field>
            <Field label={t.firstNight} className="col-span-2 sm:col-span-1 @3xl:col-span-2">
              <Input
                type="date"
                value={form.first_night}
                onChange={(e) => setForm({ ...form, first_night: e.target.value })}
              />
            </Field>
            <Field label={t.lastNight} className="col-span-2 sm:col-span-1 @3xl:col-span-2">
              <Input
                type="date"
                value={form.last_night}
                onChange={(e) => setForm({ ...form, last_night: e.target.value })}
              />
            </Field>
            <Field label={t.discountPct}>
              <Input
                type="number"
                value={form.discount_pct}
                onChange={(e) => setForm({ ...form, discount_pct: e.target.value })}
                placeholder="20"
              />
            </Field>
            <Field label={t.minStayOptional}>
              <Input
                type="number"
                value={form.min_nights}
                onChange={(e) => setForm({ ...form, min_nights: e.target.value })}
                placeholder="3"
              />
            </Field>
            <fieldset className="col-span-2 text-sm">
              <legend className="font-medium">{t.channelsLabel}</legend>
              <div className="flex flex-wrap gap-x-5">
                {(["booking", "airbnb"] as const).map((c) => (
                  <label key={c} className="flex min-h-10 items-center gap-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={scope[c]}
                      onChange={(e) => setScope({ ...scope, [c]: e.target.checked })}
                    />
                    {c === "booking" ? "Booking.com" : "Airbnb"}
                  </label>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{t.bothAllChannels}</p>
            </fieldset>
          </div>

          {preview ? (
            <div className="mt-5 space-y-1.5 border-t border-border pt-4 text-sm">
              <h3 className="font-bold">{t.proposal}</h3>
              <p>{rangeLabel(preview.first_night, preview.last_night, lang)}</p>
              <p className="text-base">
                <PriceChange from={preview.base_price} to={preview.price} />
                {preview.discount_pct ? ` (−${Math.abs(Number(preview.discount_pct))}%)` : ""}
              </p>
              <p className="text-muted-foreground">{t.saving}: {formatCOP(preview.saving, lang)}</p>
              <p className="text-muted-foreground">
                {t.minStay}{" "}
                <strong className="text-foreground">
                  {preview.min_nights ? m.common.nights(preview.min_nights) : t.noMinimum}
                </strong>
              </p>
              <p className="text-muted-foreground">
                {t.scope} <strong className="text-foreground">{scopeLabel(preview.channels_scope)}</strong>
              </p>
              {preview.warnings.map((w) => (
                <p key={w} className="flex gap-2 text-accent">
                  <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
                  {trServer(w)}
                </p>
              ))}
              <div className="flex flex-wrap gap-2 pt-2">
                <Button onClick={() => applyM.mutate()} disabled={applyM.isPending}>
                  {t.confirmPublish}
                </Button>
                <Button variant="secondary" onClick={() => setPreview(null)}>
                  {m.common.cancel}
                </Button>
              </div>
            </div>
          ) : (
            <Button
              className="mt-5 w-full"
              onClick={() => previewM.mutate()}
              disabled={previewM.isPending || !form.name || !form.first_night || !form.last_night}
            >
              {t.seeProposal}
            </Button>
          )}
        </Card>

        <NativeDealsCard />
      </div>

      {/* Guía: cada tipo de descuento se gestiona en su sitio */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold">{t.guideTitle}</h2>
        <p className="text-sm text-muted-foreground">{t.guideIntro}</p>
        <dl className="grid gap-x-8 gap-y-5 text-sm @3xl:grid-cols-3">
          <GuideItem title={t.guide1Title} body={t.guide1Body} links={[]} />
          <GuideItem title={t.guide2Title} body={isBeds24 ? t.guide2Body(cm) : t.guide2Other} links={[
            ...(isBeds24 ? [[t.linkBookingDeals, EXTERNAL_LINKS.beds24BookingPromotions] as [string, string]] : []),
            [t.linkBookingExtranet, EXTERNAL_LINKS.bookingExtranet],
          ]} />
          <GuideItem title={t.guide3Title} body={t.guide3Body} links={[
            [t.linkAirbnbDiscounts, EXTERNAL_LINKS.airbnbMulticalendar],
            ...(isBeds24 ? [[t.linkAirbnbPromotions, EXTERNAL_LINKS.beds24AirbnbPromotions] as [string, string]] : []),
          ]} />
        </dl>
        <p className="flex max-w-prose gap-2 text-sm">
          <TriangleAlert size={16} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          {t.doubleDiscountWarning}
        </p>
      </section>
      {confirmDialog}
    </div>
  );
}

function GuideItem({ title, body, links }: { title: string; body: string; links: [string, string][] }) {
  return (
    <div>
      <dt className="font-semibold">{title}</dt>
      <dd className="mt-1 text-muted-foreground">{body}</dd>
      {links.map(([label, href]) => (
        <dd key={href}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-primary hover:underline"
          >
            {label} <ExternalLink size={14} className="shrink-0" aria-hidden />
          </a>
        </dd>
      ))}
    </div>
  );
}

const DEAL_CHANNELS = { booking: "Booking.com", airbnb: "Airbnb" } as const;

function dealVigencia(d: NativeDeal, t: Messages["offers"], lang: Lang): string {
  if (!d.date_from && !d.date_to) return t.alwaysActive;
  if (d.date_from && d.date_to) return rangeLabel(d.date_from, d.date_to, lang);
  return d.date_from ? t.since(dateWithYear(d.date_from, lang)) : t.until(dateWithYear(d.date_to ?? "", lang));
}

/** Registro informativo de deals nativos (feature 015). No escribe nada al canal:
 *  el deal se crea/gestiona en el panel (enlaces de arriba) y aquí se ANOTA para
 *  verlo en el calendario y activar la advertencia real de doble descuento. */
function NativeDealsCard() {
  const { m, lang } = useI18n();
  const t = m.offers;
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["native-deals"],
    queryFn: () => api.listNativeDeals(),
  });
  const empty = { channel: "booking" as "booking" | "airbnb", name: "", pct: "", from: "", to: "" };
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [ask, confirmDialog] = useConfirm();
  const closeForm = () => {
    setForm(empty);
    setEditingId(null);
    setAdding(false);
  };

  const refresh = () => qc.invalidateQueries({ queryKey: ["native-deals"] });
  const onError = (e: Error) => toast.error(e.message);

  const buildInput = (): NativeDealInput => ({
    channel: form.channel,
    name: form.name.trim(),
    discount_pct: Number(form.pct),
    date_from: form.from || null,
    date_to: form.to || null,
  });

  const save = useMutation({
    mutationFn: () =>
      editingId === null
        ? api.createNativeDeal(buildInput())
        : api.updateNativeDeal(editingId, buildInput()),
    onSuccess: () => {
      toast.success(editingId === null ? t.dealSaved : t.dealUpdated);
      closeForm();
      refresh();
    },
    onError,
  });
  const toggle = useMutation({
    mutationFn: (d: NativeDeal) => api.updateNativeDeal(d.id, { is_active: !d.is_active }),
    onSuccess: refresh,
    onError,
  });
  // Feature 022: ¿el descuento puede aplicar a cualquier reserva (cuenta para el piso)?
  const toggleStacking = useMutation({
    mutationFn: (d: NativeDeal) =>
      api.updateNativeDeal(d.id, { stacking: d.stacking === "always" ? "conditional" : "always" }),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.deleteNativeDeal(id),
    onSuccess: () => {
      toast(t.dealDeleted);
      refresh();
    },
    onError,
  });

  const deals = data?.deals ?? [];

  const editor = (
    <div className="space-y-4 py-4">
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Field label={t.channel}>
          <select
            className={SELECT}
            value={form.channel}
            onChange={(e) => setForm({ ...form, channel: e.target.value as "booking" | "airbnb" })}
          >
            <option value="booking">Booking.com</option>
            <option value="airbnb">Airbnb</option>
          </select>
        </Field>
        <Field label={t.discountPct}>
          <Input
            type="number"
            value={form.pct}
            onChange={(e) => setForm({ ...form, pct: e.target.value })}
            placeholder="20"
          />
        </Field>
        <Field label={t.name} className="col-span-2">
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder={t.dealNamePlaceholder}
          />
        </Field>
        <Field label={t.fromLabel} className="col-span-2 sm:col-span-1">
          <Input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        </Field>
        <Field label={t.toLabel} className="col-span-2 sm:col-span-1">
          <Input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => save.mutate()} disabled={save.isPending || !form.name.trim() || !form.pct}>
          {editingId === null ? t.saveDeal : t.saveChanges}
        </Button>
        <Button variant="secondary" onClick={closeForm}>{m.common.cancel}</Button>
      </div>
    </div>
  );

  return (
    <Card>
      <h2 className="text-lg font-bold">{t.dealsTitle}</h2>
      <CardDescription className="mt-1">{t.dealsDesc}</CardDescription>

      {isLoading ? (
        <Skeleton className="mt-3 h-16 w-full" />
      ) : deals.length ? (
        <ul className="mt-3 divide-y divide-border border-y border-border text-sm">
          {deals.map((d) => (
            <li key={d.id}>
              {editingId === d.id ? editor : (
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-3">
                  <div className="min-w-0 flex-1 basis-56 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      <span className="[overflow-wrap:anywhere]">{d.name}</span>
                      {!d.is_active && <Badge variant="muted">{t.inactive}</Badge>}
                    </p>
                    <p className="text-muted-foreground">
                      {DEAL_CHANNELS[d.channel]} · {Number(d.discount_pct)}% · {dealVigencia(d, t, lang)}
                    </p>
                    <label className="flex min-h-9 items-center gap-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 shrink-0"
                        checked={d.stacking === "always"}
                        onChange={() => toggleStacking.mutate(d)}
                        disabled={toggleStacking.isPending}
                      />
                      {t.stackingLabel}
                    </label>
                  </div>
                  <div className="-mx-2 flex">
                    <Button variant="ghost" className="px-2" onClick={() => toggle.mutate(d)} disabled={toggle.isPending}>
                      {d.is_active ? t.deactivate : t.reactivate}
                    </Button>
                    <Button
                      variant="ghost"
                      className="px-2"
                      onClick={() => {
                        setAdding(false);
                        setEditingId(d.id);
                        setForm({
                          channel: d.channel,
                          name: d.name,
                          pct: String(Number(d.discount_pct)),
                          from: d.date_from ?? "",
                          to: d.date_to ?? "",
                        });
                      }}
                    >
                      {m.common.edit}
                    </Button>
                    <Button
                      variant="ghost"
                      className="px-2 text-danger hover:bg-danger-subtle"
                      aria-label={t.deleteDeal(d.name)}
                      title={t.deleteDeal(d.name)}
                      onClick={() => ask({ text: t.confirmDeleteDeal(d.name), action: m.common.delete, danger: true, run: () => remove.mutate(d.id) })}
                      disabled={remove.isPending}
                    >
                      <Trash2 size={16} aria-hidden />
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <CardDescription className="mt-3">{t.dealsEmpty}</CardDescription>
      )}

      {adding && editingId === null ? editor : editingId === null && (
        <Button variant="secondary" className="mt-4" onClick={() => setAdding(true)}>{t.saveDeal}</Button>
      )}
      {confirmDialog}
    </Card>
  );
}
