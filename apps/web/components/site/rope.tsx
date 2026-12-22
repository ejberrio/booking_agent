"use client";

import { useEffect, useRef, useState } from "react";
import { formatCOP } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { LOCALE } from "@/lib/i18n/core";

// "La cuerda" (feature 058): los precios por noche son carteles colgados de un arco.
const SWAY: Keyframe[] = [
  { transform: "rotate(-7deg)" },
  { transform: "rotate(4deg)", offset: 0.35 },
  { transform: "rotate(-1.8deg)", offset: 0.65 },
  { transform: "none" },
];

export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function sway(el: Element | null, delay = 0) {
  if (!el || calm()) return;
  el.animate(SWAY, { duration: 1300, delay, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
}

/** Arco de la cuerda; `Rope` cuelga cada cartel de esta misma curva. */
export function Cord() {
  return (
    <svg viewBox="0 0 100 60" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 2Q50 72 100 2" fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Rope({
  items,
  label,
  minWidth,
  onShown,
  focusIndex,
}: {
  items: { key: string; tone?: "warm" | "hot"; content: React.ReactNode }[];
  label: string;
  minWidth?: number;
  /** Se llama una vez, cuando la cuerda entra en pantalla. */
  onShown?: () => void;
  /** En el celular, cartel que se lleva a la vista. */
  focusIndex?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(onShown);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const cards = el.querySelectorAll<HTMLElement>(".ticket");
        cards.forEach((c, i) => sway(c, i * 70));
        const target = focusIndex === undefined ? null : cards[focusIndex];
        if (target && el.scrollWidth > el.clientWidth) {
          el.scrollTo({
            left: target.offsetLeft - (el.clientWidth - target.offsetWidth) / 2,
            behavior: calm() ? "auto" : "smooth",
          });
        }
        shown.current?.();
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [focusIndex]);

  const vars = { "--n": items.length, ...(minWidth ? { "--min": `${minWidth}px` } : {}) } as React.CSSProperties;
  return (
    <div className="rope" ref={box} role="region" aria-label={label} tabIndex={0}>
      <div className="rope-in" style={vars}>
        <Cord />
        <ul>
        {items.map((it, i) => {
          const x = (i + 0.5) / items.length;
          return (
            <li key={it.key} className={`ticket ${it.tone ?? ""}`}
              style={{ "--y": 2 + 140 * x * (1 - x) } as React.CSSProperties}
              onPointerEnter={(e) => e.pointerType === "mouse" && sway(e.currentTarget)}>
              {it.content}
            </li>
          );
        })}
        </ul>
      </div>
    </div>
  );
}

/** Precio en letra de cartel; "COP" (inglés y portugués) va pequeño para que quepa. */
export function Price({ value, className = "", ...rest }: { value: number | string } & React.HTMLAttributes<HTMLParagraphElement>) {
  const { lang } = useI18n();
  const text = formatCOP(value, lang);
  const code = /^([A-Z]{3})\s*(.+)$/.exec(text);
  return (
    <p className={`price ${className}`} {...rest}>
      {code ? <><small>{code[1]}</small> {code[2]}</> : text.replace(/^\$\s/, "$")}
    </p>
  );
}

/** Precio que sube contando la primera vez; después sigue al valor sin animar. */
function RisingPrice({ from, to }: { from: number; to: number }) {
  const [k, setK] = useState(0);
  useEffect(() => {
    if (calm()) {
      setK(1);
      return;
    }
    const start = performance.now();
    let id = requestAnimationFrame(function step(now) {
      const p = Math.min(1, Math.max(0, now - start) / 700);
      setK(1 - (1 - p) ** 3);
      if (p < 1) id = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(id);
  }, []);
  const v = k === 1 ? to : from + (to - from) * k;
  return <Price value={Math.round(v / 1000) * 1000} />;
}

/** Semana de ejemplo, calculada con el precio que escribe la persona. */
export function ExampleWeek({ weekday, weekend }: { weekday: number; weekend: number }) {
  const { m, lang } = useI18n();
  const t = m.pub.rope;
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const day = new Intl.DateTimeFormat(LOCALE[lang], { weekday: "long", timeZone: "UTC" });
  const items = Array.from({ length: 7 }, (_, i) => {
    const base = i === 4 || i === 5 ? weekend : weekday;
    const pct = !on ? 0 : i === 4 ? 10 : i === 5 ? 30 : 0;
    // 5 de enero de 2026 fue lunes: solo se usa para el nombre del día.
    const name = day.format(new Date(Date.UTC(2026, 0, 5 + i)));
    return {
      key: String(i),
      tone: pct === 30 ? ("hot" as const) : pct === 10 ? ("warm" as const) : undefined,
      content: (
        <>
          <p className="day first-letter:uppercase">{name}</p>
          {pct ? (
            <>
              <s>{formatCOP(base, lang)}</s>
              <RisingPrice from={base} to={base * (1 + pct / 100)} />
              <p className="why mt-1">{pct === 30 ? t.concert : t.holiday}</p>
            </>
          ) : (
            <Price value={base} />
          )}
        </>
      ),
    };
  });
  return (
    <Rope items={items} label={t.caption} focusIndex={5}
      onShown={() => {
        timer.current = setTimeout(() => setOn(true), calm() ? 0 : 1500);
      }} />
  );
}
