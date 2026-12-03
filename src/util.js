import { iconoEnoch } from "./marca.js";

export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

export function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const pausa = () => new Promise((r) => setTimeout(r, 0));

export function peso(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

// Orden natural: «2» antes que «10»
const colador = new Intl.Collator("es", { numeric: true, sensitivity: "base" });
export const ordenNatural = (a, b) => colador.compare(a, b);

export function partes(nombre) {
  const i = nombre.lastIndexOf(".");
  return i > 0 ? { base: nombre.slice(0, i), ext: nombre.slice(i) } : { base: nombre, ext: "" };
}
export const extension = (nombre) => partes(nombre).ext.slice(1).toLowerCase();

export function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: nombre });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Empaca varios archivos en un ZIP (sin comprimir de nuevo lo que ya viene comprimido)
export async function empacarZip(archivos, alAvanzar) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const usados = new Set();
  for (const { nombre, blob } of archivos) {
    let n = nombre, k = 2;
    while (usados.has(n.toLowerCase())) { const p = partes(nombre); n = `${p.base} (${k++})${p.ext}`; }
    usados.add(n.toLowerCase());
    const yaComprimido = /\.(jpe?g|png|webp|avif|gif|heic|heif|mp4|mov|mp3|zip|rar|7z|docx|xlsx|pptx|pdf)$/i.test(n);
    zip.file(n, blob, { compression: yaComprimido ? "STORE" : "DEFLATE", date: blob.lastModified ? new Date(blob.lastModified) : new Date() });
  }
  return zip.generateAsync({ type: "blob", streamFiles: true }, (m) => alAvanzar?.(m.percent / 100));
}

// ------------------------------------------------ avisos flotantes
export function aviso(texto, tipo = "") {
  const caja = $(".avisos");
  const a = el(`<div class="aviso ${tipo}" role="status"></div>`);
  a.textContent = texto;
  caja.append(a);
  setTimeout(() => { a.style.transition = "opacity .4s"; a.style.opacity = "0"; setTimeout(() => a.remove(), 400); }, 4200);
}

// ------------------------------------------------ diálogos
// botones: [{ texto, valor, tipo: "primario" | "fantasma" | "" }]
export function dialogo({ titulo, html = "", texto = "", botones = [{ texto: "Entendido", valor: true, tipo: "primario" }], alAbrir }) {
  return new Promise((listo) => {
    const d = el(`<dialog><form method="dialog" class="dialogo">
      <h2></h2>${texto ? "<p></p>" : ""}${html}
      <div class="botones"></div></form></dialog>`);
    $("h2", d).textContent = titulo;
    if (texto) $("p", d).textContent = texto;
    const caja = $(".botones", d);
    botones.forEach((b, i) => {
      const btn = el(`<button class="boton ${b.tipo || ""}" value="${i}"></button>`);
      btn.textContent = b.texto;
      caja.append(btn);
    });
    document.body.append(d);
    alAbrir?.(d);
    d.addEventListener("close", () => {
      const i = d.returnValue === "" ? -1 : Number(d.returnValue);
      d.remove();
      listo(i >= 0 ? botones[i].valor : undefined);
    });
    d.showModal();
  });
}

export const confirmar = (titulo, texto, si = "Sí", no = "Cancelar") =>
  dialogo({ titulo, texto, botones: [{ texto: no, valor: false, tipo: "fantasma" }, { texto: si, valor: true, tipo: "primario" }] });

// ------------------------------------------------ zona para soltar archivos (también carpetas)
async function leerEntrada(entrada, salida) {
  if (entrada.isFile) {
    await new Promise((r) => entrada.file((f) => { salida.push(f); r(); }, r));
  } else if (entrada.isDirectory) {
    const lector = entrada.createReader();
    let lote;
    do {
      lote = await new Promise((r) => lector.readEntries(r, () => r([])));
      for (const e of lote) await leerEntrada(e, salida);
    } while (lote.length);
  }
}

export async function archivosDe(dataTransfer) {
  const items = [...(dataTransfer.items || [])].filter((i) => i.kind === "file");
  const entradas = items.map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entradas.length) return [...dataTransfer.files];
  const salida = [];
  for (const e of entradas) await leerEntrada(e, salida);
  return salida;
}

export function zonaSoltar({ titulo, enlace = "o haz clic para buscarlos", tipos, accept = "", alRecibir, compacta = false }) {
  const z = el(`<label class="soltar${compacta ? " compacta" : ""}">
      ${compacta ? "" : `<span class="soltar-icono">${iconoEnoch()}</span>`}
      <strong></strong><span class="enlace"></span><span class="mono"></span>
      <input type="file" multiple ${accept ? `accept="${accept}"` : ""}>
    </label>`);
  $("strong", z).textContent = titulo;
  $(".enlace", z).textContent = enlace;
  $(".mono", z).textContent = tipos;
  const input = $("input", z);
  input.addEventListener("change", () => { if (input.files.length) alRecibir([...input.files]); input.value = ""; });
  return z;
}

// Permite soltar archivos en toda la sección, no solo en la caja
export function soltarEn(zona, alRecibir) {
  let n = 0;
  const marcar = (on) => $$(".soltar", zona).forEach((s) => s.classList.toggle("encima", on));
  zona.addEventListener("dragenter", (e) => { if (e.dataTransfer?.types?.includes("Files")) { n++; marcar(true); e.preventDefault(); } });
  zona.addEventListener("dragover", (e) => { if (e.dataTransfer?.types?.includes("Files")) e.preventDefault(); });
  zona.addEventListener("dragleave", () => { if (--n <= 0) { n = 0; marcar(false); } });
  zona.addEventListener("drop", async (e) => {
    if (!e.dataTransfer?.files?.length) return;
    e.preventDefault();
    n = 0;
    marcar(false);
    alRecibir(await archivosDe(e.dataTransfer));
  });
}

export const ICONOS = {
  arriba: `<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  abajo: `<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  quitar: `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  mas: `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  chispa: `<svg viewBox="0 0 24 24"><path d="M12 3c.6 4.6 3.4 7.4 8 8-4.6.6-7.4 3.4-8 8-.6-4.6-3.4-7.4-8-8 4.6-.6 7.4-3.4 8-8Z" fill="currentColor"/></svg>`,
  descarga: `<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  alerta: `<svg viewBox="0 0 24 24"><path d="M12 9v4m0 4h.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  sol: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  luna: `<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`,
};
