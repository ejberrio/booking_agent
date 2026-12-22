"use client";

import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { PublicThemeToggle } from "@/components/site/public-theme";
import { Cord } from "@/components/site/rope";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n";

/** Marco común de las pantallas de acceso (feature 026): el formulario cuelga de la cuerda (058). */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const { m } = useI18n();
  return (
    <div className="pub flex min-h-screen flex-col">
      <header className="pub-wrap flex items-center justify-between gap-3 py-5">
        <Link href="/welcome" className="flex items-center gap-2.5 text-lg font-bold">
          <Logo size={32} />
          StayLever
        </Link>
        <div className="flex items-center gap-2 sm:gap-3">
          <PublicThemeToggle />
          <LanguageSwitcher />
        </div>
      </header>
      <main className="pub-auth flex-1 px-4 pb-10">
        <Cord />
        <div className="ticket">
          <h1>{title}</h1>
          {description && <p className="mt-3 text-muted-foreground">{description}</p>}
          <div className="mt-6">{children}</div>
          {footer && <div className="mt-6 text-center text-sm">{footer}</div>}
        </div>
      </main>
      <footer className="flex flex-wrap justify-center gap-x-6 gap-y-2 px-4 pb-6 text-sm text-muted-foreground">
        <Link href="/welcome" className="hover:underline">{m.site.nav.home}</Link>
        <Link href="/terms" className="hover:underline">{m.site.nav.terms}</Link>
        <Link href="/privacy" className="hover:underline">{m.site.nav.privacy}</Link>
      </footer>
    </div>
  );
}

/** Campo con etiqueta visible (antes solo había texto de ejemplo dentro del campo). */
export function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="pub-label">
      <span>{label}</span>
      <Input {...props} />
    </label>
  );
}

/** Mensaje de error/éxito bajo un formulario. */
export function FormNote({ kind, children }: { kind: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p role={kind === "error" ? "alert" : "status"} className={kind === "error" ? "text-xs text-danger" : "text-xs text-success"}>
      {children}
    </p>
  );
}

export async function postJson(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { code?: string; detail?: string };
  return { status: res.status, ok: res.ok, data };
}
