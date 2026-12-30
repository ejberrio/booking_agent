import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Franja de cifras del mes: una sola superficie con divisiones, no una tarjeta por cifra. */
export function KpiStrip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    // El fondo se ve por los espacios de 1 px y dibuja las divisiones en cualquier número de columnas.
    <div
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

// Una cifra de la franja. Feature 049: con `href` toda la celda lleva a donde se actúa.
export function Kpi({
  label,
  value,
  hint,
  href,
  actionLabel,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  href?: string;
  actionLabel?: string;
  className?: string;
}) {
  const cell = cn("@container flex flex-col bg-card px-4 py-3.5", className);
  const body = (
    <>
      <span className="flex items-start justify-between gap-1 text-sm text-muted-foreground">
        {label}
        {href && <ChevronRight size={16} className="mt-0.5 shrink-0 group-hover:text-primary" aria-hidden />}
      </span>
      {/* Los montos se achican solo si la celda es angosta; en inglés y portugués llevan «COP». */}
      <span
        className={cn(
          "mt-1 font-bold tabular-nums",
/^-?[A-Z]{3}/.test(value)
            ? "text-base @[11.5rem]:text-2xl"
            : /^-?\$/.test(value)
              ? "text-xl @[9rem]:text-2xl"
              : "text-2xl",
        )}
      >
        {value}
      </span>
      {hint && <span className="mt-0.5 text-xs text-muted-foreground">{hint}</span>}
    </>
  );
  if (!href) return <div className={cell}>{body}</div>;
  return (
    <Link
      href={href}
      aria-label={actionLabel ? `${label}: ${value}. ${actionLabel}` : undefined}
      className={cn("group transition-colors hover:bg-muted focus-visible:-outline-offset-2", cell)}
    >
      {body}
    </Link>
  );
}
