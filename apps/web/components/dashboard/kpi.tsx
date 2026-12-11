import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

// Indicador del Panorama (rediseño #195): etiqueta, cifra en Fraunces y pista opcional.
// Feature 049: con `href` toda la tarjeta lleva a donde se actúa sobre esa cifra.
export function Kpi({
  label,
  value,
  hint,
  href,
  actionLabel,
}: {
  label: string;
  value: string;
  hint?: string;
  href?: string;
  actionLabel?: string;
}) {
  const body = (
    <Card className={cn("h-full", href && "transition group-hover:border-primary/40 group-hover:shadow-md")}>
      <p className="flex items-start justify-between gap-1 text-sm font-semibold text-muted-foreground">
        {label}
        {href && (
          <ChevronRight
            size={16}
            className="mt-0.5 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary"
            aria-hidden
          />
        )}
      </p>
      <p className="mt-1 font-display text-3xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
  if (!href) return body;
  return (
    <Link
      href={href}
      aria-label={actionLabel ? `${label}: ${value}. ${actionLabel}` : undefined}
      className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      {body}
    </Link>
  );
}
