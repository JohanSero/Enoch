// Pantalla de inicio: presenta a ENOCH con una animación sencilla, pregunta «¿Qué quieres hacer?»
// y muestra los módulos. Al elegir uno se entra a su sección (#renombrar, #unir…).
import { el } from "./util.js";
import { iconoEnoch } from "./marca.js";

const trazo = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export const MODULOS = [
  {
    id: "renombrar", titulo: "Renombrar",
    texto: "Cambia el nombre de muchos archivos a la vez. Detecta el nombre de la persona en diplomas y certificados PDF.",
    icono: trazo("M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4"),
  },
  {
    id: "unir", titulo: "Unir",
    texto: "Junta varios PDF e imágenes en un solo PDF, en el orden que quieras.",
    icono: trazo("M8 4h9a2 2 0 0 1 2 2v11M5 8h9a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8Z"),
  },
  {
    id: "comprimir", titulo: "Comprimir",
    texto: "Reduce el peso de tus PDF para enviarlos por correo o WhatsApp.",
    icono: trazo("M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"),
  },
  {
    id: "convertir", titulo: "Convertir",
    texto: "Pasa imágenes entre JPG, PNG, WebP y AVIF. También lee fotos HEIC de iPhone.",
    icono: trazo("M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"),
  },
  {
    id: "dividir", titulo: "Dividir",
    texto: "Separa un PDF en varios: por rangos, cada cierto número de páginas o sacando solo las que elijas.",
    icono: trazo("M7 3h6l4 4v5M7 3v18h5M13 3v4h4M15 15l3 3-3 3M21 18h-6"),
  },
  {
    id: "editar", titulo: "Editar",
    texto: "Gira, ordena y borra páginas. Escribe, pon la fecha, tapa o resalta encima del PDF.",
    icono: trazo("M14 3H6v18h6M14 3v5h5v3M14 3l5 5M13 21l1-3 6-6 2 2-6 6-3 1Z"),
  },
  {
    id: "firmar", titulo: "Firmar",
    texto: "Dibuja tu firma con el mouse o el dedo (o sube una foto) y ponla en tu PDF.",
    icono: trazo("M3 17c3-1 4-9 7-9 2 0-1 8 1 8s2-4 4-4 1 3 3 3 2-1 3-1M3 21h18"),
  },
  {
    id: "proteger", titulo: "Proteger",
    texto: "Ponle contraseña a un PDF o quítasela a uno del que conoces la clave.",
    icono: trazo("M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 15v2"),
  },
  {
    id: "markdown", titulo: "PDF a Markdown",
    texto: "Saca el texto de tus PDF con títulos, listas y párrafos, listo para notas o para la IA.",
    icono: trazo("M3 6h18v12H3zM6 15V9l2.5 3L11 9v6M16 9v6M14 13l2 2 2-2"),
  },
];

export function montarInicio(contenedor) {
  const raiz = el(`<section class="seccion inicio">
    <div class="inicio-hola">
      <div class="inicio-icono">${iconoEnoch({ animado: true })}</div>
      <h1 class="inicio-nombre">ENOCH</h1>
      <p class="inicio-lema">Renombra, une, comprime y convierte archivos</p>
      <p class="inicio-tipos">(PDFs, imágenes, WebP, etc.)</p>
    </div>
    <h2 class="inicio-pregunta">¿Qué quieres hacer?</h2>
    <nav class="inicio-modulos" aria-label="Módulos">
      ${MODULOS.map((m, i) => `<a class="modulo" href="#${m.id}" style="--i:${i}">
        <span class="modulo-icono">${m.icono}</span>
        <strong>${m.titulo}</strong>
        <span class="modulo-texto">${m.texto}</span>
        <span class="modulo-ir" aria-hidden="true">→</span>
      </a>`).join("")}
    </nav>
    <p class="inicio-privado">Gratis y privado: todo pasa en tu navegador, tus archivos nunca se suben a internet.</p>
  </section>`);
  contenedor.append(raiz);
}

// Cada vez que se vuelve al inicio se repite la animación; desde la segunda vez, más rápida
let vistas = 0;
export function animarInicio(raiz) {
  const sec = raiz.querySelector(".inicio");
  sec.classList.remove("animando", "rapido");
  void sec.offsetWidth;
  sec.classList.add("animando");
  if (vistas++) sec.classList.add("rapido");
}
