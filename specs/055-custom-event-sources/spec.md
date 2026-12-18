# Feature 055: Páginas de eventos de cada anfitrión

## Por qué
Las fuentes de eventos (feature 034) están fijas en el código (TuBoleta, Ticketmaster, Plaza
Mayor). Cada anfitrión tiene recintos y agendas distintos según su ciudad; debe poder agregar
las páginas que le sirvan sin cambiar el código y sin que cueste mucho.

## Qué
- Configuración → tarjeta **Páginas de eventos**: agregar una dirección (y un nombre opcional),
  ver el estado de cada página (eventos encontrados, sin eventos, bloqueada, no se pudo abrir,
  fecha de la última lectura), "Leer ahora" y Borrar. Máximo 10 páginas por cuenta.
- Al agregar una página se lee de inmediato. Después, el escaneo diario la vuelve a leer cuando
  pasó una semana. "Leer ahora" tiene una espera de 10 minutos entre lecturas.
- Lectura: datos estructurados `schema.org/Event` primero (sin IA). Si no hay, el texto visible
  (sin scripts, máximo 20 000 caracteres) con una llamada pequeña a la IA, solo si el texto
  cambió desde la última lectura. Uso medido como escaneo de la cuenta.
- Los eventos van a la tabla compartida de eventos de la ciudad (son datos públicos, igual que
  los de las búsquedas), con la deduplicación existente por nombre parecido y fecha. La
  relevancia alta solo la da un recinto conocido (aforo); lo demás llega como mucho a media.

## Seguridad y reglas
- Solo https, sin IP, puertos ni credenciales en la dirección; todas las IP del nombre deben
  ser públicas, también en cada redirección (máximo 3); respuesta máxima de 2 MB.
- robots.txt respetado (la regla más específica manda), User-Agent identificable, sin evadir
  bloqueos ni captchas (403/429/captcha → "bloqueada", no se insiste).
- Se guardan solo nombre, fechas, lugar y la dirección de la página.
- Las páginas son de cada cuenta (aislamiento, principio VI). Exportar/borrar cuenta las cubre.
- Aviso en la tarjeta: solo páginas públicas cuyos términos permitan leerlas.

## Fuera de alcance
- Páginas que cargan los eventos solo con JavaScript (quedan como "sin eventos").
- Recorrer las fichas de cada evento de la página (solo se lee la página indicada).
