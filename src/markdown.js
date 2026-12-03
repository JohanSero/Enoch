// Sección PDF a Markdown: convierte el texto de los PDF en Markdown (títulos, párrafos, listas, negritas).
// Las páginas escaneadas se pueden leer con OCR (español).
import { $, el, esc, aviso, dialogo, zonaSoltar, soltarEn, partes, descargar, empacarZip, ICONOS } from "./util.js";
import { crearLista, estructura, progreso } from "./paginas.js";
import { abrirPdf, dibujarPagina, ocrParrafos } from "./lector.js";
import { lineasDePagina } from "./textopdf.js";

const VIÑETA = /^\s*([•●▪◦‣∙·○■□➢➤►▶✓✔\-–—*])\s+/;
const NUMERO = /^\s*((?:\d{1,3}|[a-zA-Z]|[ivxlcdm]{1,6})[.)])\s+/i;
const clave = (t) => t.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();

// Escapa lo que Markdown interpretaría al inicio de una línea normal
const escapar = (t) => t.replace(/^(#{1,6}\s|>|\d+\.\s|[-+*]\s)/, "\\$1").replace(/([*_`])/g, "\\$1");

/** Convierte un PDF (bytes) en texto Markdown */
// Giro con el que el texto de la página se lee de izquierda a derecha (aunque la página esté girada
// o el texto esté dibujado de lado). Sin texto se usa el giro de la página (para el OCR).
async function giroDelTexto(pagina) {
  const votos = [0, 0, 0, 0];
  try {
    for (const it of (await pagina.getTextContent()).items) {
      if (!it.str?.trim()) continue;
      const [a, b] = it.transform;
      const q = Math.round(((Math.atan2(b, a) * 180) / Math.PI + 360) / 90) % 4;
      votos[q] += it.str.length;
    }
  } catch {}
  const max = Math.max(...votos);
  return max ? votos.indexOf(max) * 90 : pagina.rotate;
}

export async function pdfAMarkdown(bytes, { ocr = true, separar = false } = {}, alAvanzar) {
  const pdf = await abrirPdf(bytes);
  try {
    const paginas = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      alAvanzar?.((n - 1) / pdf.numPages, `Leyendo página ${n} de ${pdf.numPages}…`);
      const pagina = await pdf.getPage(n);
      const vista = pagina.getViewport({ scale: 1, rotation: await giroDelTexto(pagina) });
      const lineas = (await lineasDePagina(pagina, vista)).filter((l) => !l.vertical);
      const letras = lineas.reduce((s, l) => s + l.texto.length, 0);
      if (letras < 12 && ocr) {
        alAvanzar?.((n - 1) / pdf.numPages, `Página ${n} escaneada: leyendo con OCR…`);
        const lienzo = await dibujarPagina(pagina, 2200);
        paginas.push({ ocr: await ocrParrafos(lienzo), alto: vista.height });
      } else {
        paginas.push({ lineas, alto: vista.height });
      }
      pagina.cleanup();
    }
    alAvanzar?.(1, "Armando el Markdown…");
    return armar(paginas, separar);
  } finally {
    pdf.cerrar();
  }
}

function armar(paginas, separar) {
  // 1) Encabezados y pies que se repiten en muchas páginas (títulos de página, numeración)
  const conTexto = paginas.filter((p) => p.lineas);
  const cuenta = new Map();
  for (const p of conTexto) {
    const vistas = new Set();
    for (const l of p.lineas) {
      if (l.y > p.alto * 0.09 && l.y + l.h < p.alto * 0.91) continue;
      const k = clave(l.texto);
      if (!vistas.has(k)) { vistas.add(k); cuenta.set(k, (cuenta.get(k) || 0) + 1); }
    }
  }
  const minimo = Math.max(2, Math.ceil(conTexto.length * 0.5));
  const repetida = (l, p) => (l.y <= p.alto * 0.09 || l.y + l.h >= p.alto * 0.91) && (cuenta.get(clave(l.texto)) || 0) >= minimo;
  const soloNumero = (l, p) => (l.y <= p.alto * 0.09 || l.y + l.h >= p.alto * 0.91) && /^(p[áa]g(ina)?\.?\s*)?\d+(\s*(de|\/)\s*\d+)?$/i.test(l.texto);

  // 2) Tamaño del texto normal (el más usado) y tamaños de títulos
  const porTam = new Map();
  for (const p of conTexto) for (const l of p.lineas) {
    const t = Math.round(l.tam * 2) / 2;
    porTam.set(t, (porTam.get(t) || 0) + l.texto.length);
  }
  const cuerpo = [...porTam].sort((a, b) => b[1] - a[1])[0]?.[0] || 11;
  const grandes = [...porTam.keys()].filter((t) => t >= cuerpo * 1.18).sort((a, b) => b - a);
  const nivel = (tam) => {
    const t = Math.round(tam * 2) / 2;
    if (t < cuerpo * 1.18) return 0;
    const i = grandes.findIndex((g) => Math.abs(g - t) < 0.6);
    return Math.min(3, (i < 0 ? grandes.length : i) + 1);
  };

  const bloques = [];
  paginas.forEach((p, i) => {
    if (separar && i > 0) bloques.push({ tipo: "hr" });
    if (p.ocr) {
      for (const lineas of p.ocr) bloques.push({ tipo: "p", texto: unirLineas(lineas) });
      return;
    }
    const lineas = p.lineas.filter((l) => !repetida(l, p) && !soloNumero(l, p));
    let parrafo = null;
    const cerrar = () => { if (parrafo) bloques.push(parrafo); parrafo = null; };
    for (let j = 0; j < lineas.length; j++) {
      const l = lineas[j], antes = lineas[j - 1];
      const n = nivel(l.tam);
      const salto = antes ? l.y - (antes.y + antes.h) : 0;
      const corta = l.texto.length < 90 && !/[.,;:]$/.test(l.texto);
      if (n && l.texto.length < 160) {
        // Títulos de varias líneas seguidas con el mismo tamaño se juntan
        const previo = bloques.at(-1);
        if (!parrafo && previo?.tipo === "h" && previo.nivel === n && antes && nivel(antes.tam) === n && salto < l.tam * 0.8) previo.texto += " " + l.texto;
        else { cerrar(); bloques.push({ tipo: "h", nivel: n, texto: l.texto }); }
        continue;
      }
      const vin = l.texto.match(VIÑETA), num = !vin && l.texto.match(NUMERO);
      if (vin || num) {
        cerrar();
        parrafo = { tipo: "li", marca: vin ? "-" : num[1].replace(")", "."), texto: l.texto.slice((vin || num)[0].length), x: l.x };
        continue;
      }
      if (l.negrita && corta && (!antes || salto > l.tam * 0.6) && l.texto.length > 2) {
        cerrar();
        bloques.push({ tipo: "p", texto: `**${escapar(l.texto)}**`, crudo: true });
        continue;
      }
      // ¿Sigue el párrafo o la viñeta anterior?
      const continua = parrafo && antes && salto < l.tam * 0.75 && (parrafo.tipo !== "li" || l.x > parrafo.x + l.tam * 0.3);
      if (continua) parrafo.texto = unirLineas([parrafo.texto, l.texto]);
      else { cerrar(); parrafo = { tipo: "p", texto: l.texto }; }
    }
    cerrar();
  });

  // 3) Texto final
  const salida = [];
  let anterior = null;
  for (const b of bloques) {
    if (b.tipo === "hr") salida.push("---");
    else if (b.tipo === "h") salida.push(`${"#".repeat(b.nivel)} ${b.texto.replace(/\s+/g, " ").trim()}`);
    else if (b.tipo === "li") {
      // Las viñetas seguidas forman una sola lista (sin línea en blanco entre ellas)
      const item = `${b.marca} ${escapar(b.texto)}`;
      if (anterior === "li") salida[salida.length - 1] += "\n" + item;
      else salida.push(item);
    } else salida.push(b.crudo ? b.texto : escapar(b.texto));
    anterior = b.tipo;
  }
  return salida.join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// Une líneas de un párrafo: quita guiones de corte de palabra («infor-\nmación» → «información»)
function unirLineas(lineas) {
  return lineas.reduce((t, l) => {
    if (!t) return l;
    if (/[a-záéíóúñü]-$/i.test(t) && /^[a-záéíóúñü]/.test(l)) return t.slice(0, -1) + l;
    return t + " " + l;
  }, "").replace(/\s+/g, " ").trim();
}

// ================================================ sección
export function montarMarkdown(contenedor) {
  const raiz = estructura({
    titulo: "PDF a Markdown",
    sub: "Saca el texto de tus PDF con su estructura: títulos, párrafos y listas. Ideal para pegarlo en ChatGPT, Claude, Notion o tu web.",
    botonAgregar: "Agregar PDF",
    aviso: `<div class="aviso-solo info">${ICONOS.alerta}<span><b>Se recupera el texto, no el diseño.</b> Títulos, párrafos, listas y negritas sí; tablas, columnas complejas e imágenes pueden quedar desordenadas o no aparecer. Revisa el resultado antes de usarlo.</span></div>`,
    opciones: `<span class="mono">Opciones</span>
      <div class="opciones-radio">
        <label><input type="checkbox" data-ocr checked> Leer con OCR las páginas escaneadas (tarda un poco más)</label>
        <label><input type="checkbox" data-separar> Separar las páginas con una línea <code class="nowrap">---</code></label>
      </div>`,
    primario: "Convertir a Markdown",
  });
  raiz.insertBefore(el(`<div class="tarjeta vista-md" data-vista hidden>
      <div class="vista-md-cabeza"><strong data-vista-titulo></strong>
        <div class="acciones"><button class="boton chico" data-copiar>Copiar</button><button class="boton chico" data-bajar-md>${ICONOS.descarga} Descargar .md</button></div></div>
      <pre data-vista-texto></pre>
    </div>`), $(".barra-final", raiz));
  contenedor.append(raiz);

  const lista = crearLista({
    caja: $("[data-caja]", raiz),
    permitidos: ["pdf"],
    rechazo: "Aquí se convierten archivos PDF a Markdown.",
    vacio: () => zonaSoltar({ titulo: "Arrastra aquí tus PDF", tipos: "SOLO ARCHIVOS .PDF", accept: ".pdf,application/pdf", alRecibir: (a) => lista.agregar(a) }),
    alCambiar: () => resumen(),
  });
  let vista = null;

  function resumen() {
    const n = lista.items.length;
    $("[data-resumen]", raiz).textContent = n ? `${n} PDF para convertir` : "Sin archivos";
    $("[data-pista]", raiz).textContent = n ? "Cada PDF se convierte en un archivo .md con el mismo nombre." : "Agrega o arrastra PDF a la caja para empezar.";
    $("[data-primario]", raiz).disabled = !n;
    $("[data-zip]", raiz).hidden = lista.items.filter((x) => x.salida).length < 2;
    if (vista && !lista.items.includes(vista)) mostrar(null);
  }

  function mostrar(it) {
    vista = it?.salida ? it : null;
    $("[data-vista]", raiz).hidden = !vista;
    if (!vista) return;
    $("[data-vista-titulo]", raiz).textContent = vista.salida.nombre;
    $("[data-vista-texto]", raiz).textContent = vista.salida.texto;
  }

  resumen();
  $("[data-agregar]", raiz).setAttribute("accept", ".pdf,application/pdf");
  $("[data-agregar]", raiz).addEventListener("change", (e) => { lista.agregar([...e.target.files]); e.target.value = ""; });
  $("[data-limpiar]", raiz).addEventListener("click", () => { lista.limpiar(); mostrar(null); });
  soltarEn(raiz, (a) => lista.agregar(a));
  // Clic en una fila ya convertida: se ve su Markdown abajo
  $("[data-caja]", raiz).addEventListener("click", (e) => {
    if (e.target.closest("button")) return;
    const id = Number(e.target.closest("tr")?.dataset.id);
    const it = lista.items.find((x) => x.id === id);
    if (it?.salida) { mostrar(it); $("[data-vista]", raiz).scrollIntoView({ behavior: "smooth", block: "nearest" }); }
  });
  $("[data-copiar]", raiz).addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(vista.salida.texto); aviso("Markdown copiado."); }
    catch { aviso("No pude copiar: selecciona el texto y usa Ctrl+C.", "mal"); }
  });
  $("[data-bajar-md]", raiz).addEventListener("click", () => descargar(vista.salida.blob, vista.salida.nombre));
  $("[data-zip]", raiz).addEventListener("click", async () => {
    const salidas = lista.items.filter((x) => x.salida).map((x) => x.salida);
    progreso(raiz, 0);
    descargar(await empacarZip(salidas, (p) => progreso(raiz, p)), "ENOCH - Markdown.zip");
    progreso(raiz, null);
  });

  $("[data-primario]", raiz).addEventListener("click", async (e) => {
    const boton = e.currentTarget;
    boton.disabled = true;
    const opciones = { ocr: $("[data-ocr]", raiz).checked, separar: $("[data-separar]", raiz).checked };
    const items = lista.items;
    let ok = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      lista.estado(it, { texto: "Leyendo…", tipo: "trabajando" });
      it.salida = null;
      try {
        const texto = await pdfAMarkdown(new Uint8Array(await it.archivo.arrayBuffer()), opciones, (p, txt) => {
          progreso(raiz, (i + p) / items.length);
          $("[data-resumen]", raiz).textContent = `${i + 1} de ${items.length} · ${txt}`;
        });
        const palabras = texto.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
        it.salida = { texto, nombre: `${partes(it.archivo.name).base}.md`, blob: new Blob([texto], { type: "text/markdown;charset=utf-8" }) };
        ok++;
        lista.estado(it, palabras ? { texto: `${palabras.toLocaleString("es")} palabras`, tipo: "ok" } : { texto: "Sin texto", tipo: "alerta", info: "No encontré texto. Si es escaneado, activa el OCR." });
        if (!vista) mostrar(it);
      } catch (err) {
        lista.estado(it, { texto: /password/i.test(err?.name + err?.message) ? "Protegido con contraseña" : "No se pudo leer", tipo: "mal", info: err.message });
      }
    }
    progreso(raiz, null);
    boton.disabled = false;
    resumen();
    const salidas = items.filter((x) => x.salida);
    if (salidas.length === 1) descargar(salidas[0].salida.blob, salidas[0].salida.nombre);
    if (salidas.length) mostrar(vista && vista.salida ? vista : salidas[0]);
    await dialogo({
      titulo: "Markdown listo",
      texto: `${ok} de ${items.length} PDF convertido${ok === 1 ? "" : "s"}.`,
      html: `<p>${salidas.length > 1 ? "Descarga cada uno desde la lista o todos con «Descargar todo (ZIP)». " : ""}Abajo ves el resultado; haz clic en otro archivo de la lista para verlo. Si un PDF tiene contraseña, quítasela primero en «Proteger».</p>`,
    });
  });
}
