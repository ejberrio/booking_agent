// Memoria para responder a huéspedes (feature 054). El español es la referencia: en/pt con las MISMAS claves.
const es = {
  title: "Memoria para responder",
  hint:
    "Datos fijos que la IA usa al sugerir respuestas a tus huéspedes y en el chat (por ejemplo, la hora de check-in o si aceptas mascotas). También aprende el estilo de tus respuestas anteriores.",
  placeholder: "Ej.: El check-in es desde las 3 pm y el check-out hasta las 11 am",
  add: "Agregar",
  save: "Guardar",
  cancel: "Cancelar",
  edit: "Editar",
  remove: "Borrar",
  confirmRemove: "¿Borrar este dato de la memoria?",
  empty: "Todavía no hay datos. También puedes decírselos al chat: «recuerda que…».",
  added: "Listo: lo recordaré al sugerir respuestas.",
  updated: "Dato actualizado.",
  removed: "Dato borrado.",
  count: (n: number, max: number) => `${n} de ${max}`,
  noSecrets:
    "No guardes claves, códigos, teléfonos, correos ni enlaces: la sugerencia dejará un espacio, como [clave wifi], para que lo completes tú.",
};

type Shape = typeof es;

const en: Shape = {
  title: "Reply memory",
  hint:
    "Fixed details the AI uses when suggesting replies to your guests and in the chat (for example, check-in time or whether pets are allowed). It also learns the style of your previous replies.",
  placeholder: "E.g.: Check-in is from 3 pm and check-out until 11 am",
  add: "Add",
  save: "Save",
  cancel: "Cancel",
  edit: "Edit",
  remove: "Delete",
  confirmRemove: "Delete this item from memory?",
  empty: "No details yet. You can also tell the chat: “remember that…”.",
  added: "Done: I'll remember it when suggesting replies.",
  updated: "Item updated.",
  removed: "Item deleted.",
  count: (n: number, max: number) => `${n} of ${max}`,
  noSecrets:
    "Don't save passwords, codes, phone numbers, emails or links: the suggestion will leave a blank, like [wifi password], for you to fill in.",
};

const pt: Shape = {
  title: "Memória para responder",
  hint:
    "Dados fixos que a IA usa ao sugerir respostas aos seus hóspedes e no chat (por exemplo, o horário de check-in ou se aceita animais). Ela também aprende o estilo das suas respostas anteriores.",
  placeholder: "Ex.: O check-in é a partir das 15h e o check-out até as 11h",
  add: "Adicionar",
  save: "Salvar",
  cancel: "Cancelar",
  edit: "Editar",
  remove: "Apagar",
  confirmRemove: "Apagar este dado da memória?",
  empty: "Ainda não há dados. Você também pode dizer ao chat: “lembre que…”.",
  added: "Pronto: vou lembrar ao sugerir respostas.",
  updated: "Dado atualizado.",
  removed: "Dado apagado.",
  count: (n: number, max: number) => `${n} de ${max}`,
  noSecrets:
    "Não salve senhas, códigos, telefones, e-mails nem links: a sugestão deixará um espaço, como [senha do wifi], para você completar.",
};

const catalog = { es, en, pt };
export default catalog;
