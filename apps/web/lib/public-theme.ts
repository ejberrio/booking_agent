/** Aplica el tema elegido en las páginas públicas antes de pintar, para que no parpadee. */
export const PUBLIC_THEME_SCRIPT =
  'try{if(localStorage.getItem("pub-theme")==="dark")document.documentElement.dataset.pubTheme="dark"}catch(e){}';
