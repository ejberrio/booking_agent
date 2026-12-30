# 062 · Panel: Ofertas, Rentabilidad, Conexión y Configuración

Cuarta y última entrega del rediseño del panel. Solo interfaz: sin cambios de API.

## Ofertas
- Primero las promociones activas; las retiradas y finalizadas quedan plegadas.
- Cambiar un dato del formulario descarta la propuesta anterior: no se publica algo distinto a lo revisado.
- Retirar una promoción y eliminar un deal piden confirmación.

## Rentabilidad
- Cifras, gráfica y tabla. En pantallas angostas la tabla pasa a filas que se abren por mes.
- La línea del arriendo queda a la misma escala que las barras.

## Conexión
- Los pasos solo se ven mientras se conecta. Con la cuenta conectada se puede cancelar un cambio.

## Configuración
- Ocho secciones con índice. Los secretos se abren uno a uno. Mismas funciones que antes.
- `/settings#precio-minimo` abre directo el precio mínimo.

## Fuera de alcance
Administración y el reporte conservan su diseño.

## Verificación
Respuestas inventadas. Claro y oscuro; de 360 a 1440 px; es/en/pt. Se comprobó lo que se envía a la
API en cada acción, y que cancelar no envía nada.
