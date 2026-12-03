// Motor de PDF en el navegador: unir PDF e imágenes y comprimir (equivalente a PdfMerge.cs).
import { PDFDocument, PDFName, PDFRawStream, PDFArray, PDFDict, PDFNumber, PDFRef, decodePDFRawStream } from "pdf-lib";
import { decodificarImagen } from "./imagenes.js";
import { extension, pausa } from "./util.js";

// Niveles de compresión (los mismos del .exe)
export const NIVELES = {
  ninguna: null,
  baja: { lado: 3300, calidad: 0.88 },
  media: { lado: 1750, calidad: 0.72 },
  alta: { lado: 1100, calidad: 0.5 },
};

export class ErrorProtegido extends Error {}

export async function cargar(bytes) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (/encrypt/i.test(e?.message || "") || e?.name === "EncryptedPDFError") throw new ErrorProtegido("protegido con contraseña");
    // Algunos PDF dañados se pueden abrir sin validar
    return PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
  }
}

// ------------------------------------------------ limpieza: datos ocultos y flujos sin comprimir
function quitarOcultos(doc) {
  const cat = doc.catalog;
  for (const k of ["Metadata", "PieceInfo"]) cat.delete(PDFName.of(k));
  for (const p of doc.getPages()) for (const k of ["PieceInfo", "Thumb", "LastModified", "Metadata"]) p.node.delete(PDFName.of(k));
  doc.setProducer("ENOCH · johansero.com");
}

// pdf-lib guarda todos los objetos que cargó aunque ya nadie los use (p. ej. la copia del .ai que
// Illustrator deja en PieceInfo). Se recorre el documento desde la raíz y se borra lo que quedó suelto.
function quitarHuerfanos(doc) {
  const ctx = doc.context;
  const vistos = new Set();
  const pila = [ctx.trailerInfo.Root, ctx.trailerInfo.Info, ctx.trailerInfo.Encrypt];
  while (pila.length) {
    const o = pila.pop();
    if (!o) continue;
    if (o instanceof PDFRef) {
      if (vistos.has(o.tag)) continue;
      vistos.add(o.tag);
      pila.push(ctx.lookup(o));
    } else if (o instanceof PDFDict) pila.push(...o.values());
    else if (o instanceof PDFArray) pila.push(...o.asArray());
    else if (o.dict instanceof PDFDict) pila.push(...o.dict.values());
  }
  for (const [ref] of ctx.enumerateIndirectObjects()) if (!vistos.has(ref.tag)) ctx.delete(ref);
}

function nombreDe(obj) { return obj instanceof PDFName ? obj.asString().slice(1) : null; }

function filtros(dict) {
  const f = dict.lookup(PDFName.of("Filter"));
  if (!f) return [];
  if (f instanceof PDFArray) return f.asArray().map((x) => nombreDe(dict.context.lookup(x)));
  return [nombreDe(f)];
}

function comprimirFlujosPlanos(doc) {
  const ctx = doc.context;
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || filtros(obj.dict).length || obj.contents.length < 64) continue;
    if (nombreDe(obj.dict.lookup(PDFName.of("Type"))) === "Metadata") continue;
    const nuevo = ctx.flateStream(obj.contents);
    for (const [k, v] of obj.dict.entries()) if (k.asString() !== "/Length" && k.asString() !== "/Filter") nuevo.dict.set(k, v);
    if (nuevo.contents.length < obj.contents.length) ctx.assign(ref, nuevo);
  }
}

// ------------------------------------------------ imágenes
function canalesDe(ctx, cs) {
  const espacio = ctx.lookup(cs);
  const n = nombreDe(espacio);
  if (n === "DeviceRGB" || n === "CalRGB") return 3;
  if (n === "DeviceGray" || n === "CalGray") return 1;
  if (espacio instanceof PDFArray) {
    const tipo = nombreDe(ctx.lookup(espacio.get(0)));
    if (tipo === "ICCBased") {
      const icc = ctx.lookup(espacio.get(1));
      const N = icc?.dict?.lookup(PDFName.of("N"));
      return N instanceof PDFNumber ? N.asNumber() : 0;
    }
    if (tipo === "CalRGB") return 3;
    if (tipo === "CalGray") return 1;
  }
  return 0; // CMYK, Indexed, Lab, Separation…: se dejan igual
}

// Deshace el filtro PNG (Predictor >= 10) de los flujos Flate
function quitarPredictor(datos, columnas, bpp) {
  const fila = columnas * bpp;
  const filas = Math.floor(datos.length / (fila + 1));
  const out = new Uint8Array(filas * fila);
  for (let y = 0; y < filas; y++) {
    const tipo = datos[y * (fila + 1)];
    const ent = y * (fila + 1) + 1, sal = y * fila, arriba = sal - fila;
    for (let x = 0; x < fila; x++) {
      const raw = datos[ent + x];
      const a = x >= bpp ? out[sal + x - bpp] : 0;
      const b = y > 0 ? out[arriba + x] : 0;
      const c = x >= bpp && y > 0 ? out[arriba + x - bpp] : 0;
      let v;
      switch (tipo) {
        case 1: v = raw + a; break;
        case 2: v = raw + b; break;
        case 3: v = raw + ((a + b) >> 1); break;
        case 4: { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = raw + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break; }
        default: v = raw;
      }
      out[sal + x] = v & 255;
    }
  }
  return out;
}

async function lienzoJpeg(fuente, ancho, alto, calidad) {
  const c = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(ancho, alto) : Object.assign(document.createElement("canvas"), { width: ancho, height: alto });
  const g = c.getContext("2d");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, ancho, alto);
  g.imageSmoothingQuality = "high";
  g.drawImage(fuente, 0, 0, ancho, alto);
  const blob = c.convertToBlob ? await c.convertToBlob({ type: "image/jpeg", quality: calidad }) : await new Promise((r) => c.toBlob(r, "image/jpeg", calidad));
  return new Uint8Array(await blob.arrayBuffer());
}

async function recomprimirImagen(ctx, obj, nivel) {
  const d = obj.dict;
  const W = d.lookup(PDFName.of("Width"))?.asNumber?.(), H = d.lookup(PDFName.of("Height"))?.asNumber?.();
  if (!W || !H || W * H > 60e6) return null;
  if (d.lookup(PDFName.of("ImageMask"))?.asBoolean?.() || d.lookup(PDFName.of("Decode")) || d.lookup(PDFName.of("Mask"))) return null;
  const f = filtros(d);
  const canales = canalesDe(ctx, d.get(PDFName.of("ColorSpace")));
  if (canales !== 1 && canales !== 3) return null;
  const k = Math.min(1, nivel.lado / Math.max(W, H));
  const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k));

  let fuente;
  if (f.length === 1 && f[0] === "DCTDecode") {
    try { fuente = await createImageBitmap(new Blob([obj.contents], { type: "image/jpeg" })); } catch { return null; }
  } else if (f.length === 1 && f[0] === "FlateDecode") {
    if (d.lookup(PDFName.of("BitsPerComponent"))?.asNumber?.() !== 8) return null;
    let datos;
    try { datos = decodePDFRawStream(obj).decode(); } catch { return null; }
    const parms = d.lookup(PDFName.of("DecodeParms"));
    const pred = parms instanceof PDFDict ? parms.lookup(PDFName.of("Predictor"))?.asNumber?.() || 1 : 1;
    if (pred >= 10) datos = quitarPredictor(datos, W, canales);
    else if (pred > 1) return null;
    if (datos.length < W * H * canales) return null;
    const rgba = new Uint8ClampedArray(W * H * 4);
    for (let i = 0, j = 0; i < W * H; i++, j += canales) {
      const o = i * 4;
      if (canales === 3) { rgba[o] = datos[j]; rgba[o + 1] = datos[j + 1]; rgba[o + 2] = datos[j + 2]; }
      else rgba[o] = rgba[o + 1] = rgba[o + 2] = datos[j];
      rgba[o + 3] = 255;
    }
    fuente = await createImageBitmap(new ImageData(rgba, W, H));
  } else return null;

  const jpeg = await lienzoJpeg(fuente, w, h, nivel.calidad);
  fuente.close?.();
  if (jpeg.length > obj.contents.length * 0.9) return null;
  const nuevo = ctx.stream(jpeg, { Type: "XObject", Subtype: "Image", Width: w, Height: h, ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "DCTDecode" });
  const smask = d.get(PDFName.of("SMask"));
  if (smask) nuevo.dict.set(PDFName.of("SMask"), smask);
  return nuevo;
}

async function reducirImagenes(doc, nivel, alAvanzar) {
  const ctx = doc.context;
  const objetos = ctx.enumerateIndirectObjects();
  const mascaras = new Set();
  for (const [, obj] of objetos) {
    const s = obj instanceof PDFRawStream ? obj.dict.get(PDFName.of("SMask")) : null;
    if (s instanceof PDFRef) mascaras.add(s.toString());
  }
  const imagenes = objetos.filter(([ref, obj]) => obj instanceof PDFRawStream && nombreDe(obj.dict.lookup(PDFName.of("Subtype"))) === "Image" && !mascaras.has(ref.toString()));
  for (let i = 0; i < imagenes.length; i++) {
    const [ref, obj] = imagenes[i];
    try {
      const nuevo = await recomprimirImagen(ctx, obj, nivel);
      if (nuevo) ctx.assign(ref, nuevo);
    } catch {}
    alAvanzar?.((i + 1) / imagenes.length);
    if (i % 4 === 3) await pausa();
  }
}

export async function comprimirDocumento(doc, nivelId, alAvanzar) {
  const nivel = NIVELES[nivelId];
  if (!nivel) return;
  quitarOcultos(doc);
  quitarHuerfanos(doc);
  await reducirImagenes(doc, nivel, alAvanzar);
  comprimirFlujosPlanos(doc);
}

// ------------------------------------------------ Comprimir un PDF
export async function comprimirPdf(archivo, nivelId, alAvanzar) {
  const doc = await cargar(new Uint8Array(await archivo.arrayBuffer()));
  await comprimirDocumento(doc, nivelId, (p) => alAvanzar?.(p * 0.9));
  const bytes = await doc.save({ useObjectStreams: true, addDefaultPage: false });
  alAvanzar?.(1);
  return new Blob([bytes], { type: "application/pdf" });
}

// ------------------------------------------------ Unir PDF e imágenes en un solo PDF
export const UNIBLES = ["pdf", "jpg", "jpeg", "png", "bmp", "gif", "webp", "avif", "tif", "tiff", "heic", "heif"];

// A4 en puntos: cada imagen ocupa una página con su proporción (lado mayor = alto de A4)
const LADO_PAGINA = 842;

async function agregarImagen(salida, archivo, nivel) {
  const ext = extension(archivo.name);
  let img;
  if (!nivel && (ext === "jpg" || ext === "jpeg")) img = await salida.embedJpg(await archivo.arrayBuffer());
  else if (!nivel && ext === "png") img = await salida.embedPng(await archivo.arrayBuffer());
  else {
    const bmp = await decodificarImagen(archivo);
    const lado = nivel?.lado ?? 4000;
    const k = Math.min(1, lado / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    img = await salida.embedJpg(await lienzoJpeg(bmp, w, h, nivel?.calidad ?? 0.92));
    bmp.close?.();
  }
  const k = LADO_PAGINA / Math.max(img.width, img.height);
  const pw = img.width * k, ph = img.height * k;
  const pagina = salida.addPage([pw, ph]);
  pagina.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
  return 1;
}

export async function unir(archivos, nivelId, alAvanzar) {
  const salida = await PDFDocument.create();
  const nivel = NIVELES[nivelId];
  const omitidos = [];
  let paginas = 0;
  for (let i = 0; i < archivos.length; i++) {
    const a = archivos[i];
    alAvanzar?.(i / archivos.length * 0.8, `Agregando ${i + 1} de ${archivos.length}: ${a.name}`);
    try {
      if (extension(a.name) === "pdf") {
        const doc = await cargar(new Uint8Array(await a.arrayBuffer()));
        // Datos privados de Illustrator y miniaturas: no se ven y pueden pesar decenas de MB por página
        for (const p of doc.getPages()) for (const k of ["PieceInfo", "Thumb"]) p.node.delete(PDFName.of(k));
        const copias = await salida.copyPages(doc, doc.getPageIndices());
        copias.forEach((p) => salida.addPage(p));
        paginas += copias.length;
      } else {
        paginas += await agregarImagen(salida, a, nivel);
      }
    } catch (e) {
      omitidos.push(`${a.name} (${e instanceof ErrorProtegido ? "protegido con contraseña" : "no se pudo leer"})`);
    }
    await pausa();
  }
  if (!paginas) throw new Error("ninguno de los archivos se pudo leer");
  if (nivel) {
    alAvanzar?.(0.8, "Comprimiendo…");
    await comprimirDocumento(salida, nivelId, (p) => alAvanzar?.(0.8 + p * 0.15, "Comprimiendo imágenes…"));
  }
  alAvanzar?.(0.96, "Guardando…");
  const bytes = await salida.save({ useObjectStreams: true });
  return { blob: new Blob([bytes], { type: "application/pdf" }), paginas, omitidos };
}
