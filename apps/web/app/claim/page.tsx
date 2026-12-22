"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AcceptTerms } from "@/components/auth/accept-terms";
import { AuthShell, Field, FormNote, postJson } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

// Reclamar la cuenta del host original (feature 026): contraseña de siempre + usuario nuevo.
export default function ClaimPage() {
  const router = useRouter();
  const { m, lang } = useI18n();
  const t = m.auth;
  const [form, setForm] = useState({ app_password: "", name: "", email: "", password: "" });
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.password !== confirm) {
      setError(t.mismatch);
      return;
    }
    setLoading(true);
    setError(null);
    const { ok, data } = await postJson("/api/auth/claim", {
      ...form,
      language: lang,
      accept_terms: accepted,
    });
    setLoading(false);
    if (ok) {
      router.push("/");
      router.refresh();
      return;
    }
    setError(
      data.code === "wrong_app_password"
        ? t.claim.wrongAppPassword
        : data.code === "weak_password"
          ? t.weakPassword
          : data.code === "email_taken"
            ? t.emailTaken
            : data.code === "already_claimed"
              ? t.claim.already
              : (data.detail ?? t.login.failed),
    );
  }

  return (
    <AuthShell title={t.claim.title} description={t.claim.intro}>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field
          type="password"
          autoComplete="current-password"
          label={t.claim.appPassword}
          value={form.app_password}
          onChange={set("app_password")}
          autoFocus
          required
        />
        <Field label={t.name} value={form.name} onChange={set("name")} required />
        <Field
          type="email"
          autoComplete="email"
          label={t.email}
          value={form.email}
          onChange={set("email")}
          required
        />
        <Field
          type="password"
          autoComplete="new-password"
          label={t.newPassword}
          value={form.password}
          onChange={set("password")}
          minLength={10}
          required
        />
        <Field
          type="password"
          autoComplete="new-password"
          label={t.confirmPassword}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          minLength={10}
          required
        />
        <p className="text-xs text-muted-foreground">{t.passwordHint}</p>
        {error && <FormNote kind="error">{error}</FormNote>}
        <AcceptTerms checked={accepted} onChange={setAccepted} />
        <Button type="submit" className="w-full" disabled={loading || !accepted}>
          {t.claim.submit}
        </Button>
      </form>
    </AuthShell>
  );
}
