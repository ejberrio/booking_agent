# 063 · Conexión con Hostex

Objetivo: que StayLever pueda usar Hostex como Channel Manager en lugar de Beds24 (ADR 0009).
Va por entregas porque lo más delicado no se puede saber leyendo la documentación.

## Entrega 1: leer y comprobar (esta)
- `HostexAdapter` (`app/channels/hostex.py`): propiedades, precios, disponibilidad, estadía mínima y
  reservas. Rechaza toda operación que no sea de lectura.
- En **Conexión**, debajo del asistente, «Comprobar Hostex»: se pega la clave y se ve qué recibiría
  StayLever (canales, precios de 30 noches por anuncio, noches libres y cuántas reservas).
  - Solo la ve el administrador de plataforma. La clave se guarda cifrada, y solo si Hostex la acepta.
  - No cambia el Channel Manager de la cuenta, no importa nada y no muestra datos de huéspedes.
  - Si una consulta falla, se muestra el resto y se dice cuál falló, con el código y la referencia de
    Hostex. Clave rechazada, plan vencido o límite de consultas sí detienen la comprobación.
- En el ambiente de pruebas las respuestas son inventadas y la clave no se guarda.
- Sin cambios de base de datos.

Ninguna cuenta puede pasar a Hostex todavía: sin escrituras, StayLever no podría aplicar precios.

### Decisiones de lectura
- Precio y moneda salen del mismo anuncio, el de referencia: Booking.com, luego Airbnb, luego otro.
- `booking_site` es la web propia del anfitrión, no Booking.com: cuenta como reserva directa.
- Una reserva se identifica por `stay_code`; `reservation_code` se repite si hay varias estancias.
- El valor es el de la estancia (`rates.rate` y `rates.commission`), no el total del pedido.
- Solo entran las aceptadas y las canceladas. Las solicitudes por aceptar o pagar, no.

## Por medir con una cuenta real (no está en la documentación)
1. Cuánto tarda un cambio de precio en verse al releer, y si la relectura refleja el canal o solo
   lo que Hostex tiene guardado.
2. Si el precio del calendario viene en la moneda que informa el anuncio.
3. Si 730 noches caben en una consulta.
4. Si `available: false` cubre reservas y bloqueos.
5. COP en Booking.com y promociones de Booking.com por la API (preguntado a Hostex el 30-dic-2026).

Cómo medirlo sin tocar el anuncio real está por resolver: una cuenta sin canales conectados puede no
tener anuncios con precio, y conectar Airbnb o Booking.com allí ya es empezar el cambio. Primero se
prueba si una propiedad creada a mano con un anuncio de venta directa sirve para leer y escribir.

## Entrega 2: escribir y activar. Requisitos
Moneda, proveedor por cuenta, avisos y textos: hechos en `064-canal-por-cuenta`. Envío de precios, ida
y vuelta y confirmación: en `065-precios-hostex`. Estadía mínima y fechas: en `066-fechas-estadia-hostex`.
Todo sin medir con una cuenta real. Falta lo demás.

- **Moneda:** negarse a escribir en un anuncio cuya moneda no sea la de la propiedad. El mismo
  número en COP y en USD es un error de miles de veces.
- **Ida y vuelta:** lo que devuelve `get_rates` debe ser igual a lo que se escribió, o cada noche
  abre una discrepancia. Una sola fuente de diferencias por canal: las proporciones de Hostex o el
  ajuste de StayLever, nunca ambas. Saltar los anuncios `readonly`.
- **Confirmación:** las escrituras son asíncronas. La espera se diseña con lo medido en el punto 1.
- **Proveedor por cuenta:** `Provider.hostex` (migración del enum), elección en `factory`, y buscar
  propiedades y unidades por proveedor: los ids de Beds24 y Hostex son números y pueden coincidir.
  La sincronización no debe borrar la moneda si Hostex no la informa.
- **Avisos y textos** de «Beds24» según el proveedor. Un plan vencido (420) no es una clave
  rechazada: necesita su propio aviso.

## Entrega 3: cambiar el apartamento. Requisitos
- Conservar la unidad y su historial. Las reservas que ya vinieron de Beds24 llegarán con otro
  identificador: hay que reconocerlas para no duplicar ingresos. Listo en `067-reservas-hostex`.
- Primera importación sin avisos al celular.
- Mensajes de huéspedes y avisos en tiempo real funcionando antes del cambio.
- El anfitrión decide el día. Beds24 se cancela al final, con cada canal ya revisado.

## Verificación
Las pruebas usan respuestas armadas con la documentación. Comprueban que StayLever interpreta lo
documentado; no son evidencia de cómo se comporta Hostex.
