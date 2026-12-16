# Feature 053 — Estadía mínima desde el chat y la configuración

**Pedido del host (16-dic-2026):** Booking.com aceptó reservas de 1 noche y el chat respondía
"hazlo en el canal". Quiere cambiar la estadía mínima desde el chat y desde Ajustes, y poder
permitir 1 noche en fechas puntuales (conciertos, eventos).

## Diagnóstico (lectura de la cuenta real)
- Beds24: mínimo de la unidad = 2 y cada día del calendario en 2.
- Las reservas de 1 noche llegaron por planes creados en el extranet de Booking ("Weekly Rate",
  "Tarifa mensual") sin estancia mínima. Se corrigió en el extranet (mínimo 2) con el host
  conectado; "Non-refundable Rate" no guardó el cambio.
- El token de Beds24 no tiene permiso para cambiar la unidad (`POST /properties` → 401); sí
  escribe `minStay` por día en `inventory/rooms/calendar` (probado y revertido).

## Qué hace
- Puerto del CM: `get_min_stay` y `set_min_stay_range` (con relectura). Sync guarda
  `calendar_day.min_stay`.
- Mínimo por defecto: se aplica día a día a 2 años, respetando fechas con otro mínimo.
- Excepción por fechas: el rango seleccionado (lo pasado se omite).
- Chat: `get_min_stay` y `propose_min_stay` (con confirmación). El prompt explica que el aseo
  que se cobra al huésped se cambia en cada plataforma (el CM no lo envía).
- Web: tarjeta en Ajustes y formulario en el Calendario. Auditoría en `min_stay_change`.
