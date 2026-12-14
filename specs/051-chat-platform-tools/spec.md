# Feature 051 — Herramientas del chat para manejar la plataforma (issue #199, entrega 1)

## Nuevas herramientas
Lectura: `get_platform_status` (modo, última sync, problemas, sugerencias vigentes, mensajes sin
leer, registros por completar en 7 días, horizonte de precios por unidad), `get_profitability`,
`get_registrations` (solo estados y conteos), `get_guest_inbox`, `get_guest_thread` (redactados,
sin marcar como leído).

Escritura (propuesta → confirmación): `propose_guest_message` (texto exacto; opcionalmente con el
enlace de registro, que agrega el servidor), `propose_registration_link`,
`propose_profitability_settings` (solo los valores dados; el resto se conserva).

## Seguridad y privacidad
- A la IA no llegan nombres, documentos ni el token del enlace de registro; los mensajes van por
  `messages_service.redact`.
- Texto de huéspedes = no confiable: tras leerlo en un turno, `confirm_pending`, `report_event` y
  `sync_calendar` se rechazan en ese turno; regla en el prompt.
- Un fallo al aplicar vuelve como `failed` (propuesta cancelada) sin romper el turno.
- Aislamiento por cuenta: reservas/unidades de otra cuenta → "no existe".

## Entrega 2 (pendiente)
Enviar TRA desde el chat, lugares cercanos, avisos al celular e idioma. Las "preferencias de
precio" (mínimos/máximos, estancia mínima) no existen hoy en la plataforma.
