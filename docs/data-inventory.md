# Inventario de datos (feature 028, Ley 1581 de 2012)

Documento interno. StayLever es **Responsable** de los datos de los anfitriones (sus usuarios)
y **Encargado** de los datos de los huéspedes de cada anfitrión. Revisar con un abogado antes
de cobrar (Fase 1). Versión de los documentos públicos: `LEGAL_VERSION` en
`apps/api/app/core/legal.py` (hoy `2026-11-12`).

| Dato | Titular | Dónde | Para qué | Quién lo ve | Cuánto tiempo |
|---|---|---|---|---|---|
| Nombre, correo, idioma del usuario | Anfitrión | Neon (EE. UU.) `app_user` | Acceso y avisos por correo | El usuario; el administrador ve el correo del dueño en el panel | Mientras exista la cuenta |
| Contraseña | Anfitrión | `app_user.password_hash` (Argon2id, irreversible) | Acceso | Nadie | Mientras exista la cuenta |
| Identificador de Google | Anfitrión | `app_user.google_sub` | Entrar con Google | Nadie (técnico) | Mientras exista la cuenta |
| Sesiones, enlaces y códigos | Anfitrión | `user_session`, `auth_token` (solo hash) | Seguridad | Nadie | Hasta vencer; se borran con la cuenta |
| Aceptación de Términos y Privacidad | Anfitrión | `terms_acceptance` (versión, fecha) | Prueba del consentimiento | El usuario (en su copia) | Mientras exista la cuenta |
| Intentos de acceso | — | `auth_attempt` (hash del correo, IP) | Límite de fuerza bruta | Nadie | Ventana de 15 min (filas antiguas sin uso) |
| Nombre del huésped | Huésped (Responsable: anfitrión) | `booking.guest_name` | Mostrar quién reserva | Solo la cuenta dueña; nunca el administrador, logs, avisos ni la IA | **1 año tras la salida** (limpieza diaria del cron) |
| Mensajes de huéspedes (feature 045) | Huésped (Responsable: anfitrión) | **No se guardan**: se leen y envían en vivo vía Beds24; caché en memoria de 60 s | Leer y responder desde StayLever | Solo la cuenta dueña; nunca el administrador ni logs; avisos sin texto ni nombre | Ninguna en StayLever (Beds24 conserva su historial) |
| Registro de huéspedes: TRA y SIRE (feature 046) | Huésped y acompañantes (Responsable: anfitrión) | `guest_registration.data_encrypted` (**cifrado** con Fernet, clave derivada por cuenta): tipo y número de documento, nombres, apellidos, nacionalidad, fecha de nacimiento, ciudades de residencia, procedencia y destino, motivo del viaje. En claro solo estados, fechas, código del MinCIT y fecha del consentimiento | Enviar la TRA al MinCIT (cuando el anfitrión confirma) y generar el archivo de SIRE | Solo la cuenta dueña; nunca el administrador, logs, avisos ni la IA. El MinCIT recibe la TRA | **1 año tras la salida** (misma limpieza diaria que el nombre); se borra con la cuenta |
| Token de la TRA | Anfitrión | `secret_entry` (`mincit_tra_token`, cifrado) | Autenticarse ante la API del MinCIT | Nadie (solo el servicio) | Mientras exista la cuenta |
| Número de la reserva en Airbnb o Booking.com (feature 067) | Huésped (indirecto) | `booking.channel_ref` | Reconocer la misma reserva al cambiar de channel manager | Solo la cuenta dueña; nunca el administrador, logs, avisos ni la IA | Mientras exista la cuenta |
| Propiedades, calendario, tarifas, reservas (sin datos personales), sugerencias, promociones, notas | Anfitrión | Tablas `AccountOwned` | Sugerir y publicar precios | Solo la cuenta | Mientras exista la cuenta |
| Conversaciones con el asistente | Anfitrión | `conversation`, `message`, `agent_action` | Asistente | Solo la cuenta | Mientras exista la cuenta |
| Credenciales del channel manager | Anfitrión | `secret_entry` (cifradas, Fernet) | Conectar Beds24 | Nadie (solo el servicio) | Mientras exista la cuenta |
| Teléfonos para avisos | Anfitrión | `push_device` (token de Firebase, modelo) | Avisos al celular | Solo la cuenta | Hasta desactivarse o borrar la cuenta |
| Eventos públicos de la ciudad | — | `event` (compartido) | Sugerencias | Todas las cuentas de esa ciudad | Indefinido (datos públicos) |
| Registros técnicos | — | Railway (EE. UU.) | Operar y depurar | Administrador | Retención de Railway; sin correos completos, tokens ni nombres de huéspedes |
| Informe gratis (feature 030) | Visitante (sin cuenta) | `public_report` (municipio, precios, idioma; sin nombre, correo ni IP) | Mostrar el informe y vincularlo si crea cuenta | Nadie; si crea cuenta, solo esa cuenta | Indefinido sin datos personales; se borra con la cuenta vinculada |
| Límite diario de visitantes | Visitante | `public_quota` (HMAC de la IP con la fecha, irreversible) | Evitar abuso del informe | Nadie | Se borra al día siguiente (cron) |
| Preferencia del resumen semanal | Anfitrión | `app_user.weekly_digest`, `account.digest_sent_on` | Enviar (o no) el resumen de los lunes | El usuario | Mientras exista la cuenta |
| Eventos reportados (feature 035) | Anfitrión | `event_report` (nombre, fechas, lugar, estado); si se confirma, el evento pasa a `event` (público) | Completar eventos de su zona | Solo la cuenta (el evento confirmado, todas las cuentas del área) | Mientras exista la cuenta |
| Lista de espera | Interesado | `waitlist_entry` (correo, idioma, municipio, fecha de autorización) | Avisar de la beta | Administrador de plataforma | Hasta invitarlo, a pedido o 12 meses (cron) |
| Métricas de la página pública | — | `public_metric` (totales por día) | Medir la beta | Administrador de plataforma | Indefinido (sin datos personales) |
| Copias de seguridad de la base | Todos | Neon (ramas `antes-de-…`) | Recuperación ante fallos | Administrador | Se borran solas en máximo 7 días |

## Proveedores (encargados de StayLever)

| Proveedor | País | Qué recibe |
|---|---|---|
| Railway | EE. UU. | Aloja la web y la API (todo el tráfico) |
| Neon | EE. UU. (us-east-1) | Base de datos |
| OpenAI | EE. UU. | Calendario, precios y mensajes del asistente; **nunca nombres de huéspedes**. Solo si el anfitrión pide una respuesta sugerida: el hilo con el huésped **anonimizado** (sin nombre, correo, teléfono, documentos ni enlaces); no se guardan prompt ni respuesta |
| Tavily | EE. UU. | Búsquedas de eventos públicos por ciudad |
| Resend | Brasil (sa-east-1) / EE. UU. | Correo y nombre del usuario para correos de acceso |
| Google Firebase | EE. UU. | Token del teléfono y texto del aviso (sin nombres de huéspedes) |
| Google (Entrar con Google) | EE. UU. | Inicio de sesión del usuario que lo elige |
| MinCIT (API para PMS de la TRA) | Colombia | Datos de la TRA del huésped y acompañantes, solo cuando el anfitrión pulsa «Enviar TRA» |
| Beds24 | Alemania / UE | Es el channel manager del anfitrión: origen de reservas y destino de precios |
| Hostex (feature 063, en prueba) | EE. UU. y Canadá (soporte también desde China) | Channel manager alternativo. Por ahora solo lo consulta el administrador para comprobar su propia cuenta: se leen reservas en memoria y se muestran cantidades, no se guarda nada salvo la clave (cifrada) |
| Cloudflare | EE. UU. | DNS y reenvío de hello@/privacy@/support@ a la bandeja del administrador |

## Derechos del titular

- **Acceso**: Ajustes → Tus datos → Descargar copia (`GET /account/export`): todo lo de la cuenta, sin credenciales.
- **Rectificación**: Ajustes → Mi cuenta (nombre, nombre de la cuenta, contraseña).
- **Supresión**: Ajustes → Tus datos → Borrar mi cuenta (`POST /account/delete`): borra todas las filas de la cuenta, el usuario y sus sesiones; la cuenta queda como lápida `deleted` sin nombre. La cuenta nº 1 no se borra así.
- **Consultas y reclamos**: privacy@staylever.com, respuesta en máximo 15 días hábiles.
