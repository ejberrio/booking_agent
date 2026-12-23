// Textos del área "suggestions" (feature 021). El español es la referencia: en/pt deben
// tener EXACTAMENTE las mismas claves (TypeScript falla si falta o sobra alguna).
const es = {
  // Página
  title: "Sugerencias",
  intro:
    "Solo noches que todavía puedes vender, agrupadas por evento o periodo. Marca las que quieras y aplícalas juntas con una sola revisión.",
  loadError: "No se pudieron cargar las sugerencias.",
  empty: "No hay sugerencias para noches libres.",
  hiddenOccupiedLong: (n: number) =>
    n === 1
      ? "1 noche con sugerencia está oculta por estar reservada o bloqueada."
      : `${n} noches con sugerencia están ocultas por estar reservadas o bloqueadas.`,
  hiddenOccupiedShort: (n: number) => `${n} noche${n !== 1 ? "s" : ""} oculta${n !== 1 ? "s" : ""} (reservadas o bloqueadas)`,
  blocksCount: (n: number) => `${n} bloque${n !== 1 ? "s" : ""}`,
  clearSelection: "Quitar selección",
  selectedCount: (n: number) => `${n} sugerencia${n !== 1 ? "s" : ""}`,
  preview: "Previsualizar",
  fallbackTitle: (id: number) => `Sugerencia ${id}`,
  rejected: "Sugerencia rechazada",
  publishFailed: (n: number) =>
    `${n} noche${n !== 1 ? "s" : ""} no se ${n !== 1 ? "pudieron" : "pudo"} publicar; esas sugerencias siguen pendientes`,
  applied: (n: number) => `${n} noche${n !== 1 ? "s" : ""} aplicada${n !== 1 ? "s" : ""} y publicada${n !== 1 ? "s" : ""}`,

  // Bloque
  periodGap: "Libre próximo",
  periodOccupancy: "Ocupación alta",
  periodOther: "Otras",
  dirUp: "sube",
  dirDown: "baja",
  dirMixed: "sube y baja",
  now: (price: string) => `Ahora ${price}`,
  selectBlock: (title: string) => `Seleccionar ${title}`,
  selectSuggestion: (range: string) => `Seleccionar sugerencia ${range}`,
  occupiedNote: (sellable: number, total: number, occupied: number) =>
    `${sellable} de ${total} noches · ${occupied} ya reservada${occupied !== 1 ? "s" : ""} o bloqueada${occupied !== 1 ? "s" : ""}`,
  applyOnlyThis: "Aplicar solo esta",
  // Re-propuesta de noches ya decididas (solo ante un cambio drástico)
  previousApplied: (price: string, range: string, on: string | null) =>
    `Ya aplicaste ${price} para ${range}${on ? ` el ${on}` : ""}.`,
  previousRejected: (price: string, range: string, on: string | null) =>
    `Ya rechazaste ${price} para ${range}${on ? ` el ${on}` : ""}.`,
  previousWhy: (pct: number) =>
    `Vuelve a aparecer porque el precio recomendado cambió más de un ${pct} % o cambió de sentido.`,
  reject: "Rechazar",

  // Vista previa del lote
  resultTitle: "Resultado",
  previewTitle: "Vista previa de los cambios",
  // feature 022: bajadas como promoción
  modeBase: "precio base",
  modePromo: (pct: string) => `promoción −${pct}%`,
  mobileShort: "celular",
  clipped: "recortado por el precio mínimo",
  minPriceNote: (price: string) =>
    `Precio mínimo por noche: ${price} (se respeta incluso con los descuentos del celular).`,
  noMinPrice: "Sin precio mínimo configurado: las bajadas solo respetan el tope del motor (−15 %).",
  setMinPrice: "Configurar en Ajustes",
  promoExplain: "Las bajadas se publican como promoción temporal en Booking.com y Airbnb; el precio base no cambia.",
  conditionalDeals: (list: string) => `Además pueden sumarse descuentos condicionales: ${list}.`,
  overlapsWarn: (list: string) =>
    `Estas noches ya tienen una promoción activa: ${list}. Si confirmas, se crea otra para las mismas noches; puedes revisarlas o quitar la anterior en Ofertas.`,
  promotionsCreated: (n: number) => `${n} promoción${n !== 1 ? "es" : ""} creada${n !== 1 ? "s" : ""}`,
  /** [texto antes del número, texto después del número] */
  willPublish: (n: number): [string, string] => [
    n !== 1 ? "Se publicarán" : "Se publicará",
    `noche${n !== 1 ? "s" : ""} en Booking.com y Airbnb`,
  ],
  skippedNote: (n: number) => `${n} se omite${n !== 1 ? "n" : ""} (ver motivo)`,
  colNight: "Noche",
  colSource: "Origen",
  colChange: "Antes → después",
  skippedReason: (reason: string) => `omitida: ${reason}`,
  previewAgain: "Volver a previsualizar",
  publishing: "Publicando…",
  confirmPublish: "Confirmar y publicar",
  statusApplied: "aplicada",
  statusSkipped: "omitida",
  statusFailed: "falló",
  resultApplied: (n: number) => `${n} aplicada${n !== 1 ? "s" : ""}`,
  resultSkipped: (n: number) => `${n} omitida${n !== 1 ? "s" : ""}`,
  resultFailed: (n: number) => `${n} ${n !== 1 ? "fallaron (siguen pendientes)" : "falló (sigue pendiente)"}`,
};

type Shape = typeof es;

const en: Shape = {
  title: "Suggestions",
  intro:
    "Only nights you can still sell, grouped by event or period. Select the ones you want and apply them together after a single review.",
  loadError: "Couldn't load suggestions.",
  empty: "No suggestions for open nights.",
  hiddenOccupiedLong: (n: number) =>
    n === 1
      ? "1 night with a suggestion is hidden because it's booked or blocked."
      : `${n} nights with suggestions are hidden because they're booked or blocked.`,
  hiddenOccupiedShort: (n: number) => `${n} night${n !== 1 ? "s" : ""} hidden (booked or blocked)`,
  blocksCount: (n: number) => `${n} block${n !== 1 ? "s" : ""}`,
  clearSelection: "Clear selection",
  selectedCount: (n: number) => `${n} suggestion${n !== 1 ? "s" : ""}`,
  preview: "Preview",
  fallbackTitle: (id: number) => `Suggestion ${id}`,
  rejected: "Suggestion rejected",
  publishFailed: (n: number) =>
    `${n} night${n !== 1 ? "s" : ""} couldn't be published; those suggestions are still pending`,
  applied: (n: number) => `${n} night${n !== 1 ? "s" : ""} applied and published`,

  periodGap: "Open soon",
  periodOccupancy: "High occupancy",
  periodOther: "Other",
  dirUp: "up",
  dirDown: "down",
  dirMixed: "up & down",
  now: (price: string) => `Now ${price}`,
  selectBlock: (title: string) => `Select ${title}`,
  selectSuggestion: (range: string) => `Select suggestion ${range}`,
  occupiedNote: (sellable: number, total: number, occupied: number) =>
    `${sellable} of ${total} nights · ${occupied} already booked or blocked`,
  applyOnlyThis: "Apply only this",
  previousApplied: (price: string, range: string, on: string | null) =>
    `You already applied ${price} for ${range}${on ? ` on ${on}` : ""}.`,
  previousRejected: (price: string, range: string, on: string | null) =>
    `You already rejected ${price} for ${range}${on ? ` on ${on}` : ""}.`,
  previousWhy: (pct: number) =>
    `It's shown again because the recommended price changed by more than ${pct}% or changed direction.`,
  reject: "Reject",

  resultTitle: "Result",
  previewTitle: "Preview changes",
  modeBase: "base price",
  modePromo: (pct: string) => `promotion −${pct}%`,
  mobileShort: "mobile",
  clipped: "capped by the minimum price",
  minPriceNote: (price: string) =>
    `Minimum price per night: ${price} (respected even with mobile discounts).`,
  noMinPrice: "No minimum price set: decreases only follow the engine cap (−15%).",
  setMinPrice: "Set it in Settings",
  promoExplain: "Decreases are published as a temporary promotion on Booking.com and Airbnb; the base price doesn't change.",
  conditionalDeals: (list: string) => `Conditional discounts may also stack: ${list}.`,
  overlapsWarn: (list: string) =>
    `These nights already have an active promotion: ${list}. If you confirm, another one is created for the same nights; you can review them or remove the old one in Offers.`,
  promotionsCreated: (n: number) => `${n} promotion${n !== 1 ? "s" : ""} created`,
  willPublish: (n: number): [string, string] => [
    "",
    `night${n !== 1 ? "s" : ""} will be published to Booking.com and Airbnb`,
  ],
  skippedNote: (n: number) => `${n} skipped (see reason)`,
  colNight: "Night",
  colSource: "Source",
  colChange: "Before → after",
  skippedReason: (reason: string) => `skipped: ${reason}`,
  previewAgain: "Preview again",
  publishing: "Publishing…",
  confirmPublish: "Confirm and publish",
  statusApplied: "applied",
  statusSkipped: "skipped",
  statusFailed: "failed",
  resultApplied: (n: number) => `${n} applied`,
  resultSkipped: (n: number) => `${n} skipped`,
  resultFailed: (n: number) => `${n} failed (still pending)`,
};

const pt: Shape = {
  title: "Sugestões",
  intro:
    "Só noites que você ainda pode vender, agrupadas por evento ou período. Marque as que quiser e aplique todas juntas com uma única revisão.",
  loadError: "Não foi possível carregar as sugestões.",
  empty: "Não há sugestões para noites livres.",
  hiddenOccupiedLong: (n: number) =>
    n === 1
      ? "1 noite com sugestão está oculta por estar reservada ou bloqueada."
      : `${n} noites com sugestão estão ocultas por estarem reservadas ou bloqueadas.`,
  hiddenOccupiedShort: (n: number) => `${n} noite${n !== 1 ? "s" : ""} oculta${n !== 1 ? "s" : ""} (reservadas ou bloqueadas)`,
  blocksCount: (n: number) => `${n} bloco${n !== 1 ? "s" : ""}`,
  clearSelection: "Limpar seleção",
  selectedCount: (n: number) => `${n} ${n !== 1 ? "sugestões" : "sugestão"}`,
  preview: "Pré-visualizar",
  fallbackTitle: (id: number) => `Sugestão ${id}`,
  rejected: "Sugestão rejeitada",
  publishFailed: (n: number) =>
    `${n} noite${n !== 1 ? "s" : ""} não ${n !== 1 ? "puderam" : "pôde"} ser publicada${n !== 1 ? "s" : ""}; essas sugestões continuam pendentes`,
  applied: (n: number) => `${n} noite${n !== 1 ? "s" : ""} aplicada${n !== 1 ? "s" : ""} e publicada${n !== 1 ? "s" : ""}`,

  periodGap: "Livre em breve",
  periodOccupancy: "Ocupação alta",
  periodOther: "Outras",
  dirUp: "sobe",
  dirDown: "desce",
  dirMixed: "sobe e desce",
  now: (price: string) => `Agora ${price}`,
  selectBlock: (title: string) => `Selecionar ${title}`,
  selectSuggestion: (range: string) => `Selecionar sugestão ${range}`,
  occupiedNote: (sellable: number, total: number, occupied: number) =>
    `${sellable} de ${total} noites · ${occupied} já reservada${occupied !== 1 ? "s" : ""} ou bloqueada${occupied !== 1 ? "s" : ""}`,
  applyOnlyThis: "Aplicar só esta",
  previousApplied: (price: string, range: string, on: string | null) =>
    `Você já aplicou ${price} para ${range}${on ? ` em ${on}` : ""}.`,
  previousRejected: (price: string, range: string, on: string | null) =>
    `Você já rejeitou ${price} para ${range}${on ? ` em ${on}` : ""}.`,
  previousWhy: (pct: number) =>
    `Aparece de novo porque o preço recomendado mudou mais de ${pct}% ou mudou de direção.`,
  reject: "Rejeitar",

  resultTitle: "Resultado",
  previewTitle: "Pré-visualização das alterações",
  modeBase: "preço base",
  modePromo: (pct: string) => `promoção −${pct}%`,
  mobileShort: "celular",
  clipped: "limitado pelo preço mínimo",
  minPriceNote: (price: string) =>
    `Preço mínimo por noite: ${price} (respeitado mesmo com os descontos de celular).`,
  noMinPrice: "Sem preço mínimo configurado: as reduções só respeitam o limite do motor (−15%).",
  setMinPrice: "Configurar em Configurações",
  promoExplain: "As reduções são publicadas como promoção temporária no Booking.com e no Airbnb; o preço base não muda.",
  conditionalDeals: (list: string) => `Também podem se somar descontos condicionais: ${list}.`,
  overlapsWarn: (list: string) =>
    `Estas noites já têm uma promoção ativa: ${list}. Se você confirmar, outra será criada para as mesmas noites; você pode revisá-las ou remover a anterior em Ofertas.`,
  promotionsCreated: (n: number) => `${n} promoç${n !== 1 ? "ões" : "ão"} criada${n !== 1 ? "s" : ""}`,
  willPublish: (n: number): [string, string] => [
    n !== 1 ? "Serão publicadas" : "Será publicada",
    `noite${n !== 1 ? "s" : ""} no Booking.com e no Airbnb`,
  ],
  skippedNote: (n: number) => `${n} ${n !== 1 ? "serão omitidas" : "será omitida"} (ver motivo)`,
  colNight: "Noite",
  colSource: "Origem",
  colChange: "Antes → depois",
  skippedReason: (reason: string) => `omitida: ${reason}`,
  previewAgain: "Pré-visualizar novamente",
  publishing: "Publicando…",
  confirmPublish: "Confirmar e publicar",
  statusApplied: "aplicada",
  statusSkipped: "omitida",
  statusFailed: "falhou",
  resultApplied: (n: number) => `${n} aplicada${n !== 1 ? "s" : ""}`,
  resultSkipped: (n: number) => `${n} omitida${n !== 1 ? "s" : ""}`,
  resultFailed: (n: number) => `${n} ${n !== 1 ? "falharam (continuam pendentes)" : "falhou (continua pendente)"}`,
};

const catalog = { es, en, pt };
export default catalog;
