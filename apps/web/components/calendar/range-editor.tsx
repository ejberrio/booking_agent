"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PanelSection } from "@/components/calendar/panel-section";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PriceChange } from "@/components/ui/price-change";
import { api } from "@/lib/api";
import { shortDate } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { trServer } from "@/lib/i18n/server-messages";
import type { AvailabilityAction, AvailabilityPreview, ChangePreview } from "@/lib/types";
import { useManagerName } from "@/lib/use-manager";

interface Props {
  unitTypeId: number;
  selection: { from: string; to: string } | null;
  onApplied: () => void;
}

export function RangeEditor({ unitTypeId, selection, onApplied }: Props) {
  const { m } = useI18n();
  const cm = useManagerName();
  const [price, setPrice] = useState("");
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [busy, setBusy] = useState(false);

  // Disponibilidad (bloquear/abrir)
  const [availPreview, setAvailPreview] = useState<AvailabilityPreview | null>(null);
  const [availAction, setAvailAction] = useState<AvailabilityAction>("block");

  async function doPreview() {
    if (!selection || !price) return;
    setBusy(true);
    try {
      const p = await api.previewRange({
        unit_type_id: unitTypeId,
        selection: { date_from: selection.from, date_to: selection.to },
        price: Number(price),
      });
      setPreview(p);
    } catch {
      toast.error(m.calendar.previewError);
    } finally {
      setBusy(false);
    }
  }

  async function doApply() {
    if (!selection || !preview) return;
    setBusy(true);
    try {
      const res = await api.applyRange({
        unit_type_id: unitTypeId,
        selection: { date_from: selection.from, date_to: selection.to },
        price: Number(price),
        fingerprint: preview.fingerprint,
      });
      if (res.stale) {
        toast.warning(m.calendar.stale);
        await doPreview();
        return;
      }
      if (res.publish_issues > 0) {
        // El precio no llegó al canal (sin conexión, otra moneda…): no decir "aplicado" sin más.
        toast.warning(m.calendar.priceNotConfirmed(res.publish_issues, cm), { duration: 15_000 });
      } else {
        toast.success(m.calendar.appliedDays(res.applied_days.length));
      }
      setPreview(null);
      setPrice("");
      onApplied();
    } catch {
      toast.error(m.calendar.applyError);
    } finally {
      setBusy(false);
    }
  }

  async function doAvailPreview(action: AvailabilityAction) {
    if (!selection) return;
    setAvailAction(action);
    setBusy(true);
    try {
      const p = await api.availabilityPreview({
        unit_type_id: unitTypeId,
        action,
        selection: { date_from: selection.from, date_to: selection.to },
      });
      setAvailPreview(p);
    } catch {
      toast.error(m.calendar.previewError);
    } finally {
      setBusy(false);
    }
  }

  async function doAvailApply() {
    if (!selection || !availPreview) return;
    setBusy(true);
    try {
      const res = await api.availabilityApply({
        unit_type_id: unitTypeId,
        action: availAction,
        selection: { date_from: selection.from, date_to: selection.to },
        fingerprint: availPreview.fingerprint,
      });
      if (res.stale) {
        toast.warning(m.calendar.stale);
        await doAvailPreview(availAction);
        return;
      }
      const n = res.applied.length;
      if (res.publish_issues > 0) {
        // El CM no confirmó (p. ej. Beds24 acepta abrir pero no lo aplica): decirlo claro.
        toast.warning(m.calendar.availNotConfirmed(res.publish_issues, cm), { duration: 15_000 });
      } else {
        toast.success(availAction === "block" ? m.calendar.blockedNights(n) : m.calendar.reopenedNights(n));
      }
      setAvailPreview(null);
      onApplied();
    } catch {
      toast.error(m.calendar.applyError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <PanelSection title={m.calendar.newPrice}>
      <div className="flex gap-2">
        <Input
          type="number"
          inputMode="numeric"
          aria-label={m.calendar.newPrice}
          placeholder={m.calendar.pricePlaceholder}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          disabled={!selection}
        />
        <Button onClick={doPreview} disabled={!selection || !price || busy}>
          {m.calendar.priceButton}
        </Button>
      </div>

      <h3 className="pt-2 text-sm font-bold">{m.calendar.availability}</h3>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          onClick={() => doAvailPreview("block")}
          disabled={!selection || busy}
        >
          {m.calendar.block}
        </Button>
        <Button
          variant="secondary"
          onClick={() => doAvailPreview("open")}
          disabled={!selection || busy}
        >
          {m.calendar.open}
        </Button>
      </div>

      {/* Diálogo de precio */}
      <Dialog open={preview !== null} onClose={() => setPreview(null)}>
        {preview && (
          <div>
            <h3 className="text-base font-bold">{m.calendar.pricePreviewTitle}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {m.calendar.pricePreviewSummary(preview.valid_count, preview.invalid_count)}
            </p>
            <div className="mt-3 max-h-64 divide-y divide-border overflow-y-auto text-sm">
              {preview.items.map((it) => (
                <div
                  key={it.date}
                  className="flex flex-wrap items-center justify-between gap-x-3 py-2"
                >
                  <span>{shortDate(it.date)}</span>
                  <span className={it.valid ? "" : "text-danger"}>
                    <PriceChange from={it.old_price} to={it.new_price} />
                    {it.valid ? "" : m.calendar.invalid}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setPreview(null)}
                disabled={busy}
              >
                {m.common.cancel}
              </Button>
              <Button onClick={doApply} disabled={busy || preview.valid_count === 0}>
                {m.common.confirm}
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Diálogo de disponibilidad */}
      <Dialog open={availPreview !== null} onClose={() => setAvailPreview(null)}>
        {availPreview && (
          <div>
            <h3 className="text-base font-bold">
              {availAction === "block"
                ? m.calendar.blockAvailabilityTitle
                : m.calendar.openAvailabilityTitle}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {availAction === "block"
                ? m.calendar.blockSummary(availPreview.affected_count, availPreview.skipped_count)
                : m.calendar.openSummary(availPreview.affected_count, availPreview.skipped_count)}
            </p>
            <div className="mt-3 max-h-64 divide-y divide-border overflow-y-auto text-sm">
              {availPreview.items.map((it) => (
                <div
                  key={it.date}
                  className="flex flex-wrap items-center justify-between gap-x-3 py-2"
                >
                  <span>{shortDate(it.date)}</span>
                  <span className={it.valid ? "" : "text-muted-foreground"}>
                    {it.valid
                      ? availAction === "block"
                        ? m.calendar.itemBlock
                        : m.calendar.itemOpen
                      : m.calendar.itemSkipped(trServer(it.skip_reason))}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setAvailPreview(null)}
                disabled={busy}
              >
                {m.common.cancel}
              </Button>
              <Button onClick={doAvailApply} disabled={busy || availPreview.affected_count === 0}>
                {m.common.confirm}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </PanelSection>
  );
}
