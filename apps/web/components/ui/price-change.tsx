import { ArrowRight } from "lucide-react";
import { formatCOP } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "Antes → después" de un precio. Sin precio anterior, solo el nuevo. `fromText` es
 *  el "antes" ya formateado, para noches con precios distintos ("$ 240.000 – $ 310.000"). */
export function PriceChange({
  from,
  fromText = from != null && from !== "" ? formatCOP(from) : null,
  to,
  className,
}: {
  from?: string | number | null;
  fromText?: string | null;
  to: string | number | null;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1.5 tabular-nums", className)}>
      {fromText && <span className="text-muted-foreground">{fromText}</span>}
      <span className="inline-flex items-center gap-x-1.5 whitespace-nowrap">
        {fromText && (
          <ArrowRight size={14} className="shrink-0 text-muted-foreground" aria-hidden />
        )}
        <strong>{formatCOP(to)}</strong>
      </span>
    </span>
  );
}
