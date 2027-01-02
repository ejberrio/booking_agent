export interface CalendarDay {
  date: string;
  base_price: string | null;
  effective_price: string | null;
  available: number | null;
  is_blocked: boolean;
  promotions: string[];
  min_stay?: number | null;
}

export type AvailabilityAction = "block" | "open";

export interface AvailabilityDay {
  date: string;
  old_available: number | null;
  new_available: number;
  valid: boolean;
  skip_reason: string | null;
}

export interface AvailabilityPreview {
  items: AvailabilityDay[];
  fingerprint: string;
  affected_count: number;
  skipped_count: number;
  reinforced: boolean;
}

export interface AvailabilityApplyResult {
  applied: string[];
  skipped: [string, string][];
  audited: number;
  published: number;
  publish_issues: number;
  stale: boolean;
}

export interface PreviewDay {
  date: string;
  old_price: string | null;
  new_price: string;
  valid: boolean;
  reason: string | null;
}

export interface ChangePreview {
  items: PreviewDay[];
  fingerprint: string;
  has_invalid: boolean;
  valid_count: number;
  invalid_count: number;
}

export interface ApplyResult {
  applied_days: string[];
  skipped_invalid: string[];
  audited: number;
  published: number;
  publish_issues: number;
  stale: boolean;
}

export interface Promotion {
  id: number;
  name: string;
  offer_id: number | null;
  first_night: string;
  last_night: string;
  base_price: string | null;
  price: string;
  discount_pct: string | null;
  saving: string | null;
  min_nights: number | null;
  status: "published" | "sync_error" | "retired";
  published: boolean;
  channels_scope: string[] | null;
  // Feature 022
  source: "manual" | "suggestion";
  finished: boolean;
  no_free_nights: boolean;
}

export interface PromotionPreview {
  offer_id: number;
  first_night: string;
  last_night: string;
  name: string;
  base_price: string | null;
  price: string;
  discount_pct: string | null;
  saving: string | null;
  min_nights: number | null;
  warnings: string[];
  valid: boolean;
  fingerprint: string;
  channels_scope: string[] | null;
}

export interface PromotionApplyResult {
  id: number | null;
  status: string;
  external_id: number | null;
  published: boolean;
  issue: string | null;
}

export interface SuggestionFactor {
  kind: "event" | "occupancy" | "gap" | "market" | "market_cap";
  label: string;
  pct?: number | null;
  event?: {
    name: string;
    location?: string | null;
    dates?: string | null;
    source_url?: string | null;
    id?: number; // feature 057
    start_date?: string;
  };
  // Campos estructurados (feature 021) para componer la frase en el idioma elegido.
  relevance?: "high" | "medium" | "low";
  days?: number;
  adr?: string;
  samples?: number;
  source?: string;
  state?: "used" | "low_confidence" | "discarded";
  weight?: number;
  p90?: string; // feature 038: techo de mercado
  p75?: string | null;
  bedrooms?: number | null;
  level?: "p75" | "p90"; // feature 039
  market_occ?: string | null; // feature 043: ocupación típica de la zona ese mes (%)
}

export interface Suggestion {
  id: number;
  unit_type_id: number | null;
  date_from: string;
  date_to: string;
  suggested_price: string;
  current_price?: string | null;
  rationale: {
    text?: string;
    event_relevance?: string | null;
    factors?: SuggestionFactor[]; // v2 (feature 018)
    market?: { adr: string; samples: number; source: string };
  } | null;
  confidence: string | null;
  status: string;
  applied_from?: string; // solo en la respuesta de apply (recorte de días pasados)
  // Decisión anterior sobre estas noches cuando se re-propone por cambio drástico.
  previous?: SuggestionPrevious | null;
}

export interface SuggestionPrevious {
  suggestion_id: number;
  status: "applied" | "rejected";
  price: string;
  date_from: string;
  date_to: string;
  decided_on: string | null;
  threshold_pct: number;
}

export interface Poi {
  id: number;
  name: string;
  note: string | null;
  date_from: string | null;
  date_to: string | null;
  is_active: boolean;
}

export interface ScanConfigView {
  zone: string | null;
  effective_zone: string;
  queries_per_scan: number;
  event_kinds: string | null;
}

/** Mensajes al asistente del mes (feature 027). */
export interface ChatQuota {
  used: number;
  limit: number;
  resets_on: string;
  warning: boolean;
  exhausted: boolean;
}

export interface ChatReply {
  reply: string;
  conversation_id: number;
  pending_action_id: number | null;
  applied: boolean;
  quota?: ChatQuota | null;
  limited?: boolean;
  pending_action?: PendingAction | null;
}

export interface AccountUsage {
  month: string;
  chat: ChatQuota;
  search: { today: number; limit: number };
}

export interface AdminUsageRow {
  id: number;
  name: string;
  status: string;
  chat_messages: number;
  llm_calls: number;
  input_tokens: number;
  output_tokens: number;
  searches: number;
  cost_usd: number;
  unpriced: number;
  chat_limit_month: number;
  search_limit_day: number;
  custom_limits: boolean;
}

export interface AdminUsage {
  month: string;
  accounts: AdminUsageRow[];
  total_cost_usd: number;
}

export interface ConnectionStatus {
  status: string;
  account: string | null;
}

export interface RangeSelection {
  date_from: string;
  date_to: string;
  weekdays?: number[] | null;
}

export interface MonthKpis {
  date_from: string;
  date_to: string;
  reserved_nights: Record<"booking" | "airbnb" | "direct", number>;
  total_reserved: number;
  blocked_nights: number;
}

export interface SecretStatus {
  name: string;
  label: string;
  service: string;
  configured: boolean;
  source: "app" | "env" | null;
  hint: string;
  updated_at: string | null;
  unreadable: boolean;
}

export interface SecretAuditEntry {
  name: string;
  action: "set" | "deleted";
  hint: string;
  changed_at: string;
}

export interface SecretTestResult {
  ok: boolean;
  detail: string;
}

// --- Sugerencias accionables (feature 019) ---
export interface SellableNight {
  date: string;
  suggestion_id: number;
  current_price: string | null;
  suggested_price: string;
}

export interface SuggestionView extends Suggestion {
  total_nights: number;
  sellable_count: number;
  occupied_count: number;
}

export interface SuggestionBlock {
  key: string;
  kind: "event" | "period";
  title: string;
  date_from: string;
  date_to: string;
  direction: "up" | "down" | "mixed";
  suggestion_ids: number[];
  nights: SellableNight[];
  suggestions: SuggestionView[];
}

export interface BatchPreviewItem {
  date: string;
  suggestion_id: number;
  old_price: string | null;
  new_price: string;
  valid: boolean;
  reason: string | null;
  // Feature 022: las bajadas se aplican como promoción (el precio base no baja)
  mode: "base" | "promotion";
  promo_price: string | null;
  promo_pct: string | null;
  clipped: boolean;
  final_by_channel: Record<string, string>;
}

export interface BatchPreview {
  suggestion_ids: number[];
  items: BatchPreviewItem[];
  valid_count: number;
  skipped_count: number;
  fingerprint: string;
  min_price: string | null;
  conditional_deals: { channel: string; name: string; pct: string }[];
  overlaps: string[];
}

export interface BatchResult {
  nights: { date: string; suggestion_id: number; status: "applied" | "skipped" | "failed"; reason: string | null }[];
  applied_count: number;
  skipped_count: number;
  failed_count: number;
  suggestions: Record<string, "applied" | "pending" | "unchanged">;
  promotions: { id: number; name: string; first_night: string; last_night: string; price: string }[];
}

export interface BookingView {
  id: number;
  guest_name: string | null;
  channel: string;
  check_in: string;
  check_out: string;
  nights: number;
  status: string;
  external_ref: string | null;
  // Feature 052: "host" = reserva directa registrada por el anfitrión.
  source: "channel" | "host";
  amount: string | null;
  currency: string | null;
  cleaning_cost: string | null;
}

export interface CalendarNote {
  id: number;
  unit_type_id: number;
  date_from: string;
  date_to: string;
  text: string;
}

export interface NativeDeal {
  id: number;
  channel: "booking" | "airbnb";
  name: string;
  discount_pct: string;
  date_from: string | null;
  date_to: string | null;
  is_active: boolean;
  stacking: "always" | "conditional"; // feature 022: ¿cuenta para el precio mínimo?
}

export interface NativeDealInput {
  channel: "booking" | "airbnb";
  name: string;
  discount_pct: number;
  date_from?: string | null;
  date_to?: string | null;
  is_active?: boolean;
  stacking?: "always" | "conditional";
}

export interface ChannelStatus {
  kind: "booking" | "airbnb" | "direct";
  is_active: boolean;
  bookings: number;
}

export interface SystemStatus {
  version: string;
  environment: string;
  db: string;
  beds24: string;
  open_issues: number;
  channels: ChannelStatus[];
}

export interface ChannelOffset {
  channel: "booking" | "airbnb";
  offset_pct: number | null;
  supported: boolean;
  is_active: boolean;
}

export interface OffsetPreview {
  channel: string;
  current_pct: string | null;
  new_pct: string;
  example: { base: string; effective: string };
  warnings: string[];
  fingerprint: string;
}

export interface OffsetApplyResult {
  applied: boolean;
  verified: boolean;
  channel: string;
  offset_pct: number;
  issue: string | null;
}

// --- Reservas en tiempo real (feature 020) ---
export interface WebhookStatus {
  configured: boolean;
  status: "unconfigured" | "never" | "active" | "idle";
  last_accepted_at: string | null;
  counts_7d: { accepted: number; ignored: number; rejected: number; failed: number };
  endpoint_url: string;
  header_name: string;
}

// --- Extender precios (feature 023) ---
export interface HorizonStatus {
  first_unpriced_night: string | null;
  months_covered: number;
  needs_extension: boolean;
  default_until: string;
  max_until: string;
  closed_nights: number;
  first_closed_night: string | null;
}

export interface ExtensionMonthInput {
  month: string; // "YYYY-MM"
  price?: number | null;
  included?: boolean;
}

export interface ExtensionParams {
  unit_type_id: number;
  until?: string;
  weekend_pct?: number;
  open_closed?: boolean;
  months?: ExtensionMonthInput[];
}

export interface ExtensionMonth {
  month: string;
  proposed_price: string | number | null;
  price: string | number | null;
  included: boolean;
  nights: number;
  weekend_nights: number;
  weekday_price: string | number | null;
  weekend_price: string | number | null;
  to_open: number;
  kept_closed: number;
  clipped_min: number;
  clipped_max: number;
}

export interface ExtensionPreview {
  until: string;
  first_target: string | null;
  min_price: string | number | null;
  max_price: string | number | null;
  weekend_pct: string | number;
  open_closed: boolean;
  months: ExtensionMonth[];
  total_nights: number;
  total_to_open: number;
  fingerprint: string;
  closed_priced: number;
  first_closed_priced: string | null;
}

export interface ExtensionResult {
  stale: boolean;
  months: {
    month: string;
    status: "applied" | "failed" | "skipped";
    nights: number;
    opened: number;
    detail: string | null;
    not_opened: number;
  }[];
  applied_nights: number;
  opened_nights: number;
  failed_months: number;
  not_opened_nights: number;
}

// --- Historial de chat (feature 024) ---
export interface ConversationSummary {
  id: number;
  title: string;
  updated_at: string;
  message_count: number;
}

/** Propuesta del asistente con su vista previa (feature 032). */
export interface ActionPreviewRow {
  from: string;
  to: string;
  nights: number;
  old: string | null;
  new: string | null;
  note: string | null;
}

export interface PendingAction {
  id: number;
  tool: string;
  reinforced?: boolean;
  preview: {
    kind?: "price" | "discount" | "apply_suggestions" | "reject_suggestions";
    rows?: ActionPreviewRow[];
    totals?: { affected: number; skipped: Record<string, number> };
    warnings?: string[];
    currency?: string;
  } | null;
}

export interface ConversationDetail {
  id: number;
  title: string;
  messages: { role: "user" | "agent"; text: string; created_at: string }[];
  pending_action_id: number | null;
  pending_action?: PendingAction | null;
}

// --- Avisos al celular (feature 025) ---
export interface PushDevice {
  id: number;
  platform: "android" | "ios";
  model: string | null;
  app_version: string | null;
  notify_bookings: boolean;
  notify_suggestions: boolean;
  enabled: boolean;
  last_seen_at: string;
  last_error: string | null;
}

/** Unidad de la cuenta (feature 026: `GET /units`, solo las de la sesión). */
export interface Unit {
  id: number;
  name: string;
  property_id: number;
  property_name: string;
  city: string;
  currency: string;
}

/** Usuario y cuenta de la sesión (feature 026: `GET /auth/me`). */
export interface Me {
  user: {
    id: number;
    name: string;
    email: string;
    email_verified: boolean;
    language: string;
    is_platform_admin: boolean;
    has_password: boolean;
    /** Feature 028: falta aceptar la versión vigente de Términos y Privacidad. */
    terms_required?: boolean;
  };
  account: { id: number; name: string };
  legal_version?: string;
}

/** Invitación (feature 026, panel del administrador). El código completo solo al crearla. */
export interface Invite {
  id: number;
  last4: string;
  note: string | null;
  status: "active" | "used" | "expired" | "revoked";
  expires_at: string;
  created_at: string | null;
  used_by_account: { id: number; name: string } | null;
}

export interface AdminAccount {
  id: number;
  name: string;
  owner_email: string | null;
  status: "active" | "disabled" | "deleted";
  created_at: string | null;
  last_seen_at: string | null;
  connected: boolean;
  properties: number;
}

/** Modo sin conexión (feature 029). */
export interface ManualChannelView {
  channel: string;
  calendar_url: string | null;
  listing_url: string | null;
  has_ical: boolean;
  ical_hint: string | null;
}

export interface ManualApartment {
  property_id: number;
  unit_type_id: number | null;
  name: string;
  city: string;
  currency: string;
  channels: ManualChannelView[];
}

export interface ManualOverview {
  channel_mode: "connected" | "manual";
  apartments: ManualApartment[];
}

export interface IcalReport {
  channels: number;
  bookings: number;
  cancelled: number;
  blocked_nights: number;
  errors: string[];
}

export interface ManualListingsInput {
  airbnb_url?: string;
  airbnb_ical?: string;
  booking_url?: string;
  booking_ical?: string;
}

// Feature 030: informe gratis y beta pública.
export type ReportEventItem = {
  name: string;
  start_date: string;
  end_date: string;
  relevance: "high" | "medium" | "low";
  kind: string;
  location: string | null;
  base_price: string;
  suggested_price: string;
  pct: number;
};

export type MyReport = {
  municipality: { code: string; name: string; department: string; label: string };
  city: string;
  weekday_price: string;
  weekend_price: string | null;
  currency: string;
  unit_kind: string | null;
  horizon_days: number;
  events: ReportEventItem[];
  generated_at: string | null;
};

export type MarketBandSummary = {
  city: string;
  bedrooms: number;
  source: string;
  days: number;
  from: string;
  to: string;
  p50_avg: number | null;
  updated_at: string | null;
};

export type MarketOccupancyZone = {
  city: string;
  bedrooms: number;
  source: string;
  default?: boolean; // feature 043: valores de fábrica que nadie ha reemplazado
  months: Record<string, number>;
  updated_at: string | null;
};

export type MarketCsvResult = {
  imported: number;
  past: number;
  invalid: number;
  city: string;
  from: string;
  to: string;
  bands: MarketBandSummary[];
};

export type AdminBeta = {
  enabled: boolean;
  quota: number;
  used: number;
  full: boolean;
  city_budget: number;
  searches_today: number;
  reports_total: number;
  metrics: { day: string; key: string; value: number }[];
  waitlist: { id: number; email: string; language: string; municipality: string | null; created_at: string | null }[];
};

// Feature 042: rentabilidad mensual.
export type ProfitabilityMonth = {
  month: string;
  future: boolean;
  estimated: boolean;
  nights: number;
  occupancy: number;
  stays: number;
  gross: number;
  commission: number;
  cleaning: number;
  fixed: number;
  utilities: number;
  utilities_estimated: boolean;
  net: number;
  adr: number | null;
  reference_rent: number | null;
  vs_rent: number | null;
  by_channel: Record<string, number>;
};

export type Profitability = {
  currency: string;
  unit_type_id: number;
  settings: { reference_rent: number | null; fixed_costs: number | null; cleaning_per_stay: number | null };
  months: ProfitabilityMonth[];
  utility_bills: { month: string; kind: "utilities" | "internet"; amount: number }[];
  summary: {
    months: number;
    occupancy: number;
    gross: number;
    net: number;
    net_monthly_avg: number;
    rent_monthly: number | null;
    vs_rent_total: number | null;
    breakeven_nights: number | null;
    estimated: boolean;
    missing_fx: boolean;
  };
};

// Feature 044: asistente «Conectar Beds24».
export type ConnectionInfo = {
  mode: "manual" | "connected";
  sandbox: boolean;
  has_token: boolean;
  selected_rooms: string[] | null;
  status: "connected" | "invalid" | "unconfigured";
  // Feature 064: canal de la cuenta y causa de la caída ("plan" = vencido o sin API).
  provider?: "beds24" | "hostex";
  reason?: "auth" | "plan" | null;
  invalid_since: string | null;
  error: string | null;
  last_verified_at?: string | null;
};

export type Beds24Room = { id: string; name: string; units: number; selected: boolean };
export type Beds24Property = { id: string; name: string; currency: string; taken: boolean; rooms: Beds24Room[] };
export type ManualUnit = { id: number; name: string; city: string };
export type Beds24Rooms = {
  properties: Beds24Property[]; all: boolean; ok?: boolean; account?: string | null; manual_units?: ManualUnit[];
};

// Feature 063: comprobación de Hostex (solo lectura, sin datos de huéspedes).
export type HostexListing = {
  channel: string; currency: string | null; reference: boolean; nights: number; priced: number;
  min_price: string | null; max_price: string | null;
  // Proporción sobre el precio base, en %. `readonly`: su precio lo controla el canal.
  ratio: string | null; readonly: boolean;
};
// Features 065 y 066: prueba de los envíos con datos de ejemplo.
export type HostexAction = "price" | "min_stay" | "block" | "open";
export type HostexScenario = "ok" | "slow" | "partial" | "currency" | "stricter" | "rejected" | "booked";
export type HostexWriteStatus =
  | "confirmed" | "pending" | "rejected" | "not_sent" | "skipped" | "stricter" | "occupied";
export type HostexDemoWriteInput = {
  action: HostexAction; scenario: HostexScenario; date_from: string; date_to: string;
  price?: number; nights?: number;
};
export type HostexDemoDay = { date: string; before: boolean; after: boolean; status: HostexWriteStatus };
export type HostexDemoWrite = {
  action: HostexAction; sent: boolean; confirmed: boolean; detail: string | null; nights: number;
  read_back: string | null; matches: boolean | null;
  listings: {
    channel: string; currency: string | null; ratio: string | null; before: string; after: string;
    sent: string | null; detail: string | null; status: HostexWriteStatus;
  }[];
  days: HostexDemoDay[];
};
// Feature 067: qué pasa con las reservas al cambiar de Beds24 a Hostex, con un apartamento inventado.
export type HostexStay = { check_in: string; check_out: string; status: string; amount: string };
export type HostexSwitchCase = {
  case: "same" | "moved" | "cancelled" | "by_dates" | "finished" | "only_new" | "only_old";
  channel: string; before: HostexStay | null; after: HostexStay;
  result: "number" | "dates" | "new" | "kept"; alert: "new" | "modified" | "cancelled" | null;
};
export type HostexDemoSwitch = {
  cases: HostexSwitchCase[]; bookings_before: number; bookings_after: number;
  past_income_before: string; past_income_after: string; notices: string[];
};
export type HostexProperty = {
  id: string; name: string; currency: string | null; listings: HostexListing[]; flags: string[];
  nights: number; free_nights: number;
  bookings: { upcoming: number; past: number; cancelled: number; with_amount: number; next_check_in: string | null } | null;
};
export type HostexReport = {
  sample: boolean; checked_at: string; window_nights: number;
  unread: { part: string; detail: string }[];  // consultas que fallaron, con su causa
  channels: { channel: string; status: string }[] | null; properties: HostexProperty[];
};

// Feature 045: mensajes de huéspedes.
export type Conversation = {
  booking: string; unit: string | null; channel: string; check_in: string; check_out: string;
  guest_name: string | null; unread: number; last_time: string | null; last_source: string | null; last_text: string;
};
export type Inbox = { available: boolean; conversations: Conversation[]; unread: number };
export type GuestMessage = { id: number | null; source: "guest" | "host" | "system" | "internalNote"; time: string | null; text: string };
export type Thread = Omit<Conversation, "unread" | "last_time" | "last_source" | "last_text"> & {
  booking_id: number; unit_type_id: number | null; can_reply: boolean; messages: GuestMessage[];
};

// Feature 046: registro de huéspedes (TRA / SIRE).
export type GuestPerson = {
  doc_type: string; doc_number: string; first_names: string; last_names: string;
  nationality: string; birth_date: string | null;
};
export type GuestData = {
  main: GuestPerson; companions: GuestPerson[]; motive: string; residence_city: string;
  origin_city: string; destination_city: string | null; foreign?: boolean;
};
export type RegistrationStatus = "pending" | "submitted" | "tra_sent" | "tra_partial" | "tra_error";
export type RegistrationSettings = {
  rnt: string | null; establishment_name: string | null; accommodation: Record<string, string>;
  sire_code: string | null; sire_city: string | null; authorized_at: string | null;
  has_token: boolean; sandbox: boolean; missing: string[]; accommodations: string[];
};
export type RegistrationRow = {
  booking_id: number; ref: string | null; unit: string | null; channel: string; check_in: string; check_out: string;
  guest_name: string | null; status: RegistrationStatus | null; token: string | null; filled_by: string | null;
  guests: number | null; foreign: boolean; tra_sent_at: string | null; tra_error: string | null;
};
export type RegistrationOverview = { bookings: RegistrationRow[]; settings: RegistrationSettings };
export type RegistrationDetail = Omit<RegistrationRow, "guests" | "foreign"> & {
  accommodation: string; data: GuestData | null; cost_cop: string | null; cost_proposed: string | null;
  tra_code: number | null; tra_companions: { i: number; code?: number; error?: string }[] | null;
  editable: boolean; unit_type_id: number | null;
};
export type CheckinInfo = {
  unit: string | null; city: string | null; check_in: string; check_out: string; submitted: boolean;
  max_companions: number; motives: string[];
};

// Feature 053: estadía mínima.
export type MinStayRange = { from: string; to: string; nights: number };
export type MinStayOverview = {
  unit_type_id: number;
  default: number | null;
  default_chosen: boolean;
  exceptions: MinStayRange[];
  manual: boolean;
  max_nights: number;
};

// Feature 054: memoria para responder a huéspedes.
export type HostFact = { id: number; text: string; updated_at: string | null };
export type HostFactList = { facts: HostFact[]; max: number; max_len: number };
export type EventSourceStatus = "ok" | "empty" | "blocked" | "error" | "pending";
export type EventSource = {
  id: number; url: string; label: string | null; status: EventSourceStatus; count: number;
  last_read_at: string | null; can_read: boolean;
};
export type EventSourceList = { sources: EventSource[]; max: number };
// Feature 057: eventos de la zona y los que la cuenta marcó como equivocados.
export type AreaEvent = {
  id: number; name: string; start_date: string; end_date: string; venue: string | null;
  city: string; relevance: "high" | "medium" | "low"; kind: string; origin: string;
};
export type EventFlag = { id: number; name: string; start_date: string; end_date: string; location: string | null };
export type EventFlagList = { flags: EventFlag[] };
