# Feature 049 — Panorama accionable (issue #198, primera entrega)

**Pedido del host (11-dic-2026):** que las cifras y avisos del Panorama lleven a donde se actúa
(p. ej. "Sugerencias pendientes" → Sugerencias).

## Alcance (entrega 1: Panorama)
- KPI clicables (toda la tarjeta es un enlace, con flecha y foco visible):
  - Ocupación, Noches reservadas, Noches bloqueadas → `/calendar?month=YYYY-MM` del mes actual.
  - Sugerencias pendientes → `/suggestions`. La cifra cuenta solo las vigentes (alguna noche
    no pasada), igual que el resto de la app; antes contaba también las vencidas.
  - Días con promoción → `/offers`.
- Tarjeta del mes con enlace "Abrir" al calendario de ese mes.
- Canales: cada fila y el encabezado llevan a Conexión (`/onboarding`).
- Nueva tarjeta **Próximas llegadas** (7 días): huésped o referencia, día de llegada, canal y
  estado del registro; cada fila abre `/registration?booking=<id>`.
- Aviso de **mensajes sin leer** (solo con canal conectado) → `/messages`.
- Sugerencias recientes: solo vigentes, cada una lleva a `/suggestions`.

## Fuera de alcance (siguientes entregas de #198)
Otras pantallas (avisos con botón directo, Rentabilidad, Calendario → reserva, push con destino).

## Privacidad
El nombre del huésped se muestra solo dentro de la app de la cuenta (como en Registro). No se
envía a logs ni a la IA.
