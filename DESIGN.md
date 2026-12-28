# Diseño: "La cuerda" (páginas públicas)

Vigente en /welcome, acceso y registro, páginas legales y /unsubscribe. El panel usa la misma
identidad en versión de trabajo: ver "Panel del anfitrión" abajo.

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

# Panel del anfitrión (feature 059)

- **Idea**: la identidad de la portada sin la cuerda ni movimiento. Pantalla de trabajo diario: leer rápido.
- **Dónde vive**: tokens en `apps/web/app/globals.css` (`:root` y `.dark`); componentes en `components/ui`.
- **Color**: blanco, tinta `#10271f`, verde `#0b6b4f` (título de página, acción principal, selección).
  Amarillo `--highlight` `#ffd21f`, siempre con tinta oscura, SOLO para lo que pide atención: noches con
  evento de importancia alta, mensajes sin leer, conexión perdida. Como texto se usa el ámbar `--accent`.
- **Claro por defecto** aunque el dispositivo esté en oscuro; el oscuro se elige con el botón del menú.
- **Letra**: Onest en todo (títulos 700). `font-price` (Ranchers) solo en precios grandes. Nunito Sans
  queda de respaldo para nombres en cirílico o vietnamita.
- **Formas**: radio de 6 a 10 px, borde de 1 px, sin sombras (salvo diálogos y botón flotante). Las listas
  se separan con líneas, no con una caja por fila; una tarjeta no va dentro de otra.
- **Dashboard**: avisos → noches por revisar (`SuggestionTickets`) → cifras del mes en una franja
  (`KpiStrip`) → calendario con llegadas y canales al lado.
- **Menú**: columna fija en computador; en celular, barra superior con el botón "Menú".
- **Badge**: `default` va con borde y fondo blanco para distinguirse de `success` (verde claro).

## Calendario y Sugerencias (060)

- **Noches:** `bg-booked` (reservada), `bg-blocked` (rayado) y mezcla de `--primary` hasta 24 %
  para las libres, según el precio. Un fondo, un significado.
- **Amarillo:** número del día solo si la noche es vendible y tiene sugerencia pendiente;
  encabezado de bloque solo con evento de importancia alta. Las bajadas usan insignia neutra.
- **Panel del día:** una tarjeta con tramos (`PanelSection`) separados por líneas; no se anidan
  tarjetas.
- **Cambio de precio:** `PriceChange` en todos los "antes y después".
- El calendario se adapta al ancho de su contenedor (`@container`), porque también vive en el
  Dashboard.

## Mensajes, Chat y Registro (061)

- **Lista y detalle:** `SplitPanel`, `SplitRow` y `SplitHeader` (`components/ui/split-panel.tsx`), una
  tarjeta partida en dos según el ancho de su `@container`. Fila activa con `bg-primary-subtle`.
- **Datos por revisar:** se leen como ficha (`GuestSummary`), nunca como formulario deshabilitado.
- **Fechas de mensajes:** `clock`, `dayLabel` y `whenShort`; sin segundos.
- **Canal:** `channelName` (`lib/channel.ts`).
- **Campos en celular:** 16 px, para que iPhone no acerque la pantalla.

## Ofertas, Rentabilidad, Conexión y Configuración (062)

- **Configuración:** una sola página con `SettingsGroup` (título de sección) y `SettingsBlock` (tramo
  dentro de la superficie). Nada se desmonta: hay una clave que se muestra una vez y campos a medio llenar.
- **Confirmar algo que borra o retira:** `useConfirm` (`components/ui/confirm.tsx`), no `window.confirm`.
- **Montos editables:** `MoneyInput`; siempre con separador de miles, el valor son solo dígitos.
- **Campo con etiqueta visible:** `Field`; el texto de ejemplo nunca es la única etiqueta.
- **Fechas:** `rangeLabel` para rangos y `stamp` para fecha y hora; nunca la fecha ISO.
- **Gráfica de neto:** una serie, relleno claro para lo que está en curso, línea punteada para el arriendo;
  la tabla lleva los mismos datos.
