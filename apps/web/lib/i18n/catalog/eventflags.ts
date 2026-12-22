// Eventos equivocados (feature 057). El español es la referencia: en/pt con las MISMAS claves.
const es = {
  title: "Eventos de tu zona",
  hint:
    "Los eventos que StayLever tiene en cuenta para tus precios en los próximos 90 días. Si uno está mal (no existe, es en otra ciudad o en otra fecha), márcalo y dejará de contar solo para tu cuenta.",
  show: "Ver eventos",
  hide: "Ocultar lista",
  empty: "No hay eventos en los próximos 90 días.",
  wrong: "Está mal",
  wrongShort: "Evento equivocado",
  confirm: (name: string) =>
    `¿Marcar "${name}" como equivocado? Dejará de contar para tus sugerencias y tu resumen, y se recalculan las sugerencias de esa fecha. Los precios que ya aplicaste no cambian.`,
  flagged: "Listo: ese evento ya no cuenta para tu cuenta.",
  hiddenTitle: "Eventos que marcaste como equivocados",
  restore: "Deshacer",
  restored: "El evento vuelve a contar.",
  relevance: { high: "alta", medium: "media", low: "baja" } as Record<string, string>,
};

type Shape = typeof es;

const en: Shape = {
  title: "Events in your area",
  hint:
    "The events StayLever considers for your prices in the next 90 days. If one is wrong (it doesn't exist, it's in another city or on another date), flag it and it will stop counting for your account only.",
  show: "Show events",
  hide: "Hide list",
  empty: "No events in the next 90 days.",
  wrong: "It's wrong",
  wrongShort: "Wrong event",
  confirm: (name: string) =>
    `Flag "${name}" as wrong? It will stop counting for your suggestions and digest, and suggestions for that date are recalculated. Prices you already applied don't change.`,
  flagged: "Done: that event no longer counts for your account.",
  hiddenTitle: "Events you flagged as wrong",
  restore: "Undo",
  restored: "The event counts again.",
  relevance: { high: "high", medium: "medium", low: "low" },
};

const pt: Shape = {
  title: "Eventos da sua região",
  hint:
    "Os eventos que o StayLever considera para os seus preços nos próximos 90 dias. Se algum estiver errado (não existe, é em outra cidade ou em outra data), marque-o e ele deixará de contar só para a sua conta.",
  show: "Ver eventos",
  hide: "Ocultar lista",
  empty: "Não há eventos nos próximos 90 dias.",
  wrong: "Está errado",
  wrongShort: "Evento errado",
  confirm: (name: string) =>
    `Marcar "${name}" como errado? Ele deixará de contar para as suas sugestões e o seu resumo, e as sugestões dessa data são recalculadas. Os preços já aplicados não mudam.`,
  flagged: "Pronto: esse evento não conta mais para a sua conta.",
  hiddenTitle: "Eventos que você marcou como errados",
  restore: "Desfazer",
  restored: "O evento volta a contar.",
  relevance: { high: "alta", medium: "média", low: "baixa" },
};

const catalog = { es, en, pt };
export default catalog;
