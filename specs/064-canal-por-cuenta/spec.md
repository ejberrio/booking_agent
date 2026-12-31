# 064 · Canal por cuenta y protección de moneda

Prepara StayLever para que una cuenta use Hostex en lugar de Beds24 (ADR 0009). Cubre la parte de la
entrega 2 de `063-conexion-hostex` que no depende de medir nada con una cuenta real.

**Ninguna cuenta cambia.** Todas siguen en Beds24 y no existe forma de pasar a Hostex: el adaptador
rechaza toda escritura. Una prueba (`test_ningun_codigo_activa_hostex_todavia`) lo vigila.

## 1. Canal por cuenta
- `Provider.hostex` y `ChannelManagerConnection.provider` deciden el adaptador y la credencial.
  `factory.load_provider` lo lee donde empieza cada trabajo; sin él vale Beds24.
- Las propiedades y unidades se buscan por canal: los ids de ambos son números y pueden coincidir.
  En modo sin conexión no se filtra, porque el adaptador devuelve las filas de la propia cuenta.
- Un aviso de Beds24 para una cuenta de otro canal se ignora. El asistente de Beds24 responde 409.
- Siguen igual, por compatibilidad con la app del celular y con lo configurado en Beds24:
  `/hooks/beds24`, `/connection/beds24/*` y la clave `beds24` de `/status`.

## 2. Protección de moneda
- Los precios viajan como números sin moneda. `property.remote_currency` guarda la que informa el
  canal. Si difiere de la de la propiedad, no se publica ningún precio, promoción ni extensión.
- La moneda de una propiedad con precios no cambia sola. Queda **una** incidencia abierta, que se
  cierra cuando vuelven a coincidir. Mientras tanto no se importan precios; reservas,
  disponibilidad y estadía mínima sí.
- Si el canal no informa la moneda, no se borra la que había. En Beds24 no bloquea; en Hostex sí,
  porque allí cada anuncio tiene la suya (`price_currencies`).
- En Beds24 la comprobación no hace consultas adicionales.
- El calendario ya no dice «Aplicado» si el canal no confirmó el precio: avisa que quedó guardado
  en StayLever y que hay que revisarlo en el canal.

## 3. Avisos y textos
- `channel_manager_connection.invalid_reason`: `auth` (clave rechazada) o `plan` (vencido o sin
  API). Cada causa tiene su texto en la app, el celular y el correo (es/en/pt). Se avisa una vez por
  causa. Con plan vencido no se pide reconectar: la clave sigue sirviendo.
- Los textos nombran el canal de la cuenta. Los de Beds24 quedan iguales.

## Base de datos
Migración `a1c3e5f7b9d2`: valor `hostex` en el enum y dos columnas que aceptan nulo. No modifica
filas. El valor del enum no se puede quitar al revertir (límite de PostgreSQL); no estorba.

## Pendiente (063, entregas 2 y 3)
- Escrituras en Hostex: los precios están en `065-precios-hostex`, sin activar. Falta el resto.
- Qué hacer si los anuncios de una propiedad tienen monedas distintas: hoy no se escribe en ninguno.
- Reconocer reservas ya importadas: `Booking.external_ref` todavía no distingue el canal.
- Mensajes y avisos en tiempo real de Hostex, y la activación.
- La pantalla de bienvenida (cuenta sin apartamentos) solo ofrece Beds24, y Mensajes supone que el
  canal los entrega: con Hostex mostraría la bandeja vacía si el adaptador no dice lo contrario.
