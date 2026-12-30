"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { IdCard, Inbox, Send, Sparkles } from "lucide-react";
import Link from "next/link";
import { BookingLinks } from "@/components/booking/booking-links";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { checkinUrl } from "@/components/registration/guest-form";
import { Button } from "@/components/ui/button";
import { Card, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { SplitHeader, SplitPanel, SplitRow } from "@/components/ui/split-panel";
import { api } from "@/lib/api";
import { channelName } from "@/lib/channel";
import { clock, dateWithYear, dayLabel, shortRange, whenShort } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { useManagerName } from "@/lib/use-manager";
import type { Conversation, GuestMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

// Mensajes de huéspedes (feature 045, #186). Se leen en vivo de Beds24; nada se envía solo.
const MAX = 2000;

export default function MessagesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <MessagesContent />
    </Suspense>
  );
}

function MessagesContent() {
  const { m } = useI18n();
  const t = m.messages;
  const cm = useManagerName();
  const router = useRouter();
  const selected = useSearchParams().get("booking");
  const inbox = useQuery({ queryKey: ["messages"], queryFn: api.inbox, refetchInterval: 60_000 });

  const open = (ref: string | null) => router.replace(ref ? `/messages?booking=${encodeURIComponent(ref)}` : "/messages");

  if (inbox.isLoading) return <Skeleton className="h-96" />;
  if (inbox.isError) return <p className="text-sm text-danger">{(inbox.error as Error).message}</p>;
  const data = inbox.data;
  if (!data) return null;

  if (!data.available) {
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <Card className="space-y-3">
          <CardDescription>{cm === "Beds24" ? t.unavailable : t.notYet(cm)}</CardDescription>
          {cm === "Beds24" && <Link href="/onboarding"><Button>{t.connect}</Button></Link>}
        </Card>
      </div>
    );
  }

  return (
    <div className="@container mx-auto max-w-6xl">
      <div className={cn("mb-4", selected && "hidden @2xl:block")}>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold">{t.title}</h1>
          {data.unread > 0 && <Unread>{t.unread(data.unread)}</Unread>}
        </div>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">{t.intro(cm)}</p>
      </div>
      <SplitPanel
        selected={Boolean(selected)}
        className={cn(
          "@2xl:h-[calc(100dvh-10.5rem)] @2xl:min-h-[34rem]",
          // En celular el hilo ocupa la pantalla y deja libre la franja del botón del asistente.
          selected && "h-[calc(100dvh-10.5rem)] min-h-[30rem]",
        )}
        list={
          data.conversations.length === 0 ? (
            <p className="p-5 text-sm text-muted-foreground">{t.empty}</p>
          ) : (
            <ul className="divide-y divide-border">
              {data.conversations.map((c) => (
                <ConversationRow key={c.booking} c={c} active={c.booking === selected} onClick={() => open(c.booking)} />
              ))}
            </ul>
          )
        }
        detail={
          selected ? (
            <ThreadView booking={selected} onBack={() => open(null)} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
              <Inbox size={24} aria-hidden />
              <p>{t.pick}</p>
            </div>
          )
        }
      />
    </div>
  );
}

/** Sin leer: amarillo, igual que el contador del menú. */
function Unread({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full bg-highlight px-2 py-0.5 text-xs font-semibold text-highlight-foreground">{children}</span>
  );
}

function ConversationRow({ c, active, onClick }: { c: Conversation; active: boolean; onClick: () => void }) {
  const { m, lang } = useI18n();
  const t = m.messages;
  const unread = c.unread > 0;
  return (
    <SplitRow
      title={c.guest_name || t.guest}
      strong={unread}
      active={active}
      onClick={onClick}
      aside={c.last_time && <span className="text-xs text-muted-foreground">{whenShort(c.last_time, lang)}</span>}
    >
      <span className="mt-1 flex items-start gap-2">
        <span className={cn("line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere]", !unread && "text-muted-foreground")}>
          {c.last_source === "host" ? `${t.you}: ` : ""}{c.last_text}
        </span>
        {unread && <Unread>{c.unread}</Unread>}
      </span>
      <span className="mt-1 block text-xs text-muted-foreground">
        {[channelName(m, c.channel), shortRange(c.check_in, c.check_out, lang), c.unit].filter(Boolean).join(" · ")}
      </span>
    </SplitRow>
  );
}

function ThreadView({ booking, onBack }: { booking: string; onBack: () => void }) {
  const { m, lang } = useI18n();
  const t = m.messages;
  const qc = useQueryClient();
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  const thread = useQuery({ queryKey: ["messages", booking], queryFn: () => api.thread(booking) });

  // Abrir el hilo lo marca leído en Beds24: refresca la bandeja y el contador del menú.
  useEffect(() => {
    if (thread.data) qc.invalidateQueries({ queryKey: ["messages"], exact: true });
  }, [thread.data, qc]);
  useEffect(() => { setDraft(""); }, [booking]);
  // Siempre a la vista el último mensaje, sin mover la página.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [booking, thread.data?.messages.length]);

  const send = useMutation({
    mutationFn: () => api.sendMessage(booking, draft.trim()),
    onSuccess: (data) => {
      qc.setQueryData(["messages", booking], data);
      qc.invalidateQueries({ queryKey: ["messages"], exact: true });
      setDraft("");
      toast.success(t.sent);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  // Feature 046: enlace de registro del huésped (TRA/SIRE) en el borrador, para editar y enviar.
  const regLink = useMutation({
    mutationFn: () => api.registrationLink(thread.data!.booking_id),
    onSuccess: (r) => setDraft((old) => [old.trim(), m.registration.link.message(checkinUrl(r.token))].filter(Boolean).join("\n\n")),
    onError: (e: Error) => toast.error(e.message),
  });
  const suggest = useMutation({
    mutationFn: () => api.suggestReply(booking),
    onSuccess: (r) => setDraft(r.text),
    onError: (e: Error) => toast.error(e.message),
  });

  if (thread.isLoading) return <div className="p-5"><Skeleton className="h-72" /></div>;
  if (thread.isError) return <p className="p-5 text-sm text-danger">{(thread.error as Error).message}</p>;
  const d = thread.data;
  if (!d) return null;

  // El año solo cuando no es el actual: en celular cada línea del encabezado le quita alto al hilo.
  const thisYear = String(new Date().getFullYear());
  const stay = [d.check_in, d.check_out].every((x) => x.startsWith(thisYear))
    ? shortRange(d.check_in, d.check_out, lang)
    : t.stay(dateWithYear(d.check_in, lang), dateWithYear(d.check_out, lang));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SplitHeader title={d.guest_name || t.guest} back={t.back} onBack={onBack} links={<BookingLinks
            calendar={{ checkIn: d.check_in, unitTypeId: d.unit_type_id }}
            registrationId={d.booking_id}
          />}>
        <p className="text-sm text-muted-foreground">
          {[channelName(m, d.channel), stay, d.unit]
            .filter(Boolean).join(" · ")}
        </p>
      </SplitHeader>

      <div ref={scroller} tabIndex={0} role="log" aria-label={t.title}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4 focus-visible:-outline-offset-2 @2xl:px-5">
        {d.messages.map((msg, i) => {
          const prev = d.messages[i - 1];
          const newDay = msg.time != null && (!prev?.time || dayLabel(prev.time, lang) !== dayLabel(msg.time, lang));
          return (
            <Fragment key={msg.id ?? i}>
              {newDay && (
                <p className="py-3 text-center text-xs font-medium text-muted-foreground first:pt-0">{dayLabel(msg.time!, lang)}</p>
              )}
              <Bubble msg={msg} guest={d.guest_name || t.guest} first={newDay || prev?.source !== msg.source} />
            </Fragment>
          );
        })}
      </div>

      {d.can_reply ? (
        <div className="space-y-2 border-t border-border px-4 py-3 @2xl:px-5">
          <textarea
            className="block h-16 w-full resize-none @2xl:h-20 rounded-xl border border-field bg-card px-3.5 py-2 text-base outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20 sm:text-sm"
            maxLength={MAX}
            placeholder={t.placeholder}
            aria-label={t.placeholder}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-2 @2xl:pr-10">
            <Button onClick={() => send.mutate()} disabled={!draft.trim() || send.isPending}>
              <Send size={16} aria-hidden />
              {send.isPending ? t.sending : t.send}
            </Button>
            <Button variant="secondary" onClick={() => suggest.mutate()} disabled={suggest.isPending}>
              <Sparkles size={16} aria-hidden />
              {suggest.isPending ? t.suggesting : t.suggest}
            </Button>
            <Button variant="secondary" onClick={() => regLink.mutate()} disabled={regLink.isPending}>
              <IdCard size={16} aria-hidden />
              {m.registration.link.insert}
            </Button>
            <span className="text-xs tabular-nums text-muted-foreground">{draft.length}/{MAX}</span>
          </div>
          {/* En celular el aviso aparece al pedir la sugerencia, para no quitarle alto al hilo. */}
          <p className={cn("text-xs text-muted-foreground @2xl:block @2xl:pr-10", !suggest.data && "hidden")}>{t.suggestHint}</p>
        </div>
      ) : (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground @2xl:px-5">{t.cantReply}</p>
      )}
    </div>
  );
}

/** Huésped a la izquierda, tú a la derecha; avisos de la plataforma y notas, con borde punteado. */
function Bubble({ msg, guest, first }: { msg: GuestMessage; guest: string; first: boolean }) {
  const { m, lang } = useI18n();
  const t = m.messages;
  const mine = msg.source === "host";
  const label = { guest, host: t.you, system: t.system, internalNote: t.note }[msg.source];
  return (
    <div className={cn("flex flex-col", mine ? "items-end" : "items-start", first ? "mt-3 first:mt-0" : "mt-1")}>
      {first && <p className="mb-1 max-w-full truncate text-xs font-medium text-muted-foreground">{label}</p>}
      <div className={cn("max-w-[85%] rounded-xl px-3 py-2 text-sm @2xl:max-w-[70%]",
        mine ? "bg-primary text-primary-foreground"
          : msg.source === "guest" ? "bg-muted"
          : "border border-dashed border-border text-muted-foreground")}>
        <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{msg.text}</p>
        {msg.time && (
          <p className={cn("mt-0.5 text-right text-[11px]", mine ? "text-primary-foreground/80" : "text-muted-foreground")}>
            {clock(msg.time, lang)}
          </p>
        )}
      </div>
    </div>
  );
}
