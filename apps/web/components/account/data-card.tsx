"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SettingsBlock } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

/** "Tus datos" en Ajustes (feature 028): derecho de acceso (copia) y de supresión (borrar). */
export function DataCard() {
  const { m } = useI18n();
  const t = m.legal.data;
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const [exporting, setExporting] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const u = me.data?.user;
  const account = me.data?.account;
  if (!u || !account) return null;
  const isMain = account.id === 1;

  async function download() {
    setExporting(true);
    try {
      const data = await api.exportAccount();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `staylever-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t.exported);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  async function sendCode() {
    try {
      const r = await api.sendDeleteCode();
      if (r.sent) setCodeSent(true);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function remove() {
    setDeleting(true);
    const res = await fetch("/api/proxy/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        account_name: name,
        password: u?.has_password ? password : undefined,
        code: u?.has_password ? undefined : code,
      }),
    });
    const body = await res.json().catch(() => ({}));
    setDeleting(false);
    if (res.ok) {
      await fetch("/api/auth/logout", { method: "POST" });
      window.location.href = "/welcome";
      return;
    }
    toast.error(
      body.code === "protected"
        ? t.protected
        : body.code === "name_mismatch"
          ? t.nameMismatch
          : t.invalid,
    );
  }

  const ready =
    name.trim() === account.name.trim() &&
    (u.has_password ? password.length > 0 : code.trim().length === 6);

  return (
    <>
    <SettingsBlock title={t.title} hint={t.description}>
      <Button variant="secondary" onClick={download} disabled={exporting}>
        {exporting ? t.exporting : t.export}
      </Button>
    </SettingsBlock>
    <SettingsBlock title={<span className="text-danger">{t.deleteTitle}</span>}>
        {isMain ? (
          <p className="text-sm text-muted-foreground">{t.protected}</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t.deleteWarning}</p>
            <Field label={t.typeName(account.name)}>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            {u.has_password ? (
              <Field label={t.password}>
                <Input type="password" autoComplete="current-password"
                  value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            ) : codeSent ? (
              <>
                <p className="text-sm text-muted-foreground">{t.codeSent}</p>
                <Field label={t.code}>
                  <Input inputMode="numeric" maxLength={6} value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
                </Field>
              </>
            ) : (
              <Button variant="secondary" onClick={sendCode}>{t.sendCode}</Button>
            )}
            <Button variant="danger" onClick={remove}
              disabled={!ready || deleting}>
              {deleting ? t.deleting : t.delete}
            </Button>
          </>
        )}
    </SettingsBlock>
    </>
  );
}
