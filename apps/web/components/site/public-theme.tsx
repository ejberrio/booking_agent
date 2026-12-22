"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n";

/** Tema de las páginas públicas: claro por defecto, sin mirar el del dispositivo.
 *  Se guarda aparte del tema del panel (next-themes) para no cambiárselo a nadie.
 *  `app/layout.tsx` lo aplica antes de pintar (PUBLIC_THEME_SCRIPT). */
export function PublicThemeToggle() {
  const { m } = useI18n();
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.pubTheme === "dark"), []);

  function toggle() {
    const next = !dark;
    if (next) document.documentElement.dataset.pubTheme = "dark";
    else delete document.documentElement.dataset.pubTheme;
    try {
      localStorage.setItem("pub-theme", next ? "dark" : "light");
    } catch {
      // Navegación privada sin almacenamiento: el cambio vale solo para esta visita.
    }
    setDark(next);
  }

  const label = dark ? m.shell.lightMode : m.shell.darkMode;
  return (
    <button type="button" onClick={toggle} aria-label={label} title={label} className="pub-icon">
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}
