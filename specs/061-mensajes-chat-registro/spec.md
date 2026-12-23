# 061 · Panel: Mensajes, Chat y Registro

Tercera de cuatro entregas del rediseño del panel. Solo interfaz: sin cambios de API.

## Mensajes
- Lista y conversación en un solo panel. En celular se ve una u otra, y la conversación ocupa la
  pantalla. Sin leer en amarillo, como el contador del menú.
- Mensajes agrupados por día, con solo la hora en cada burbuja. Un nombre largo ya no desborda.

## Registro
- Mismo panel. Los datos del huésped se leen como ficha con contraste completo; "Llenar o
  corregir datos" abre el formulario y "Cancelar" vuelve a la ficha.
- La TRA se confirma en un diálogo propio. Con un costo sin guardar no se puede enviar.
- Corrección: el costo llega de la API como "960000.00" y al volver a guardar quedaba
  multiplicado por 100.
- El formulario es el mismo de la página pública `/checkin/[token]`.

## Chat
- La propuesta y sus botones van juntos en un recuadro. Negritas de la IA mostradas como tales.
- Sin nombres técnicos de herramientas. Conversación vacía: tres ejemplos que se copian al campo.
- Es el mismo componente del chat flotante.

## Verificación
Respuestas inventadas. Claro y oscuro; 360, 390, 820, 1024 y 1440 px; es/en/pt. Contadores de
envío: 0 al cancelar y 1 al aceptar, en mensajes y TRA.
