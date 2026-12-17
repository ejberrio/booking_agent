# Feature 054 — Sugerencias que aprenden: memoria del anfitrión y estilo de respuestas

**Pedido del host (16-dic-2026):** que el chat y las sugerencias de respuesta aprendan de lo que
se les dice y que las respuestas sugeridas se parezcan a las que el anfitrión ya ha enviado.

## Qué hace
- **Estilo:** al sugerir una respuesta, la IA recibe hasta 6 respuestas del anfitrión a OTROS
  huéspedes (últimos 90 días, leídas en vivo de Beds24 y sin guardar), primero las más
  parecidas al mensaje que hay que contestar. Van anonimizadas con el mismo filtro de 045
  (nombres de cada reserva, correos, teléfonos, enlaces, números largos). Se excluyen el hilo
  actual, reservas de otras cuentas y mensajes muy cortos o muy largos.
- **Memoria:** datos fijos del anfitrión (tabla `host_fact`, por cuenta, máx. 40 de 300
  caracteres). Los usan las sugerencias y el chat (van en el prompt del sistema con su id).
  - Chat: `propose_host_fact` (guardar o corregir) y `propose_forget_host_fact`, con confirmación.
  - Web: tarjeta "Memoria para responder" en Ajustes (agregar, editar, borrar).
  - Se rechazan claves y códigos con valor, correos, enlaces, teléfonos y números largos: la
    sugerencia deja un espacio como [clave wifi].
- Exportar y borrar la cuenta (028) incluyen la tabla nueva sin cambios (recorren AccountOwned).

## Fuera de alcance
- Aprender de las correcciones que el anfitrión hace a cada borrador (requiere guardar borradores).
