# 067 · Reconocer las reservas al cambiar a Hostex

Parte de la entrega 3 de `063-conexion-hostex`. Beds24 y Hostex numeran la misma reserva de forma
distinta: sin esto, la primera sincronización con Hostex las crearía otra vez, con ingresos dobles y
el registro del huésped en la fila vieja. **Ninguna cuenta ha cambiado todavía.**

## Qué cambia desde ya
A diferencia de la 065 y la 066, una parte corre con la conexión actual:
- La migración marca cada reserva con el Channel Manager que la trajo (`booking.provider`).
- Cada sincronización guarda el **número de la reserva en el canal** (`booking.channel_ref`):
  `apiReference` en Beds24, `channel_id` en Hostex. No cuenta como cambio ni avisa.

Por eso conviene tenerlo activo antes del cambio: después, Beds24 ya no podrá dar esos números.

## Cómo se reconoce (`booking_match`)
Solo se comparan reservas que llegaron por **otro** Channel Manager. Siempre dentro de la misma unidad
y el mismo canal:
1. **Por número.** Si un pedido tiene varias estancias, el número se repite y se separan por fechas;
   si queda una sola por lado, es la misma con las fechas cambiadas.
2. **Por fechas exactas y mismo estado**, cuando falta el número o los dos son de tipos distintos. Si
   los dos números son del mismo tipo y no coinciden, son dos reservas.
3. **Si hay más de una posibilidad, no se adivina.** La estancia pasada dudosa no se importa, para no
   duplicar ingresos. La vigente sí: es peor no ver una reserva que verla repetida.

La fila no se reemplaza. Conserva su id, y con él el registro del huésped, el aseo y el historial. No
sale aviso de «reserva nueva»; una cancelación o un cambio de fechas de verdad sí se avisa.

- **El valor de las estancias ya terminadas no se toca**, ni entonces ni después: la rentabilidad de los
  meses pasados no se mueve aunque Hostex calcule otra cifra.
- **Que una reserva no llegue no significa que esté cancelada.** Se conserva, y si sigue vigente queda
  una incidencia (`booking_unmatched`), sin el número ni el nombre. Se cierra sola al reconocerla, y si
  el anfitrión la cierra no se repite.
- Funciona igual de Hostex a Beds24, por si hay que volver.

## Prueba en el ambiente de pruebas
**Conexión → Comprobar Hostex → Probar el cambio de reservas**, para el administrador.
`POST /connection/hostex/demo-switch` corre la sincronización de verdad con un apartamento inventado,
dentro de una transacción que siempre se deshace. Responde 404 fuera de ese ambiente.

## Pendiente antes de activar
- **Confirmar con una cuenta real que los dos números coinciden** en Airbnb y en Booking.com. La
  documentación de Hostex solo dice «el número de la reserva en el canal». Si son del mismo tipo pero
  distintos, no se reconocería ninguna: la activación debe mostrar el resultado antes de aplicarlo.
- **Valores de las estancias en curso y futuras.** Pasan a los que informe Hostex. Si los calcula distinto
  que Beds24, esos meses se mueven: la vista previa debe compararlos. Lo mismo con una estancia pasada que
  no tenía valor: se completa con el de Hostex.
- **Identificadores guardados en otra parte.** Reconocer una reserva cambia su `external_ref`. Un aviso
  viejo del celular (`/messages?booking=…`) o una respuesta del chat sin confirmar apuntarían al anterior:
  se decide con los mensajes. El registro de avisos de Beds24 es solo histórico.
- **Mismo número, cancelada y vuelta a reservar.** Si coexisten, queda como dudosa: el número no se
  desempata por estado.
- **Enlazar el apartamento.** La activación debe pasar la propiedad y la unidad a Hostex antes de
  sincronizar; si no, se crearía un apartamento nuevo. Aquí se parte de que ya están enlazadas.
- **Mostrar las reservas sin reconocer.** Hoy la web solo cuenta las incidencias.
- **Reservas que Hostex no traiga** o traiga sin valor. Las noches de las que falten deben enviarse como
  cerradas el día del cambio.
- Primera importación sin avisos al celular, mensajes y avisos en tiempo real (063, entrega 3).
- Una reserva que se mueva a otra unidad durante el cambio aparecería como nueva.
