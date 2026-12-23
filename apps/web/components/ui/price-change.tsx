import { ArrowRight } from "lucide-react";
import { formatCOP } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "Antes → después" de un precio. Sin precio anterior, solo el nuevo. `from` también acepta
 *  un texto ya formateado ("$ 240.000 – $ 310.000") cuando las noches tienen precios distintos. */
export function PriceChange({
  from,
  to,
  className,
}: {
  from?: string | number | null;
  to: string | number | null;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 tabular-nums", className)}>
      {from != null && from !== "" && (
        <span className="text-muted-foreground">
          {typeof from === "string" && from.includes("$") ? from : formatCOP(from)}
        </span>
      )}
      <span className="inline-flex items-center gap-x-1.5 whitespace-nowrap">
        {from != null && from !== "" && (
          <ArrowRight size={14} className="shrink-0 text-muted-foreground" aria-hidden />
        )}
        <strong>{formatCOP(to)}</strong>
      </span>
    </span>
  );
}
