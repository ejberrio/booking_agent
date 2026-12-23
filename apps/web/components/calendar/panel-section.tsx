import type { ReactNode } from "react";

/** Un tramo del panel del día. El panel es UNA tarjeta: los tramos se separan con líneas. */
export function PanelSection({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3 p-4 sm:p-5">
      {title && <h3 className="text-sm font-bold">{title}</h3>}
      {children}
    </section>
  );
}
