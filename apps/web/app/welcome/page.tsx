"use client";

import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ReportHero } from "@/components/site/report-hero";
import { Price, sway } from "@/components/site/rope";
import { SiteShell } from "@/components/site/site-shell";
import { formatCOP } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

// Página pública de StayLever (feature 030): portada para quien llega sin sesión, con el
// informe gratis. También es la "página principal" que muestra Google al entrar con Google.
function useVisit() {
  useEffect(() => {
    // Una visita por pestaña, sin cookies ni identificadores (contador diario agregado).
    try {
      if (sessionStorage.getItem("sl_visit")) return;
      sessionStorage.setItem("sl_visit", "1");
    } catch {
      return;
    }
    void fetch("/api/public/visit", { method: "POST" }).catch(() => undefined);
  }, []);
}

/** Sugerencia de muestra que se puede aprobar o descartar (no guarda nada). */
function DecisionSample() {
  const { m, lang } = useI18n();
  const t = m.pub.mock;
  const r = m.pub.rope;
  const [choice, setChoice] = useState<"approved" | "dismissed" | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const choose = (c: typeof choice) => {
    setChoice(c);
    sway(card.current);
  };
  return (
    <figure>
      <div ref={card} className={`ticket big ${choice === "dismissed" ? "" : "hot"}`}>
        <p className="day">{t.night} <s className="ml-2">{formatCOP(250000, lang)}</s></p>
        <Price value={choice === "dismissed" ? 250000 : 325000} />
        <p className="why">{t.event}</p>
        <p className="mt-1 text-base">{t.reason}</p>
        <div className="mt-5 flex min-h-[50px] flex-wrap items-center gap-3" aria-live="polite">
          {choice ? (
            <>
              <span className="font-bold">{r[choice]}</span>
              <button type="button" className="text-base underline" onClick={() => choose(null)}>{r.undo}</button>
            </>
          ) : (
            <>
              <button type="button" className="pub-btn warm" onClick={() => choose("approved")}>{t.approve}</button>
              <button type="button" className="px-3 py-2 text-base font-semibold underline" onClick={() => choose("dismissed")}>
                {t.dismiss}
              </button>
            </>
          )}
        </div>
      </div>
      <figcaption className="sr-only">{t.title}</figcaption>
      <div className="mx-auto mt-8 max-w-[400px] space-y-2 text-base">
        <p className="ml-auto w-fit max-w-[88%] rounded-lg bg-primary-subtle px-4 py-2.5">{t.chat}</p>
        <p className="w-fit max-w-[88%] rounded-lg bg-muted px-4 py-2.5">{t.chatReply}</p>
      </div>
    </figure>
  );
}

export default function WelcomePage() {
  const { m } = useI18n();
  const t = m.pub;
  useVisit();
  return (
    <SiteShell wide>
      <ReportHero />

      <section className="pub-wrap pub-sec pub-two">
        <div>
          <h2>{t.how.title}</h2>
          <ol className="mt-8">
            {t.how.steps.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[2.6rem_1fr] border-t border-border py-6">
                <span className="font-display text-3xl leading-none text-primary" aria-hidden="true">{i + 1}</span>
                <div>
                  <h3 className="text-xl font-bold leading-tight">{s.title}</h3>
                  <p className="mt-2 max-w-[56ch] text-muted-foreground">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <DecisionSample />
      </section>

      <section className="bg-muted">
        <div className="pub-wrap pub-sec">
          <h2>{t.who.title}</h2>
          <ul className="mt-8 max-w-[52rem] space-y-6 text-xl font-medium leading-snug">
            {t.who.items.map((item) => (
              <li key={item} className="flex gap-4">
                <Check size={26} strokeWidth={2.5} className="mt-px shrink-0 text-primary" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="pub-wrap pub-sec grid gap-8 lg:grid-cols-[1fr_1.7fr] lg:gap-16">
        <h2>{t.faq.title}</h2>
        <div className="border-b border-border">
          {t.faq.items.map((f) => (
            <details key={f.q} className="border-t border-border">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-lg font-semibold">
                {f.q}
                <Plus size={22} className="pub-plus text-primary" aria-hidden="true" />
              </summary>
              <p className="max-w-[65ch] pb-6 text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="pub-band">
        <div className="pub-wrap pub-sec">
          <h2 className="max-w-[14em]">{t.footerCta}</h2>
          <p className="mt-5 max-w-[60ch]">{t.report.lead}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#informe" className="pub-btn warm">{t.hero.ctaReport}</a>
            <Link href="/register" className="pub-btn line">{t.hero.ctaJoin}</Link>
          </div>
        </div>
      </section>
    </SiteShell>
  );
}
