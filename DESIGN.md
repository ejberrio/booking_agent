# Diseño: "La cuerda" (páginas públicas)

Vigente en /welcome, acceso y registro, páginas legales y /unsubscribe. El panel del anfitrión
conserva por ahora el diseño #195 (tokens en `apps/web/app/globals.css`).

- **Idea**: la semana cuelga de una cuerda; cada noche es un cartel con su precio.
- **Dónde vive**: `apps/web/app/public.css`, todo bajo la clase `.pub` (la ponen `SiteShell` y `AuthShell`).
- **Color claro**: blanco `#ffffff`, tinta `#10271f`, verde `#0b6b4f` (títulos, botón principal, evento
  de importancia alta), amarillo `#ffd21f` (importancia media y botón sobre verde), gancho `#cf9a58`.
- **Claro por defecto**, sin mirar el dispositivo. Oscuro solo con el botón de arriba (`PublicThemeToggle`): fondo `#0d1d17`, verde claro `#8fe0bd`. Se guarda aparte del tema del panel.
- **Letra**: Onest en títulos (700, más sobrio, pedido del host) y textos; Ranchers solo en los precios de los carteles y los números de los pasos (mínimo 15 px). Archivos locales, licencia OFL.
- **Formas**: bordes de 1,5 px, radio de 4 a 6 px, sin sombras ni degradados.
- **Movimiento**: uno solo. Los carteles se mecen al aparecer y los de evento se pintan, crecen y suben
  su precio. Con `prefers-reduced-motion` se muestra directo el estado final.
- **Componentes**: `components/site/rope.tsx` (Rope, Cord, Price, ExampleWeek), `report-hero.tsx`,
  `components/auth/auth-shell.tsx` (AuthShell, Field con etiqueta visible).
