// Estadía mínima (feature 053). El español es la referencia: en/pt con las MISMAS claves.
const es = {
  title: "Estadía mínima",
  hint: "Las noches mínimas para reservar en Booking.com y Airbnb. El mínimo por defecto no cambia las fechas especiales.",
  nights: (n: number) => `${n} noche${n === 1 ? "" : "s"}`,
  default: "Mínimo por defecto",
  unknown: "sin datos todavía",
  save: "Guardar",
  savedDefault: (n: number, kept: number) =>
    `Estadía mínima por defecto: ${n} noche${n === 1 ? "" : "s"}.` +
    (kept ? ` Se respetaron ${kept} fecha${kept === 1 ? "" : "s"} especial${kept === 1 ? "" : "es"}.` : ""),
  exceptions: "Fechas especiales",
  noExceptions: "No hay fechas con un mínimo distinto.",
  range: "Estadía mínima de estas noches",
  rangeHint: "Útil para conciertos o eventos: por ejemplo, permitir 1 noche solo esas fechas.",
  current: (txt: string) => `Ahora: ${txt}`,
  apply: "Aplicar a estas noches",
  savedRange: (n: number, days: number) =>
    `Listo: ${n} noche${n === 1 ? "" : "s"} mínimo en ${days} fecha${days === 1 ? "" : "s"}.`,
  unverified: "El channel manager no lo confirmó del todo; revisa en unos minutos.",
  manual: "Tu cuenta está sin channel manager: cámbialo también en cada plataforma.",
  invalid: (max: number) => `Escribe un número entre 1 y ${max}.`,
  bookingNote:
    "En Booking.com, los planes de tarifa creados dentro del extranet pueden tener su propio mínimo.",
};

type Shape = typeof es;

const en: Shape = {
  title: "Minimum stay",
  hint: "Minimum nights to book on Booking.com and Airbnb. The default doesn't change your special dates.",
  nights: (n: number) => `${n} night${n === 1 ? "" : "s"}`,
  default: "Default minimum",
  unknown: "no data yet",
  save: "Save",
  savedDefault: (n: number, kept: number) =>
    `Default minimum stay: ${n} night${n === 1 ? "" : "s"}.` +
    (kept ? ` ${kept} special date${kept === 1 ? " was" : "s were"} kept.` : ""),
  exceptions: "Special dates",
  noExceptions: "No dates with a different minimum.",
  range: "Minimum stay for these nights",
  rangeHint: "Useful for concerts or events: for example, allow 1 night only on those dates.",
  current: (txt: string) => `Now: ${txt}`,
  apply: "Apply to these nights",
  savedRange: (n: number, days: number) =>
    `Done: ${n}-night minimum on ${days} date${days === 1 ? "" : "s"}.`,
  unverified: "The channel manager didn't fully confirm it; check again in a few minutes.",
  manual: "Your account has no channel manager: change it on each platform too.",
  invalid: (max: number) => `Enter a number between 1 and ${max}.`,
  bookingNote: "On Booking.com, rate plans created in the extranet can have their own minimum.",
};

const pt: Shape = {
  title: "Estadia mínima",
  hint: "As noites mínimas para reservar no Booking.com e no Airbnb. O mínimo padrão não muda as datas especiais.",
  nights: (n: number) => `${n} noite${n === 1 ? "" : "s"}`,
  default: "Mínimo padrão",
  unknown: "sem dados ainda",
  save: "Salvar",
  savedDefault: (n: number, kept: number) =>
    `Estadia mínima padrão: ${n} noite${n === 1 ? "" : "s"}.` +
    (kept ? ` ${kept} data${kept === 1 ? " especial foi mantida" : "s especiais foram mantidas"}.` : ""),
  exceptions: "Datas especiais",
  noExceptions: "Não há datas com um mínimo diferente.",
  range: "Estadia mínima destas noites",
  rangeHint: "Útil para shows ou eventos: por exemplo, permitir 1 noite só nessas datas.",
  current: (txt: string) => `Agora: ${txt}`,
  apply: "Aplicar a estas noites",
  savedRange: (n: number, days: number) =>
    `Pronto: mínimo de ${n} noite${n === 1 ? "" : "s"} em ${days} data${days === 1 ? "" : "s"}.`,
  unverified: "O channel manager não confirmou totalmente; confira em alguns minutos.",
  manual: "Sua conta está sem channel manager: altere também em cada plataforma.",
  invalid: (max: number) => `Digite um número entre 1 e ${max}.`,
  bookingNote: "No Booking.com, planos de tarifa criados no extranet podem ter um mínimo próprio.",
};

const catalog = { es, en, pt };
export default catalog;
