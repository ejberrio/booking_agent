"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SettingsBlock } from "@/components/ui/settings-block";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

/** "Mi cuenta" en Ajustes (feature 026): correo, verificación, contraseña y sesiones. */
export function AccountCard() {
  const { m } = useI18n();
  const t = m.auth.account;
  const qc = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const [name, setName] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");

  const rename = useMutation({
    mutationFn: (v: string) => api.renameAccount(v),
    onSuccess: () => {
      toast.success(t.nameSaved);
      setName(null);
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const renameUser = useMutation({
    mutationFn: (v: string) => api.renameUser(v),
    onSuccess: () => {
      toast.success(t.nameSaved);
      setUserName(null);
      qc.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const verify = useMutation({
    mutationFn: api.sendVerification,
    onSuccess: (r) => (r.sent ? toast.success(t.verificationSent) : toast.error(t.verificationUnavailable)),
    onError: (e: Error) => toast.error(e.message),
  });
  const pwd = useMutation({
    mutationFn: () => api.changePassword(current, next),
    onSuccess: () => {
      toast.success(t.passwordChanged);
      setCurrent("");
      setNext("");
      setConfirm("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function logoutAll() {
    await api.logoutAll();
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const u = me.data?.user;
  const account = me.data?.account;
  if (!u || !account) return null;
  return (
    <>
      <SettingsBlock title={t.title} hint={t.description} badge={u.is_platform_admin && <Badge>{t.admin}</Badge>}>
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="[overflow-wrap:anywhere]">{u.email}</span>
          <Badge variant={u.email_verified ? "success" : "warning"}>
            {u.email_verified ? t.verified : t.unverified}
          </Badge>
        </p>
        {!u.email_verified && (
          <Button variant="secondary" onClick={() => verify.mutate()} disabled={verify.isPending}>
            {t.sendVerification}
          </Button>
        )}
        <Field label={t.yourName}>
          <span className="flex gap-2">
            <Input value={userName ?? u.name} onChange={(e) => setUserName(e.target.value)} maxLength={120} />
            <Button
              variant="secondary"
              className="shrink-0"
              onClick={() => userName?.trim() && renameUser.mutate(userName.trim())}
              disabled={!userName?.trim() || userName.trim() === u.name || renameUser.isPending}
            >
              {t.saveName}
            </Button>
          </span>
        </Field>
        <Field label={t.accountName} hint={t.accountNameHint}>
          <span className="flex gap-2">
            <Input value={name ?? account.name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            <Button
              variant="secondary"
              className="shrink-0"
              onClick={() => name?.trim() && rename.mutate(name.trim())}
              disabled={!name?.trim() || name.trim() === account.name || rename.isPending}
            >
              {t.saveName}
            </Button>
          </span>
        </Field>
      </SettingsBlock>
      <SettingsBlock title={t.changePassword}>
        {u.has_password && (
          <Field label={t.currentPassword}>
            <Input type="password" autoComplete="current-password" value={current}
              onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        )}
        <Field label={m.auth.newPassword}>
          <Input type="password" autoComplete="new-password" value={next}
            onChange={(e) => setNext(e.target.value)} minLength={10} />
        </Field>
        <Field label={m.auth.confirmPassword}>
          <Input type="password" autoComplete="new-password" value={confirm} aria-invalid={!!confirm && confirm !== next}
            onChange={(e) => setConfirm(e.target.value)} minLength={10} />
        </Field>
        {confirm && confirm !== next && <p className="text-sm text-danger">{m.auth.mismatch}</p>}
        <Button onClick={() => pwd.mutate()} disabled={next.length < 10 || confirm !== next || pwd.isPending}>
          {t.changePassword}
        </Button>
      </SettingsBlock>
      <SettingsBlock title={t.logoutAll} hint={t.logoutAllHint}>
        <Button variant="secondary" onClick={logoutAll}>{t.logoutAll}</Button>
      </SettingsBlock>
    </>
  );
}
