import { getActiveLang } from "@/lib/i18n/core";
import { trServer } from "@/lib/i18n/server-messages";
import type {
  HostFactList,
  HostexDemoSwitch,
  HostexDemoWrite,
  HostexDemoWriteInput,
  HostexReport,
  AreaEvent,
  EventFlagList,
  EventSourceList,
  MinStayOverview,
  IcalReport,
  ManualListingsInput,
  ManualOverview,
  AccountUsage,
  AdminUsage,
  ApplyResult,
  AvailabilityAction,
  AvailabilityApplyResult,
  AvailabilityPreview,
  CalendarDay,
  ChangePreview,
  ChatReply,
  ConnectionStatus,
  Promotion,
  PromotionApplyResult,
  PromotionPreview,
  BookingView,
  BatchPreview,
  BatchResult,
  WebhookStatus,
  SuggestionBlock,
  CalendarNote,
  SecretAuditEntry,
  SecretStatus,
  SecretTestResult,
  ChannelOffset,
  MonthKpis,
  NativeDeal,
  NativeDealInput,
  Poi,
  ScanConfigView,
  OffsetApplyResult,
  OffsetPreview,
  RangeSelection,
  Suggestion,
  SystemStatus,
  HorizonStatus,
  ExtensionParams,
  ExtensionPreview,
  ExtensionResult,
  ConversationSummary,
  ConversationDetail,
  AdminAccount,
  Invite,
  Me,
  PushDevice,
  Unit,
  AdminBeta,
  MarketBandSummary,
  MarketCsvResult,
  MarketOccupancyZone,
  MyReport,
  Beds24Rooms,
  ConnectionInfo,
  Inbox,
  Thread,
  RegistrationDetail,
  RegistrationOverview,
  RegistrationSettings,
  GuestData,
  Profitability,
} from "@/lib/types";

export interface PromotionInput {
  unit_type_id: number;
  first_night: string;
  last_night: string;
  name: string;
  discount_pct?: number | null;
  price?: number | null;
  min_nights?: number | null;
  promotion_id?: number | null;
  channels_scope?: string[] | null;
}

// Las llamadas van al proxy server-side de la propia web (mismo origen).
// El navegador nunca habla con la API directamente; el proxy reenvía a la API privada.
// `lib/sse.ts` también usa esta constante (chat SSE → /api/proxy/chat/stream).
export const API_URL = "/api/proxy";

/** Error de la API; `fields` marca campos inválidos por persona (feature 046). */
export type ApiError = Error & { fields?: Record<string, string[]> };

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    ...init,
  });
  if (
    res.status === 401 &&
    typeof window !== "undefined" &&
    !/^\/(login|register|claim|forgot|reset|verify)/.test(window.location.pathname)
  ) {
    // Sesión vencida o cerrada (feature 026): a entrar de nuevo, volviendo a esta página.
    const next = window.location.pathname + window.location.search;
    window.location.href = `/login?next=${encodeURIComponent(next)}`;
    throw new Error(trServer("Sesión no válida"));
  }
  if (res.status === 403 && typeof window !== "undefined") {
    // Feature 028: hay una versión nueva de Términos y Privacidad sin aceptar → la puerta.
    const body = await res.clone().json().catch(() => null);
    if (body?.code === "terms_required") window.dispatchEvent(new Event("sl:terms-required"));
  }
  if (!res.ok) {
    // El backend responde errores honestos en `detail` (p. ej. estado real de una
    // sugerencia ya resuelta): se propaga para mostrarlo tal cual.
    const body = await res.json().catch(() => null);
    const d = body?.detail;
    // Feature 046: algunos errores traen {message, fields} (campos a marcar en el formulario).
    const detail = typeof d === "string" ? d : typeof d?.message === "string" ? d.message : null;
    // Traducido al idioma activo en UN solo punto (feature 021); sin traducción → español.
    const err = new Error(trServer(detail ?? `API ${res.status} en ${path}`)) as ApiError;
    if (d && typeof d === "object") err.fields = d.fields;
    throw err;
  }
  return (await res.json()) as T;
}

export const api = {
  // Pricing
  getCalendar: (unitTypeId: number, from: string, to: string) =>
    req<CalendarDay[]>(
      `/pricing/calendar?unit_type_id=${unitTypeId}&date_from=${from}&date_to=${to}`,
    ),
  getKpis: (unitTypeId: number, from: string, to: string) =>
    req<MonthKpis>(`/pricing/kpis?unit_type_id=${unitTypeId}&date_from=${from}&date_to=${to}`),
  previewRange: (body: { unit_type_id: number; selection: RangeSelection; price: number }) =>
    req<ChangePreview>(`/pricing/range/preview`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  applyRange: (body: {
    unit_type_id: number;
    selection: RangeSelection;
    price: number;
    fingerprint: string;
  }) =>
    req<ApplyResult>(`/pricing/range/apply`, { method: "POST", body: JSON.stringify(body) }),

  // Disponibilidad (bloquear/abrir)
  availabilityPreview: (body: {
    unit_type_id: number;
    action: AvailabilityAction;
    selection: RangeSelection;
  }) =>
    req<AvailabilityPreview>(`/pricing/availability/preview`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  availabilityApply: (body: {
    unit_type_id: number;
    action: AvailabilityAction;
    selection: RangeSelection;
    fingerprint: string;
  }) =>
    req<AvailabilityApplyResult>(`/pricing/availability/apply`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Suggestions
  listSuggestions: (status?: string) =>
    req<Suggestion[]>(`/suggestions${status ? `?status=${status}` : ""}`),
  listPendingSuggestions: () => req<Suggestion[]>(`/suggestions?pending=true`),
  // Feature 019: bloques vendibles y aplicación en lote (una vista previa + una confirmación)
  listSuggestionBlocks: () =>
    req<{ blocks: SuggestionBlock[]; hidden_occupied: number }>(`/suggestions/blocks`),
  previewSuggestionBatch: (suggestion_ids: number[]) =>
    req<BatchPreview>(`/suggestions/batch/preview`, {
      method: "POST",
      body: JSON.stringify({ suggestion_ids }),
    }),
  applySuggestionBatch: (suggestion_ids: number[], fingerprint: string) =>
    req<BatchResult>(`/suggestions/batch/apply`, {
      method: "POST",
      body: JSON.stringify({ suggestion_ids, fingerprint }),
    }),
  rejectSuggestion: (id: number) =>
    req<Suggestion>(`/suggestions/${id}/reject`, { method: "POST" }),
  applySuggestion: (id: number) =>
    req<Suggestion>(`/suggestions/${id}/apply`, { method: "POST" }),

  // Promociones (ofertas con descuento sobre fechas, feature 011)
  // POIs y configuración del scan (feature 018)
  listPois: () => req<{ pois: Poi[] }>(`/pois`),
  createPoi: (body: { name: string; note?: string | null; date_from?: string | null; date_to?: string | null }) =>
    req<Poi>(`/pois`, { method: "POST", body: JSON.stringify(body) }),
  updatePoi: (id: number, body: Partial<Omit<Poi, "id">>) =>
    req<Poi>(`/pois/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deletePoi: (id: number) => req<{ deleted: boolean }>(`/pois/${id}`, { method: "DELETE" }),
  getScanConfig: () => req<ScanConfigView>(`/scan-config`),
  updateScanConfig: (body: { zone?: string | null; queries_per_scan?: number; event_kinds?: string | null }) =>
    req<ScanConfigView>(`/scan-config`, { method: "PUT", body: JSON.stringify(body) }),

  // Secretos (feature 017): write-only, los valores nunca vuelven
  listSecrets: () => req<{ secrets: SecretStatus[] }>(`/settings/secrets`),
  setSecret: (name: string, value: string) =>
    req<SecretStatus>(`/settings/secrets/${name}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
  deleteSecret: (name: string) =>
    req<SecretStatus>(`/settings/secrets/${name}`, { method: "DELETE" }),
  redeemBeds24Invite: (code: string) =>
    req<SecretStatus>(`/settings/secrets/beds24_refresh_token/invite`, {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  testSecret: (name: string) =>
    req<SecretTestResult>(`/settings/secrets/${name}/test`, { method: "POST" }),
  listSecretAudit: () => req<{ entries: SecretAuditEntry[] }>(`/settings/secrets/audit`),

  // Reservas (lectura) y notas del host (feature 016)
  listBookings: (unitTypeId: number, from: string, to: string) =>
    req<{ bookings: BookingView[] }>(
      `/bookings?unit_type_id=${unitTypeId}&date_from=${from}&date_to=${to}`,
    ),
  listCalendarNotes: (unitTypeId: number) =>
    req<{ notes: CalendarNote[] }>(`/calendar-notes?unit_type_id=${unitTypeId}`),
  createCalendarNote: (body: { unit_type_id: number; date_from: string; date_to: string; text: string }) =>
    req<CalendarNote>(`/calendar-notes`, { method: "POST", body: JSON.stringify(body) }),
  updateCalendarNote: (id: number, body: { text?: string; date_from?: string; date_to?: string }) =>
    req<CalendarNote>(`/calendar-notes/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteCalendarNote: (id: number) =>
    req<{ deleted: boolean }>(`/calendar-notes/${id}`, { method: "DELETE" }),

  // Precio mínimo por noche (feature 022): piso de las promociones de sugerencias
  // Extender precios (feature 023)
  getHorizonStatus: (unitTypeId: number) =>
    req<HorizonStatus>(`/pricing/extension/status?unit_type_id=${unitTypeId}`),
  previewExtension: (params: ExtensionParams) =>
    req<ExtensionPreview>(`/pricing/extension/preview`, {
      method: "POST",
      body: JSON.stringify(params),
    }),
  applyExtension: (params: ExtensionParams, fingerprint: string) =>
    req<ExtensionResult>(`/pricing/extension/apply`, {
      method: "POST",
      body: JSON.stringify({ ...params, fingerprint }),
    }),

  getMinPrice: () => req<{ min_price: string | null }>(`/pricing/min-price`),
  putMinPrice: (min_price: number | null) =>
    req<{ min_price: string | null }>(`/pricing/min-price`, {
      method: "PUT",
      body: JSON.stringify({ min_price }),
    }),

  // Deals nativos (feature 015: registro informativo local)
  listNativeDeals: () => req<{ deals: NativeDeal[] }>(`/pricing/native-deals`),
  createNativeDeal: (body: NativeDealInput) =>
    req<NativeDeal>(`/pricing/native-deals`, { method: "POST", body: JSON.stringify(body) }),
  updateNativeDeal: (id: number, body: Partial<NativeDealInput>) =>
    req<NativeDeal>(`/pricing/native-deals/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteNativeDeal: (id: number) =>
    req<{ deleted: boolean }>(`/pricing/native-deals/${id}`, { method: "DELETE" }),

  listPromotions: (unitTypeId: number) =>
    req<{ promotions: Promotion[] }>(`/pricing/promotions?unit_type_id=${unitTypeId}`),
  previewPromotion: (body: PromotionInput) =>
    req<PromotionPreview>(`/pricing/promotions/preview`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  applyPromotion: (body: PromotionInput & { fingerprint: string; confirm_overlap?: boolean }) =>
    req<PromotionApplyResult>(`/pricing/promotions/apply`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  retirePromotion: (id: number) =>
    req<PromotionApplyResult>(`/pricing/promotions/retire`, {
      method: "POST",
      body: JSON.stringify({ id, confirm: true }),
    }),

  // Chat (no streaming)
  // Avisos al celular (feature 025)
  registerPushDevice: (body: { token: string; platform: "android" | "ios"; model?: string; app_version?: string }) =>
    req<PushDevice>(`/push/devices`, { method: "POST", body: JSON.stringify(body) }),
  listPushDevices: () => req<PushDevice[]>(`/push/devices`),
  // Cuentas (feature 026)
  listUnits: () => req<Unit[]>(`/units`),
  me: () => req<Me>(`/auth/me`),
  renameUser: (name: string) =>
    req<Me>(`/auth/me`, { method: "PATCH", body: JSON.stringify({ name }) }),
  renameAccount: (name: string) =>
    req<{ name: string }>(`/account`, { method: "PATCH", body: JSON.stringify({ name }) }),
  changePassword: (current: string, next: string) =>
    req<{ status: string }>(`/auth/change-password`, {
      method: "POST",
      body: JSON.stringify({ current, new: next }),
    }),
  // Panel del administrador de plataforma (feature 026, entrega 3)
  listInvites: () => req<Invite[]>(`/admin/invites`),
  createInvite: (note: string, days: number) =>
    req<{ id: number; code: string; expires_at: string }>(`/admin/invites`, {
      method: "POST",
      body: JSON.stringify({ note: note || null, days }),
    }),
  revokeInvite: (id: number) => req<{ revoked: boolean }>(`/admin/invites/${id}`, { method: "DELETE" }),
  listAccounts: () => req<AdminAccount[]>(`/admin/accounts`),
  setAccountEnabled: (id: number, enabled: boolean) =>
    req<{ id: number; status: string }>(`/admin/accounts/${id}/${enabled ? "enable" : "disable"}`, {
      method: "POST",
    }),
  adminSettings: () => req<{ registration_open: boolean }>(`/admin/settings`),
  setRegistrationOpen: (open: boolean) =>
    req<{ registration_open: boolean }>(`/admin/settings`, {
      method: "PATCH",
      body: JSON.stringify({ registration_open: open }),
    }),
  sendVerification: () => req<{ sent: boolean }>(`/auth/send-verification`, { method: "POST" }),
  accountUsage: () => req<AccountUsage>(`/account/usage`),
  manualOverview: () => req<ManualOverview>(`/manual`),
  createManualApartment: (body: ManualListingsInput & {
    name: string; city: string; currency: string; weekday_price: number; weekend_price?: number;
  }) => req<{ unit_type_id: number; ical: IcalReport }>(`/manual/apartments`, {
    method: "POST", body: JSON.stringify(body),
  }),
  updateManualListings: (propertyId: number, body: ManualListingsInput) =>
    req<{ ical: IcalReport }>(`/manual/apartments/${propertyId}/listings`, {
      method: "PATCH", body: JSON.stringify(body),
    }),
  syncIcal: () => req<IcalReport>(`/manual/ical/sync`, { method: "POST" }),
  myReport: () => req<MyReport>(`/report/mine`),
  reportEvent: (body: { name: string; start_date: string; end_date?: string; venue?: string }) =>
    req<{ status: "exists" | "verified" | "unverified"; message: string; remaining_today: number }>(
      `/events/report`, { method: "POST", body: JSON.stringify(body) },
    ),
  digest: () => req<{ enabled: boolean; available: boolean }>(`/account/digest`),
  setDigest: (enabled: boolean) =>
    req<{ enabled: boolean; available: boolean }>(`/account/digest`, {
      method: "PUT", body: JSON.stringify({ enabled }),
    }),
  marketBands: () => req<MarketBandSummary[]>(`/admin/market-bands`),
  marketOccupancy: () => req<MarketOccupancyZone[]>(`/admin/market-occupancy`),
  saveMarketOccupancy: (body: { city: string; bedrooms: number; months: Record<number, number> }) =>
    req<{ saved: number; zones: MarketOccupancyZone[] }>(`/admin/market-occupancy`, {
      method: "POST", body: JSON.stringify(body),
    }),
  uploadMarketCsv: (body: { city: string; bedrooms: number; csv: string }) =>
    req<MarketCsvResult>(`/admin/market-bands/csv`, { method: "POST", body: JSON.stringify(body) }),
  deleteMarketBands: (city: string, bedrooms: number) =>
    req<{ deleted: number }>(
      `/admin/market-bands?city=${encodeURIComponent(city)}&bedrooms=${bedrooms}`, { method: "DELETE" },
    ),
  // Feature 054: memoria para responder a huéspedes.
  listHostFacts: () => req<HostFactList>(`/host-facts`),
  createHostFact: (text: string) =>
    req<HostFactList>(`/host-facts`, { method: "POST", body: JSON.stringify({ text }) }),
  updateHostFact: (id: number, text: string) =>
    req<HostFactList>(`/host-facts/${id}`, { method: "PUT", body: JSON.stringify({ text }) }),
  deleteHostFact: (id: number) => req<HostFactList>(`/host-facts/${id}`, { method: "DELETE" }),
  listEvents: (date_from: string, date_to: string) =>
    req<AreaEvent[]>(`/events?date_from=${date_from}&date_to=${date_to}`),
  listEventFlags: () => req<EventFlagList>(`/events/flags`),
  flagEvent: (body: { event_id?: number; name?: string; start_date?: string }) =>
    req<EventFlagList>(`/events/flags`, { method: "POST", body: JSON.stringify(body) }),
  unflagEvent: (id: number) => req<EventFlagList>(`/events/flags/${id}`, { method: "DELETE" }),
  listEventSources: () => req<EventSourceList>(`/event-sources`),
  createEventSource: (url: string, label?: string) =>
    req<EventSourceList>(`/event-sources`, { method: "POST", body: JSON.stringify({ url, label: label || null }) }),
  readEventSource: (id: number) => req<EventSourceList>(`/event-sources/${id}/read`, { method: "POST" }),
  deleteEventSource: (id: number) => req<EventSourceList>(`/event-sources/${id}`, { method: "DELETE" }),
  // Feature 053: estadía mínima.
  getMinStay: (unitTypeId: number) => req<MinStayOverview>(`/min-stay?unit_type_id=${unitTypeId}`),
  setMinStayDefault: (body: { unit_type_id: number; nights: number }) =>
    req<{ nights: number; kept_exceptions: number; verified: boolean; manual: boolean }>(`/min-stay/default`, {
      method: "PUT", body: JSON.stringify(body),
    }),
  setMinStayRange: (body: { unit_type_id: number; nights: number; date_from: string; date_to: string }) =>
    req<{ nights: number; days: number; verified: boolean; manual: boolean }>(`/min-stay/range`, {
      method: "PUT", body: JSON.stringify(body),
    }),
  // Feature 052: reservas directas y servicios por mes.
  createDirectBooking: (body: {
    unit_type_id: number; check_in: string; check_out: string; amount: number;
    cleaning_cost?: number | null; guest_name?: string | null;
  }) => req<{ id: number; closed_nights: number; note: string | null }>(`/bookings/direct`, {
    method: "POST", body: JSON.stringify(body),
  }),
  updateBooking: (id: number, body: { amount?: number; cleaning_cost?: number | null; guest_name?: string | null }) =>
    req<{ id: number }>(`/bookings/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  cancelDirectBooking: (id: number, reopen: boolean) =>
    req<{ reopened_nights: number }>(`/bookings/${id}/cancel`, { method: "POST", body: JSON.stringify({ reopen }) }),
  saveUtilities: (body: { unit_type_id: number; month: string; utilities: number | null; internet: number | null }) =>
    req<Profitability>(`/profitability/utilities`, { method: "PUT", body: JSON.stringify(body) }),
  profitability: (unitTypeId: number) =>
    req<Profitability>(`/profitability?unit_type_id=${unitTypeId}`),
  saveProfitabilitySettings: (body: {
    unit_type_id: number; reference_rent: number | null; fixed_costs: number | null; cleaning_per_stay: number | null;
  }) => req<Profitability>(`/profitability/settings`, { method: "PUT", body: JSON.stringify(body) }),
  adminBeta: () => req<AdminBeta>(`/admin/beta`),
  patchBeta: (body: { enabled?: boolean; quota?: number; city_budget?: number }) =>
    req<AdminBeta>(`/admin/beta`, { method: "PATCH", body: JSON.stringify(body) }),
  inviteWaitlist: (id: number) =>
    req<{ invited: boolean }>(`/admin/waitlist/${id}/invite`, { method: "POST" }),
  deleteWaitlist: (id: number) =>
    req<{ deleted: boolean }>(`/admin/waitlist/${id}`, { method: "DELETE" }),
  adminUsage: (month?: string) =>
    req<AdminUsage>(`/admin/usage${month ? `?month=${month}` : ""}`),
  setAccountLimits: (id: number, body: { chat_limit_month?: number | null; search_limit_day?: number | null }) =>
    req<{ id: number }>(`/admin/accounts/${id}/limits`, { method: "PATCH", body: JSON.stringify(body) }),
  acceptTerms: (version: string) =>
    req<Me>(`/auth/terms/accept`, { method: "POST", body: JSON.stringify({ version }) }),
  exportAccount: () => req<Record<string, unknown>>(`/account/export`),
  sendDeleteCode: () =>
    req<{ sent: boolean }>(`/account/delete-code`, { method: "POST" }),
  deleteAccount: (body: { account_name: string; password?: string; code?: string }) =>
    req<{ status: string }>(`/account/delete`, { method: "POST", body: JSON.stringify(body) }),
  logoutAll: () =>
    fetch(`${API_URL}/auth/logout-all`, { method: "POST", cache: "no-store" }).then(() => null),
  updatePushDevice: (id: number, body: { notify_bookings?: boolean; notify_suggestions?: boolean }) =>
    req<PushDevice>(`/push/devices/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deletePushDevice: (id: number) => req<{ deleted: boolean }>(`/push/devices/${id}`, { method: "DELETE" }),
  pushStatus: () => req<{ configured: boolean; devices: number }>(`/push/status`),
  testPush: () => req<{ sent: number; failed: number; configured: boolean }>(`/push/test`, { method: "POST" }),

  // Historial de chat (feature 024)
  listConversations: (limit = 20) => req<ConversationSummary[]>(`/chat/conversations?limit=${limit}`),
  getConversation: (id: number) => req<ConversationDetail>(`/chat/conversations/${id}`),
  /** Botones de la propuesta (feature 032): sin modelo de lenguaje ni cuota. */
  resolveAction: (id: number, confirm: boolean, conversationId: number, language: string) =>
    req<ChatReply>(`/chat/actions/${id}/${confirm ? "confirm" : "cancel"}`, {
      method: "POST",
      body: JSON.stringify({ conversation_id: conversationId, language }),
    }),
  chat: (message: string, conversationId?: number) =>
    req<ChatReply>(`/chat`, {
      method: "POST",
      body: JSON.stringify({
        message,
        conversation_id: conversationId ?? null,
        language: getActiveLang(), // feature 021: el asistente responde en el idioma activo
      }),
    }),

  // Estado del sistema (incluye canales conectados y reservas por canal)
  getStatus: () => req<SystemStatus>(`/status`),

  // Preferencias del host (feature 021): idioma para todos sus dispositivos
  getPreferences: () => req<{ language: "es" | "en" | "pt" }>(`/preferences`),
  putPreferences: (language: "es" | "en" | "pt") =>
    req<{ language: "es" | "en" | "pt" }>(`/preferences`, {
      method: "PUT",
      body: JSON.stringify({ language }),
    }),

  // Ajuste de precio por canal (feature 013)
  getChannelOffsets: () => req<{ offsets: ChannelOffset[] }>(`/pricing/channel-offsets`),
  previewChannelOffset: (body: { channel: string; offset_pct: number }) =>
    req<OffsetPreview>(`/pricing/channel-offsets/preview`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  applyChannelOffset: (body: { channel: string; offset_pct: number; fingerprint: string }) =>
    req<OffsetApplyResult>(`/pricing/channel-offsets/apply`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Reservas en tiempo real (feature 020): estado y clave (la línea se ve UNA vez)
  getWebhookStatus: () => req<WebhookStatus>(`/hooks/beds24/status`),
  generateWebhookKey: () =>
    req<{ header_line: string; hint: string }>(`/hooks/beds24/key`, { method: "POST" }),

  // Feature 046: registro de huéspedes (TRA / SIRE)
  registrations: () => req<RegistrationOverview>(`/registration`),
  registrationSettings: () => req<RegistrationSettings>(`/registration/settings`),
  saveRegistrationSettings: (body: Partial<Omit<RegistrationSettings, "missing">> & { authorize?: boolean }) =>
    req<RegistrationSettings>(`/registration/settings`, { method: "PUT", body: JSON.stringify(body) }),
  registration: (bookingId: number) => req<RegistrationDetail>(`/registration/${bookingId}`),
  registrationLink: (bookingId: number) =>
    req<{ token: string; path: string }>(`/registration/${bookingId}/link`, { method: "POST" }),
  saveRegistration: (bookingId: number, data: GuestData, cost_cop: string | null) =>
    req<RegistrationDetail>(`/registration/${bookingId}`, { method: "PUT", body: JSON.stringify({ data, cost_cop }) }),
  sendTra: (bookingId: number) => req<RegistrationDetail>(`/registration/${bookingId}/tra`, { method: "POST" }),

  // Feature 045: mensajes de huéspedes
  inbox: () => req<Inbox>(`/messages`),
  thread: (booking: string) => req<Thread>(`/messages/${encodeURIComponent(booking)}`),
  sendMessage: (booking: string, text: string) =>
    req<Thread>(`/messages/${encodeURIComponent(booking)}`, { method: "POST", body: JSON.stringify({ text }) }),
  suggestReply: (booking: string) =>
    req<{ text: string }>(`/messages/${encodeURIComponent(booking)}/suggest`, { method: "POST" }),

  // Feature 044: asistente «Conectar Beds24»
  connection: () => req<ConnectionInfo>(`/connection`),
  redeemConnection: (code: string) =>
    req<Beds24Rooms>(`/connection/beds24/redeem`, { method: "POST", body: JSON.stringify({ code }) }),
  beds24Rooms: () => req<Beds24Rooms>(`/connection/beds24/rooms`),
  linkManual: (room_ids: string[], links: Record<number, string>) =>
    req<{ linked: number; mode: string }>(`/connection/beds24/link`, {
      method: "PUT", body: JSON.stringify({ room_ids, links }),
    }),
  saveBeds24Selection: (room_ids: string[] | null) =>
    req<{ selected_rooms: string[] | null }>(`/connection/beds24/selection`, {
      method: "PUT", body: JSON.stringify({ room_ids }),
    }),

  // Feature 063: comprobar Hostex (solo lectura, administrador)
  hostexStatus: () => req<{ sandbox: boolean; has_token: boolean }>(`/connection/hostex`),
  checkHostex: (token: string | null) =>
    req<HostexReport>(`/connection/hostex/check`, { method: "POST", body: JSON.stringify({ token }) }),
  // Features 065 y 066: solo existe en el ambiente de pruebas, con un Hostex de ejemplo.
  hostexDemoWrite: (body: HostexDemoWriteInput) =>
    req<HostexDemoWrite>(`/connection/hostex/demo-write`, { method: "POST", body: JSON.stringify(body) }),
  hostexDemoSwitch: () => req<HostexDemoSwitch>(`/connection/hostex/demo-switch`, { method: "POST" }),

  // Sync
  testConnection: () => req<ConnectionStatus>(`/sync/test`, { method: "POST" }),
  importRemote: (days = 730) =>
    req<{ run_id: number; status: string; created: number; updated: number; issues: number }>(`/sync/import`, {
      method: "POST",
      body: JSON.stringify({ days }),
    }),
};
