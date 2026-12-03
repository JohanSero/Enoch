import "./estilos.css";
import "./intro.css";
import { $, $$, ICONOS } from "./util.js";
import { iconoEnoch, intro } from "./marca.js";
import { montar as montarRenombrar } from "./renombrar.js";
import { montarUnir, montarComprimir, montarConvertir } from "./paginas.js";

const SECCIONES = { renombrar: montarRenombrar, unir: montarUnir, comprimir: montarComprimir, convertir: montarConvertir };
const TITULOS = { renombrar: "Renombrar", unir: "Unir PDF", comprimir: "Comprimir PDF", convertir: "Convertir imágenes" };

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

// ------------------------------------------------ navegación por secciones (#renombrar, #unir…)
const app = $("#app");
const montadas = {};
function mostrar() {
  const id = location.hash.slice(1) in SECCIONES ? location.hash.slice(1) : "renombrar";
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
  const sec = $(".seccion", montadas[id]);
  sec.classList.remove("seccion-nueva");
  void sec.offsetWidth;
  sec.classList.add("seccion-nueva");
  $$(".pestanas a").forEach((a) => (a.dataset.seccion === id ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  document.title = `ENOCH · ${TITULOS[id]}`;
}
addEventListener("hashchange", mostrar);
mostrar();

intro();
