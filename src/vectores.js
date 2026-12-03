// Nombres escritos como DIBUJO (texto convertido a contornos, p. ej. en Illustrator). Port de Glyphs.cs.
// Cada letra es una figura vectorial; letras iguales producen figuras iguales. Se compara cada figura con
// una biblioteca de letras conocidas y se aprenden las nuevas cuando el usuario escribe el nombre correcto.
import { PDFDocument, PDFName, PDFArray, PDFDict, PDFRawStream, PDFNumber, decodePDFRawStream } from "pdf-lib";
import { SEMILLA } from "./letras-semilla.js";

// ------------------------------------------------ lector de flujos de contenido
const BLANCO = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);
const OP = Symbol("op");

class Lexer {
  constructor(b) { this.b = b; this.i = 0; }
  saltar() {
    const b = this.b;
    while (this.i < b.length) {
      const c = b[this.i];
      if (BLANCO.has(c)) this.i++;
      else if (c === 37) { while (this.i < b.length && b[this.i] !== 10 && b[this.i] !== 13) this.i++; }
      else break;
    }
  }
  leer() {
    this.saltar();
    const b = this.b;
    if (this.i >= b.length) return null;
    const c = b[this.i];
    if (c === 47) { // nombre
      let j = ++this.i;
      while (j < b.length && !BLANCO.has(b[j]) && !DELIM.has(b[j])) j++;
      const n = String.fromCharCode(...b.subarray(this.i, j));
      this.i = j;
      return { nombre: n };
    }
    if (c === 40) { // cadena literal (se salta)
      let prof = 0;
      for (; this.i < b.length; this.i++) {
        const x = b[this.i];
        if (x === 92) { this.i++; continue; }
        if (x === 40) prof++;
        else if (x === 41 && --prof === 0) { this.i++; break; }
      }
      return { cadena: true };
    }
    if (c === 60) {
      if (b[this.i + 1] === 60) { // diccionario
        this.i += 2;
        const d = {};
        for (;;) {
          this.saltar();
          if (this.i >= b.length) break;
          if (b[this.i] === 62 && b[this.i + 1] === 62) { this.i += 2; break; }
          const k = this.leer();
          const v = this.leer();
          if (k?.nombre) d[k.nombre] = v;
        }
        return { dic: d };
      }
      while (this.i < b.length && b[this.i] !== 62) this.i++;
      this.i++;
      return { cadena: true };
    }
    if (c === 91) { // arreglo
      this.i++;
      const a = [];
      for (;;) {
        this.saltar();
        if (this.i >= b.length) break;
        if (b[this.i] === 93) { this.i++; break; }
        const v = this.leer();
        if (v === null) break;
        a.push(v);
      }
      return a;
    }
    if (c === 93 || c === 62 || c === 41 || c === 125 || c === 123) { this.i++; return this.leer(); }
    let j = this.i;
    while (j < b.length && !BLANCO.has(b[j]) && !DELIM.has(b[j])) j++;
    const t = String.fromCharCode(...b.subarray(this.i, j));
    this.i = j;
    const num = Number(t);
    if (t !== "" && !Number.isNaN(num)) return num;
    return { [OP]: t };
  }
  saltarImagen() { // después de ID: hasta « EI »
    const b = this.b;
    for (this.i++; this.i < b.length - 2; this.i++)
      if (b[this.i] === 69 && b[this.i + 1] === 73 && BLANCO.has(b[this.i - 1]) && (BLANCO.has(b[this.i + 2]) || this.i + 2 >= b.length)) { this.i += 2; return; }
    this.i = b.length;
  }
}

const mul = (m, n) => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const cmyk = (c, m, y, k) => 0.299 * (1 - c) * (1 - k) + 0.587 * (1 - m) * (1 - k) + 0.114 * (1 - y) * (1 - k);

function bezier(l, p0, p1, p2, p3) {
  for (let i = 1; i <= 8; i++) {
    const t = i / 8, u = 1 - t;
    l.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
}

function caja(polys) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function contenido(obj) {
  if (obj instanceof PDFRawStream) return decodePDFRawStream(obj).decode();
  return obj?.getContents?.() ?? null;
}

// Figuras rellenas (oscuras y opacas) de la página
function figuras(doc, pagina) {
  const ctx = doc.context;
  const lista = [];
  const correr = (bytes, recursos, ctm, prof) => {
    const lx = new Lexer(bytes);
    let gs = { ctm, lum: 0, alfa: 1 };
    const pila = [];
    let ops = [], polys = [], cur = null, ultimo = [0, 0], pts = 0, presupuesto = 3e6;
    const T = (x, y) => [gs.ctm[0] * x + gs.ctm[2] * y + gs.ctm[4], gs.ctm[1] * x + gs.ctm[3] * y + gs.ctm[5]];
    const num = (k) => (typeof ops[ops.length - k] === "number" ? ops[ops.length - k] : 0);
    for (let o; (o = lx.leer()) !== null && presupuesto-- > 0; ) {
      if (o[OP] === undefined) { ops.push(o); continue; }
      const op = o[OP], n = ops.length;
      switch (op) {
        case "q": pila.push({ ...gs, ctm: [...gs.ctm] }); break;
        case "Q": if (pila.length) gs = pila.pop(); break;
        case "cm": if (n >= 6) gs.ctm = mul([num(6), num(5), num(4), num(3), num(2), num(1)], gs.ctm); break;
        case "g": if (n >= 1) gs.lum = num(1); break;
        case "rg": if (n >= 3) gs.lum = 0.299 * num(3) + 0.587 * num(2) + 0.114 * num(1); break;
        case "k": if (n >= 4) gs.lum = cmyk(num(4), num(3), num(2), num(1)); break;
        case "sc": case "scn": {
          const v = ops.filter((x) => typeof x === "number");
          if (v.length === 1) gs.lum = v[0];
          else if (v.length === 3) gs.lum = 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2];
          else if (v.length === 4) gs.lum = cmyk(...v);
          break;
        }
        case "cs": gs.lum = 0; break;
        case "gs": {
          // Transparencia (marcas de agua): /ca en el ExtGState
          const nom = ops[n - 1]?.nombre;
          const eg = recursos?.lookupMaybe(PDFName.of("ExtGState"), PDFDict)?.lookupMaybe(PDFName.of(nom ?? ""), PDFDict);
          const ca = eg?.lookupMaybe(PDFName.of("ca"), PDFNumber);
          if (ca) gs.alfa = ca.asNumber();
          break;
        }
        case "m": if (n >= 2) { ultimo = T(num(2), num(1)); cur = [ultimo]; polys.push(cur); pts++; } break;
        case "l": if (n >= 2 && cur) { ultimo = T(num(2), num(1)); cur.push(ultimo); pts++; } break;
        case "c": if (n >= 6 && cur) { const p3 = T(num(2), num(1)); bezier(cur, ultimo, T(num(6), num(5)), T(num(4), num(3)), p3); ultimo = p3; pts += 3; } break;
        case "v": if (n >= 4 && cur) { const p3 = T(num(2), num(1)); bezier(cur, ultimo, ultimo, T(num(4), num(3)), p3); ultimo = p3; pts += 2; } break;
        case "y": if (n >= 4 && cur) { const p3 = T(num(2), num(1)); bezier(cur, ultimo, T(num(4), num(3)), p3, p3); ultimo = p3; pts += 2; } break;
        case "re": if (n >= 4) {
          const [x, y, w, h] = [num(4), num(3), num(2), num(1)];
          cur = [T(x, y), T(x + w, y), T(x + w, y + h), T(x, y + h)]; polys.push(cur); ultimo = cur[0]; pts += 2;
        } break;
        case "h": if (cur?.length) ultimo = cur[0]; break;
        case "f": case "F": case "f*": case "B": case "B*": case "b": case "b*":
          if (gs.lum < 0.55 && gs.alfa > 0.3 && polys.length && lista.length < 30000) {
            const ps = polys.filter((p) => p.length >= 2);
            if (ps.length) lista.push({ polys: ps, sub: polys.length, pts, parImpar: op.endsWith("*"), caja: caja(ps) });
          }
          polys = []; cur = null; pts = 0;
          break;
        case "n": case "S": case "s": polys = []; cur = null; pts = 0; break;
        case "Do":
          if (n >= 1 && prof < 6) {
            const nom = ops[n - 1]?.nombre;
            const x = recursos?.lookupMaybe(PDFName.of("XObject"), PDFDict)?.lookup(PDFName.of(nom ?? ""));
            if (x instanceof PDFRawStream && x.dict.lookup(PDFName.of("Subtype"))?.toString() === "/Form") {
              let mtx = [1, 0, 0, 1, 0, 0];
              const ma = x.dict.lookupMaybe(PDFName.of("Matrix"), PDFArray);
              if (ma?.size() === 6) mtx = ma.asArray().map((v) => ctx.lookup(v)?.asNumber?.() ?? 0);
              try { correr(contenido(x), x.dict.lookupMaybe(PDFName.of("Resources"), PDFDict) ?? recursos, mul(mtx, gs.ctm), prof + 1); } catch {}
            }
          }
          break;
        case "ID": lx.saltarImagen(); break;
      }
      ops = [];
    }
  };
  const nodo = pagina.node;
  const c = nodo.Contents();
  const partes = c instanceof PDFArray ? c.asArray().map((r) => ctx.lookup(r)) : [c];
  const bloques = partes.filter(Boolean).map(contenido).filter(Boolean);
  const total = new Uint8Array(bloques.reduce((s, b) => s + b.length + 1, 0));
  let o = 0;
  for (const b of bloques) { total.set(b, o); o += b.length; total[o++] = 10; }
  correr(total, nodo.Resources(), [1, 0, 0, 1, 0, 0], 0);
  return lista;
}

// ------------------------------------------------ figura normalizada a 32×32 y biblioteca de letras
const N = 32;
let lienzo32;
export function mascara(g) {
  lienzo32 ||= Object.assign(document.createElement("canvas"), { width: N, height: N });
  const cx = lienzo32.getContext("2d", { willReadFrequently: true });
  cx.fillStyle = "#fff";
  cx.fillRect(0, 0, N, N);
  const b = g.caja, s = (N - 2) / Math.max(b.w, b.h);
  // +0,5 px: Windows (GDI+) toma el centro del píxel en la coordenada entera; el lienzo, en la mitad.
  // Sin este ajuste las figuras quedan corridas y no coinciden con la biblioteca de letras.
  const ox = (N - b.w * s) / 2 + 0.5, oy = (N - b.h * s) / 2 + 0.5;
  const camino = new Path2D();
  for (const p of g.polys) {
    p.forEach(([x, y], i) => (i ? camino.lineTo : camino.moveTo).call(camino, ox + (x - b.x) * s, oy + (b.y + b.h - y) * s));
    camino.closePath();
  }
  cx.fillStyle = "#000";
  cx.fill(camino, g.parImpar ? "evenodd" : "nonzero");
  const px = cx.getImageData(0, 0, N, N).data;
  const m = new Uint8Array((N * N) / 8);
  for (let i = 0; i < N * N; i++) if (px[i * 4] < 128) m[i >> 3] |= 1 << (i & 7);
  return m;
}

const POP = new Uint8Array(256).map((_, i) => { let c = 0, v = i; while (v) { c += v & 1; v >>= 1; } return c; });
export function distancia(a, b) {
  let x = 0, u = 0;
  for (let i = 0; i < a.length; i++) { x += POP[a[i] ^ b[i]]; u += POP[a[i] | b[i]]; }
  return u === 0 ? 1 : x / u;
}

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const a64 = (m) => btoa(String.fromCharCode(...m));
const LLAVE = "enoch-letras";
let biblioteca = null;

function cargar() {
  if (biblioteca) return biblioteca;
  biblioteca = [];
  const agregar = (linea) => {
    const f = linea.split("\t");
    if (f.length < 4 || !f[0]) return;
    try {
      const e = { letra: f[0], sub: +f[1], pts: +f[2], m: b64(f[3]) };
      biblioteca = biblioteca.filter((x) => !(x.sub === e.sub && x.pts === e.pts && distancia(x.m, e.m) < 0.05));
      biblioteca.push(e);
    } catch {}
  };
  SEMILLA.forEach(agregar);
  try { (localStorage.getItem(LLAVE) || "").split("\n").forEach(agregar); } catch {}
  return biblioteca;
}

function guardar() {
  const semilla = new Set(SEMILLA);
  const propias = biblioteca.map((e) => `${e.letra}\t${e.sub}\t${e.pts}\t${a64(e.m)}`).filter((l) => !semilla.has(l));
  try { localStorage.setItem(LLAVE, propias.join("\n")); } catch {}
}

function reconocer(g) {
  let mejor = null, mejorD = Infinity;
  for (const e of cargar()) {
    let d = distancia(e.m, g.m);
    if (e.sub === g.sub && Math.abs(e.pts - g.pts) <= 1) d *= 0.5;
    if (d < mejorD) { mejorD = d; mejor = e.letra; }
  }
  return mejorD < 0.12 ? mejor : null;
}

function ensenar(g, letra) {
  cargar();
  biblioteca = biblioteca.filter((x) => !(x.sub === g.sub && Math.abs(x.pts - g.pts) <= 1 && distancia(x.m, g.m) < 0.08));
  if (letra) biblioteca.push({ letra, sub: g.sub, pts: g.pts, m: g.m });
}

// ------------------------------------------------ líneas de letras dibujadas
const esMayus = (c) => c && c !== c.toLowerCase() && c === c.toUpperCase();
const esMinus = (c) => c && c !== c.toUpperCase() && c === c.toLowerCase();

export function decodificar(linea) {
  const gl = linea.letras;
  for (const g of gl) g.letra = reconocer(g);
  // Espacios: en cursiva las letras se montan; un hueco claro indica cambio de palabra
  const altos = gl.map((g) => g.caja.h).sort((a, b) => a - b);
  const xh = altos[altos.length >> 1];
  const huecos = gl.slice(1).map((g, i) => g.caja.x - (gl[i].caja.x + gl[i].caja.w));
  const med = [...huecos].sort((a, b) => a - b)[huecos.length >> 1] ?? 0;
  let s = "", desconocidas = 0;
  gl.forEach((g, i) => {
    const l = g.letra;
    const espacio = i > 0 && (huecos[i - 1] > med + 0.25 * xh || (esMayus(l?.[0]) && esMinus(gl[i - 1].letra?.slice(-1))));
    if (espacio) s += " ";
    if (!l) { s += "?"; desconocidas++; } else s += l;
  });
  linea.texto = s;
  linea.desconocidas = desconocidas;
  return s;
}

// Aprende todas las letras de una línea a partir del texto correcto (mismo número de letras)
export function aprenderLinea(linea, texto) {
  const letras = [...texto].filter((c) => c.trim());
  if (letras.length !== linea.letras.length) return false;
  letras.forEach((l, i) => ensenar(linea.letras[i], l));
  guardar();
  return true;
}

// Busca líneas de letras dibujadas donde el OCR vio texto grande o después de «Confiere a:».
// segs del OCR con fx, fy, fw, fh (fracciones de la página medidas desde arriba).
export async function nombresDibujados(bytes, segs, esDisparador) {
  if (!segs.length) return [];
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const pagina = doc.getPage(0);
  const todas = figuras(doc, pagina);
  if (!todas.length) return [];
  const pb = pagina.getCropBox?.() ?? pagina.getMediaBox();
  const tams = segs.map((s) => s.tam).sort((a, b) => a - b);
  const mediana = tams[tams.length >> 1];
  const usadas = new Set();
  const lineas = [];
  const abajoPag = pb.y, alto = pb.height;
  const aPagina = (f) => abajoPag + alto - f * alto; // fracción desde arriba → coordenada del PDF

  // Letras cuyo centro cae en la franja [abajo, arriba], de tamaño parecido entre sí
  const recoger = (arriba, abajo, altoMax, altoMin) => {
    let letras = todas.filter((g) => {
      if (usadas.has(g)) return false;
      const cy = g.caja.y + g.caja.h / 2;
      return cy <= arriba && cy >= abajo && g.caja.h < altoMax && g.caja.h > altoMin;
    });
    if (letras.length) {
      // Se usa la altura más frecuente como referencia (fuera marcas de agua y texto vecino)
      const hs = letras.map((g) => g.caja.h).sort((a, b) => a - b);
      let ref = hs[hs.length >> 1], mejor = 0;
      for (const h of hs) { const c = hs.filter((x) => x >= h * 0.8 && x <= h * 1.25).length; if (c > mejor) { mejor = c; ref = h; } }
      letras = letras.filter((g) => g.caja.h <= ref * 2.6 && g.caja.h >= ref * 0.35);
    }
    if (letras.length < 3 || letras.length > 80) return null;
    for (const g of letras) g.m = mascara(g);
    const linea = { letras };
    decodificar(linea);
    return linea;
  };
  const usar = (linea) => linea.letras.forEach((g) => usadas.add(g));
  const nombreYaVisto = new Set(); // líneas que siguen a un disparador cuyo nombre ya se encontró

  segs.forEach((seg, i) => {
    if (!(seg.fw > 0)) return;
    // 1) Después de «Confiere a:» el nombre ocupa el espacio hasta la siguiente línea de texto
    //    (el OCR a veces no ve la letra cursiva, así que no se depende de que haya leído esa línea)
    if (esDisparador(seg.texto)) {
      const fin = seg.fy + seg.fh;
      const siguiente = segs.filter((s) => s.fw > 0 && s.fy > fin + seg.fh * 0.5).sort((a, b) => a.fy - b.fy)[0];
      const hasta = siguiente ? siguiente.fy : Math.min(1, fin + 0.25);
      const linea = recoger(aPagina(fin), aPagina(hasta), (hasta - fin) * alto, seg.fh * alto * 0.3);
      if (linea) {
        usar(linea);
        // píxeles de OCR por punto del PDF, para que el tamaño se compare con las demás líneas
        const k = seg.tam / (seg.fh * alto);
        const h = linea.letras.map((g) => g.caja.h).sort((a, b) => a - b)[linea.letras.length >> 1];
        lineas.push({ ...linea, despues: i, tam: h * k, fy: fin, fh: hasta - fin });
        nombreYaVisto.add(i + 1);
        return;
      }
    }
    // 2) Líneas grandes o justo después del disparador, en la zona que vio el OCR
    const grande = seg.tam >= 1.6 * mediana;
    const trasDisparador = i > 0 && esDisparador(segs[i - 1].texto) && !nombreYaVisto.has(i);
    if (!grande && !trasDisparador) return;
    const altoLinea = seg.fh * alto;
    const linea = recoger(aPagina(seg.fy - seg.fh * 0.35), aPagina(seg.fy + seg.fh * 1.35), altoLinea * 3.5, altoLinea * 0.05);
    if (!linea) return;
    // Títulos decorativos convertidos a dibujo: si casi ninguna letra es conocida, no es un nombre
    if (!trasDisparador && linea.desconocidas > linea.letras.length * 0.4) return;
    usar(linea);
    lineas.push({ ...linea, seg: i });
  });
  return lineas;
}

// Dibujo SVG de una línea (para la ventana de corregir letras)
export function svgLinea(linea) {
  const b = caja(linea.letras.flatMap((g) => g.polys));
  const pad = b.h * 0.15;
  const d = (g) => g.polys.map((p) => "M" + p.map(([x, y]) => `${(x - b.x + pad).toFixed(1)} ${(b.y + b.h - y + pad).toFixed(1)}`).join("L") + "Z").join("");
  return `<svg viewBox="0 0 ${(b.w + 2 * pad).toFixed(1)} ${(b.h + 2 * pad).toFixed(1)}" class="linea-dibujada">${linea.letras
    .map((g) => `<path d="${d(g)}" fill-rule="${g.parImpar ? "evenodd" : "nonzero"}" class="${g.letra ? "" : "desconocida"}"/>`).join("")}</svg>`;
}
