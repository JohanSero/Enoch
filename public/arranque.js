// ENOCH · arranque: se carga en el <head> antes de pintar (archivo aparte para no usar scripts en línea).
// Tema guardado antes de pintar (evita el destello)
try { var t = localStorage.getItem("enoch-tema"); if (t) document.documentElement.dataset.theme = t; } catch (e) {}
// En el inicio la cabecera se oculta desde antes de pintar
if (!/^#(renombrar|unir|comprimir|convertir|dividir|editar|firmar|proteger|markdown)$/.test(location.hash)) document.documentElement.classList.add("en-inicio");
