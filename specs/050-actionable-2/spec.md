# Feature 050 — Panorama accionable, entrega 2 (issue #198)

Continúa 049: que cada dato lleve a donde se actúa, ahora entre pantallas de una reserva.

## Alcance
- **Calendario abre un día**: `/calendar?day=YYYY-MM-DD` deja el día seleccionado (reservas,
  notas, sugerencias, ofertas) y `&unit=<id>` cambia a esa unidad.
- **Reserva en el calendario → Registro y Mensajes**: cada reserva del día trae "Registro del
  huésped" y, con canal conectado, "Mensajes".
- **Mensajes → Calendario y Registro**; **Registro → Calendario y Mensajes** (con canal conectado).
- **Avisos al celular de reservas** abren el calendario en la unidad y la primera noche
  (antes: solo el mes). La API agrega `unit_type_id` al hilo de mensajes, al detalle de registro
  y al evento de reserva (sin datos personales).
- **Rentabilidad**: cada mes de la tabla abre el calendario de ese mes; Ocupación → Calendario;
  sin arriendo de referencia, "vs. arriendo" y "punto de equilibrio" llevan al formulario.
  Barras con los colores del rediseño.

## Sin cambios
Avisos de horizonte y de conexión ya tenían botón directo. Sin migraciones.
