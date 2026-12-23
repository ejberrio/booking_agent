# 060 · Panel: Calendario y Sugerencias

Segunda de cuatro entregas del rediseño del panel (059 fue la base y el Dashboard). Solo interfaz:
sin cambios de API ni de reglas de precio.

## Calendario
- Cada noche tiene un estado con una sola señal de fondo: libre (blanco a verde suave según el
  precio), reservada (verde sólido), bloqueada (rayado gris).
- El amarillo queda solo para la noche libre con sugerencia pendiente. Promoción, deal nativo y
  nota pasan de puntos de colores a íconos.
- El detalle de lo elegido es un solo panel: resumen (fechas, estado, precio y precio base si hay
  promoción), sugerencia, reserva, precio y disponibilidad, reserva directa, estadía mínima,
  ofertas y notas.
- En celular, al tocar un día el panel se asoma; deslizar para bajar ya no selecciona noches.
- Los días se pueden elegir con el teclado. Los días del Dashboard abren su día en el Calendario.
- Se conservan `?day`, `?month`, `?unit` y `?extend=1`.

## Sugerencias
- Precio sugerido en grande, precio actual y cambio. Con precios distintos se muestra el rango y
  el porcentaje solo aparece si es igual en todas las noches.
- Encabezado amarillo solo con evento de importancia alta, la misma regla del Dashboard.

## Verificación
Datos inventados: evento, precios mixtos, bajada como promoción, sugerencia ya rechazada, noches
ocupadas. Claro y oscuro; 360, 390, 820, 1024 y 1440 px; es/en/pt; arrastre, teclado y toque.
