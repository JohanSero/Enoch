// Lectura de documentos para «Detectar nombres»: texto del PDF → OCR (Tesseract, español).
// Port de Nombres.cs / Pdf.cs (Layout) de ENOCH de escritorio.
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { extension } from "./util.js";
import { nombresDibujados } from "./vectores.js";
import { disparador } from "./nombres.js";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const BASE = new URL(import.meta.env.BASE_URL, location.href).href;

// Abre un PDF; doc.cerrar() libera la memoria (en pdf.js 6 se destruye la tarea de carga)
export async function abrirPdf(datos) {
  const tarea = pdfjs.getDocument({
    data: datos,
    cMapUrl: BASE + "pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: BASE + "pdfjs/standard_fonts/",
    wasmUrl: BASE + "pdfjs/wasm/",
    iccUrl: BASE + "pdfjs/iccs/",
    isEvalSupported: false,
    // Conserva el nombre real de cada fuente (negrita, Times, Courier…) para «Cambiar texto» y Markdown
    fontExtraProperties: true,
  });
  const doc = await tarea.promise;
  doc.cerrar = () => tarea.destroy();
  return doc;
}

// Página como lienzo, con el lado mayor de «lado» píxeles
export async function dibujarPagina(pagina, lado, fondo = "#ffffff") {
  const base = pagina.getViewport({ scale: 1 });
  const escala = lado / Math.max(base.width, base.height);
  const vista = pagina.getViewport({ scale: escala });
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(vista.width));
  lienzo.height = Math.max(1, Math.round(vista.height));
  const ctx = lienzo.getContext("2d");
  ctx.fillStyle = fondo;
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  await pagina.render({ canvasContext: ctx, viewport: vista }).promise;
  return lienzo;
}

export const lienzoABlob = (lienzo, tipo = "image/jpeg", calidad = 0.85) =>
  new Promise((r) => lienzo.toBlob(r, tipo, calidad));

// Miniatura de la primera página (o de la imagen)
export async function miniatura(archivo, lado = 360) {
  const ext = extension(archivo.name);
  if (ext === "pdf") {
    const doc = await abrirPdf(new Uint8Array(await archivo.arrayBuffer()));
    try {
      const lienzo = await dibujarPagina(await doc.getPage(1), lado);
      return URL.createObjectURL(await lienzoABlob(lienzo));
    } finally {
      doc.cerrar();
    }
  }
  if (/^(jpe?g|png|gif|webp|avif|bmp|svg)$/.test(ext)) return URL.createObjectURL(archivo);
  return null;
}

// ------------------------------------------------ texto con posiciones → segmentos (líneas)
// Seg: { texto, tam, x, y } (y crece hacia arriba, como en el PDF)
function construirSegs(piezas) {
  const gl = piezas.filter((g) => g.tam > 0.5 && g.t).sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas = [];
  let cur = null, curY = 0, curTam = 0;
  for (const g of gl) {
    if (cur && Math.abs(g.y - curY) <= 0.4 * Math.max(g.tam, curTam)) { cur.push(g); curTam = Math.max(curTam, g.tam); }
    else { cur = [g]; lineas.push(cur); curY = g.y; curTam = g.tam; }
  }
  const segs = [];
  for (const linea of lineas) {
    linea.sort((a, b) => a.x - b.x);
    let grupo = [], ultima = null;
    for (const g of linea) {
      const espacio = g.t.trim() === "";
      if (ultima && !espacio) {
        const hueco = g.x - (ultima.x + ultima.w);
        const tam = Math.max(ultima.tam, g.tam), razon = g.tam / ultima.tam;
        if (hueco > 2.5 * tam || hueco < -1.5 * tam || razon > 1.35 || razon < 1 / 1.35) { volcar(grupo, segs); grupo = []; }
      }
      grupo.push(g);
      if (!espacio) ultima = g;
    }
    volcar(grupo, segs);
  }
  return segs;
}

function volcar(grupo, segs) {
  const tinta = grupo.filter((g) => g.t.trim());
  if (!tinta.length) return;
  // Si el texto viene letra por letra (títulos espaciados), el espacio se decide por la mediana de los huecos
  const porLetra = tinta.reduce((s, g) => s + g.t.length, 0) / tinta.length < 1.6;
  const huecos = [];
  for (let i = 1; i < grupo.length; i++) {
    if (!grupo[i].t.trim() || !grupo[i - 1].t.trim()) continue;
    huecos.push(grupo[i].x - (grupo[i - 1].x + grupo[i - 1].w));
  }
  huecos.sort((a, b) => a - b);
  const mediana = huecos.length ? Math.max(0, huecos[huecos.length >> 1]) : 0;
  let s = "", ultima = null;
  for (const g of grupo) {
    if (!g.t.trim()) { if (s && !s.endsWith(" ")) s += " "; ultima = null; continue; }
    if (ultima) {
      const hueco = g.x - (ultima.x + ultima.w), tam = Math.max(ultima.tam, g.tam);
      const umbral = porLetra ? mediana + 0.18 * tam : 0.12 * tam;
      if (hueco > umbral && !s.endsWith(" ") && !g.t.startsWith(" ")) s += " ";
    }
    s += g.t;
    ultima = g;
  }
  const texto = s.replace(/\s+/g, " ").trim();
  if (!texto) return;
  const tams = tinta.map((g) => g.tam).sort((a, b) => a - b);
  segs.push({ texto, tam: tams[tams.length >> 1], x: tinta[0].x, y: tinta[0].y });
}

async function textoPdf(doc, paginas = 2) {
  const segs = [];
  for (let p = 1; p <= Math.min(paginas, doc.numPages); p++) {
    const pagina = await doc.getPage(p);
    const tc = await pagina.getTextContent();
    const piezas = tc.items
      .filter((it) => typeof it.str === "string" && it.str.length)
      .map((it) => {
        const [a, b, c, d, e, f] = it.transform;
        return { t: it.str, x: e, y: f, tam: Math.hypot(c, d) || Math.hypot(a, b), w: it.width };
      });
    segs.push(...construirSegs(piezas));
  }
  return segs;
}

// Capas de Illustrator (contenido opcional) y cuánto dibujo tiene cada una en la primera página
async function capasPdf(doc) {
  const pagina = await doc.getPage(1);
  const config = await doc.getOptionalContentConfig();
  const nombres = new Map();
  try { for (const [id, g] of config) nombres.set(id, g?.name); } catch {}
  if (!nombres.size) return [];
  const ops = await pagina.getOperatorList();
  const { OPS } = pdfjs;
  const dibujo = new Set([OPS.constructPath, OPS.fill, OPS.eoFill, OPS.stroke, OPS.fillStroke, OPS.eoFillStroke,
    OPS.paintImageXObject, OPS.paintFormXObjectBegin, OPS.showText, OPS.paintInlineImageXObject].filter((x) => x !== undefined));
  const cuenta = new Map();
  const pila = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i];
    if (fn === OPS.beginMarkedContentProps) {
      const [tag, props] = ops.argsArray[i] || [];
      pila.push(tag === "OC" && props?.id ? props.id : null);
    } else if (fn === OPS.beginMarkedContent) pila.push(null);
    else if (fn === OPS.endMarkedContent) pila.pop();
    else if (dibujo.has(fn)) {
      const id = [...pila].reverse().find(Boolean);
      if (id) cuenta.set(id, (cuenta.get(id) || 0) + 1);
    }
  }
  return [...nombres].filter(([, n]) => n && n.trim()).map(([id, n]) => ({ titulo: n.trim(), ops: cuenta.get(id) || 0 }));
}

// ------------------------------------------------ OCR
let ocr = null;
async function motorOcr(alAvanzar) {
  if (!ocr) {
    ocr = (async () => {
      const { createWorker } = await import("tesseract.js");
      return createWorker("spa", 1, {
        workerPath: BASE + "ocr/worker.min.js",
        corePath: BASE + "ocr/core/",
        langPath: BASE + "ocr/lang",
        gzip: true,
        logger: (m) => m.status === "recognizing text" && alAvanzar?.(m.progress),
      });
    })();
    ocr.catch(() => { ocr = null; });
  }
  return ocr;
}

async function lienzoDeImagen(archivo, lado = 2200) {
  const bmp = await createImageBitmap(archivo);
  const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}

async function leerOcr(lienzo) {
  const w = await motorOcr();
  const { data } = await w.recognize(lienzo, {}, { blocks: true, text: true });
  const segs = [];
  for (const b of data.blocks || [])
    for (const p of b.paragraphs || [])
      for (const l of p.lines || []) {
        const palabras = (l.words || []).filter((x) => x.text?.trim() && x.confidence > 20);
        if (!palabras.length) continue;
        const texto = palabras.map((x) => x.text).join(" ").replace(/\s+/g, " ").trim();
        const alto = palabras.reduce((s, x) => s + (x.bbox.y1 - x.bbox.y0), 0) / palabras.length;
        const { x0, y0, x1, y1 } = l.bbox;
        segs.push({
          texto, tam: alto, x: x0, y: -y0,
          // zona en la página (fracciones desde arriba a la izquierda), para ubicar nombres dibujados
          fx: x0 / lienzo.width, fy: y0 / lienzo.height, fw: (x1 - x0) / lienzo.width, fh: (y1 - y0) / lienzo.height,
        });
      }
  return segs;
}

// Texto de una página escaneada, por párrafos (para «PDF a Markdown»)
export async function ocrParrafos(lienzo, alAvanzar) {
  const w = await motorOcr(alAvanzar);
  const { data } = await w.recognize(lienzo, {}, { blocks: true, text: true });
  const parrafos = [];
  for (const b of data.blocks || [])
    for (const p of b.paragraphs || []) {
      const lineas = (p.lines || [])
        .map((l) => (l.words || []).filter((x) => x.text?.trim() && x.confidence > 30).map((x) => x.text).join(" ").trim())
        .filter(Boolean);
      if (lineas.length) parrafos.push(lineas);
    }
  return parrafos;
}

export const LEIBLES = ["pdf", "png", "jpg", "jpeg", "bmp", "webp", "gif"];

// DocText: { segs, capas, ocr, error }
export async function leerDocumento(archivo) {
  const d = { segs: [], capas: [], ocr: false, error: null };
  const ext = extension(archivo.name);
  let doc = null;
  try {
    if (ext === "pdf") {
      const bytes = new Uint8Array(await archivo.arrayBuffer());
      doc = await abrirPdf(bytes.slice()); // pdf.js se queda con su copia
      try { d.segs = await textoPdf(doc); } catch (e) { d.error = e.message; }
      try { d.capas = await capasPdf(doc); } catch {}
      if (d.segs.reduce((s, x) => s + (x.texto.match(/\p{L}/gu) || []).length, 0) >= 15) return d;
      const lienzo = await dibujarPagina(await doc.getPage(1), 2200);
      const o = await leerOcr(lienzo);
      if (o.length) { d.segs = o; d.ocr = true; }
      // Texto convertido a dibujo (contornos): se leen las letras por su forma
      try {
        const lineas = await nombresDibujados(bytes, d.segs, disparador);
        for (const linea of lineas.filter((l) => l.seg !== undefined)) {
          const seg = d.segs[linea.seg];
          seg.texto = linea.texto;
          seg.vector = linea;
        }
        // Nombres que el OCR no vio: se agregan como una línea nueva justo después del disparador
        for (const linea of lineas.filter((l) => l.despues !== undefined).sort((a, b) => b.despues - a.despues)) {
          const previo = d.segs[linea.despues];
          d.segs.splice(linea.despues + 1, 0, {
            texto: linea.texto, tam: linea.tam, x: previo.x, y: previo.y - 1,
            fx: 0, fy: linea.fy, fw: 1, fh: linea.fh, vector: linea,
          });
        }
      } catch (e) { console.warn("letras dibujadas", e); }
    } else {
      const o = await leerOcr(await lienzoDeImagen(archivo));
      if (o.length) { d.segs = o; d.ocr = true; }
    }
  } catch (e) {
    d.error = d.error || (/password/i.test(e?.name + e?.message) ? "protegido con contraseña" : e.message || String(e));
  } finally {
    doc?.cerrar();
  }
  return d;
}

export { pdfjs };
