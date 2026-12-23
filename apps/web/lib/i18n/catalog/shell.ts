// Menú, login y elementos globales (feature 021). El español es la referencia.
const es = {
  nav: {
    dashboard: "Dashboard",
    calendar: "Calendario",
    chat: "Chat",
    messages: "Mensajes",
    registration: "Registro",
    suggestions: "Sugerencias",
    offers: "Ofertas",
    profitability: "Rentabilidad",
    connection: "Conexión",
    settings: "Configuración",
  },
  menu: "Menú",
  closeMenu: "Cerrar menú",
  home: "Ir al inicio",
  logout: "Cerrar sesión",
  toggleTheme: "Cambiar tema",
  lightMode: "Modo claro",
  darkMode: "Modo oscuro",
  login: {
    subtitle: "Ingresa la contraseña del host para continuar.",
    password: "Contraseña",
    submit: "Entrar",
    submitting: "Entrando…",
    failed: "No se pudo iniciar sesión",
    wrongPassword: "Contraseña incorrecta",
  },
};

type Shape = typeof es;

const en: Shape = {
  nav: {
    dashboard: "Dashboard",
    calendar: "Calendar",
    chat: "Chat",
    messages: "Messages",
    registration: "Registration",
    suggestions: "Suggestions",
    offers: "Offers",
    profitability: "Profitability",
    connection: "Connection",
    settings: "Settings",
  },
  menu: "Menu",
  closeMenu: "Close menu",
  home: "Go to home",
  logout: "Sign out",
  toggleTheme: "Toggle theme",
  lightMode: "Light mode",
  darkMode: "Dark mode",
  login: {
    subtitle: "Enter the host password to continue.",
    password: "Password",
    submit: "Sign in",
    submitting: "Signing in…",
    failed: "Couldn't sign in",
    wrongPassword: "Wrong password",
  },
};

const pt: Shape = {
  nav: {
    dashboard: "Painel",
    calendar: "Calendário",
    chat: "Chat",
    messages: "Mensagens",
    registration: "Registro",
    suggestions: "Sugestões",
    offers: "Ofertas",
    profitability: "Rentabilidade",
    connection: "Conexão",
    settings: "Configurações",
  },
  menu: "Menu",
  closeMenu: "Fechar menu",
  home: "Ir para o início",
  logout: "Sair",
  toggleTheme: "Alternar tema",
  lightMode: "Modo claro",
  darkMode: "Modo escuro",
  login: {
    subtitle: "Digite a senha do anfitrião para continuar.",
    password: "Senha",
    submit: "Entrar",
    submitting: "Entrando…",
    failed: "Não foi possível entrar",
    wrongPassword: "Senha incorreta",
  },
};

const catalog = { es, en, pt };
export default catalog;
