// Sección Editar: organizar páginas (girar, duplicar, borrar, reordenar) y editar cada página
// (texto, firma, imagen, fecha, tapar, resaltar y cambiar texto existente).
//
// Los elementos se guardan en coordenadas del PDF (puntos, «y» hacia arriba) con el giro que tenía la
// página cuando se crearon (ang). Así quedan en su sitio aunque después se gire la página.
import { PDFDocument, PDFName, StandardFonts, rgb, degrees, BlendMode } from "pdf-lib";
import { $, $$, el, esc, aviso, dialogo, zonaSoltar, soltarEn, partes, extension, descargar, pausa, ICONOS } from "./util.js";
import { abrirPdf, dibujarPagina, lienzoABlob } from "./lector.js";
import { lineasDePagina } from "./textopdf.js";
import { cargar, ErrorProtegido } from "./motor.js";
import { decodificarImagen } from "./imagenes.js";
import { progreso } from "./paginas.js";

const FUENTES = {
  sans: { nombre: "Sans (Helvetica)", css: "Helvetica, Arial, sans-serif", base: 0.945, pdf: [StandardFonts.Helvetica, StandardFonts.HelveticaBold] },
  serif: { nombre: "Serif (Times)", css: "'Times New Roman', Times, serif", base: 0.937, pdf: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold] },
  mono: { nombre: "Mono (Courier)", css: "'Courier New', Courier, monospace", base: 0.866, pdf: [StandardFonts.Courier, StandardFonts.CourierBold] },
};
const ALTO_LINEA = 1.2;
const COLORES = { texto: ["#111111", "#1d4ed8", "#b91c1c", "#15803d"], tapar: ["#ffffff", "#000000"], resaltar: ["#ffe14d", "#7ee08f", "#ff9ccf", "#8fd3ff"] };

const svg = (d, extra = "") => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>${extra}</svg>`;
const IC = {
  mover: svg("M5 3l14 7-6 2-2 6L5 3Z"),
  texto: svg("M5 6V4h14v2M12 4v16M9 20h6"),
  firma: svg("M3 17c3-1 4-9 7-9 2 0-1 8 1 8s2-4 4-4 1 3 3 3 2-1 3-1M3 21h18"),
  imagen: svg("M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5", `<circle cx="15.5" cy="9" r="1.5" fill="currentColor"/>`),
  fecha: svg("M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"),
  tapar: svg("M4 7h16v10H4z", `<path d="M4 7h16v10H4z" fill="currentColor" opacity=".85"/>`),
  resaltar: svg("M9 15l-4 4h6l1-1M9 15l7-11 4 3-7 11-4-3Z"),
  editar: svg("M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4ZM13.5 6.5l4 4"),
  izq: svg("M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-2"),
  der: svg("M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h2"),
  duplicar: svg("M8 8h11v11H8zM5 16V5h11"),
  borrar: svg("M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"),
  antes: svg("M15 6l-6 6 6 6"),
  despues: svg("M9 6l6 6-6 6"),
  volver: svg("M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"),
};

let sigId = 1;
let firmaGuardada = null;   // la última firma de esta sesión, para reutilizarla
let avisoTexto = false;     // el aviso de «Cambiar texto» se muestra una vez por sesión

// ------------------------------------------------ geometría
// Rectángulo en coordenadas de usuario y giro (0/90/180/270) → esquina inferior izquierda visual y tamaño derecho
function ancla(o, a) {
  const { x0, y0, x1, y1 } = o;
  if (a === 90) return { x: x1, y: y0, w: y1 - y0, h: x1 - x0 };
  if (a === 180) return { x: x1, y: y1, w: x1 - x0, h: y1 - y0 };
  if (a === 270) return { x: x0, y: y1, w: y1 - y0, h: x1 - x0 };
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// Punto local (u a la derecha, v hacia arriba desde la esquina inferior izquierda visual) → usuario
function local(o, a, u, v) {
  const { x0, y0, x1, y1 } = o;
  if (a === 90) return [x1 - v, y0 + u];
  if (a === 180) return [x1 - u, y1 - v];
  if (a === 270) return [x0 + v, y1 - u];
  return [x0 + u, y0 + v];
}
const hexRgb = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
const fechaHoy = () => new Date().toLocaleDateString("es-CO", { day: "2-digit", month: "2-digit", year: "numeric" });

// Las fuentes estándar del PDF solo tienen caracteres latinos: lo demás se cambia por «?»
function textoSeguro(texto, fuente) {
  let s = "";
  for (const ch of texto) {
    try { fuente.encodeText(ch); s += ch; } catch { s += ch === "\t" ? "    " : "?"; }
  }
  return s;
}

// ================================================ sección
// Con { firmar: true } es la sección «Firmar»: el mismo editor, pero directo a la página y a la firma,
// sin organizar páginas ni tapar.
export function montarEditar(contenedor, { firmar = false } = {}) {
  let doc = null;        // { archivo, bytes, pdf, n, miniaturas: Map }
  let paginas = [];      // [{ id, origen, giro, objetos: [] }]
  let actual = -1;       // página abierta en el editor (-1 = vista de páginas)
  let herr = "mover";
  let sel = null;        // id del elemento seleccionado
  let est = null;        // estado del editor: { pag, vp, k, R, lineas }
  let guardado = "";     // huella del último estado descargado (o del recién abierto)
  let trabajando = false;

  const raiz = el(`<section class="seccion editar">
    <div class="seccion-cabeza">
      <div>${firmar
        ? "<h1>Firmar PDF</h1><p>Dibuja o sube tu firma y ponla donde va. También puedes agregar la fecha y tu nombre.</p>"
        : "<h1>Editar PDF</h1><p>Organiza las páginas o escribe, firma, tapa y resalta sobre ellas.</p>"}</div>
      <div class="acciones">
        <label class="boton">${ICONOS.mas} Elegir PDF<input type="file" accept=".pdf,application/pdf" hidden data-agregar></label>
        <button class="boton fantasma" data-limpiar>Quitar</button>
      </div>
    </div>
    ${firmar ? `<p class="aviso-solo info">${ICONOS.alerta}<span><b>Es una firma visual</b> (tu firma como imagen sobre el documento), como cuando firmas en papel y escaneas. No es una firma digital certificada: si un trámite pide «firma digital» o «firma electrónica certificada», necesitas un certificado de una entidad autorizada.</span></p>` : ""}
    <div class="tarjeta caja" data-caja></div>
    <div class="tarjeta barra-final">
      <div class="estado"><strong data-resumen></strong><span data-pista></span></div>
      <label class="borrar-verdad" data-verdad hidden><input type="checkbox"> Borrar de verdad lo tapado <small>(esas páginas se vuelven imagen)</small></label>
      <div class="progreso" data-progreso hidden><div></div></div>
      <button class="boton primario" data-primario>${ICONOS.descarga} ${firmar ? "Descargar PDF firmado" : "Descargar PDF editado"}</button>
    </div>
  </section>`);
  contenedor.append(raiz);
  const caja = $("[data-caja]", raiz);

  // ------------------------------------------------ abrir / cerrar
  function vacio() {
    caja.innerHTML = "";
    caja.append(zonaSoltar({ titulo: `Arrastra aquí el PDF que quieres ${firmar ? "firmar" : "editar"}`, tipos: "UN ARCHIVO .PDF", accept: ".pdf,application/pdf", alRecibir: (a) => abrir(a) }));
    resumen();
  }

  async function abrir(archivos) {
    const archivo = archivos.find((a) => extension(a.name) === "pdf");
    if (!archivo) return aviso("Elige un archivo PDF.", "mal");
    if (archivos.length > 1) aviso(`${firmar ? "Firmar" : "Editar"} funciona con un PDF a la vez: tomé el primero. Para juntar varios usa «Unir».`);
    if (doc && cambios() && !(await dialogo({ titulo: "Cambiar de PDF", texto: "Tienes cambios sin descargar en el PDF actual. ¿Los descarto?", botones: [{ texto: "Cancelar", valor: false, tipo: "fantasma" }, { texto: "Descartar", valor: true, tipo: "primario" }] }))) return;
    cerrar();
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    let pdf;
    try { pdf = await abrirPdf(bytes.slice()); }
    catch (e) { return aviso(/password/i.test(e?.name + e?.message) ? "Este PDF tiene contraseña: quítasela primero en «Proteger»." : "No pude leer ese PDF.", "mal"); }
    doc = { archivo, bytes, pdf, n: pdf.numPages, miniaturas: new Map() };
    paginas = Array.from({ length: doc.n }, (_, i) => ({ id: sigId++, origen: i, giro: 0, objetos: [] }));
    actual = -1;
    guardado = huella();
    if (!firmar) return pintarPaginas();
    // Firmar: directo a la primera página y a dibujar la firma
    await abrirEditor(0);
    ponerFirma();
  }

  function cerrar() {
    if (!doc) return;
    doc.obs?.disconnect();
    for (const u of doc.miniaturas.values()) URL.revokeObjectURL(u);
    for (const u of new Set(paginas.flatMap((p) => p.objetos.map((o) => o.url)).filter(Boolean))) URL.revokeObjectURL(u);
    doc.pdf.cerrar();
    doc = null;
    paginas = [];
    actual = -1;
    est = null;
  }

  // Huella del trabajo: orden, giros y elementos (sin las imágenes)
  const huella = () => JSON.stringify(paginas.map((p) => [p.origen, p.giro, p.objetos.map(({ bytes, url, ...o }) => o)]));
  const cambios = () => huella() !== guardado;

  function resumen() {
    const boton = $("[data-primario]", raiz);
    const tapas = paginas.some((p) => p.objetos.some((o) => o.tipo === "tapar"));
    $("[data-verdad]", raiz).hidden = !tapas;
    if (!doc) {
      $("[data-resumen]", raiz).textContent = "Sin PDF";
      $("[data-pista]", raiz).textContent = "Elige o arrastra un PDF para empezar.";
      boton.disabled = true;
      return;
    }
    const elementos = paginas.reduce((s, p) => s + p.objetos.filter((o) => !o.vinculo).length, 0);
    const girados = paginas.filter((p) => p.giro).length;
    const partesR = [`${paginas.length} página${paginas.length === 1 ? "" : "s"}`];
    if (elementos) partesR.push(`${elementos} elemento${elementos === 1 ? "" : "s"} agregado${elementos === 1 ? "" : "s"}`);
    if (girados) partesR.push(`${girados} girada${girados === 1 ? "" : "s"}`);
    $("[data-resumen]", raiz).textContent = partesR.join(" · ");
    $("[data-pista]", raiz).textContent = firmar
      ? (actual < 0 ? "Haz clic en la página que vas a firmar." : "Tu PDF original no se modifica: se descarga una copia «(firmado)».")
      : actual < 0
        ? "Haz clic en una página para escribir, firmar o tapar. Arrastra las páginas para cambiar el orden."
        : "Tu PDF original no se modifica: se descarga una copia «(editado)».";
    boton.disabled = !paginas.length || trabajando;
  }

  // ================================================ vista de páginas (organizar)
  function pintarPaginas() {
    actual = -1;
    est = null;
    sel = null;
    doc.obs?.disconnect();
    caja.innerHTML = `<div class="doc-cabeza"><strong>${esc(doc.archivo.name)}</strong><span class="mono">${paginas.length} PÁGINA${paginas.length === 1 ? "" : "S"} · ${firmar ? "CLIC EN LA PÁGINA QUE VAS A FIRMAR" : "CLIC PARA EDITAR · ARRASTRA PARA ORDENAR"}</span></div>
      <div class="hojas organizar">${paginas.map((p, i) => {
        const n = p.objetos.filter((o) => !o.vinculo).length;
        return `<div class="hoja" draggable="${!firmar}" data-i="${i}">
          <button type="button" class="hoja-mini" data-accion="editar" title="${firmar ? "Firmar" : "Editar"} esta página"><span class="giro" style="transform:rotate(${p.giro}deg)">${doc.miniaturas.has(p.origen) ? `<img src="${doc.miniaturas.get(p.origen)}" alt="">` : ""}</span>${n ? `<span class="hoja-marca">✎ ${n}</span>` : ""}</button>
          <span class="hoja-num">${i + 1}${p.origen !== i ? `<small> (era ${p.origen + 1})</small>` : ""}</span>
          <span class="hoja-acciones" ${firmar ? "hidden" : ""}>
            <button type="button" data-accion="izq" title="Girar a la izquierda">${IC.izq}</button>
            <button type="button" data-accion="der" title="Girar a la derecha">${IC.der}</button>
            <button type="button" data-accion="duplicar" title="Duplicar">${IC.duplicar}</button>
            <button type="button" data-accion="borrar" title="Borrar página">${IC.borrar}</button>
            <button type="button" data-accion="antes" title="Mover antes">${IC.antes}</button>
            <button type="button" data-accion="despues" title="Mover después">${IC.despues}</button>
          </span>
        </div>`;
      }).join("")}</div>`;
    const obs = new IntersectionObserver(async (entradas) => {
      for (const en of entradas) {
        if (!en.isIntersecting) continue;
        obs.unobserve(en.target);
        const p = paginas[Number(en.target.dataset.i)];
        if (!p || !doc) continue;
        if (!doc.miniaturas.has(p.origen)) {
          try {
            const c = await dibujarPagina(await doc.pdf.getPage(p.origen + 1), 260);
            if (!doc) return;
            doc.miniaturas.set(p.origen, URL.createObjectURL(await lienzoABlob(c, "image/jpeg", 0.8)));
          } catch { continue; }
        }
        $$(`.hoja`, caja).forEach((h) => {
          if (paginas[Number(h.dataset.i)]?.origen === p.origen) {
            const g = $(".giro", h);
            if (g && !g.firstChild) g.innerHTML = `<img src="${doc.miniaturas.get(p.origen)}" alt="">`;
          }
        });
      }
    }, { rootMargin: "400px" });
    $$(".hoja", caja).forEach((h) => obs.observe(h));
    doc.obs = obs;
    resumen();
  }

  function mover(de, a) {
    if (a < 0 || a >= paginas.length || de === a) return;
    const [p] = paginas.splice(de, 1);
    paginas.splice(a, 0, p);
    pintarPaginas();
  }

  caja.addEventListener("click", async (e) => {
    if (!doc || actual >= 0) return;
    const b = e.target.closest("[data-accion]");
    const h = e.target.closest(".hoja");
    if (!b || !h) return;
    const i = Number(h.dataset.i), p = paginas[i];
    switch (b.dataset.accion) {
      case "editar": return abrirEditor(i);
      case "izq": p.giro = (p.giro + 270) % 360; break;
      case "der": p.giro = (p.giro + 90) % 360; break;
      case "duplicar":
        paginas.splice(i + 1, 0, { id: sigId++, origen: p.origen, giro: p.giro, objetos: p.objetos.map((o) => ({ ...o, id: sigId++ })) });
            break;
      case "borrar":
        if (paginas.length === 1) return aviso("El PDF necesita al menos una página.", "mal");
        if (p.objetos.length && !(await dialogo({ titulo: "Borrar página", texto: "Esta página tiene elementos agregados. ¿La borro de todas formas?", botones: [{ texto: "Cancelar", valor: false, tipo: "fantasma" }, { texto: "Borrar", valor: true, tipo: "primario" }] }))) return;
        paginas.splice(i, 1);
            break;
      case "antes": return mover(i, i - 1);
      case "despues": return mover(i, i + 1);
    }
    pintarPaginas();
  });

  // Arrastrar páginas para reordenar
  let arrastrando = -1;
  caja.addEventListener("dragstart", (e) => {
    const h = e.target.closest?.(".hoja");
    if (!h || actual >= 0) return;
    arrastrando = Number(h.dataset.i);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(arrastrando));
    h.classList.add("arrastrada");
  });
  caja.addEventListener("dragover", (e) => {
    if (arrastrando < 0) return;
    e.preventDefault();
    $$(".hoja", caja).forEach((x) => x.classList.toggle("destino", x === e.target.closest(".hoja")));
  });
  caja.addEventListener("drop", (e) => {
    if (arrastrando < 0) return;
    e.preventDefault();
    e.stopPropagation();
    const h = e.target.closest(".hoja");
    const de = arrastrando;
    arrastrando = -1;
    if (h) mover(de, Number(h.dataset.i));
    else pintarPaginas();
  });
  caja.addEventListener("dragend", () => { arrastrando = -1; $$(".hoja", caja).forEach((x) => x.classList.remove("arrastrada", "destino")); });

  // ================================================ editor de una página
  async function abrirEditor(i) {
    doc.obs?.disconnect();
    actual = i;
    sel = null;
    caja.innerHTML = `<div class="editor">
      <div class="editor-barra">
        <button type="button" class="boton chico" data-volver aria-label="Todas las páginas">${IC.volver}<span>Todas las páginas</span></button>
        <div class="herramientas" role="toolbar" aria-label="Herramientas">
          ${(firmar
            ? [["mover", "Mover"], ["firma", "Firma"], ["fecha", "Fecha"], ["texto", "Texto"], ["imagen", "Sello"]]
            : [["mover", "Mover"], ["texto", "Texto"], ["firma", "Firma"], ["imagen", "Imagen"], ["fecha", "Fecha"], ["tapar", "Tapar"], ["resaltar", "Resaltar"], ["editar", "Cambiar texto"]])
            .map(([id, t]) => `<button type="button" data-herr="${id}" title="${t}">${IC[id]}<span>${t}</span></button>`).join("")}
        </div>
        <div class="paginador"><button type="button" class="boton chico" data-ant aria-label="Página anterior">${IC.antes}</button><span data-num></span><button type="button" class="boton chico" data-sig aria-label="Página siguiente">${IC.despues}</button></div>
      </div>
      <div class="editor-props" data-props></div>
      <div class="escenario" data-escenario><div class="hoja-editor" data-hoja><canvas></canvas><div class="capa" data-capa></div></div></div>
      <input type="file" accept="image/*,.heic,.heif" hidden data-imagen>
    </div>`;
    elegirHerr(herr === "editar" ? "mover" : herr);
    await pintarEditor();
    resumen();
  }

  async function pintarEditor() {
    const p = paginas[actual];
    const hoja = $("[data-hoja]", caja), lienzo = $("canvas", hoja), capa = $("[data-capa]", hoja);
    $("[data-num]", caja).textContent = `Página ${actual + 1} de ${paginas.length}`;
    $("[data-ant]", caja).disabled = actual === 0;
    $("[data-sig]", caja).disabled = actual === paginas.length - 1;
    const pag = await doc.pdf.getPage(p.origen + 1);
    const R = (pag.rotate + p.giro) % 360;
    const base = pag.getViewport({ scale: 1, rotation: R });
    const disponible = Math.max(260, Math.min(920, $("[data-escenario]", caja).clientWidth - 24));
    const k = disponible / base.width;
    const vp = pag.getViewport({ scale: k, rotation: R });
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const vpAlta = pag.getViewport({ scale: k * dpr, rotation: R });
    lienzo.width = Math.round(vpAlta.width);
    lienzo.height = Math.round(vpAlta.height);
    hoja.style.width = `${vp.width}px`;
    hoja.style.height = `${vp.height}px`;
    const ctx = lienzo.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    est = { pag, vp, k, R, dpr, lineas: null, base };
    capa.innerHTML = "";
    await pag.render({ canvasContext: ctx, viewport: vpAlta }).promise;
    pintarObjetos();
    pintarProps();
    if (herr === "editar") mostrarLineas();
  }

  // Caja en pantalla (px) ⇄ rectángulo en el PDF
  const aCaja = (o) => {
    const [ax, ay] = est.vp.convertToViewportPoint(o.x0, o.y0);
    const [bx, by] = est.vp.convertToViewportPoint(o.x1, o.y1);
    return { l: Math.min(ax, bx), t: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
  };
  const deCaja = (o, c) => {
    const [ax, ay] = est.vp.convertToPdfPoint(c.l, c.t);
    const [bx, by] = est.vp.convertToPdfPoint(c.l + c.w, c.t + c.h);
    Object.assign(o, { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) });
  };
  const giroDe = (o) => (est.R - o.ang + 360) % 360;
  const objetos = () => paginas[actual].objetos;
  const buscar = (id) => objetos().find((o) => o.id === id);

  function nodoObjeto(o) {
    const c = aCaja(o), rel = giroDe(o);
    const n = el(`<div class="obj obj-${o.tipo}${o.id === sel ? " sel" : ""}" data-id="${o.id}"><div class="obj-int"></div>${o.tipo === "texto" ? "" : `<span class="asa" title="Cambiar tamaño"></span>`}</div>`);
    Object.assign(n.style, { left: `${c.l}px`, top: `${c.t}px`, width: `${c.w}px`, height: `${c.h}px` });
    const int = n.firstChild;
    if (o.tipo === "texto") {
      const f = FUENTES[o.fuente];
      int.textContent = o.texto;
      Object.assign(int.style, { fontFamily: f.css, fontSize: `${o.tam * est.k}px`, lineHeight: String(ALTO_LINEA), color: o.color, fontWeight: o.negrita ? "700" : "400" });
    } else if (o.tipo === "imagen") {
      int.innerHTML = `<img src="${o.url}" alt="" draggable="false">`;
    } else {
      int.style.background = o.color;
    }
    colocarInterior(n, c, rel, o.tipo === "texto");
    return n;
  }

  // El interior va derecho (sin girar) y se gira con CSS alrededor del centro de la caja
  function colocarInterior(n, c, rel, auto) {
    const int = n.firstChild;
    if (auto) {
      Object.assign(int.style, { width: "auto", height: "auto", transform: `rotate(${rel}deg)` });
      return;
    }
    const [iw, ih] = rel % 180 ? [c.h, c.w] : [c.w, c.h];
    Object.assign(int.style, { width: `${iw}px`, height: `${ih}px`, left: `${(c.w - iw) / 2}px`, top: `${(c.h - ih) / 2}px`, transform: `rotate(${rel}deg)` });
  }

  // Los textos toman el tamaño de lo escrito; la esquina superior izquierda en pantalla no se mueve
  function ajustarTexto(o, n) {
    const int = n.firstChild, rel = giroDe(o);
    const iw = Math.max(int.offsetWidth, o.tam * est.k * 0.6), ih = Math.max(int.offsetHeight, o.tam * est.k * ALTO_LINEA);
    const [w, h] = rel % 180 ? [ih, iw] : [iw, ih];
    const l = parseFloat(n.style.left), t = parseFloat(n.style.top);
    Object.assign(n.style, { width: `${w}px`, height: `${h}px` });
    Object.assign(int.style, { left: `${(w - iw) / 2}px`, top: `${(h - ih) / 2}px` });
    deCaja(o, { l, t, w, h });
  }

  function pintarObjetos() {
    const capa = $("[data-capa]", caja);
    $$(".obj", capa).forEach((n) => n.remove());
    for (const o of objetos()) {
      const n = nodoObjeto(o);
      capa.append(n);
      if (o.tipo === "texto") ajustarTexto(o, n);
    }
  }

  function seleccionar(id) {
    sel = id;
    $$(".obj", caja).forEach((n) => n.classList.toggle("sel", Number(n.dataset.id) === id));
    pintarProps();
  }

  function quitar(id) {
    const o = buscar(id);
    if (!o) return;
    paginas[actual].objetos = objetos().filter((x) => x.id !== id && x.vinculo !== id);
    // Las copias (Duplicar página, Repetir) comparten la imagen: se libera solo cuando ya nadie la usa
    if (o.url && !paginas.some((p) => p.objetos.some((x) => x.url === o.url))) URL.revokeObjectURL(o.url);
    if (sel === id) sel = null;
    pintarObjetos();
    pintarProps();
    resumen();
  }

  function agregar(o, editar = false) {
    o.id = sigId++;
    o.ang = est.R;
    objetos().push(o);
    sel = o.id;
    pintarObjetos();
    pintarProps();
    resumen();
    if (editar) editarTexto(o.id);
    return o;
  }

  // Elemento nuevo centrado en la parte visible de la hoja
  function centroVisible(w, h) {
    const esc = $("[data-escenario]", caja), hoja = $("[data-hoja]", caja);
    const re = esc.getBoundingClientRect(), rh = hoja.getBoundingClientRect();
    const cx = Math.min(rh.right, re.right) / 2 + Math.max(rh.left, re.left) / 2 - rh.left;
    const cy = Math.min(rh.bottom, re.bottom, innerHeight) / 2 + Math.max(rh.top, re.top, 0) / 2 - rh.top;
    return { l: Math.max(0, cx - w / 2), t: Math.max(0, cy - h / 2), w, h };
  }

  function editarTexto(id) {
    const n = $(`.obj[data-id="${id}"]`, caja), o = buscar(id);
    if (!n || !o || o.tipo !== "texto") return;
    const int = n.firstChild;
    n.classList.add("escribiendo");
    try { int.contentEditable = "plaintext-only"; } catch { int.contentEditable = "true"; }
    if (int.contentEditable !== "plaintext-only") int.contentEditable = "true";
    int.focus();
    const r = document.createRange();
    r.selectNodeContents(int);
    r.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    const alEscribir = () => { o.texto = int.innerText.replace(/\n$/, ""); ajustarTexto(o, n); };
    int.addEventListener("input", alEscribir);
    int.addEventListener("blur", () => {
      int.removeEventListener("input", alEscribir);
      int.contentEditable = "false";
      n.classList.remove("escribiendo");
      o.texto = int.innerText.replace(/\n$/, "");
      if (!o.texto.trim()) quitar(o.id);
    }, { once: true });
  }

  // ------------------------------------------------ barra de propiedades
  function pintarProps() {
    const caja2 = $("[data-props]", caja);
    if (!caja2) return;
    const o = sel && buscar(sel);
    const pistas = {
      mover: firmar
        ? "Arrastra la firma a su lugar; la esquina azul cambia el tamaño. ¿Otra firma? Usa «Firma»."
        : "Haz clic en un elemento para moverlo o cambiarlo. Doble clic en un texto para escribir.",
      texto: "Haz clic en la página donde quieres escribir.",
      tapar: "Arrastra sobre la página para tapar una zona con un recuadro.",
      resaltar: "Arrastra sobre la página para resaltar una zona.",
      editar: "Haz clic en un texto del PDF para cambiarlo. Experimental: revisa cómo queda.",
    };
    if (!o) { caja2.innerHTML = `<span class="pista-herr">${pistas[herr] || pistas.mover}</span>`; return; }
    let html = "";
    if (o.tipo === "texto") {
      html += `<select data-prop="fuente" aria-label="Fuente">${Object.entries(FUENTES).map(([id, f]) => `<option value="${id}" ${o.fuente === id ? "selected" : ""}>${f.nombre}</option>`).join("")}</select>
        <label class="prop-tam">Tamaño <input type="number" data-prop="tam" min="4" max="200" step="1" value="${Math.round(o.tam * 10) / 10}"></label>
        <button type="button" class="boton chico ${o.negrita ? "activo" : ""}" data-prop="negrita"><b>N</b></button>
        <span class="muestras">${[...new Set([o.color, ...COLORES.texto])].map((c) => `<button type="button" data-color="${c}" class="${c === o.color ? "activo" : ""}" style="--c:${c}" aria-label="Color ${c}"></button>`).join("")}</span>
        <button type="button" class="boton chico" data-prop="escribir">Escribir</button>`;
    } else if (o.tipo === "tapar" || o.tipo === "resaltar") {
      html += `<span class="muestras">${[...new Set([o.color, ...COLORES[o.tipo]])].map((c) => `<button type="button" data-color="${c}" class="${c === o.color ? "activo" : ""}" style="--c:${c}" aria-label="Color ${c}"></button>`).join("")}</span>`;
    }
    if (paginas.length > 1 && !objetos().some((x) => x.vinculo === o.id)) {
      html += `<button type="button" class="boton chico" data-prop="repetir" title="Pone una copia en el mismo lugar de cada página">${IC.duplicar} Repetir en todas las páginas</button>`;
    }
    html += `<button type="button" class="boton chico peligro" data-prop="quitar">${IC.borrar} Eliminar</button>`;
    caja2.innerHTML = html;
  }

  caja.addEventListener("change", (e) => {
    const o = sel && est && buscar(sel);
    if (e.target.matches("[data-imagen]")) { const f = e.target.files[0]; e.target.value = ""; if (f) ponerImagen(f); return; }
    if (!o) return;
    if (e.target.dataset.prop === "fuente") o.fuente = e.target.value;
    if (e.target.dataset.prop === "tam") o.tam = Math.min(200, Math.max(4, Number(e.target.value) || o.tam));
    pintarObjetos();
  });
  caja.addEventListener("input", (e) => {
    const o = sel && est && buscar(sel);
    if (o && e.target.dataset.prop === "tam" && Number(e.target.value) >= 4) { o.tam = Math.min(200, Number(e.target.value)); pintarObjetos(); }
  });

  caja.addEventListener("click", async (e) => {
    if (actual < 0) return;
    const t = e.target.closest("button");
    if (!t) return;
    if (t.matches("[data-volver]")) return pintarPaginas();
    if (t.matches("[data-ant]")) { actual--; sel = null; return pintarEditor(); }
    if (t.matches("[data-sig]")) { actual++; sel = null; return pintarEditor(); }
    if (t.dataset.herr) return elegirHerr(t.dataset.herr);
    const o = sel && buscar(sel);
    if (t.dataset.color && o) { o.color = t.dataset.color; pintarObjetos(); pintarProps(); return; }
    if (!o) return;
    if (t.dataset.prop === "negrita") { o.negrita = !o.negrita; pintarObjetos(); pintarProps(); }
    if (t.dataset.prop === "quitar") quitar(o.id);
    if (t.dataset.prop === "escribir") editarTexto(o.id);
    if (t.dataset.prop === "repetir") repetir(o);
  });

  // Copia el elemento en el mismo lugar (proporcional al tamaño de cada hoja) de las demás páginas
  async function repetir(o) {
    const [sx0, sy0, sx1, sy1] = est.pag.view;
    const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2, w = o.x1 - o.x0, h = o.y1 - o.y0;
    let n = 0;
    for (let i = 0; i < paginas.length; i++) {
      if (i === actual) continue;
      const [tx0, ty0, tx1, ty1] = (await doc.pdf.getPage(paginas[i].origen + 1)).view;
      const nx = tx0 + ((cx - sx0) / (sx1 - sx0)) * (tx1 - tx0), ny = ty0 + ((cy - sy0) / (sy1 - sy0)) * (ty1 - ty0);
      paginas[i].objetos.push({ ...o, id: sigId++, x0: nx - w / 2, x1: nx + w / 2, y0: ny - h / 2, y1: ny + h / 2 });
      n++;
    }
    resumen();
    aviso(`Listo: se puso en ${n} página${n === 1 ? "" : "s"} más. Revísalas con las flechas de arriba.`);
  }

  async function elegirHerr(h) {
    if (h === "firma") return ponerFirma();
    if (h === "imagen") return $("[data-imagen]", caja).click();
    if (h === "fecha") {
      const tam = 12;
      const c = centroVisible(tam * est.k * 5, tam * est.k * ALTO_LINEA);
      const o = { tipo: "texto", texto: fechaHoy(), tam, fuente: "sans", negrita: false, color: "#111111" };
      deCaja(o, c);
      agregar(o);
      return elegirHerr("mover");
    }
    if (h === "editar" && !avisoTexto) {
      avisoTexto = true;
      await dialogo({
        titulo: "Cambiar texto existente (experimental)",
        html: `<p>ENOCH no reescribe el texto original del PDF: <b>lo tapa con un recuadro del color del fondo y escribe encima</b> el texto nuevo con una letra parecida (Helvetica, Times o Courier).</p>
          <p class="aviso-solo">${ICONOS.alerta}<span><b>Puede no quedar igual.</b> La letra, el tamaño o el fondo pueden notarse distintos, sobre todo con fuentes especiales, fondos con dibujos o fotos. En PDF escaneados no hay texto que detectar: usa «Tapar» y «Texto».</span></p>
          <p>El texto original sigue dentro del archivo, debajo del recuadro. Si es información privada, activa <b>«Borrar de verdad lo tapado»</b> antes de descargar.</p>`,
        botones: [{ texto: "Entendido", valor: true, tipo: "primario" }],
      });
    }
    herr = h;
    $$("[data-herr]", caja).forEach((b) => b.classList.toggle("activo", b.dataset.herr === h));
    const capa = $("[data-capa]", caja);
    if (capa) capa.dataset.herr = h;
    $$(".linea-pdf", caja).forEach((n) => n.remove());
    if (h === "editar" && est) mostrarLineas();
    pintarProps();
  }

  // ------------------------------------------------ firma e imagen
  async function ponerFirma() {
    const url = await dialogoFirma();
    if (!url) return;
    const img = await cargarImagen(url);
    const ancho = Math.min(est.vp.width * 0.35, 260);
    const alto = ancho * (img.naturalHeight / img.naturalWidth);
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    const o = { tipo: "imagen", url: URL.createObjectURL(new Blob([bytes], { type: "image/png" })), bytes, formato: "png", firma: true };
    deCaja(o, centroVisible(ancho, alto));
    agregar(o);
    elegirHerr("mover");
  }

  async function ponerImagen(archivo) {
    try {
      let bytes, formato;
      const ext = extension(archivo.name);
      if (ext === "png" || ext === "jpg" || ext === "jpeg") {
        bytes = new Uint8Array(await archivo.arrayBuffer());
        formato = ext === "png" ? "png" : "jpg";
      } else {
        const bmp = await decodificarImagen(archivo);
        const c = Object.assign(document.createElement("canvas"), { width: bmp.width, height: bmp.height });
        c.getContext("2d").drawImage(bmp, 0, 0);
        bmp.close?.();
        bytes = new Uint8Array(await (await lienzoABlob(c, "image/png")).arrayBuffer());
        formato = "png";
      }
      const url = URL.createObjectURL(new Blob([bytes], { type: formato === "png" ? "image/png" : "image/jpeg" }));
      const img = await cargarImagen(url);
      const ancho = Math.min(est.vp.width * 0.45, img.naturalWidth);
      const o = { tipo: "imagen", url, bytes, formato };
      deCaja(o, centroVisible(ancho, ancho * (img.naturalHeight / img.naturalWidth)));
      agregar(o);
      elegirHerr("mover");
    } catch (e) {
      aviso("No pude abrir esa imagen.", "mal");
    }
  }

  // ------------------------------------------------ «Cambiar texto»: líneas del PDF que se pueden tocar
  async function mostrarLineas() {
    const capa = $("[data-capa]", caja);
    if (!est.lineas) est.lineas = (await lineasDePagina(est.pag, est.base)).filter((l) => !l.vertical && l.w > 1);
    if (herr !== "editar") return;
    $$(".linea-pdf", capa).forEach((n) => n.remove());
    if (!est.lineas.length) aviso("No encontré texto en esta página. Si es escaneada, usa «Tapar» y «Texto».");
    est.lineas.forEach((l, i) => {
      const n = el(`<div class="linea-pdf" data-linea="${i}" title="Clic para cambiar este texto"></div>`);
      Object.assign(n.style, { left: `${l.x * est.k - 2}px`, top: `${l.y * est.k - 2}px`, width: `${l.w * est.k + 4}px`, height: `${l.h * est.k + 4}px` });
      capa.prepend(n);
    });
  }

  // Color del fondo (alrededor) y de la letra (lo más oscuro) leídos del dibujo de la página
  function coloresDe(l) {
    const ctx = $("canvas", caja).getContext("2d", { willReadFrequently: true });
    const s = est.k * est.dpr;
    const x = Math.max(0, Math.floor(l.x * s) - 3), y = Math.max(0, Math.floor(l.y * s) - 3);
    const w = Math.max(1, Math.ceil(l.w * s) + 6), h = Math.max(1, Math.ceil(l.h * s) + 6);
    const d = ctx.getImageData(x, y, w, h).data;
    const borde = [], tinta = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const p = (j * w + i) * 4, lum = d[p] * 0.3 + d[p + 1] * 0.59 + d[p + 2] * 0.11;
      if (i < 2 || j < 2 || i >= w - 2 || j >= h - 2) borde.push([d[p], d[p + 1], d[p + 2], lum]);
      else tinta.push([d[p], d[p + 1], d[p + 2], lum]);
    }
    const hex = ([r, g, b]) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
    // Fondo: el color más común del borde (mediana por luminosidad)
    borde.sort((a, b) => a[3] - b[3]);
    const fondo = borde[Math.floor(borde.length * 0.6)] || [255, 255, 255];
    tinta.sort((a, b) => a[3] - b[3]);
    const letra = tinta.length && Math.abs(tinta[0][3] - fondo[3]) > 40 ? tinta[Math.floor(tinta.length * 0.02)] : [17, 17, 17];
    return { fondo: hex(fondo), letra: hex(letra) };
  }

  function cambiarLinea(i) {
    const l = est.lineas[i];
    const { fondo, letra } = coloresDe(l);
    const tapa = { tipo: "tapar", color: fondo, auto: true };
    const margen = l.tam * 0.08;
    deCaja(tapa, { l: (l.x - margen) * est.k, t: (l.y - margen) * est.k, w: (l.w + margen * 2) * est.k, h: (l.h + margen * 2) * est.k });
    agregar(tapa);
    const f = FUENTES[l.familia] || FUENTES.sans;
    const texto = { tipo: "texto", texto: l.texto, tam: l.tam, fuente: l.familia in FUENTES ? l.familia : "sans", negrita: l.negrita, color: letra };
    // La línea base del texto nuevo coincide con la del original
    const arriba = (l.base - f.base * l.tam) * est.k;
    deCaja(texto, { l: l.x * est.k, t: arriba, w: l.w * est.k, h: l.tam * ALTO_LINEA * est.k });
    const o = agregar(texto, true);
    tapa.vinculo = o.id;
    resumen();
    $$(".linea-pdf", caja)[est.lineas.length - 1 - i]?.remove();
  }

  // ------------------------------------------------ ratón y dedo sobre la hoja
  caja.addEventListener("pointerdown", (e) => {
    if (actual < 0 || !est) return;
    const capa = e.target.closest("[data-capa]");
    if (!capa || e.button > 0) return;
    const rc = capa.getBoundingClientRect();
    const px = e.clientX - rc.left, py = e.clientY - rc.top;
    const nodo = e.target.closest(".obj");

    if (nodo) {
      const o = buscar(Number(nodo.dataset.id));
      if (!o) return;
      if (nodo.classList.contains("escribiendo")) return;
      if (sel !== o.id) seleccionar(o.id);
      e.preventDefault();
      const redim = e.target.classList.contains("asa");
      const c0 = { l: parseFloat(nodo.style.left), t: parseFloat(nodo.style.top), w: parseFloat(nodo.style.width), h: parseFloat(nodo.style.height) };
      const proporcion = c0.h / c0.w;
      let movido = false;
      const mover = (ev) => {
        const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY;
        if (Math.abs(dx) + Math.abs(dy) > 2) movido = true;
        const c = { ...c0 };
        if (redim) {
          c.w = Math.max(8, c0.w + dx);
          c.h = o.tipo === "imagen" ? c.w * proporcion : Math.max(6, c0.h + dy);
        } else { c.l = c0.l + dx; c.t = c0.t + dy; }
        Object.assign(nodo.style, { left: `${c.l}px`, top: `${c.t}px`, width: `${c.w}px`, height: `${c.h}px` });
        colocarInterior(nodo, c, giroDe(o), o.tipo === "texto");
        deCaja(o, c);
      };
      const soltar = () => {
        removeEventListener("pointermove", mover);
        removeEventListener("pointerup", soltar);
        if (!movido && o.tipo === "texto" && nodo.dataset.clics === "1") editarTexto(o.id);
        nodo.dataset.clics = "1";
        setTimeout(() => { nodo.dataset.clics = ""; }, 400);
      };
      addEventListener("pointermove", mover);
      addEventListener("pointerup", soltar);
      return;
    }

    const linea = e.target.closest(".linea-pdf");
    if (linea && herr === "editar") { e.preventDefault(); return cambiarLinea(Number(linea.dataset.linea)); }

    if (herr === "texto") {
      e.preventDefault();
      const tam = 14;
      const o = { tipo: "texto", texto: "", tam, fuente: "sans", negrita: false, color: "#111111" };
      deCaja(o, { l: px, t: py - tam * est.k * 0.6, w: tam * est.k, h: tam * est.k * ALTO_LINEA });
      agregar(o, true);
      herr = "mover";
      $$("[data-herr]", caja).forEach((b) => b.classList.toggle("activo", b.dataset.herr === "mover"));
      capa.dataset.herr = "mover";
      return;
    }

    if (herr === "tapar" || herr === "resaltar") {
      e.preventDefault();
      const marco = el(`<div class="obj obj-${herr} dibujando"><div class="obj-int" style="background:${herr === "tapar" ? "#fff" : COLORES.resaltar[0]}"></div></div>`);
      capa.append(marco);
      let c = { l: px, t: py, w: 0, h: 0 };
      const mover = (ev) => {
        const x = ev.clientX - rc.left, y = ev.clientY - rc.top;
        c = { l: Math.min(px, x), t: Math.min(py, y), w: Math.abs(x - px), h: Math.abs(y - py) };
        Object.assign(marco.style, { left: `${c.l}px`, top: `${c.t}px`, width: `${c.w}px`, height: `${c.h}px` });
        Object.assign(marco.firstChild.style, { width: "100%", height: "100%" });
      };
      const soltar = () => {
        removeEventListener("pointermove", mover);
        removeEventListener("pointerup", soltar);
        marco.remove();
        if (c.w < 4 || c.h < 4) return;
        const o = { tipo: herr, color: herr === "tapar" ? "#ffffff" : COLORES.resaltar[0] };
        deCaja(o, c);
        agregar(o);
      };
      addEventListener("pointermove", mover);
      addEventListener("pointerup", soltar);
      return;
    }
    seleccionar(null);
  });

  addEventListener("keydown", (e) => {
    if (actual < 0 || !sel || !raiz.isConnected || raiz.closest("[hidden]")) return;
    if (document.activeElement?.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); quitar(sel); }
    if (e.key === "Escape") seleccionar(null);
  });

  // Si cambia el ancho de la ventana se vuelve a dibujar la página a su medida
  let pendiente = 0;
  new ResizeObserver(() => {
    if (actual < 0 || !est) return;
    clearTimeout(pendiente);
    pendiente = setTimeout(() => {
      const ancho = Math.max(260, Math.min(920, $("[data-escenario]", caja)?.clientWidth - 24));
      if (Math.abs(ancho - est.vp.width) > 30) pintarEditor();
    }, 250);
  }).observe(caja);

  // ================================================ guardar
  $("[data-primario]", raiz).addEventListener("click", async () => {
    if (!doc || trabajando) return;
    document.activeElement?.blur?.();
    trabajando = true;
    resumen();
    const deVerdad = $("[data-verdad] input", raiz).checked && !$("[data-verdad]", raiz).hidden;
    try {
      const blob = await guardar(deVerdad);
      const nombre = `${partes(doc.archivo.name).base} (${firmar ? "firmado" : "editado"}).pdf`;
      descargar(blob, nombre);
      guardado = huella();
      aviso(`Se descargó «${nombre}».`);
    } catch (e) {
      aviso(e instanceof ErrorProtegido ? "Este PDF está protegido: desbloquéalo primero en «Proteger»." : `No se pudo guardar: ${e.message}`, "mal");
    }
    progreso(raiz, null);
    trabajando = false;
    resumen();
  });

  async function guardar(deVerdad) {
    const origen = await cargar(doc.bytes);
    for (const p of origen.getPages()) for (const k of ["PieceInfo", "Thumb"]) p.node.delete(PDFName.of(k));
    const salida = await PDFDocument.create();
    const fuentes = new Map();
    const fuente = async (fam, negrita) => {
      const id = FUENTES[fam].pdf[negrita ? 1 : 0];
      if (!fuentes.has(id)) fuentes.set(id, await salida.embedFont(id));
      return fuentes.get(id);
    };
    const imagenes = new Map();

    for (let i = 0; i < paginas.length; i++) {
      const p = paginas[i];
      progreso(raiz, i / paginas.length);
      $("[data-resumen]", raiz).textContent = `Guardando página ${i + 1} de ${paginas.length}…`;
      let hoja, mapa = (x, y) => [x, y], ajuste = 0, giroBase;
      const tapar = deVerdad && p.objetos.some((o) => o.tipo === "tapar");
      if (tapar) {
        // La página se vuelve imagen con los recuadros ya pintados: lo tapado desaparece de verdad
        const pag = await doc.pdf.getPage(p.origen + 1);
        const vpO = pag.getViewport({ scale: 1 });
        const escala = Math.min(2.5, 4000 / Math.max(vpO.width, vpO.height));
        const vpR = pag.getViewport({ scale: escala });
        const c = Object.assign(document.createElement("canvas"), { width: Math.round(vpR.width), height: Math.round(vpR.height) });
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        await pag.render({ canvasContext: ctx, viewport: vpR }).promise;
        for (const o of p.objetos.filter((x) => x.tipo === "tapar")) {
          const [ax, ay] = vpR.convertToViewportPoint(o.x0, o.y0), [bx, by] = vpR.convertToViewportPoint(o.x1, o.y1);
          ctx.fillStyle = o.color;
          ctx.fillRect(Math.min(ax, bx) - 1, Math.min(ay, by) - 1, Math.abs(bx - ax) + 2, Math.abs(by - ay) + 2);
        }
        const jpg = await salida.embedJpg(new Uint8Array(await (await lienzoABlob(c, "image/jpeg", 0.9)).arrayBuffer()));
        hoja = salida.addPage([vpO.width, vpO.height]);
        hoja.drawImage(jpg, { x: 0, y: 0, width: vpO.width, height: vpO.height });
        mapa = (x, y) => { const [dx, dy] = vpO.convertToViewportPoint(x, y); return [dx, vpO.height - dy]; };
        ajuste = pag.rotate;
        giroBase = 0;
      } else {
        [hoja] = await salida.copyPages(origen, [p.origen]);
        salida.addPage(hoja);
        giroBase = hoja.getRotation().angle;
      }

      for (const o0 of p.objetos) {
        if (tapar && o0.tipo === "tapar") continue;
        const [ax, ay] = mapa(o0.x0, o0.y0), [bx, by] = mapa(o0.x1, o0.y1);
        const o = { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
        const a = (((o0.ang - ajuste) % 360) + 360) % 360;
        if (o0.tipo === "tapar" || o0.tipo === "resaltar") {
          hoja.drawRectangle({
            x: o.x0, y: o.y0, width: o.x1 - o.x0, height: o.y1 - o.y0, color: hexRgb(o0.color),
            ...(o0.tipo === "resaltar" ? { opacity: 0.45, blendMode: BlendMode.Multiply } : {}),
          });
        } else if (o0.tipo === "imagen") {
          // Una imagen repetida en muchas páginas se incrusta una sola vez
          if (!imagenes.has(o0.bytes)) imagenes.set(o0.bytes, o0.formato === "png" ? await salida.embedPng(o0.bytes) : await salida.embedJpg(o0.bytes));
          const an = ancla(o, a);
          hoja.drawImage(imagenes.get(o0.bytes), { x: an.x, y: an.y, width: an.w, height: an.h, rotate: degrees(a) });
        } else if (o0.tipo === "texto" && o0.texto.trim()) {
          const f = await fuente(o0.fuente, o0.negrita);
          const an = ancla(o, a);
          o0.texto.split("\n").forEach((linea, j) => {
            const desdeArriba = FUENTES[o0.fuente].base * o0.tam + j * o0.tam * ALTO_LINEA;
            const [x, y] = local(o, a, 0, an.h - desdeArriba);
            hoja.drawText(textoSeguro(linea, f), { x, y, size: o0.tam, font: f, color: hexRgb(o0.color), rotate: degrees(a) });
          });
        }
      }
      hoja.setRotation(degrees((giroBase + p.giro) % 360));
      await pausa();
    }
    progreso(raiz, 0.97);
    const bytes = await salida.save({ useObjectStreams: true });
    return new Blob([bytes], { type: "application/pdf" });
  }

  // ------------------------------------------------ eventos generales
  raiz.addEventListener("change", (e) => {
    if (e.target.matches("[data-agregar]")) { abrir([...e.target.files]); e.target.value = ""; }
  });
  $("[data-limpiar]", raiz).addEventListener("click", async () => {
    if (doc && cambios() && !(await dialogo({ titulo: "Quitar PDF", texto: "Tienes cambios sin descargar. ¿Los descarto?", botones: [{ texto: "Cancelar", valor: false, tipo: "fantasma" }, { texto: "Descartar", valor: true, tipo: "primario" }] }))) return;
    cerrar();
    vacio();
  });
  soltarEn(raiz, (a) => abrir(a));
  addEventListener("beforeunload", (e) => { if (doc && cambios()) e.preventDefault(); });

  vacio();
}

// ------------------------------------------------ utilidades de imagen
function cargarImagen(url) {
  return new Promise((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = mal;
    i.src = url;
  });
}

// Diálogo para dibujar la firma (o subir una imagen de ella). Devuelve una URL PNG recortada.
async function dialogoFirma() {
  let lienzo, trazos = 0, colorTinta = "#111111";
  const valor = await dialogo({
    titulo: "Tu firma",
    texto: "Dibújala con el mouse o con el dedo. Se guarda solo mientras esta página esté abierta.",
    html: `<div class="firma-lienzo"><canvas width="720" height="240"></canvas><span class="firma-linea"></span></div>
      <div class="firma-opciones">
        <span class="muestras">${["#111111", "#1d4ed8"].map((c, i) => `<button type="button" data-tinta="${c}" class="${i ? "" : "activo"}" style="--c:${c}" aria-label="Tinta ${c}"></button>`).join("")}</span>
        <button type="button" class="boton chico fantasma" data-borrar-firma>Borrar</button>
        <label class="boton chico">Subir imagen<input type="file" accept="image/*" hidden data-subir-firma></label>
        ${firmaGuardada ? `<button type="button" class="boton chico" data-anterior>Usar la anterior</button>` : ""}
      </div>`,
    botones: [{ texto: "Cancelar", valor: null, tipo: "fantasma" }, { texto: "Usar firma", valor: "ok", tipo: "primario" }],
    alAbrir: (d) => {
      lienzo = $("canvas", d);
      const ctx = lienzo.getContext("2d");
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      let ultimo = null;
      const punto = (e) => {
        const r = lienzo.getBoundingClientRect();
        return [(e.clientX - r.left) * (lienzo.width / r.width), (e.clientY - r.top) * (lienzo.height / r.height)];
      };
      lienzo.addEventListener("pointerdown", (e) => { lienzo.setPointerCapture(e.pointerId); ultimo = punto(e); trazos++; });
      lienzo.addEventListener("pointermove", (e) => {
        if (!ultimo) return;
        const p = punto(e);
        ctx.strokeStyle = colorTinta;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(...ultimo);
        ctx.lineTo(...p);
        ctx.stroke();
        ultimo = p;
      });
      lienzo.addEventListener("pointerup", () => (ultimo = null));
      lienzo.addEventListener("pointercancel", () => (ultimo = null));
      d.addEventListener("click", (e) => {
        const t = e.target.closest("button");
        if (!t) return;
        if (t.dataset.tinta) { colorTinta = t.dataset.tinta; $$("[data-tinta]", d).forEach((b) => b.classList.toggle("activo", b === t)); }
        if (t.matches("[data-borrar-firma]")) { ctx.clearRect(0, 0, lienzo.width, lienzo.height); trazos = 0; }
        if (t.matches("[data-anterior]")) { d.dataset.anterior = "1"; d.close("1"); }
      });
      $("[data-subir-firma]", d).addEventListener("change", async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const img = await cargarImagen(URL.createObjectURL(f));
        ctx.clearRect(0, 0, lienzo.width, lienzo.height);
        const k = Math.min(lienzo.width / img.naturalWidth, lienzo.height / img.naturalHeight);
        ctx.drawImage(img, (lienzo.width - img.naturalWidth * k) / 2, (lienzo.height - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
        quitarFondoBlanco(ctx, lienzo);
        trazos = 1;
      });
    },
  });
  if (lienzo?.closest("dialog")?.dataset.anterior === "1") return firmaGuardada;
  if (valor !== "ok") return null;
  if (!trazos) { aviso("No dibujaste ninguna firma."); return null; }
  const url = recortar(lienzo);
  if (url) firmaGuardada = url;
  return url;
}

// Las fotos de firmas en papel: lo casi blanco se vuelve transparente
function quitarFondoBlanco(ctx, c) {
  const datos = ctx.getImageData(0, 0, c.width, c.height);
  const d = datos.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
    if (lum > 200) d[i + 3] = 0;
    else if (lum > 150) d[i + 3] = Math.round(d[i + 3] * (200 - lum) / 50);
  }
  ctx.putImageData(datos, 0, 0);
}

// Recorta la firma a lo dibujado (con un pequeño margen)
function recortar(c) {
  const ctx = c.getContext("2d");
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (d[(y * c.width + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return null;
  const m = 6;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(c.width - 1, x1 + m); y1 = Math.min(c.height - 1, y1 + m);
  const r = Object.assign(document.createElement("canvas"), { width: x1 - x0 + 1, height: y1 - y0 + 1 });
  r.getContext("2d").drawImage(c, x0, y0, r.width, r.height, 0, 0, r.width, r.height);
  return r.toDataURL("image/png");
}
