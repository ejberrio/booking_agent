"use client";

import Link from "next/link";
import { formatCOP, shortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Suggestion } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Las noches que conviene revisar, como los carteles de la portada (sin cuerda ni movimiento).
 *  En amarillo, las que tienen un evento de importancia alta. Todas llevan a Sugerencias.
 *  En celular son filas: precio a un lado y el porqué al otro. */
export function SuggestionTickets({ items }: { items: Suggestion[] }) {
  const { lang } = useI18n();
  return (
    <ul className="grid gap-3 md:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
      {items.map((s) => {
        const hot = s.rationale?.event_relevance === "high";
        return (
          <li key={s.id} className="md:max-w-80">
            <Link
              href="/suggestions"
              className={cn(
                "grid h-full grid-cols-[8.5rem_1fr] content-start gap-x-4 rounded-md border-[1.5px] px-4 py-3 transition-colors md:grid-cols-1 md:py-4",
                hot
                  ? "border-highlight bg-highlight text-highlight-foreground hover:border-highlight-foreground"
                  : "border-field bg-card hover:border-primary hover:bg-muted",
              )}
            >
              <span className="text-sm font-semibold">
                {shortDate(s.date_from, lang)}
                {s.date_to !== s.date_from && ` – ${shortDate(s.date_to, lang)}`}
              </span>
              {s.rationale?.text && (
                <span className="col-start-2 row-span-2 row-start-1 line-clamp-4 text-sm md:col-start-1 md:row-span-1 md:row-start-3 md:mt-2">
                  {s.rationale.text}
                </span>
              )}
              <span className="col-start-1 row-start-2 whitespace-nowrap font-price text-2xl leading-tight tabular-nums md:text-3xl">
                {formatCOP(s.suggested_price)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
