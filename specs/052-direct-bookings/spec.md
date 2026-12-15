# Feature 052 — Reservas directas y servicios por mes (rentabilidad real)

**Pedido del host (15-dic-2026):** las reservas hechas fuera de las plataformas hoy solo se
bloquean. Quiere registrarlas con lo que le pagaron (un valor por toda la estancia, p. ej.
700.000 por 3 noches) descontando el aseo, y llevar los servicios (agua-energía-gas en una
factura e internet aparte) mes a mes para calcular la rentabilidad real.

## Reservas directas
- Calendario → seleccionar noches → "Registrar reserva directa": llegada, salida, total pagado,
  aseo (vacío = el de Rentabilidad) y nombre opcional.
- Cierra primero las noches futuras en los canales (bloqueo auditado) y luego crea la reserva
  (`source=host`, `channel=direct`, `external_ref=host-…`, comisión 0). Sirve sobre noches ya
  bloqueadas. Rechaza choques con otra reserva confirmada. Fechas pasadas: sin tocar el canal.
- Editar valor/aseo/nombre; cancelar con opción de reabrir sus noches.
- La sync de Beds24 y el iCal no las tocan. El KPI de "bloqueadas" ya no cuenta noches que
  tienen reserva.

## Rentabilidad
- Aseo por estancia: el de la reserva si lo tiene; si no, el por defecto.
- Servicios por mes (`unit_utility_bill`: utilities / internet). Mes sin factura = la última
  conocida (o la primera, si aún no hay anteriores), marcado como estimado.
- "Costos fijos" pasa a "Otros costos fijos" (sin servicios ni internet). Punto de equilibrio
  usa otros fijos + promedio de servicios y el aseo real promedio.

## Privacidad y cuentas
Tabla nueva `AccountOwned` (exportación y borrado de cuenta la incluyen). El nombre que escribe
el anfitrión se borra al año como los demás. Sin herramienta de chat para crear reservas
directas en esta entrega.
