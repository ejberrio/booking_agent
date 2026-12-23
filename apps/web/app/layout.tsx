import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { PUBLIC_THEME_SCRIPT } from "@/lib/public-theme";
import { Providers } from "@/components/providers";
import { detectLang, LANG_COOKIE } from "@/lib/i18n/core";

// Tipografía (features 058 y 059): Onest en títulos y texto; Ranchers solo en precios grandes.
// Las dos se declaran en public.css (archivos locales, licencia OFL). Onest se trajo solo en
// alfabeto latino: Nunito Sans queda de respaldo para nombres de huéspedes en cirílico o
// vietnamita. next/font/local no permite un `unicode-range` por archivo, así que hay una
// llamada por alfabeto, y exige opciones literales (nada de constantes ni spread).

const bodyVietnamese = localFont({
  src: [
    { path: "./fonts/nunito-sans-vietnamese.woff2", weight: "400" },
    { path: "./fonts/nunito-sans-vietnamese.woff2", weight: "600" },
    { path: "./fonts/nunito-sans-vietnamese.woff2", weight: "700" },
  ],
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
});
const bodyCyrillic = localFont({
  src: [
    { path: "./fonts/nunito-sans-cyrillic.woff2", weight: "400" },
    { path: "./fonts/nunito-sans-cyrillic.woff2", weight: "600" },
    { path: "./fonts/nunito-sans-cyrillic.woff2", weight: "700" },
  ],
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116" },
  ],
});
const bodyCyrillicExt = localFont({
  src: [
    { path: "./fonts/nunito-sans-cyrillic-ext.woff2", weight: "400" },
    { path: "./fonts/nunito-sans-cyrillic-ext.woff2", weight: "600" },
    { path: "./fonts/nunito-sans-cyrillic-ext.woff2", weight: "700" },
  ],
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value: "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F" },
  ],
});

const stack = (fonts: { style: { fontFamily: string } }[]) =>
  ["Onest", ...fonts.map((f) => f.style.fontFamily), "'Nunito Sans Fallback'"].join(", ");

// Las variables CSS que usa globals.css (las páginas públicas las redefinen en `.pub`).
const fontVars = {
  "--font-heading": stack([bodyVietnamese, bodyCyrillic, bodyCyrillicExt]),
  "--font-body": stack([bodyVietnamese, bodyCyrillic, bodyCyrillicExt]),
} as React.CSSProperties;

const STAGING_TEXT = {
  es: "AMBIENTE DE PRUEBAS · copia de los datos · nada se publica en Beds24, Booking ni Airbnb",
  en: "TEST ENVIRONMENT · copy of the data · nothing is published to Beds24, Booking or Airbnb",
  pt: "AMBIENTE DE TESTES · cópia dos dados · nada é publicado no Beds24, Booking ou Airbnb",
} as const;

export const metadata: Metadata = {
  title: "StayLever",
  description: "StayLever · precios inteligentes para Booking.com y Airbnb",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Idioma inicial (feature 021): cookie → navegador → español; así el primer render ya
  // sale en el idioma correcto (sin parpadeo ni desajuste de hidratación).
  const lang = detectLang(
    (await cookies()).get(LANG_COOKIE)?.value,
    (await headers()).get("accept-language"),
  );
  // Ambiente de pruebas (feature 026): STAYLEVER_ENV=staging en la web de pruebas.
  const staging = process.env.STAYLEVER_ENV === "staging";
  return (
    <html lang={lang} suppressHydrationWarning style={fontVars}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: PUBLIC_THEME_SCRIPT }} />
        {staging && (
          <div className="sticky top-0 z-[60] bg-amber-500 px-3 py-1 text-center text-xs font-semibold text-black">
            {STAGING_TEXT[lang]}
          </div>
        )}
        <Providers initialLang={lang}>{children}</Providers>
      </body>
    </html>
  );
}
