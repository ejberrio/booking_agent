"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FormNote } from "@/components/auth/auth-shell";
import { formatDates, REPORT_KEY, type ReportEvent, type ReportResponse } from "@/components/site/free-report";
import { type Municipality, MunicipalityPicker } from "@/components/site/municipality-picker";
import { calm, ExampleWeek, Price, Rope } from "@/components/site/rope";
import { WaitlistForm } from "@/components/site/waitlist-form";
import { Input } from "@/components/ui/input";
import { formatCOP } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

const num = (v: string) => Number(v.replace(/[^\d]/g, "")) || 0;
const TONE = { high: "hot", medium: "warm", low: undefined } as const;

function EventTicket({ ev }: { ev: ReportEvent }) {
  const { m, lang } = useI18n();
  const t = m.pub.report;
  return (
    <>
      <p className="day">{formatDates(ev, lang)}</p>
      <p className="why mt-1">{ev.name}</p>
      <p className="mt-3 text-sm">{t.suggested}</p>
      <Price value={ev.suggested_price} />
      <p className="text-sm">
        {t.from(formatCOP(ev.base_price, lang))}
        {ev.pct > 0 && <b className="ml-2">+{ev.pct}%</b>}
      </p>
      <p className="mt-2 text-sm">{t.rel[ev.relevance]}</p>
    </>
  );
}

/** Portada con el informe gratis (features 030 y 058): la cuerda muestra una semana de ejemplo
 *  con el precio que se escribe y, al pedir el informe, los eventos reales del municipio. */
export function ReportHero() {
  const { m, lang } = useI18n();
  const h = m.pub.hero;
  const t = m.pub.report;
  const [muni, setMuni] = useState<Municipality | null>(null);
  const [weekday, setWeekday] = useState("");
  const [weekend, setWeekend] = useState("");
  const [kind, setKind] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<ReportResponse | null>(null);
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!res) return;
    result.current?.focus({ preventScroll: true });
    result.current?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
  }, [res]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!muni) return setError(m.pub.rope.needMunicipality);
    if (num(weekday) <= 0) return;
    setBusy(true);
    setError(null);
    const r = await fetch("/api/public/report", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        municipality_code: muni.code,
        weekday_price: num(weekday),
        weekend_price: num(weekend) || null,
        unit_kind: kind || null,
        language: lang,
      }),
    }).catch(() => null);
    setBusy(false);
    if (!r) return setError(t.error);
    if (r.status === 429) return setError(t.limited);
    if (!r.ok) return setError(t.error);
    const data = (await r.json()) as ReportResponse;
    try {
      sessionStorage.setItem(REPORT_KEY, data.token);
    } catch {
      // sin almacenamiento: el enlace de registro lleva el informe igual
    }
    setRes(data);
  }

  // El ejemplo solo usa precios plausibles: a medio escribir ("2", "25") sigue el de muestra.
  const sane = (n: number, other: number) => (n >= 20_000 && n < 10_000_000 ? n : other);
  const base = sane(num(weekday), 250_000);
  const more = res ? res.total_events - res.events.length : 0;

  return (
    <section id="informe" className="scroll-mt-8">
      <div className="pub-wrap pub-hero">
        <h1>{h.title}</h1>
        <div>
          <p className="max-w-[42em] text-muted-foreground">{h.lead}</p>
          <form onSubmit={submit} className="pub-form mt-6" aria-label={t.title}>
            <label className="pub-label">
              <span>{t.municipality}</span>
              <MunicipalityPicker value={muni}
                onChange={(v) => {
                  setMuni(v);
                  if (v) setError(null);
                }} />
            </label>
            <label className="pub-label">
              <span>{t.weekday}</span>
              <Input inputMode="numeric" placeholder="250.000" value={weekday}
                onChange={(e) => setWeekday(e.target.value)} required />
            </label>
            <details className="full">
              <summary>
                <Plus size={18} className="pub-plus" aria-hidden="true" />
                {m.pub.rope.details}
              </summary>
              <div className="pub-form pt-2">
                <label className="pub-label">
                  <span>{t.weekend}</span>
                  <Input inputMode="numeric" placeholder="300.000" value={weekend}
                    onChange={(e) => setWeekend(e.target.value)} />
                </label>
                <label className="pub-label">
                  <span>{t.unitKind}</span>
                  <select value={kind} onChange={(e) => setKind(e.target.value)} className="pub-select">
                    <option value="">—</option>
                    {Object.entries(t.unitKinds).map(([k, label]) => (
                      <option key={k} value={k}>{label}</option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
            {error && <div className="full"><FormNote kind="error">{error}</FormNote></div>}
            <div className="full flex flex-wrap gap-3">
              <button type="submit" className="pub-btn" disabled={busy}>{h.ctaReport}</button>
              <Link href="/register" className="pub-btn line">{h.ctaJoin}</Link>
            </div>
          </form>
          <p className="mt-4 text-sm text-muted-foreground" aria-live="polite">
            {busy ? t.loading : `${h.badge}. ${h.note}`}
          </p>
        </div>
      </div>

      {!res ? (
        <>
          <ExampleWeek weekday={base} weekend={sane(num(weekend), base)} />
          <p className="pub-wrap pt-1 text-sm text-muted-foreground">{m.pub.rope.caption}</p>
        </>
      ) : (
        <div>
          <div className="pub-wrap pb-5 pt-8">
            <h2 ref={result} tabIndex={-1} className="scroll-mt-10 outline-none">{t.resultTitle(res.municipality.label)}</h2>
            {res.events.length === 0 && (
              <p className="mt-4 max-w-[62ch]">{res.status === "budget_exhausted" ? t.budget : t.none}</p>
            )}
          </div>
          {res.events.length > 0 && (
            <Rope key={res.token} label={t.resultTitle(res.municipality.label)} minWidth={270}
              items={res.events.map((ev) => ({
                key: `${ev.name}-${ev.start_date}`,
                tone: TONE[ev.relevance],
                content: <EventTicket ev={ev} />,
              }))} />
          )}
          <div className="pub-wrap space-y-4 pt-2">
            {more > 0 && <p className="text-lg font-semibold">{t.more(more)}</p>}
            {res.registration.full ? (
              <div className="max-w-md"><WaitlistForm municipalityCode={res.municipality.code} /></div>
            ) : (
              <>
                <Link href={`/register?report=${encodeURIComponent(res.token)}`} className="pub-btn">{t.full}</Link>
                <p className="max-w-[62ch] text-muted-foreground">{t.fullHint}</p>
              </>
            )}
            <p className="max-w-[70ch] text-sm text-muted-foreground">{t.disclaimer}</p>
            <button type="button" className="text-base font-semibold underline"
              onClick={() => {
                setRes(null);
                document.getElementById("informe")?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" });
              }}>
              {t.again}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
