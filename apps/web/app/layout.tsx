import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { PUBLIC_THEME_SCRIPT } from "@/lib/public-theme";
import { Providers } from "@/components/providers";
import { detectLang, LANG_COOKIE } from "@/lib/i18n/core";

// Tipografía del rediseño (#195): Fraunces para títulos, Nunito Sans para el texto.
// Los .woff2 viven en app/fonts (licencia OFL, ver OFL-*.txt): son los mismos archivos que
// servía Google Fonts, así el build no depende de la red (antes fallaba a veces al bajarlos).
// Google parte cada familia por alfabeto con `unicode-range`; next/font/local no permite un
// rango por archivo, así que hay una llamada por alfabeto y la pila se arma en <html>.
// Orden de la pila = prioridad que tenía Google (latin gana en los caracteres compartidos).
// Las métricas del respaldo ("Fraunces Fallback", "Nunito Sans Fallback") están en globals.css.
// next/font exige opciones literales en cada llamada (nada de constantes ni spread).

const headingLatin = localFont({
  src: "./fonts/fraunces-600-latin.woff2",
  weight: "600",
  display: "swap",
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" }],
});
const headingLatinExt = localFont({
  src: "./fonts/fraunces-600-latin-ext.woff2",
  weight: "600",
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" }],
});
const headingVietnamese = localFont({
  src: "./fonts/fraunces-600-vietnamese.woff2",
  weight: "600",
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  declarations: [{ prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" }],
});
// Nunito Sans es variable: el mismo archivo cubre 400, 600 y 700 (igual que en Google).
const bodyLatin = localFont({
  src: [
    { path: "./fonts/nunito-sans-latin.woff2", weight: "400" },
    { path: "./fonts/nunito-sans-latin.woff2", weight: "600" },
    { path: "./fonts/nunito-sans-latin.woff2", weight: "700" },
  ],
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});
const bodyLatinExt = localFont({
  src: [
    { path: "./fonts/nunito-sans-latin-ext.woff2", weight: "400" },
    { path: "./fonts/nunito-sans-latin-ext.woff2", weight: "600" },
    { path: "./fonts/nunito-sans-latin-ext.woff2", weight: "700" },
  ],
  display: "swap",
  adjustFontFallback: false,
  preload: false,
  declarations: [
    { prop: "font-stretch", value: "100%" },
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF" },
  ],
});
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

const stack = (fonts: { style: { fontFamily: string } }[], fallback: string) =>
  [...fonts.map((f) => f.style.fontFamily), fallback].join(", ");

// Las mismas variables CSS de siempre (--font-heading, --font-body) que usa globals.css.
const fontVars = {
  "--font-heading": stack([headingLatin, headingLatinExt, headingVietnamese], "'Fraunces Fallback'"),
  "--font-body": stack([bodyLatin, bodyLatinExt, bodyVietnamese, bodyCyrillic, bodyCyrillicExt], "'Nunito Sans Fallback'"),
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
