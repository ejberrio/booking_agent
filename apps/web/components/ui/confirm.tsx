"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";

type Ask = { text: string; action: string; danger?: boolean; run: () => void };

/** Confirmación dentro de la app, en vez de la ventana del navegador. Devuelve la función que
 *  pregunta y el diálogo, que la pantalla debe incluir en su contenido. */
export function useConfirm(): [(a: Ask) => void, React.ReactNode] {
  const { m } = useI18n();
  const [ask, setAsk] = useState<Ask | null>(null);
  const dialog = (
    <Dialog open={ask !== null} onClose={() => setAsk(null)} className="max-w-md">
      <p className="text-sm">{ask?.text}</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button variant="secondary" autoFocus onClick={() => setAsk(null)}>
          {m.common.cancel}
        </Button>
        <Button
          variant={ask?.danger ? "danger" : "primary"}
          onClick={() => {
            ask?.run();
            setAsk(null);
          }}
        >
          {ask?.action}
        </Button>
      </div>
    </Dialog>
  );
  return [setAsk, dialog];
}
