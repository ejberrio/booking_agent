"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Info } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { formatNumber, shortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Messages } from "@/lib/i18n/messages";
import type { Suggestion, SuggestionFactor } from "@/lib/types";

function signedPct(pct: number): string {
  const n = Math.round(pct);
  return n >= 0 ? `+${n}%` : `−${Math.abs(n)}%`;
}

/** "2026-12-26" → "26 dic" dentro del texto de fechas del evento. */
function readableDates(text: string): string {
  return text.replace(/\d{4}-\d{2}-\d{2}/g, (iso) => shortDate(iso));
}

/** Frase del factor en el idioma activo desde sus campos estructurados (feature 021).
 *  Datos viejos sin estructura → `label` (español, idioma de referencia). */
function factorText(f: SuggestionFactor, r: Messages["rationale"]): string {
  if (f.kind === "event" && f.event?.name && f.relevance && f.pct != null) {
    return r.event(f.event.name, r.relevance[f.relevance] ?? f.relevance, signedPct(f.pct));
  }
  if (f.kind === "occupancy" && f.pct != null) return r.occupancy(signedPct(f.pct));
  if (f.kind === "gap" && f.days != null && f.pct != null) return r.gap(f.days, signedPct(f.pct));
  if (f.kind === "market" && f.adr && f.state) {
    const adr = formatNumber(Number(f.adr));
    if (f.state === "used") return r.marketUsed(adr, f.samples ?? 0, Math.round((f.weight ?? 0) * 100));
    if (f.state === "low_confidence") return r.marketLow(adr, f.samples ?? 0);
    return r.marketDiscarded(adr);
  }
  if (f.kind === "market_cap" && f.p90) {
    return r.marketCap(formatNumber(Number(f.p90)), f.bedrooms ?? null, f.level === "p75",
      f.market_occ != null ? Math.round(Number(f.market_occ)) : null);
  }
  return f.label;
}

/** Feature 057: "Evento equivocado" junto al evento que justifica la sugerencia. */
function WrongEvent({ event }: { event: NonNullable<SuggestionFactor["event"]> }) {
  const { m } = useI18n();
  const t = m.eventflags;
  const qc = useQueryClient();
  const start = event.start_date ?? event.dates?.slice(0, 10);
  const flag = useMutation({
    mutationFn: () =>
      api.flagEvent(event.id ? { event_id: event.id } : { name: event.name, start_date: start }),
    onSuccess: (data) => {
      qc.setQueryData(["event-flags"], data);
      qc.invalidateQueries({ queryKey: ["suggestions"] });
      qc.invalidateQueries({ queryKey: ["area-events"] });
      toast.success(t.flagged);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (!event.id && !start) return null;
  return (
    <>
      {" "}
      <button
        type="button"
        className="text-muted-foreground underline hover:text-danger disabled:opacity-50"
        disabled={flag.isPending}
        onClick={() => { if (window.confirm(t.confirm(event.name))) flag.mutate(); }}
      >
        {t.wrongShort}
      </button>
    </>
  );
}

/** Racional explicable (feature 018): factores con %, evento con lugar y fuente.
 *  Fallback al texto plano para sugerencias v1. */
export function Rationale({ rationale }: { rationale: Suggestion["rationale"] }) {
  const { m } = useI18n();
  if (!rationale) return null;
  const factors = rationale.factors;
  if (!factors?.length) {
    return rationale.text ? <p className="text-sm">{rationale.text}</p> : null;
  }
  return (
    <div className="space-y-1">
      {factors.map((f, i) => {
        const text = factorText(f, m.rationale);
        return (
          <div key={i} className="flex items-start gap-1.5 text-sm">
            {f.pct == null ? (
              <Info size={14} className="mt-[0.2rem] shrink-0 text-muted-foreground" aria-hidden />
            ) : f.pct >= 0 ? (
              <ArrowUp size={14} className="mt-[0.2rem] shrink-0 text-success" aria-hidden />
            ) : (
              <ArrowDown size={14} className="mt-[0.2rem] shrink-0 text-muted-foreground" aria-hidden />
            )}
            <span>
              {text}
              {f.event?.source_url && (
                <>
                  {" "}
                  <a
                    href={f.event.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground underline"
                  >
                    {m.rationale.source}
                  </a>
                </>
              )}
              {f.event?.location && !text.includes(f.event.location) && (
                <span className="text-muted-foreground"> · {f.event.location}</span>
              )}
              {f.event?.dates && (
                <span className="text-muted-foreground"> · {readableDates(f.event.dates)}</span>
              )}
              {f.kind === "event" && f.event && <WrongEvent event={f.event} />}
            </span>
          </div>
        );
      })}
    </div>
  );
}
