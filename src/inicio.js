// Pantalla de inicio: presenta a ENOCH con una animación sencilla, pregunta «¿Qué quieres hacer?»
// y muestra los cuatro módulos. Al elegir uno se entra a su sección (#renombrar, #unir…).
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
