"use client";

import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PriceChange } from "@/components/ui/price-change";
import { Rationale } from "@/components/suggestions/rationale";
import { formatCOP, pctChange, shortDate, shortRange } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { SuggestionBlock as Block } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Props {
  block: Block;
  selected: Set<number>;
  onToggle: (ids: number[], checked: boolean) => void;
  onApplyOne: (id: number) => void;
  onRejectOne: (id: number) => void;
  busy?: boolean;
}

const DIRECTION = {
  up: { label: "dirUp", variant: "success" },
  down: { label: "dirDown", variant: "muted" },
  mixed: { label: "dirMixed", variant: "muted" },
} as const;

const PERIOD_TITLE = {
  gap: "periodGap",
  occupancy: "periodOccupancy",
  other: "periodOther",
} as const;

/** Título visible del bloque: los de periodo (`period:<gap|occupancy|other>:…`) se
 *  traducen; los de evento son nombres propios y se muestran tal cual. */
export function useBlockTitle(): (block: Block) => string {
  const { m } = useI18n();
  return useCallback(
    (block: Block) => {
      if (block.kind !== "period") return block.title;
      const kind = block.key.split(":")[1] as keyof typeof PERIOD_TITLE | undefined;
      const key = kind ? PERIOD_TITLE[kind] : undefined;
      return key ? m.suggestions[key] : block.title;
    },
    [m],
  );
}

/** Casilla con estado "parcial" (algunas sugerencias del bloque marcadas). */
function Check({
  checked,
  partial,
  onChange,
  label,
}: {
  checked: boolean;
  partial?: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!partial && !checked;
  }, [partial, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      className="h-5 w-5 shrink-0"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

/** "$ 460.000", o "$ 420.000 – $ 460.000" cuando las noches no comparten precio. */
function priceSpan(prices: (string | null)[]): string | null {
  const n = prices.flatMap((p) => (p ? [Number(p)] : []));
  if (!n.length) return null;
  const lo = Math.min(...n);
  const hi = Math.max(...n);
  return lo === hi ? formatCOP(lo) : `${formatCOP(lo)} – ${formatCOP(hi)}`;
}

/** Bloque por evento o periodo (feature 019): se marca entero o por sugerencia.
 *  Encabezado amarillo solo si trae un evento de importancia alta (como en el Dashboard). */
export function SuggestionBlock({ block, selected, onToggle, onApplyOne, onRejectOne, busy }: Props) {
  const { m, lang } = useI18n();
  const t = m.suggestions;
  const title = useBlockTitle()(block);
  const [open, setOpen] = useState(false);
  const marked = block.suggestion_ids.filter((id) => selected.has(id)).length;
  const all = marked === block.suggestion_ids.length;
  const dir = DIRECTION[block.direction];
  const hot = block.suggestions.some((s) => s.rationale?.event_relevance === "high");
  const suggested = priceSpan(block.nights.map((n) => n.suggested_price));
  const current = priceSpan(block.nights.map((n) => n.current_price));
  // El porcentaje solo se muestra si es el mismo para todas las noches del bloque.
  const pcts = new Set(block.nights.map((n) => pctChange(n.current_price, n.suggested_price)));
  const pct = pcts.size === 1 ? [...pcts][0] : "";

  return (
    <article
      className={cn(
        "overflow-hidden rounded-xl border-[1.5px] bg-card",
        hot ? "border-highlight" : marked > 0 ? "border-primary" : "border-border",
      )}
    >
      <div
        className={cn(
          "flex items-stretch",
          hot && "bg-highlight text-highlight-foreground [accent-color:var(--highlight-foreground)]",
        )}
      >
        <label className="flex cursor-pointer items-start py-5 pl-4 pr-3 sm:pl-5">
          <Check
            checked={all}
            partial={marked > 0}
            onChange={(v) => onToggle(block.suggestion_ids, v)}
            label={t.selectBlock(title)}
          />
        </label>
        <button
          type="button"
          aria-expanded={open}
          className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 py-4 pr-4 text-left sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:pr-5"
          onClick={() => setOpen((o) => !o)}
        >
          <span className="min-w-0">
            <span className="block text-base font-bold leading-snug">{title}</span>
            <span className={cn("block text-sm", !hot && "text-muted-foreground")}>
              {shortRange(block.date_from, block.date_to, lang)} · {m.common.nights(block.nights.length)}
            </span>
          </span>
          <span className="col-span-2 row-start-2 sm:col-span-1 sm:col-start-2 sm:row-start-1 sm:text-right">
            <span className={cn("block font-price text-2xl leading-none tabular-nums", !suggested?.includes("–") && "sm:text-3xl")}>{suggested}</span>
            <span
              className={cn(
                "mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:justify-end",
                !hot && "text-muted-foreground",
              )}
            >
              {current && <span className="tabular-nums">{t.now(current)}</span>}
              <Badge
                variant={dir.variant}
                className={cn("gap-1", hot && "border-current bg-transparent text-current")}
              >
                {block.direction === "up" && <ArrowUp size={12} strokeWidth={3} aria-hidden />}
                {block.direction === "down" && <ArrowDown size={12} strokeWidth={3} aria-hidden />}
                {t[dir.label]} {pct}
              </Badge>
            </span>
          </span>
          <ChevronDown
            size={20}
            aria-hidden
            className={cn("col-start-2 row-start-1 mt-0.5 transition-transform sm:col-start-3", open && "rotate-180")}
          />
        </button>
      </div>

      {open && (
        <div className="divide-y divide-border border-t border-border px-4 sm:px-5">
          {block.suggestions.map((s) => {
            const mine = block.nights.filter((n) => n.suggestion_id === s.id);
            const pctsMine = new Set(mine.map((n) => pctChange(n.current_price, n.suggested_price)));
            return (
              <div key={s.id} className="flex items-start gap-3 py-4">
                <Check
                  checked={selected.has(s.id)}
                  onChange={(v) => onToggle([s.id], v)}
                  label={t.selectSuggestion(shortRange(s.date_from, s.date_to))}
                />
                <div className="min-w-0 flex-1 space-y-2.5">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm">
                    <span className="font-bold">{shortRange(s.date_from, s.date_to)}</span>
                    <PriceChange fromText={priceSpan(mine.map((n) => n.current_price))} to={s.suggested_price} />
                    {pctsMine.size === 1 && <span className="text-muted-foreground">{[...pctsMine][0]}</span>}
                  </p>
                  {s.occupied_count > 0 && (
                    <p className="text-sm text-muted-foreground">
                      {t.occupiedNote(s.sellable_count, s.total_nights, s.occupied_count)}
                    </p>
                  )}
                  <Rationale rationale={s.rationale} />
                  {s.previous && (
                    <p className="rounded-md bg-muted px-3 py-2 text-sm">
                      {(s.previous.status === "applied" ? t.previousApplied : t.previousRejected)(
                        formatCOP(s.previous.price),
                        shortRange(s.previous.date_from, s.previous.date_to),
                        s.previous.decided_on ? shortDate(s.previous.decided_on) : null,
                      )}{" "}
                      {t.previousWhy(Math.round(s.previous.threshold_pct))}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button onClick={() => onApplyOne(s.id)} disabled={busy}>
                      {t.applyOnlyThis}
                    </Button>
                    <Button variant="secondary" onClick={() => onRejectOne(s.id)} disabled={busy}>
                      {t.reject}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}
