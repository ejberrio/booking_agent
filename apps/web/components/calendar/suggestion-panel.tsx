"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { PanelSection } from "@/components/calendar/panel-section";
import { BatchPreviewDialog } from "@/components/suggestions/batch-preview-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PriceChange } from "@/components/ui/price-change";
import { Rationale } from "@/components/suggestions/rationale";
import { api } from "@/lib/api";
import { shortRange } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Suggestion } from "@/lib/types";

interface Props {
  date: string;
  suggestions: Suggestion[];
}

/** Detalle y resolución de las sugerencias vigentes del día seleccionado (feature 014).
 *  El detalle mostrado es la previsualización informada; el clic es la confirmación. */
export function SuggestionPanel({ date, suggestions }: Props) {
  const { m } = useI18n();
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["suggestions"] });
    qc.invalidateQueries({ queryKey: ["calendar"] });
  };

  // Feature 022: aplicar pasa por la misma vista previa del lote, así una bajada se
  // publica como promoción (el precio base no baja) y respeta el precio mínimo.
  const [previewIds, setPreviewIds] = useState<number[] | null>(null);
  const reject = useMutation({
    mutationFn: (id: number) => api.rejectSuggestion(id),
    onSuccess: () => toast(m.calendar.rejected),
    onError: (e: Error) => toast.error(e.message),
    onSettled: refresh,
  });
  const busy = reject.isPending;

  return (
    <PanelSection
      title={
        <span className="rounded bg-highlight px-1.5 py-0.5 text-highlight-foreground">
          {m.calendar.suggestionsHeader(suggestions.length)}
        </span>
      }
    >
      <div className="space-y-5">
        {suggestions.map((s) => (
          <div key={s.id} className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <PriceChange from={s.current_price} to={s.suggested_price} />
              {s.confidence && (
                <Badge variant="muted">{Math.round(Number(s.confidence) * 100)}%</Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {shortRange(s.date_from, s.date_to)}
            </p>
            <Rationale rationale={s.rationale} />
            <div className="flex flex-wrap gap-2 pt-1">
              <Button onClick={() => setPreviewIds([s.id])} disabled={busy}>
                {m.calendar.approveApply}
              </Button>
              <Button
                variant="secondary"
                onClick={() => reject.mutate(s.id)}
                disabled={busy}
              >
                {m.calendar.reject}
              </Button>
            </div>
          </div>
        ))}
      </div>
      <BatchPreviewDialog
        ids={previewIds}
        titleOf={() => shortRange(date, date)}
        onClose={() => setPreviewIds(null)}
        onApplied={(r) => {
          if (r.failed_count > 0) toast.error(m.suggestions.resultFailed(r.failed_count));
          else toast.success(m.calendar.appliedPublished);
          refresh();
        }}
      />
    </PanelSection>
  );
}
