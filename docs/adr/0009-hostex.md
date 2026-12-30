# ADR 0009 — Hostex como próximo Channel Manager

- **Fecha:** 30-dic-2026
- **Estado:** aceptado para construir; el cambio del apartamento depende de las pruebas
- **Relacionado:** 0008 (Channex), feature 063

## Contexto
- StayLever depende de Beds24. Su precio sube el 1-ene-2027 y su panel es una barrera para los
  anfitriones de 1 a 5 apartamentos.
- Channex sigue siendo la opción de marca blanca, pero su costo fijo y su certificación no se
  justifican sin 25–30 unidades pagando (ADR 0008).
- Hostex ofrece una API pública con clave propia del anfitrión, sin costo fijo para StayLever:
  precios, restricciones, disponibilidad, reservas con comisión, mensajes, avisos y promociones de
  Booking.com.

## Decisión
1. **Hostex ahora, Channex después** (con 25–30 unidades pagando).
2. Se integra como un adaptador más del puerto `ChannelManager`. Beds24 no se retira.
3. Por entregas: leer, luego escribir, luego cambiar el apartamento. Las escrituras se diseñan con
   mediciones de una cuenta real, no con suposiciones de la documentación.
4. Cada anfitrión usa su propia clave. OAuth exige ser socio aprobado; se pidió información.

## Consecuencias
- La clave vence como máximo al año y no se puede extender: habrá que avisar antes.
- No hay precio por propiedad: se escribe anuncio por anuncio, y las escrituras son asíncronas.
- La API exige plan Pro. Si el plan vence, StayLever deja de leer aunque la clave siga vigente.
- Los datos quedan en EE. UU. y Canadá, con personal de soporte también en China: hay que
  declararlo en la política de privacidad antes de conectar la primera cuenta con huéspedes.

## Riesgos abiertos
COP en Booking.com, promociones de Booking.com por API y tiempo de propagación de un precio.

## Fuentes
https://api-doc.hostex.io · https://hostex.io/pricing
