"use client";

import { useLayoutEffect, useRef } from "react";
import { Input } from "@/components/ui/input";
import { formatNumber } from "@/lib/format";

const count = (s: string) => s.replace(/\D/g, "").length;

/** Monto: `value` son solo dígitos y siempre se ve con separador de miles. El texto no cambia al
 *  enfocar (perdería la selección y lo escrito se pegaría al valor anterior); el cursor se conserva
 *  contando los dígitos que quedan a su derecha. */
export function MoneyInput({
  value,
  onValue,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onValue: (digits: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const right = useRef<number | null>(null);
  const text = value === "" ? "" : formatNumber(Number(value));
  useLayoutEffect(() => {
    const el = ref.current;
    if (right.current === null || !el) return;
    let pos = el.value.length;
    while (pos > 0 && count(el.value.slice(pos)) < right.current) pos--;
    // Justo a la derecha de un separador: antes de él, para que Retroceso borre un dígito.
    if (pos > 0 && /\D/.test(el.value[pos - 1])) pos--;
    el.setSelectionRange(pos, pos);
    right.current = null;
  });
  return (
    <Input
      inputMode="numeric"
      {...props}
      ref={ref}
      value={text}
      onChange={(e) => {
        const el = e.target;
        right.current = count(el.value.slice(el.selectionStart ?? el.value.length));
        // Hasta 12 dígitos: por encima el número perdería precisión.
        const digits = el.value.replace(/\D/g, "").slice(0, 12);
        onValue(digits === "" ? "" : String(Number(digits)));
      }}
    />
  );
}
