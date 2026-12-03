// Texto de una página de PDF agrupado en líneas, con su caja en coordenadas de la vista
// (pdf.js), tamaño de letra, familia y negrita. Lo usan «Editar texto» y «PDF a Markdown».
import { pdfjs } from "./lector.js";

const NEGRITA = /bold|black|heavy|semibold|demi|extrabold|-bd\b|,bold/i;

// Nombre real de cada fuente (p. ej. «ABCDEF+Arial-BoldMT»), para saber si es negrita.
// pdf.js solo lo conoce después de leer las instrucciones de dibujo de la página.
async function fuentesDe(pagina) {
  try { await pagina.getOperatorList(); } catch {}
  const cache = {};
  return (id) => {
    if (id in cache) return cache[id];
    let nombre = "";
    try { nombre = pagina.commonObjs.has(id) ? pagina.commonObjs.get(id)?.name || "" : ""; } catch {}
    const familia = /courier|mono|consol/i.test(nombre) ? "mono" : /times|serif|georgia|garamond|book|roman|minion|cambria/i.test(nombre) && !/sans/i.test(nombre) ? "serif" : null;
    return (cache[id] = { nombre, negrita: NEGRITA.test(nombre), cursiva: /italic|oblique/i.test(nombre), familia });
  };
}

/**
 * Líneas de texto de la página en coordenadas de «vista» (origen arriba a la izquierda).
 * Cada línea: { texto, x, y, w, h, base, tam, familia: "sans"|"serif"|"mono", negrita, cursiva, vertical }
 */
export async function lineasDePagina(pagina, vista) {
  const contenido = await pagina.getTextContent();
  const fuente = await fuentesDe(pagina);
  const lineas = [];
  let act = null;

  const cerrar = () => {
    if (!act) return;
    act.texto = act.texto.replace(/\s+/g, " ").trim();
    if (act.texto) {
      act.negrita = act.negras / act.letras > 0.6;
      act.cursiva = act.cursivas / act.letras > 0.6;
      act.w = act.x2 - act.x;
      act.h = act.bajo - act.y;
      delete act.x2; delete act.bajo; delete act.negras; delete act.cursivas; delete act.letras;
      lineas.push(act);
    }
    act = null;
  };

  for (const it of contenido.items) {
    if (!("str" in it)) continue;
    if (!it.str.trim()) {
      if (act && it.str) act.texto += " ";
      if (it.hasEOL) cerrar();
      continue;
    }
    const t = pdfjs.Util.transform(vista.transform, it.transform);
    const tam = Math.hypot(t[2], t[3]);
    if (tam < 0.5) continue;
    const vertical = Math.abs(t[1]) > Math.abs(t[0]) + 0.01;
    const estilo = contenido.styles[it.fontName] || {};
    const f = fuente(it.fontName);
    const asc = estilo.ascent || 0.8, desc = estilo.descent || -0.2;
    const x = t[4], base = t[5], ancho = it.width * vista.scale;
    const familia = f.familia || (estilo.fontFamily === "monospace" ? "mono" : estilo.fontFamily === "serif" ? "serif" : "sans");

    const sigue = act && !act.vertical && !vertical
      && Math.abs(base - act.base) < tam * 0.35
      && x > act.x2 - tam * 0.6 && x - act.x2 < tam * 2.5;
    if (!sigue) {
      cerrar();
      act = { texto: "", x, y: base - asc * tam, x2: x, bajo: base - desc * tam, base, tam, familia, vertical, negras: 0, cursivas: 0, letras: 0 };
    } else if (x - act.x2 > tam * 0.15 && !/\s$/.test(act.texto) && !/^\s/.test(it.str)) {
      act.texto += " ";
    }
    act.texto += it.str;
    act.x = Math.min(act.x, x);
    act.x2 = Math.max(act.x2, x + ancho);
    act.y = Math.min(act.y, base - asc * tam);
    act.bajo = Math.max(act.bajo, base - desc * tam);
    act.tam = Math.max(act.tam, tam);
    const n = it.str.replace(/\s/g, "").length;
    act.letras += n;
    if (f.negrita) act.negras += n;
    if (f.cursiva) act.cursivas += n;
    if (it.hasEOL) cerrar();
  }
  cerrar();
  return lineas;
}
