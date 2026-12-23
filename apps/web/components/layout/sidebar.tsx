"use client";

import { Logo } from "@/components/brand/logo";
import {
  BadgePercent,
  CalendarDays,
  IdCard,
  LayoutDashboard,
  Lightbulb,
  Inbox,
  LogOut,
  Menu,
  MessageSquare,
  Plug,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

const NAV = [
  { href: "/", key: "dashboard", icon: LayoutDashboard },
  { href: "/calendar", key: "calendar", icon: CalendarDays },
  { href: "/messages", key: "messages", icon: Inbox },
  { href: "/registration", key: "registration", icon: IdCard },
  { href: "/chat", key: "chat", icon: MessageSquare },
  { href: "/suggestions", key: "suggestions", icon: Lightbulb },
  { href: "/offers", key: "offers", icon: BadgePercent },
  { href: "/profitability", key: "profitability", icon: Wallet },
  { href: "/onboarding", key: "connection", icon: Plug },
  { href: "/settings", key: "settings", icon: Settings },
] as const;

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { m } = useI18n();
  // Enlace al panel solo para el administrador de plataforma (feature 026).
  const me = useQuery({ queryKey: ["me"], queryFn: api.me, staleTime: 5 * 60_000 });
  const isAdmin = Boolean(me.data?.user.is_platform_admin);
  // Feature 029: "Sin conexión" bajo el nombre de la cuenta.
  const manual = useQuery({ queryKey: ["manual"], queryFn: api.manualOverview, staleTime: 5 * 60_000 });
  // Feature 045: contador de mensajes de huéspedes sin leer (solo con Beds24 conectado).
  const inbox = useQuery({
    queryKey: ["messages"], queryFn: api.inbox, enabled: manual.data?.channel_mode === "connected",
    staleTime: 60_000, refetchInterval: 120_000, retry: false,
  });
  const unread = inbox.data?.unread ?? 0;

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  // Menú en celular: Esc lo cierra y el foco vuelve al botón que lo abrió.
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const opener = menuButton.current;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [open]);

  const item = (active: boolean) =>
    cn(
      "flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
      active ? "bg-primary-subtle font-semibold text-primary" : "text-foreground hover:bg-muted",
    );
  // Logo + nombre → página principal, como en la mayoría de las apps.
  const brand = (
    <Link
      href="/"
      onClick={() => setOpen(false)}
      aria-label={m.shell.home}
      title={m.shell.home}
      className="flex items-center gap-2 rounded-md text-lg font-bold tracking-tight hover:opacity-80"
    >
      <Logo size={28} />
      StayLever
    </Link>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background px-3 md:hidden">
        <button
          ref={menuButton}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold hover:bg-muted"
          onClick={() => setOpen(true)}
          aria-expanded={open}
        >
          <Menu size={18} aria-hidden />
          {m.shell.menu}
          {unread > 0 && (
            <span className="rounded-full bg-highlight px-1.5 text-xs text-highlight-foreground">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
        {brand}
      </header>
      {open && (
        <div className="fixed inset-0 z-[45] bg-black/50 md:hidden" onClick={() => setOpen(false)} aria-hidden />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 flex-col overflow-y-auto border-r border-border bg-background px-3 py-4 md:visible md:z-20 md:w-60 md:translate-x-0",
          open
            ? "translate-x-0 transition-transform duration-200"
            : "invisible -translate-x-full [transition:transform_200ms,visibility_0s_200ms]",
        )}
      >
        <div className="mb-5 flex items-center gap-2 pl-2">
          <span className="mr-auto">{brand}</span>
          <ThemeToggle />
          <button
            ref={closeButton}
            onClick={() => setOpen(false)}
            aria-label={m.shell.closeMenu}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border hover:bg-muted md:hidden"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
        <nav className="flex-1 space-y-0.5">
          {NAV.map(({ href, key, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={item(active)}
              >
                <Icon size={18} strokeWidth={1.75} aria-hidden />
                {m.shell.nav[key]}
                {key === "messages" && unread > 0 && (
                  <span className="ml-auto rounded-full bg-highlight px-2 text-xs font-semibold text-highlight-foreground">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </Link>
            );
          })}
          {isAdmin && (
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              aria-current={pathname.startsWith("/admin") ? "page" : undefined}
              className={item(pathname.startsWith("/admin"))}
            >
              <ShieldCheck size={18} strokeWidth={1.75} aria-hidden />
              {m.admin.nav}
            </Link>
          )}
        </nav>
        {me.data && (
          <Link
            href="/settings"
            onClick={() => setOpen(false)}
            className="mb-1 mt-4 block rounded-md px-3 py-2 hover:bg-muted"
          >
            <span className="block truncate text-sm font-medium">{me.data.account.name}</span>
            {manual.data?.channel_mode === "manual" && (
              <span className="block text-xs text-accent">{m.offline.badge}</span>
            )}
            <span className="block truncate text-xs text-muted-foreground">{me.data.user.email}</span>
          </Link>
        )}
        <LanguageSwitcher className="px-3 pt-2" />
        <button
          onClick={logout}
          className="mt-2 flex min-h-10 items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <LogOut size={18} strokeWidth={1.75} aria-hidden />
          {m.shell.logout}
        </button>
      </aside>
    </>
  );
}
