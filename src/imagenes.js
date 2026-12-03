// Lectura y conversión de imágenes en el navegador.
import { extension } from "./util.js";

export const LEGIBLES = ["jpg", "jpeg", "png", "webp", "avif", "gif", "bmp", "tif", "tiff", "heic", "heif", "svg", "ico"];

async function desdeElementoImg(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1024, h = img.naturalHeight || 1024;
    return await createImageBitmap(img, { resizeWidth: w, resizeHeight: h });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Cualquier imagen → ImageBitmap (respeta la orientación de la foto)
export async function decodificarImagen(archivo) {
  const ext = extension(archivo.name);
  if (ext === "tif" || ext === "tiff") {
    const { default: UTIF } = await import("utif2");
    const buf = await archivo.arrayBuffer();
    const ifds = UTIF.decode(buf);
    const ifd = ifds.find((x) => x.width && x.height) || ifds[0];
    UTIF.decodeImage(buf, ifd, ifds);
    const rgba = UTIF.toRGBA8(ifd);
    return createImageBitmap(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, ifd.width * ifd.height * 4), ifd.width, ifd.height));
  }
  if (ext === "svg") return desdeElementoImg(archivo);
  try {
    return await createImageBitmap(archivo, { imageOrientation: "from-image" });
  } catch (e) {
    if (ext === "heic" || ext === "heif") {
      // Las fotos de iPhone solo las abre Safari; en los demás navegadores se usa un decodificador propio
      const { default: heic2any } = await import("heic2any");
      const png = await heic2any({ blob: archivo, toType: "image/png" });
      return createImageBitmap(Array.isArray(png) ? png[0] : png);
    }
    try { return await desdeElementoImg(archivo); } catch { throw e; }
  }
}

export const FORMATOS = {
  jpg: { nombre: "JPG", mime: "image/jpeg", ext: "jpg", calidad: true, nota: "Fotos. Liviano y compatible con todo." },
  png: { nombre: "PNG", mime: "image/png", ext: "png", calidad: false, nota: "Sin pérdida y con transparencia. Más pesado." },
  webp: { nombre: "WebP", mime: "image/webp", ext: "webp", calidad: true, nota: "Para la web: más liviano que JPG." },
  avif: { nombre: "AVIF", mime: "image/avif", ext: "avif", calidad: true, nota: "El más liviano. Tarda más en convertir." },
};

const soporte = {};
async function navegadorCodifica(mime) {
  if (mime in soporte) return soporte[mime];
  const c = document.createElement("canvas");
  c.width = c.height = 2;
  const b = await new Promise((r) => c.toBlob(r, mime, 0.8));
  return (soporte[mime] = !!b && b.type === mime);
}

// ImageBitmap → Blob en el formato elegido
export async function codificar(bmp, { formato, calidad = 0.85, lado = 0, fondo = "#ffffff" }) {
  const f = FORMATOS[formato];
  const k = lado ? Math.min(1, lado / Math.max(bmp.width, bmp.height)) : 1;
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (formato === "jpg") { g.fillStyle = fondo; g.fillRect(0, 0, w, h); }
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, 0, 0, w, h);

  if (formato === "avif" && !(await navegadorCodifica(f.mime))) {
    const { default: encode } = await import("@jsquash/avif/encode.js");
    const datos = g.getImageData(0, 0, w, h);
    const buf = await encode(datos, { quality: Math.round(calidad * 100), speed: 7 });
    return new Blob([buf], { type: f.mime });
  }
  const blob = await new Promise((r) => c.toBlob(r, f.mime, f.calidad ? calidad : undefined));
  if (!blob) throw new Error(`este navegador no puede crear ${f.nombre}`);
  return blob;
}
