// Páginas de eventos de cada anfitrión (feature 055). El español es la referencia: en/pt con las MISMAS claves.
const es = {
  title: "Páginas de eventos",
  hint:
    "Agrega la cartelera de un recinto o la agenda de tu ciudad (por ejemplo, https://www.daviarena.com/). La plataforma la lee una vez por semana y sus eventos se tienen en cuenta en las sugerencias de precio.",
  urlPlaceholder: "https://www.daviarena.com/",
  labelPlaceholder: "DAVIarena",
  urlLabel: "Dirección de la página",
  nameLabel: "Nombre (opcional)",
  add: "Agregar y leer",
  adding: "Leyendo la página…",
  readNow: "Leer ahora",
  remove: "Borrar",
  confirmRemove: "¿Borrar esta página? Los eventos que ya encontró se conservan.",
  empty: "Todavía no has agregado páginas.",
  added: "Página agregada.",
  read: "Página leída.",
  removed: "Página borrada.",
  count: (n: number, max: number) => `${n} de ${max}`,
  status: {
    ok: (n: number) => `${n} ${n === 1 ? "evento próximo encontrado" : "eventos próximos encontrados"}`,
    empty: "No se encontraron eventos con fecha (puede que la página los cargue de otra forma).",
    blocked: "La página no permite que la lean programas: no se insiste.",
    error: "No se pudo leer esta vez. Se intentará de nuevo mañana; si sigue igual, revisa la dirección.",
    pending: "Pendiente de leer.",
  },
  lastRead: (d: string) => `Leída el ${d}`,
  note:
    "Solo páginas públicas cuyos términos permitan leerlas. Se respeta su robots.txt y se guardan solo nombre, fecha y lugar de cada evento.",
};

type Shape = typeof es;

const en: Shape = {
  title: "Event pages",
  hint:
    "Add a venue's lineup or your city's events calendar (for example, https://www.daviarena.com/). The platform reads it once a week and its events are considered in price suggestions.",
  urlPlaceholder: "https://www.daviarena.com/",
  labelPlaceholder: "DAVIarena",
  urlLabel: "Page address",
  nameLabel: "Name (optional)",
  add: "Add and read",
  adding: "Reading the page…",
  readNow: "Read now",
  remove: "Delete",
  confirmRemove: "Delete this page? Events it already found are kept.",
  empty: "You haven't added any pages yet.",
  added: "Page added.",
  read: "Page read.",
  removed: "Page deleted.",
  count: (n: number, max: number) => `${n} of ${max}`,
  status: {
    ok: (n: number) => `${n} upcoming ${n === 1 ? "event" : "events"} found`,
    empty: "No dated events found (the page may load them another way).",
    blocked: "This page doesn't allow automated reading: we won't insist.",
    error: "Couldn't read it this time. It will retry tomorrow; if it keeps failing, check the address.",
    pending: "Not read yet.",
  },
  lastRead: (d: string) => `Read on ${d}`,
  note:
    "Only public pages whose terms allow reading them. Their robots.txt is respected and only each event's name, date and place are stored.",
};

const pt: Shape = {
  title: "Páginas de eventos",
  hint:
    "Adicione a programação de um local ou a agenda da sua cidade (por exemplo, https://www.daviarena.com/). A plataforma a lê uma vez por semana e os eventos são considerados nas sugestões de preço.",
  urlPlaceholder: "https://www.daviarena.com/",
  labelPlaceholder: "DAVIarena",
  urlLabel: "Endereço da página",
  nameLabel: "Nome (opcional)",
  add: "Adicionar e ler",
  adding: "Lendo a página…",
  readNow: "Ler agora",
  remove: "Apagar",
  confirmRemove: "Apagar esta página? Os eventos já encontrados são mantidos.",
  empty: "Você ainda não adicionou páginas.",
  added: "Página adicionada.",
  read: "Página lida.",
  removed: "Página apagada.",
  count: (n: number, max: number) => `${n} de ${max}`,
  status: {
    ok: (n: number) => `${n} ${n === 1 ? "evento próximo encontrado" : "eventos próximos encontrados"}`,
    empty: "Nenhum evento com data encontrado (a página pode carregá-los de outra forma).",
    blocked: "A página não permite leitura automática: não insistimos.",
    error: "Não foi possível ler desta vez. Tentaremos de novo amanhã; se continuar, verifique o endereço.",
    pending: "Ainda não lida.",
  },
  lastRead: (d: string) => `Lida em ${d}`,
  note:
    "Apenas páginas públicas cujos termos permitam a leitura. O robots.txt é respeitado e só se guardam nome, data e local de cada evento.",
};

const catalog = { es, en, pt };
export default catalog;
