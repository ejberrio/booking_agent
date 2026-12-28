import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Grupo de Configuración: un título y UNA superficie; cada ajuste es un tramo separado por líneas. */
export function SettingsGroup({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20">
      <h2 id={`${id}-title`} className="mb-3 text-lg font-bold">{title}</h2>
      <div className="divide-y divide-border rounded-2xl border border-border bg-card">{children}</div>
    </section>
  );
}

/** Un ajuste dentro de un grupo. */
export function SettingsBlock({ id, title, badge, hint, className, children }: {
  id?: string; title: ReactNode; badge?: ReactNode; hint?: ReactNode; className?: string; children?: ReactNode;
}) {
  return (
    <section id={id} className={cn("scroll-mt-20 space-y-4 p-4 sm:p-5", className)}>
      <div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className="font-bold">{title}</h3>
          {badge}
        </div>
        {hint && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** Lista dentro de un ajuste: filas separadas por líneas, sin cajas. */
export const ROWS = "divide-y divide-border border-y border-border text-sm";
