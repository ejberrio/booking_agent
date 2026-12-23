import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Lista y detalle en UNA tarjeta (Mensajes y Registro). Se parte en dos columnas según el ancho
 *  del contenedor `@container` de la página; si no caben, se ve la lista o el detalle. */
export function SplitPanel({
  list,
  detail,
  selected,
  className,
}: {
  list: ReactNode;
  detail: ReactNode;
  selected: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 overflow-hidden rounded-2xl border border-border bg-card",
        "@2xl:grid-cols-[19rem_minmax(0,1fr)]",
        className,
      )}
    >
      <div className={cn("min-h-0 min-w-0 overflow-y-auto @2xl:border-r @2xl:border-border", selected && "hidden @2xl:block")}>
        {list}
      </div>
      <div className={cn("min-h-0 min-w-0", !selected && "hidden @2xl:block")}>{detail}</div>
    </div>
  );
}

/** Una fila de la lista: nombre, dato a la derecha y líneas de detalle. */
export function SplitRow({
  title,
  aside,
  active,
  strong,
  onClick,
  children,
}: {
  title: string;
  aside?: ReactNode;
  active: boolean;
  strong?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "true" : undefined}
        className={cn(
          "w-full px-4 py-3 text-left text-sm transition-colors focus-visible:-outline-offset-2",
          active ? "bg-primary-subtle" : "hover:bg-muted",
        )}
      >
        <span className="flex items-center justify-between gap-3">
          <span className={cn("min-w-0 truncate", strong ? "font-bold" : "font-medium")}>{title}</span>
          {aside && <span className="shrink-0 whitespace-nowrap">{aside}</span>}
        </span>
        {children}
      </button>
    </li>
  );
}

/** Encabezado del detalle, con "Volver" cuando la lista no está a la vista. */
export function SplitHeader({
  title,
  badge,
  back,
  onBack,
  links,
  children,
}: {
  title: string;
  badge?: ReactNode;
  /** Saltos a otras pantallas: a todo el ancho, para que en celular quepan en una línea. */
  links?: ReactNode;
  back: string;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <div className="border-b border-border px-4 py-3 @2xl:px-5">
      <div className="flex items-start gap-1">
        <button
          type="button"
          onClick={onBack}
          aria-label={back}
          title={back}
          className="-ml-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md hover:bg-muted @2xl:hidden"
        >
          <ArrowLeft size={18} aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="min-w-0 text-base font-bold [overflow-wrap:anywhere]">{title}</h2>
            {badge}
          </div>
          {children}
        </div>
      </div>
      {links && <div className="-mx-2 mt-1">{links}</div>}
    </div>
  );
}
