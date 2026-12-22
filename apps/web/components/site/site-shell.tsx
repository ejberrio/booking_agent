"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { PublicThemeToggle } from "@/components/site/public-theme";
import { useI18n } from "@/lib/i18n";

/** Marco de las páginas públicas (presentación y privacidad). */
export function SiteShell({
  children,
  contact,
  back = false,
  wide = false,
}: {
  children: React.ReactNode;
  /** Correo del pie (por defecto, el contacto general). */
  contact?: string;
  /** Muestra "← Volver" (páginas legales abiertas desde otra pantalla). */
  back?: boolean;
  /** Secciones a todo el ancho (la portada maneja sus propios márgenes). */
  wide?: boolean;
}) {
  const { m } = useI18n();
  const t = m.site;
  const router = useRouter();
  const email = contact ?? t.contact;
  function goBack() {
    // Si se llegó desde StayLever se vuelve allí; si no (enlace directo), a la presentación.
    const fromHere =
      typeof document !== "undefined" &&
      document.referrer.startsWith(window.location.origin) &&
      window.history.length > 1;
    if (fromHere) router.back();
    else router.push("/welcome");
  }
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
          <Link href="/login" className="rounded-md border-[1.5px] border-foreground px-4 py-1.5 text-base font-semibold hover:bg-muted">
            {t.nav.login}
          </Link>
        </div>
      </header>
      <main className={wide ? "flex-1" : "mx-auto w-full max-w-3xl flex-1 px-5 pb-16"}>
        {back && (
          <button type="button" onClick={goBack}
            className="mt-2 inline-flex items-center gap-1.5 text-base text-muted-foreground hover:text-foreground">
            <ArrowLeft size={18} aria-hidden="true" /> {t.nav.back}
          </button>
        )}
        {children}
      </main>
      <footer className="border-t border-border">
        <div className="pub-wrap flex flex-wrap gap-x-7 gap-y-2 py-6 text-sm text-muted-foreground">
          <Link href="/welcome" className="hover:underline">{t.nav.home}</Link>
          <Link href="/terms" className="hover:underline">{t.nav.terms}</Link>
          <Link href="/privacy" className="hover:underline">{t.nav.privacy}</Link>
          <a href={`mailto:${email}`} className="hover:underline sm:ml-auto">{email}</a>
        </div>
      </footer>
    </div>
  );
}
