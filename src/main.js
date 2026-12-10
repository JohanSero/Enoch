import "./estilos.css";
import "./intro.css";
import "./modulos.css";
import { $, $$, ICONOS } from "./util.js";
import { iconoEnoch } from "./marca.js";
import { montarInicio, animarInicio } from "./inicio.js";
import { montar as montarRenombrar } from "./renombrar.js";
import { montarUnir, montarComprimir, montarConvertir } from "./paginas.js";
import { montarDividir } from "./dividir.js";
import { montarEditar } from "./editar.js";
import { montarProteger } from "./proteger.js";
import { montarMarkdown } from "./markdown.js";

const SECCIONES = { inicio: montarInicio, renombrar: montarRenombrar, unir: montarUnir, comprimir: montarComprimir, convertir: montarConvertir,
  dividir: montarDividir, editar: montarEditar, firmar: (c) => montarEditar(c, { firmar: true }), proteger: montarProteger, markdown: montarMarkdown };
const TITULOS = {
  inicio: "Renombra, une, comprime y convierte archivos",
  renombrar: "Renombrar", unir: "Unir PDF", comprimir: "Comprimir PDF", convertir: "Convertir imágenes",
  dividir: "Dividir PDF", editar: "Editar PDF", firmar: "Firmar PDF", proteger: "Bloquear o desbloquear PDF", markdown: "PDF a Markdown",
};

$$("[data-icono]").forEach((n) => (n.innerHTML = iconoEnoch()));

// ------------------------------------------------ tema claro / oscuro (claro por defecto)
const botonTema = $("[data-tema]");
function pintarTema() {
  const oscuro = document.documentElement.dataset.theme === "dark";
  botonTema.innerHTML = oscuro ? `${ICONOS.sol} Claro` : `${ICONOS.luna} Oscuro`;
  $('meta[name="theme-color"]').content = oscuro ? "#111114" : "#f4f6fa";
}
botonTema.addEventListener("click", () => {
  const oscuro = document.documentElement.dataset.theme !== "dark";
  document.documentElement.dataset.theme = oscuro ? "dark" : "light";
  try { localStorage.setItem("enoch-tema", oscuro ? "dark" : "light"); } catch {}
  pintarTema();
});
pintarTema();

// ------------------------------------------------ navegación: inicio (sin #) y módulos (#renombrar, #unir…)
const app = $("#app");
const montadas = {};
function mostrar() {
  const id = location.hash.slice(1) in SECCIONES ? location.hash.slice(1) : "inicio";
  if (!montadas[id]) {
    const caja = document.createElement("div");
    caja.className = "contenedor-seccion";
    caja.style.display = "contents";
    app.append(caja);
    SECCIONES[id](caja);
    montadas[id] = caja;
  }
  for (const [k, c] of Object.entries(montadas)) {
    c.hidden = k !== id;
    c.style.display = k === id ? "contents" : "none";
  }
  document.documentElement.classList.toggle("en-inicio", id === "inicio");
  if (id === "inicio") animarInicio(montadas[id]);
  else {
    const sec = $(".seccion", montadas[id]);
    sec.classList.remove("seccion-nueva");
    void sec.offsetWidth;
    sec.classList.add("seccion-nueva");
  }
  $$(".pestanas a").forEach((a) => (a.dataset.seccion === id ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  document.title = `ENOCH · ${TITULOS[id]}`;
  scrollTo(0, 0);
}
addEventListener("hashchange", mostrar);
mostrar();
