// Sección Dividir: separa un PDF en varios archivos (cada página, cada N, por rangos) o extrae páginas.
import { PDFDocument, PDFName } from "pdf-lib";
import { $, $$, el, esc, aviso, dialogo, zonaSoltar, soltarEn, partes, extension, descargar, empacarZip, pausa, ICONOS } from "./util.js";
import { niveles, progreso } from "./paginas.js";
import { abrirPdf, dibujarPagina, lienzoABlob } from "./lector.js";
import { cargar, ErrorProtegido } from "./motor.js";

// «1-3, 5, 8-» → [[1,2,3],[5],[8,…,n]] (números de página desde 1)
export function leerRangos(texto, n) {
  const grupos = [];
  for (const trozo of texto.split(/[,;]+/).map((s) => s.trim()).filter(Boolean)) {
    const m = trozo.match(/^(\d*)\s*(?:-|–|a|al|hasta)?\s*(\d*)$/i);
    const solo = /^\d+$/.test(trozo);
    if (!m || (!m[1] && !m[2])) throw new Error(`No entiendo «${trozo}». Usa algo como 1-3, 5, 8-10.`);
    const a = m[1] ? Number(m[1]) : 1;
    const b = solo ? a : m[2] ? Number(m[2]) : n;
    if (a < 1 || b < 1 || a > n || b > n) throw new Error(`«${trozo}» se sale del documento: tiene ${n} página${n === 1 ? "" : "s"}.`);
    const g = [];
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) g.push(i);
    grupos.push(a > b ? g.reverse() : g);
  }
  return grupos;
}

const nombrePaginas = (g) => (g.length === 1 ? `pág ${g[0]}` : g.every((p, i) => !i || p === g[i - 1] + 1) ? `págs ${g[0]}-${g.at(-1)}` : `${g.length} págs`);

export function montarDividir(contenedor) {
  let doc = null;          // { archivo, bytes, paginas, pdf (pdf.js) }
  let marcadas = new Set();
  let trabajando = false;

  const raiz = el(`<section class="seccion">
    <div class="seccion-cabeza">
      <div><h1>Dividir PDF</h1><p>Separa un PDF en varios archivos o saca solo las páginas que necesitas.</p></div>
      <div class="acciones">
        <label class="boton">${ICONOS.mas} Elegir PDF<input type="file" accept=".pdf,application/pdf" hidden data-agregar></label>
        <button class="boton fantasma" data-limpiar>Quitar</button>
      </div>
    </div>
    <div class="tarjeta caja" data-caja></div>
    <div class="tarjeta bloque">
      <span class="mono">¿Cómo lo divido?</span>
      ${niveles("modo-dividir", [
        ["cada", "Cada página aparte", "Un PDF por cada página."],
        ["n", "Cada cierto número", "Un PDF cada N páginas."],
        ["rangos", "Por rangos", "Tú dices qué páginas van en cada archivo."],
        ["extraer", "Extraer páginas", "Marca las páginas y se guardan en un solo PDF."],
      ], "rangos")}
      <div class="fila-campos">
        <div class="campo" data-campo="n" hidden><label for="cada-n">Páginas por archivo</label><input type="number" id="cada-n" min="1" value="2"></div>
        <div class="campo" data-campo="rangos"><label for="rangos">Rangos</label><input type="text" id="rangos" placeholder="1-3, 4-6, 7" spellcheck="false"><small>Cada rango separado por coma es un archivo. Ejemplo: 1-3, 4-6, 7</small></div>
        <div class="campo" data-campo="extraer" hidden><label for="extraer">Páginas a extraer</label><input type="text" id="extraer" placeholder="2, 5-7" spellcheck="false"><small>Escríbelas o haz clic en las miniaturas para marcarlas.</small></div>
      </div>
    </div>
    <div class="tarjeta barra-final">
      <div class="estado"><strong data-resumen></strong><span data-pista></span></div>
      <div class="progreso" data-progreso hidden><div></div></div>
      <button class="boton primario" data-primario>Dividir PDF</button>
    </div>
  </section>`);
  contenedor.append(raiz);

  const caja = $("[data-caja]", raiz);
  const modo = () => $("input[name=modo-dividir]:checked", raiz).value;

  // Grupos de páginas según el modo elegido; lanza un error legible si algo no cuadra
  function grupos() {
    const n = doc.paginas;
    const m = modo();
    if (m === "cada") return Array.from({ length: n }, (_, i) => [i + 1]);
    if (m === "n") {
      const k = Math.max(1, Math.floor(Number($("#cada-n", raiz).value) || 1));
      const g = [];
      for (let i = 1; i <= n; i += k) g.push(Array.from({ length: Math.min(k, n - i + 1) }, (_, j) => i + j));
      return g;
    }
    if (m === "rangos") {
      const t = $("#rangos", raiz).value.trim();
      if (!t) throw new Error("Escribe los rangos, por ejemplo: 1-3, 4-6, 7");
      return leerRangos(t, n);
    }
    const t = $("#extraer", raiz).value.trim();
    if (!t) throw new Error("Marca las páginas en las miniaturas o escríbelas, por ejemplo: 2, 5-7");
    return [leerRangos(t, n).flat()];
  }

  function actualizar() {
    const m = modo();
    $$("[data-campo]", raiz).forEach((c) => (c.hidden = c.dataset.campo !== m));
    caja.classList.toggle("marcando", m === "extraer");
    const boton = $("[data-primario]", raiz);
    if (!doc) {
      $("[data-resumen]", raiz).textContent = "Sin PDF";
      $("[data-pista]", raiz).textContent = "Elige o arrastra un PDF para empezar.";
      boton.disabled = true;
      return;
    }
    let gs = null, error = "";
    try { gs = grupos(); } catch (e) { error = e.message; }
    // Colores por archivo en las miniaturas
    const deGrupo = new Map();
    gs?.forEach((g, i) => g.forEach((p) => deGrupo.set(p, i)));
    $$(".hoja", caja).forEach((h) => {
      const p = Number(h.dataset.pagina);
      const g = deGrupo.get(p);
      h.dataset.grupo = g === undefined ? "" : String(g % 6);
      h.classList.toggle("fuera", m !== "cada" && g === undefined);
      $(".hoja-archivo", h).textContent = g === undefined ? "" : m === "extraer" ? "✓" : `Archivo ${g + 1}`;
      h.classList.toggle("marcada", m === "extraer" && g !== undefined);
    });
    if (error) {
      $("[data-resumen]", raiz).textContent = `${doc.paginas} páginas`;
      $("[data-pista]", raiz).textContent = error;
      boton.disabled = true;
      return;
    }
    const total = gs.length;
    $("[data-resumen]", raiz).textContent = m === "extraer"
      ? `Se extraerán ${gs[0].length} de ${doc.paginas} páginas`
      : `Se crearán ${total} archivo${total === 1 ? "" : "s"}`;
    $("[data-pista]", raiz).textContent = total > 1 ? "Se descargarán juntos en un ZIP." : "Se descargará un PDF.";
    boton.disabled = trabajando;
  }

  function vacio() {
    caja.innerHTML = "";
    caja.append(zonaSoltar({ titulo: "Arrastra aquí el PDF que quieres dividir", tipos: "UN ARCHIVO .PDF", accept: ".pdf,application/pdf", alRecibir: (a) => abrir(a) }));
    actualizar();
  }

  async function abrir(archivos) {
    const archivo = archivos.find((a) => extension(a.name) === "pdf");
    if (!archivo) return aviso("Elige un archivo PDF.", "mal");
    if (archivos.length > 1) aviso("Dividir funciona con un PDF a la vez: tomé el primero.");
    cerrar();
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    let pdf;
    try {
      pdf = await abrirPdf(bytes.slice());
    } catch (e) {
      return aviso(/password/i.test(e?.name + e?.message) ? "Este PDF tiene contraseña: quítasela primero en «Proteger»." : "No pude leer ese PDF.", "mal");
    }
    doc = { archivo, bytes, paginas: pdf.numPages, pdf };
    marcadas = new Set();
    $("#extraer", raiz).value = "";
    if (!$("#rangos", raiz).value) {
      // Propuesta: el PDF partido por la mitad («1-2, 3», «1-5, 6-10»…)
      const rango = (a, b) => (a === b ? `${a}` : `${a}-${b}`);
      const mitad = Math.ceil(doc.paginas / 2);
      $("#rangos", raiz).value = doc.paginas > 1 ? `${rango(1, mitad)}, ${rango(mitad + 1, doc.paginas)}` : "1";
    }
    caja.innerHTML = `<div class="doc-cabeza"><strong>${esc(archivo.name)}</strong><span class="mono">${doc.paginas} PÁGINA${doc.paginas === 1 ? "" : "S"}</span></div>
      <div class="hojas">${Array.from({ length: doc.paginas }, (_, i) => `<button type="button" class="hoja" data-pagina="${i + 1}"><span class="hoja-mini"></span><span class="hoja-num">${i + 1}</span><span class="hoja-archivo"></span></button>`).join("")}</div>`;
    actualizar();
    miniaturas(doc);
  }

  // Miniaturas a medida que se ven (los PDF largos no se dibujan de una)
  function miniaturas(d) {
    const obs = new IntersectionObserver(async (entradas) => {
      for (const en of entradas) {
        if (!en.isIntersecting) continue;
        obs.unobserve(en.target);
        if (d !== doc) return;
        try {
          const c = await dibujarPagina(await d.pdf.getPage(Number(en.target.dataset.pagina)), 220);
          const url = URL.createObjectURL(await lienzoABlob(c, "image/jpeg", 0.8));
          (d.urls ||= []).push(url);
          $(".hoja-mini", en.target).innerHTML = `<img src="${url}" alt="">`;
        } catch {}
      }
    }, { rootMargin: "300px" });
    $$(".hoja", caja).forEach((h) => obs.observe(h));
    d.obs = obs;
  }

  function cerrar() {
    if (!doc) return;
    doc.obs?.disconnect();
    doc.urls?.forEach(URL.revokeObjectURL);
    doc.pdf?.cerrar();
    doc = null;
  }

  caja.addEventListener("click", (e) => {
    const h = e.target.closest(".hoja");
    if (!h || !doc) return;
    const p = Number(h.dataset.pagina);
    if (modo() !== "extraer") {
      $("input[name=modo-dividir][value=extraer]", raiz).checked = true;
      try { marcadas = new Set(leerRangos($("#extraer", raiz).value || "", doc.paginas).flat()); } catch { marcadas = new Set(); }
    }
    marcadas.has(p) ? marcadas.delete(p) : marcadas.add(p);
    $("#extraer", raiz).value = comprimirLista([...marcadas].sort((a, b) => a - b));
    actualizar();
  });
  raiz.addEventListener("input", actualizar);
  raiz.addEventListener("change", (e) => {
    if (e.target.matches("[data-agregar]")) { abrir([...e.target.files]); e.target.value = ""; return; }
    if (e.target.id === "extraer") try { marcadas = new Set(leerRangos(e.target.value, doc.paginas).flat()); } catch {}
    actualizar();
  });
  $("[data-limpiar]", raiz).addEventListener("click", () => { cerrar(); vacio(); });
  soltarEn(raiz, abrir);

  $("[data-primario]", raiz).addEventListener("click", async () => {
    if (!doc || trabajando) return;
    let gs;
    try { gs = grupos(); } catch (e) { return aviso(e.message, "mal"); }
    trabajando = true;
    actualizar();
    const base = partes(doc.archivo.name).base;
    try {
      const origen = await cargar(doc.bytes);
      // Datos privados de Illustrator: no se ven y se repetirían en cada archivo
      for (const p of origen.getPages()) for (const k of ["PieceInfo", "Thumb"]) p.node.delete(PDFName.of(k));
      const salidas = [];
      for (let i = 0; i < gs.length; i++) {
        progreso(raiz, i / gs.length);
        $("[data-resumen]", raiz).textContent = `Creando ${i + 1} de ${gs.length}…`;
        const nuevo = await PDFDocument.create();
        const copias = await nuevo.copyPages(origen, gs[i].map((p) => p - 1));
        copias.forEach((c) => nuevo.addPage(c));
        const bytes = await nuevo.save({ useObjectStreams: true });
        const nombre = modo() === "extraer" ? `${base} (extracto).pdf` : `${base} - ${nombrePaginas(gs[i])}.pdf`;
        salidas.push({ nombre, blob: new Blob([bytes], { type: "application/pdf" }) });
        await pausa();
      }
      if (salidas.length === 1) descargar(salidas[0].blob, salidas[0].nombre);
      else {
        $("[data-resumen]", raiz).textContent = "Preparando el ZIP…";
        descargar(await empacarZip(salidas, (p) => progreso(raiz, p)), `${base} (dividido).zip`);
      }
      progreso(raiz, null);
      await dialogo({
        titulo: "PDF dividido",
        texto: salidas.length === 1
          ? `Listo: se descargó «${salidas[0].nombre}» con ${gs[0].length} página${gs[0].length === 1 ? "" : "s"}.`
          : `Listo: ${salidas.length} archivos en «${base} (dividido).zip». Tu PDF original no se modificó.`,
      });
    } catch (e) {
      progreso(raiz, null);
      aviso(e instanceof ErrorProtegido ? "Este PDF está protegido: desbloquéalo primero en «Proteger»." : `No se pudo dividir: ${e.message}`, "mal");
    }
    trabajando = false;
    actualizar();
  });

  vacio();
}

// [1,2,3,5,7,8] → «1-3, 5, 7-8»
function comprimirLista(nums) {
  const partes = [];
  for (let i = 0; i < nums.length; i++) {
    let j = i;
    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
    partes.push(i === j ? `${nums[i]}` : `${nums[i]}-${nums[j]}`);
    i = j;
  }
  return partes.join(", ");
}
