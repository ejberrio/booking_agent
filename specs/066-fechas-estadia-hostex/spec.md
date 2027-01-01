# 066 · Estadía mínima y fechas en Hostex (sin activar)

Sigue a `065-precios-hostex`: el adaptador de Hostex aprende a enviar la estadía mínima y a abrir o
cerrar fechas. Construido con la documentación pública y probado con datos de ejemplo. **Ninguna cuenta
lo usa.**

## Permisos
Cada cosa que se escribe tiene su permiso (`writes`: `prices`, `min_stay`, `dates`) y nace apagada.
Tener el de precios no alcanza para tocar fechas. Solo la prueba con datos de ejemplo los usa;
`test_solo_la_prueba_con_datos_de_ejemplo_puede_escribir` lo vigila.

## Fechas (`POST /availabilities`)
1. **Es de la propiedad, no del anuncio:** un envío cambia todos los canales.
2. **Abrir puede causar una doble reserva.** Al leer la disponibilidad no se distingue un bloqueo de una
   reserva. Antes de abrir se consultan las reservas de Hostex y se dejan cerradas las noches de
   cualquier estancia que no esté cancelada, rechazada o vencida: también las solicitudes por aceptar
   o por pagar, que StayLever no importa. Si no se pueden consultar, no se abre ninguna.
   Se suma a la regla que ya existía: el calendario no ofrece abrir noches reservadas en StayLever.
3. **Cerrar va antes que abrir** y se envía aunque la noche ya se lea cerrada: una apertura anterior
   podría seguir en cola. Si el cierre falla, no se abre nada.
4. **Al extender precios**, las noches se abren solo con el precio confirmado.
5. **Confirmar es releer** la disponibilidad (misma espera que los precios). Un cierre sin confirmar se
   informa como un riesgo: esas noches podrían seguir a la venta.

## Estadía mínima (`POST /listings/restrictions`)
1. Un envío por anuncio, solo en los canales que la documentación admite (Airbnb, Booking.com, Agoda,
   Expedia, Trip.com y la web propia). Vrbo y los planes que copia el canal no se tocan, y se dice.
2. StayLever escribe `min_stay_on_arrival`. **No toca `min_stay_through`**, que es otra regla y pudo
   ponerla el anfitrión. Si esa regla exige más noches, el cambio queda como «no alcanza» y se dice en
   qué canal; no se da por confirmado.
3. La lectura usa un anuncio que admita estadía mínima, aunque el precio se lea de otro.
4. Si falla el primer anuncio no se envía a los demás; si falla otro, se dice cuál.

## Prueba en el ambiente de pruebas
**Conexión → Comprobar Hostex → Probar los envíos a Hostex**, para el administrador: precio, estadía
mínima, cerrar y abrir fechas, con respuestas buenas y malas. `POST /connection/hostex/demo-write`
responde 404 fuera de ese ambiente.

## Pendiente antes de activar
Además de lo anotado en la 065:
- **Muchos tramos.** El servicio de estadía mínima y el del calendario llaman al adaptador una vez por
  tramo, y cada llamada relee hasta 15 segundos. Con muchas excepciones se puede agotar el cupo (120
  por minuto) o el tiempo de la petición. `write_dates` y `write_min_stay` ya aceptan todas las noches
  juntas: falta que los servicios las usen así.
- **La estadía mínima se lee de un anuncio y se escribe en todos.** Si un canal tiene una excepción
  propia, cambiar el mínimo por defecto la borraría, y si los canales quedan distintos la
  sincronización no lo nota (igual que con los precios, 065).
- **Pasar los bloqueos el día del cambio:** enviar de una vez los de StayLever y las noches con reserva
  que Hostex no conozca.
- **Una reserva que llegue mientras se abre.** Entre la consulta y el envío pasan segundos. Confirmar
  con Hostex qué gana si las dos cosas coinciden.
- **Una apertura que no se hizo** queda abierta en StayLever hasta la siguiente sincronización; hay una
  incidencia, pero convendría dejarla como estaba.
- **Medir con una cuenta real:** si los campos que no se envían en `restrictions` se conservan; si los
  planes `readonly` admiten estadía mínima; qué día es «hoy» para Hostex; si las reservas sin propiedad
  asignada (`property_id` 0) pueden ocupar noches; y cuántas fechas caben en un envío.

## Verificación
Las pruebas usan respuestas armadas con la documentación. Comprueban las reglas de StayLever; no son
evidencia de cómo se comporta Hostex.
