import account from "@/lib/i18n/catalog/account";
import admin from "@/lib/i18n/catalog/admin";
import auth from "@/lib/i18n/catalog/auth";
import calendar from "@/lib/i18n/catalog/calendar";
import chat from "@/lib/i18n/catalog/chat";
import common from "@/lib/i18n/catalog/common";
import connection from "@/lib/i18n/catalog/connection";
import dashboard from "@/lib/i18n/catalog/dashboard";
import events from "@/lib/i18n/catalog/events";
import extension from "@/lib/i18n/catalog/extension";
import hostex from "@/lib/i18n/catalog/hostex";
import legal from "@/lib/i18n/catalog/legal";
import messages from "@/lib/i18n/catalog/messages";
import minstay from "@/lib/i18n/catalog/minstay";
import hostfacts from "@/lib/i18n/catalog/hostfacts";
import eventflags from "@/lib/i18n/catalog/eventflags";
import eventsources from "@/lib/i18n/catalog/eventsources";
import offers from "@/lib/i18n/catalog/offers";
import registration from "@/lib/i18n/catalog/registration";
import offline from "@/lib/i18n/catalog/offline";
import profitability from "@/lib/i18n/catalog/profitability";
import pub from "@/lib/i18n/catalog/public";
import rationale from "@/lib/i18n/catalog/rationale";
import settings from "@/lib/i18n/catalog/settings";
import shell from "@/lib/i18n/catalog/shell";
import site from "@/lib/i18n/catalog/site";
import suggestions from "@/lib/i18n/catalog/suggestions";
import terms from "@/lib/i18n/catalog/terms";
import usage from "@/lib/i18n/catalog/usage";
import type { Lang } from "@/lib/i18n/core";

// Compone los catálogos por área en un objeto por idioma (feature 021).
const AREAS = {
  common,
  account,
  admin,
  auth,
  legal,
  shell,
  site,
  terms,
  usage,
  dashboard,
  calendar,
  extension,
  events,
  chat,
  messages,
  registration,
  suggestions,
  rationale,
  offers,
  profitability,
  offline,
  minstay,
  hostfacts,
  eventsources,
  eventflags,
  pub,
  connection,
  hostex,
  settings,
};

type Areas = typeof AREAS;
export type Messages = { [K in keyof Areas]: Areas[K]["es"] };

function forLang(lang: Lang): Messages {
  return Object.fromEntries(
    Object.entries(AREAS).map(([k, c]) => [k, c[lang]]),
  ) as Messages;
}

export const MESSAGES: Record<Lang, Messages> = { es: forLang("es"), en: forLang("en"), pt: forLang("pt") };
