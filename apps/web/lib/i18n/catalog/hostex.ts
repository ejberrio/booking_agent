// Textos de "Comprobar Hostex" (feature 063). El español es la referencia: en/pt deben tener
// EXACTAMENTE las mismas claves (TypeScript falla si falta o sobra alguna).
const nights = (n: number) => `${n} noche${n === 1 ? "" : "s"}`;

const es = {
  title: "Comprobar Hostex",
  badge: "Solo lectura",
  hint: "Mira qué recibiría StayLever desde tu cuenta de Hostex. No cambia nada: tu conexión actual sigue igual y no se escribe en Hostex.",
  sandbox: "Ambiente de pruebas: los datos de Hostex son un ejemplo. No pegues aquí tu clave real.",
  tokenLabel: "Clave de la API de Hostex",
  tokenHint: "En Hostex: Settings → API & webhooks → crea una clave. Déjala sin permiso de escritura (Write). Hostex la muestra una sola vez.",
  open: "Abrir Hostex",
  check: "Comprobar",
  recheck: "Comprobar con la clave guardada",
  checking: "Leyendo Hostex…",
  otherToken: "Usar otra clave",
  channelsTitle: "Canales conectados en Hostex",
  noChannels: "Hostex todavía no tiene ningún canal conectado.",
  channelStatus: {
    active: "conectado", connecting: "conectando", disconnected: "desconectado",
    exception: "con error", unknown: "sin confirmar",
  } as Record<string, string>,
  unreadTitle: "No se pudo leer todo",
  parts: {
    channels: "Canales", room_types: "Tipos de habitación", prices: "Precios",
    availability: "Disponibilidad", bookings: "Reservas",
  } as Record<string, string>,
  noProperties: "Hostex todavía no tiene propiedades. Créalas o impórtalas allí y vuelve a comprobar.",
  pricesTitle: (n: number) => `Precios de las próximas ${nights(n)}`,
  priced: (n: number, total: number) => `${n} de ${nights(total)} con precio`,
  noCurrency: "sin moneda",
  reference: "referencia",
  free: (n: number, total: number) => `Libres: ${n} de ${nights(total)}`,
  upcoming: (n: number) => `Reservas próximas: ${n}`,
  next: (d: string) => `la primera llega el ${d}`,
  past: (n: number) => `Pasadas: ${n}`,
  cancelled: (n: number) => `Canceladas: ${n}`,
  withAmount: (n: number, total: number) => `Con valor informado: ${n} de ${total}`,
  flags: {
    no_listings: "No tiene ningún anuncio enlazado, así que Hostex no informa precios.",
    room_type: "Se vende como parte de un tipo de habitación. StayLever aún no maneja ese caso.",
    mixed_currency: "Los anuncios usan monedas distintas. StayLever lee los precios del marcado como referencia.",
    no_currency: "Hostex no informa la moneda de algún anuncio.",
    no_prices: "Hay noches sin precio en algún anuncio.",
  } as Record<string, string>,
};

type Shape = typeof es;

const nightsEn = (n: number) => `${n} night${n === 1 ? "" : "s"}`;
const en: Shape = {
  title: "Check Hostex",
  badge: "Read only",
  hint: "See what StayLever would receive from your Hostex account. Nothing changes: your current connection stays as is and nothing is written to Hostex.",
  sandbox: "Test environment: the Hostex data is an example. Don't paste your real key here.",
  tokenLabel: "Hostex API key",
  tokenHint: "In Hostex: Settings → API & webhooks → create a token. Leave it without Write permission. Hostex shows it only once.",
  open: "Open Hostex",
  check: "Check",
  recheck: "Check with the saved key",
  checking: "Reading Hostex…",
  otherToken: "Use another key",
  channelsTitle: "Channels connected in Hostex",
  noChannels: "Hostex has no connected channels yet.",
  channelStatus: {
    active: "connected", connecting: "connecting", disconnected: "disconnected",
    exception: "with an error", unknown: "not confirmed",
  },
  unreadTitle: "Some data could not be read",
  parts: {
    channels: "Channels", room_types: "Room types", prices: "Prices",
    availability: "Availability", bookings: "Bookings",
  },
  noProperties: "Hostex has no properties yet. Create or import them there and check again.",
  pricesTitle: (n) => `Prices for the next ${nightsEn(n)}`,
  priced: (n, total) => `${n} of ${nightsEn(total)} priced`,
  noCurrency: "no currency",
  reference: "reference",
  free: (n, total) => `Free: ${n} of ${nightsEn(total)}`,
  upcoming: (n) => `Upcoming bookings: ${n}`,
  next: (d) => `the first arrives on ${d}`,
  past: (n) => `Past: ${n}`,
  cancelled: (n) => `Cancelled: ${n}`,
  withAmount: (n, total) => `With an amount: ${n} of ${total}`,
  flags: {
    no_listings: "It has no linked listing, so Hostex reports no prices.",
    room_type: "It is sold as part of a room type. StayLever doesn't handle that yet.",
    mixed_currency: "The listings use different currencies. StayLever reads prices from the one marked as reference.",
    no_currency: "Hostex doesn't report the currency of a listing.",
    no_prices: "Some nights have no price in a listing.",
  },
};

const nightsPt = (n: number) => `${n} noite${n === 1 ? "" : "s"}`;
const pt: Shape = {
  title: "Verificar o Hostex",
  badge: "Somente leitura",
  hint: "Veja o que o StayLever receberia da sua conta do Hostex. Nada muda: sua conexão atual continua igual e nada é gravado no Hostex.",
  sandbox: "Ambiente de testes: os dados do Hostex são um exemplo. Não cole aqui sua chave real.",
  tokenLabel: "Chave da API do Hostex",
  tokenHint: "No Hostex: Settings → API & webhooks → crie uma chave. Deixe-a sem permissão de escrita (Write). O Hostex a mostra uma única vez.",
  open: "Abrir o Hostex",
  check: "Verificar",
  recheck: "Verificar com a chave salva",
  checking: "Lendo o Hostex…",
  otherToken: "Usar outra chave",
  channelsTitle: "Canais conectados no Hostex",
  noChannels: "O Hostex ainda não tem nenhum canal conectado.",
  channelStatus: {
    active: "conectado", connecting: "conectando", disconnected: "desconectado",
    exception: "com erro", unknown: "sem confirmação",
  },
  unreadTitle: "Não foi possível ler tudo",
  parts: {
    channels: "Canais", room_types: "Tipos de quarto", prices: "Preços",
    availability: "Disponibilidade", bookings: "Reservas",
  },
  noProperties: "O Hostex ainda não tem propriedades. Crie ou importe lá e verifique de novo.",
  pricesTitle: (n) => `Preços das próximas ${nightsPt(n)}`,
  priced: (n, total) => `${n} de ${nightsPt(total)} com preço`,
  noCurrency: "sem moeda",
  reference: "referência",
  free: (n, total) => `Livres: ${n} de ${nightsPt(total)}`,
  upcoming: (n) => `Próximas reservas: ${n}`,
  next: (d) => `a primeira chega em ${d}`,
  past: (n) => `Passadas: ${n}`,
  cancelled: (n) => `Canceladas: ${n}`,
  withAmount: (n, total) => `Com valor informado: ${n} de ${total}`,
  flags: {
    no_listings: "Não tem nenhum anúncio vinculado, então o Hostex não informa preços.",
    room_type: "É vendida como parte de um tipo de quarto. O StayLever ainda não trata esse caso.",
    mixed_currency: "Os anúncios usam moedas diferentes. O StayLever lê os preços do marcado como referência.",
    no_currency: "O Hostex não informa a moeda de algum anúncio.",
    no_prices: "Há noites sem preço em algum anúncio.",
  },
};

const catalog = { es, en, pt };
export default catalog;
