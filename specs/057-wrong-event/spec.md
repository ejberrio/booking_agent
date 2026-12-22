# 057 — Evento equivocado

## Por qué
La búsqueda diaria con IA puede traer un evento mal ubicado (p. ej. un concierto de Bogotá
guardado como si fuera en DAVIarena). Ese evento sube precios, aparece en el resumen y en el
Chat, y el anfitrión no tenía cómo quitarlo.

## Qué
- El anfitrión marca un evento como equivocado desde:
  - Sugerencias: "Evento equivocado" junto al evento que explica la sugerencia.
  - Configuración → "Eventos de tu zona": lista de los próximos 90 días con "Está mal".
  - El Chat (herramienta `flag_event`).
- La marca es SOLO de su cuenta (tabla `event_flag`). La tabla de eventos es compartida por
  ciudad y no se toca: un anfitrión no puede borrar eventos de otros.
- Se compara por fecha + nombre parecido (`similar_names`), no por id: oculta también los
  duplicados y sigue ocultando el evento si la búsqueda lo vuelve a crear.
- Al marcar o deshacer se recalculan las sugerencias de esas fechas. Los precios ya aplicados
  no cambian.
- Deja de contar en: sugerencias, resumen semanal, extensión de precios, lista de eventos y
  Chat. El informe público (/welcome) no cambia (no tiene cuenta).
- "Deshacer" en Configuración. Si el anfitrión luego reporta ese evento como real
  ("¿Falta un evento?"), la marca se quita.
- Tope: 300 marcas por cuenta.

## Fuera de alcance
- Borrar el evento para todos o aprender de varias marcas (requiere moderación).
