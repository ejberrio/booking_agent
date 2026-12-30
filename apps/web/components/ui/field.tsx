import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Campo con su etiqueta visible y una ayuda corta opcional. */
export function Field({ label, hint, className, children }: {
  label: ReactNode; hint?: ReactNode; className?: string; children: ReactNode;
}) {
  return (
    <label className={cn("block space-y-1 text-sm", className)}>
      <span className="block font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** Mismo aspecto que `Input`, para <select>. */
export const SELECT =
  "h-10 w-full rounded-xl border border-field bg-card px-3 text-base outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50 sm:text-sm";
