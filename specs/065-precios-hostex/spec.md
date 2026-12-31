# 065 · Enviar precios a Hostex (sin activar)

Primera escritura del adaptador de Hostex: los precios. Construida con la documentación pública y
probada con datos de ejemplo. **Ninguna cuenta la usa**: el adaptador nace en solo lectura
(`price_writes=False`) y así lo crean la fábrica y la comprobación. Solo la prueba del ambiente de
pruebas lo construye con permiso; `test_solo_la_prueba_con_datos_de_ejemplo_puede_escribir` y
`test_ningun_codigo_activa_hostex_todavia` lo vigilan.

## Reglas
1. **Un envío por anuncio** (`POST /listings/prices`), con las noches seguidas del mismo precio en un
   solo tramo. El cupo es de 120 por minuto y lo comparte con la lectura del calendario.
2. **La diferencia por canal es la de Hostex.** `GET /pricing_ratios` da la proporción de cada anuncio
   (110 = +10 %). La API no la aplica: StayLever calcula `redondear(base × proporción / 100)`. El
   ajuste por canal de StayLever no existe en Hostex, para que haya una sola fuente.
3. **Ida y vuelta exacta.** Se lee un anuncio de referencia y se deshace su proporción. Con 100 % o
   más siempre se recupera el precio original; con menos, no. Por eso se prefiere como referencia un
   anuncio al 100 %, y si todos están por debajo de 100 % no se envía nada.
4. **Ante la duda, nada sale:** monedas distintas o sin informar, precio con decimales, fechas a más
   de 3 años o ningún anuncio modificable. Los anuncios `readonly`, sin proporción informada o de un
   canal que la API no admite no se tocan.
5. **Orden:** primero el de referencia. Si falla, no se envía a los demás. Si falla otro, el resultado
   dice qué canales recibieron el precio y cuáles no.
6. **Confirmar es releer.** Un 200 de Hostex solo significa «en cola». Se relee cada anuncio tras 1, 2,
   4 y 8 segundos. «Confirmado» = Hostex muestra el precio; **no** prueba que Airbnb o Booking.com ya
   lo tengan. Si no aparece, queda como «escritura no verificada» y no se reenvía.
7. Una clave sin permiso de escritura tiene su propio aviso; no se marca la conexión como caída.

## Lo que sigue sin escribirse
Disponibilidad (`POST /availabilities` cambia todos los canales a la vez), estadía mínima,
promociones y ajuste por canal. Al extender precios, las noches que no estén abiertas se informan.

## Prueba en el ambiente de pruebas
**Conexión → Comprobar Hostex → Probar el envío de precios**, para el administrador. Usa un Hostex de
mentira con cuatro respuestas: todo bien, lo recibe pero no lo muestra, Airbnb lo rechaza y Airbnb en
dólares. `POST /connection/hostex/demo-price` responde 404 fuera de ese ambiente.

## Pendiente
- **La sincronización lee un solo anuncio.** Si otro canal rechazó el precio, no lo notará: solo queda
  la incidencia del envío. Antes de activar hay que comparar todos los anuncios o reintentar ese canal.
- **No perder la diferencia de Airbnb.** Hoy está en `channel.price_offset_pct` y Beds24 la aplica. En
  Hostex ese ajuste no se usa y la proporción empieza en 100: el primer envío dejaría Airbnb al precio
  base. La activación debe comparar ambas y negarse si no coinciden.
- **Una falla de `pricing_ratios` detiene la sincronización completa**, reservas incluidas. Decidir si
  debe saltarse solo los precios.
- **`trip.com`:** la documentación avisa que en `ctrip` se lee un precio distinto del que se escribe.
  Confirmar que no pasa en `trip.com`; si pasa, nunca quedaría confirmado.
- **Medir con una cuenta real** (063, «Por medir», puntos 1 y 2): cuánto tarda en verse un precio. La
  espera de 15 segundos es una suposición. Si resulta más larga, la confirmación tendrá que hacerse
  después, no durante la petición: hoy una extensión de precios sin confirmar se deshace en StayLever
  aunque Hostex la aplique más tarde.
- Si `pricing_ratios` cambia cuando el anfitrión ajusta la proporción en Hostex sin reenviar precios:
  hasta el siguiente envío, la lectura daría otro precio base y se marcaría como diferencia.
- Estadía mínima, abrir y cerrar fechas, y otra forma de publicar Ofertas.
- Reservas ya importadas, mensajes, avisos en tiempo real y la activación (064).

## Verificación
Las pruebas usan respuestas armadas con la documentación. Comprueban las reglas de StayLever; no son
evidencia de cómo se comporta Hostex.
