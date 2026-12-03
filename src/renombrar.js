// Sección Renombrar: tabla con vista previa, nombre nuevo editable, «Sugerir nombre» y descarga en ZIP.
import { $, $$, el, esc, aviso, dialogo, confirmar, zonaSoltar, soltarEn, partes, extension, ordenNatural, descargar, empacarZip, peso, ICONOS } from "./util.js";
import { miniatura, leerDocumento, LEIBLES } from "./lector.js";
import { buscar, crearRegla, aplicarRegla, cargarReglas, guardarRegla, olvidarReglas, formatear, clave } from "./nombres.js";
import { svgLinea, aprenderLinea, decodificar } from "./vectores.js";

const PROHIBIDOS = /[\\/:*?"<>|\u0000-\u001f]/;
let filas = [];
let sigId = 1;
let raiz;
let leyendo = null; // { detener: bool }

export const archivosCargados = () => filas.map((f) => f.archivo);

function preferencias() {
  try { return { patron: "{nombre}", modo: 0, ...JSON.parse(localStorage.getItem("enoch-sugerir") || "{}") }; }
  catch { return { patron: "{nombre}", modo: 0 }; }
}

export function montar(contenedor) {
  raiz = el(`<section class="seccion">
    <div class="seccion-cabeza">
      <div><h1>Renombrar archivos</h1><p>Cambia muchos nombres a la vez, a mano o con «Detectar nombres».</p></div>
      <div class="acciones">
        <label class="boton">${ICONOS.mas} Agregar<input type="file" multiple hidden data-agregar></label>
        <button class="boton acento" data-sugerir>${ICONOS.chispa} Detectar nombres</button>
        <button class="boton fantasma" data-quitar>Quitar</button>
        <button class="boton fantasma" data-limpiar>Limpiar</button>
      </div>
    </div>
    <div class="tarjeta guia" data-guia>
      <div class="guia-cabeza">
        <span class="guia-icono">${ICONOS.chispa}</span>
        <div>
          <h2>¿Qué es «Detectar nombres»?</h2>
          <p>Una función pensada para <b>diplomas, certificados y constancias</b>: muchos PDF con el mismo diseño, cada uno hecho para una persona distinta. ENOCH busca el nombre de la persona dentro de cada documento y lo usa como nombre del archivo.</p>
        </div>
        <button class="boton fantasma chico" data-cerrar-guia>Entendido</button>
      </div>
      <ol class="guia-pasos">
        <li><b>Agrega los PDF</b> (o fotos de los documentos) y presiona «Detectar nombres».</li>
        <li><b>ENOCH lee cada documento</b> (texto, escaneo o letra cursiva) y busca el nombre destacado, el que suele ir después de «Otorga a», «Confiere a» o «Certifica que».</li>
        <li><b>Revisa la lista</b>: en verde lo que encontró con seguridad, en ámbar lo que debes revisar. Con la flecha ▾ eliges otra opción y ENOCH la aplica a los documentos del mismo diseño.</li>
        <li><b>Descarga</b> todos los archivos con su nombre nuevo en un ZIP.</li>
      </ol>
      <p class="guia-nota">${ICONOS.alerta}<span><b>No sirve para cualquier PDF.</b> En facturas, contratos o documentos sin un nombre destacado no va a encontrar lo que buscas: en esos casos escribe los nombres a mano o pega una columna de Excel con Ctrl+V. Todo pasa en tu navegador; tus archivos no se suben a internet.</span></p>
    </div>
    <div class="tarjeta caja" data-caja></div>
    <div class="tarjeta barra-final">
      <div class="estado"><strong data-resumen></strong><span data-pista></span></div>
      <div class="progreso" data-progreso hidden><div></div></div>
      <button class="boton fantasma" data-detener hidden>Detener</button>
      <button class="boton primario" data-descargar>${ICONOS.descarga} Descargar renombrados</button>
    </div>
  </section>`);
  contenedor.append(raiz);

  $("[data-agregar]", raiz).addEventListener("change", (e) => { agregar([...e.target.files]); e.target.value = ""; });
  $("[data-sugerir]", raiz).addEventListener("click", sugerir);
  // La guía se muestra hasta que la persona la cierra; «¿Cómo funciona?» en el diálogo la vuelve a abrir
  const guia = $("[data-guia]", raiz);
  try { guia.hidden = localStorage.getItem("enoch-guia-detectar") === "vista"; } catch {}
  $("[data-cerrar-guia]", raiz).addEventListener("click", () => {
    guia.hidden = true;
    try { localStorage.setItem("enoch-guia-detectar", "vista"); } catch {}
  });
  $("[data-quitar]", raiz).addEventListener("click", () => {
    const sel = filas.filter((f) => f.sel);
    if (!sel.length) return aviso("Marca primero los archivos que quieres quitar.");
    sel.forEach(liberar);
    filas = filas.filter((f) => !f.sel);
    pintar();
  });
  $("[data-limpiar]", raiz).addEventListener("click", () => { filas.forEach(liberar); filas = []; pintar(); });
  $("[data-descargar]", raiz).addEventListener("click", descargarTodo);
  $("[data-detener]", raiz).addEventListener("click", () => leyendo && (leyendo.detener = true));
  soltarEn(raiz, agregar);
  pintar();
}

function liberar(f) { if (f.mini) URL.revokeObjectURL(f.mini); }

export function agregar(archivos) {
  const nuevos = archivos
    .filter((a) => a.size >= 0 && a.name && !a.name.startsWith("."))
    .sort((a, b) => ordenNatural(a.name, b.name))
    .map((archivo) => {
      const { base, ext } = partes(archivo.name);
      return { id: sigId++, archivo, base, ext, nuevo: base, estado: null, doc: null, res: null, mini: undefined, sel: false };
    });
  if (!nuevos.length) return;
  filas.push(...nuevos);
  pintar();
  cargarMiniaturas();
}

let cargandoMinis = false;
async function cargarMiniaturas() {
  if (cargandoMinis) return;
  cargandoMinis = true;
  for (let f; (f = filas.find((x) => x.mini === undefined)); ) {
    f.mini = null;
    try { f.mini = await miniatura(f.archivo, 240); } catch (e) { console.warn("miniatura", f.archivo.name, e); f.mini = null; }
    const celda = $(`tr[data-id="${f.id}"] .mini`, raiz);
    if (celda) celda.innerHTML = contenidoMini(f);
  }
  cargandoMinis = false;
}

const contenidoMini = (f) =>
  f.mini ? `<img src="${f.mini}" alt="" loading="lazy">` : `<span class="ext">${esc((f.ext.slice(1) || "—").slice(0, 4).toUpperCase())}</span>`;

// ------------------------------------------------ validación
function validar() {
  const vistos = new Map();
  for (const f of filas) {
    const n = f.nuevo.trim();
    f.error = null;
    if (!n) f.error = "Falta el nombre";
    else if (PROHIBIDOS.test(n)) f.error = 'No se permite \\ / : * ? " < > |';
    else {
      const k = (n + f.ext).toLocaleLowerCase("es");
      if (vistos.has(k)) { f.error = "Ese nombre ya existe"; vistos.get(k).error ||= "Ese nombre ya existe"; }
      else vistos.set(k, f);
    }
  }
}

function insignia(f) {
  if (f.error) return `<span class="insignia mal">${esc(f.error)}</span>`;
  if (f.estado) {
    const t = f.estado;
    const menu = f.res?.cands?.length ? " data-menu" : "";
    return `<button type="button" class="insignia ${t.tipo}"${menu} title="${esc(t.info || "")}">${esc(t.texto)}</button>`;
  }
  return f.nuevo !== f.base ? `<span class="insignia info">Nombre nuevo</span>` : `<span class="insignia">Sin cambios</span>`;
}

// ------------------------------------------------ dibujo
function pintar() {
  validar();
  const caja = $("[data-caja]", raiz);
  caja.innerHTML = "";
  caja.classList.toggle("vacia", !filas.length);
  if (!filas.length) {
    caja.append(zonaSoltar({ titulo: "Arrastra tus archivos aquí", tipos: "PDF · FOTOS · VIDEOS · DOCUMENTOS · CUALQUIER ARCHIVO", alRecibir: agregar }));
  } else {
    const todos = filas.every((f) => f.sel);
    const t = el(`<div class="tabla-envoltura"><table class="archivos">
      <thead><tr>
        <th class="c-check"><input type="checkbox" data-todos ${todos ? "checked" : ""} aria-label="Seleccionar todos"></th>
        <th class="c-mini">Vista</th><th class="c-actual-th">Nombre actual</th><th>Nuevo nombre ✎</th>
        <th class="c-tipo">Tipo</th><th class="c-estado">Estado</th><th class="c-mover"></th>
      </tr></thead><tbody></tbody></table></div>`);
    const tbody = $("tbody", t);
    for (const f of filas) tbody.append(filaHtml(f));
    caja.append(t);
    eventosTabla(t);
  }
  resumen();
}

function filaHtml(f) {
  const tr = el(`<tr data-id="${f.id}" class="${f.sel ? "sel" : ""}">
    <td class="c-check"><input type="checkbox" ${f.sel ? "checked" : ""} aria-label="Seleccionar"></td>
    <td class="c-mini"><div class="mini">${contenidoMini(f)}</div></td>
    <td class="nombre-actual">${esc(f.archivo.name)}</td>
    <td><div class="nuevo"><input type="text" spellcheck="false" aria-label="Nuevo nombre"><span class="ext-fija">${esc(f.ext)}</span>
      ${f.res?.cands?.length || f.doc?.segs?.length ? `<button type="button" class="desplegar" data-menu title="Ver opciones">${ICONOS.abajo}</button>` : ""}</div></td>
    <td class="c-tipo"><span class="tipo">${esc(f.ext.slice(1) || "—")}</span></td>
    <td class="c-estado">${insignia(f)}</td>
    <td class="c-mover"><button type="button" class="mover quitar" data-quitar-fila title="Quitar de la lista">${ICONOS.quitar}</button></td>
  </tr>`);
  $("input[type=text]", tr).value = f.nuevo;
  return tr;
}

function refrescarEstados() {
  validar();
  for (const f of filas) {
    const tr = $(`tr[data-id="${f.id}"]`, raiz);
    if (tr) $(".c-estado", tr).innerHTML = insignia(f);
  }
  resumen();
}

function resumen() {
  const n = filas.length, cambios = filas.filter((f) => f.nuevo.trim() !== f.base).length;
  $("[data-resumen]", raiz).textContent = n ? `${n} archivo${n === 1 ? "" : "s"} · ${cambios} con nombre nuevo` : "Sin archivos cargados";
  $("[data-pista]", raiz).textContent = n
    ? "✦ Detectar nombres lo lee dentro de cada diploma o certificado  ·  Clic en el nombre nuevo para editar  ·  Ctrl+V pega una columna de Excel"
    : "Agrega archivos para empezar";
  $("[data-descargar]", raiz).disabled = !cambios || !!leyendo;
}

const filaDe = (nodo) => filas.find((f) => f.id === Number(nodo.closest("tr")?.dataset.id));

function eventosTabla(t) {
  $("[data-todos]", t).addEventListener("change", (e) => { filas.forEach((f) => (f.sel = e.target.checked)); pintar(); });
  t.addEventListener("change", (e) => {
    if (e.target.matches("td.c-check input")) {
      const f = filaDe(e.target);
      f.sel = e.target.checked;
      e.target.closest("tr").classList.toggle("sel", f.sel);
    }
  });
  t.addEventListener("input", (e) => {
    if (!e.target.matches(".nuevo input")) return;
    const f = filaDe(e.target);
    f.nuevo = e.target.value;
    if (f.estado && !f.estado.fijo) f.estado = null;
    refrescarEstados();
  });
  // Pegar una columna de Excel: llena desde esta fila hacia abajo
  t.addEventListener("paste", (e) => {
    if (!e.target.matches(".nuevo input")) return;
    const texto = e.clipboardData?.getData("text") || "";
    const lineas = texto.replace(/\r/g, "").split("\n").map((l) => l.split("\t")[0].trim());
    while (lineas.length && !lineas[lineas.length - 1]) lineas.pop();
    if (lineas.length < 2) return;
    e.preventDefault();
    const desde = filas.indexOf(filaDe(e.target));
    lineas.forEach((l, i) => { const f = filas[desde + i]; if (f && l) { f.nuevo = l; f.estado = null; } });
    pintar();
    aviso(`Pegué ${Math.min(lineas.length, filas.length - desde)} nombres desde la fila ${desde + 1}.`);
  });
  t.addEventListener("click", (e) => {
    const quitar = e.target.closest("[data-quitar-fila]");
    if (quitar) {
      const f = filaDe(quitar);
      liberar(f);
      filas = filas.filter((x) => x !== f);
      return pintar();
    }
    const menu = e.target.closest("[data-menu]");
    if (menu) abrirMenu(filaDe(menu), menu);
  });
  // Vista previa grande al pasar el mouse
  let grande = null;
  t.addEventListener("mouseover", (e) => {
    const m = e.target.closest(".mini");
    const f = m && filaDe(m);
    if (!f?.mini || grande) return;
    grande = el(`<div class="mini-grande"><img src="${f.mini}" alt=""></div>`);
    document.body.append(grande);
    const r = m.getBoundingClientRect();
    grande.style.left = `${Math.min(r.right + 12, innerWidth - 292)}px`;
    grande.style.top = `${Math.max(12, Math.min(r.top - 40, innerHeight - 400))}px`;
  });
  t.addEventListener("mouseout", (e) => { if (grande && e.target.closest(".mini")) { grande.remove(); grande = null; } });
}

// ------------------------------------------------ menú ▾ con las opciones encontradas
function cerrarMenus() { $$(".menu").forEach((m) => m.remove()); }

function abrirMenu(f, ancla) {
  cerrarMenus();
  const pref = preferencias();
  const m = el(`<div class="menu" role="menu"></div>`);
  const cands = f.res?.cands || [];
  if (cands.length) {
    m.append(el(`<div class="titulo mono">Nombres encontrados en este documento</div>`));
    cands.forEach((c, i) => {
      const b = el(`<button type="button" role="menuitem"><span></span>${i === 0 ? "<small>más probable</small>" : ""}</button>`);
      $("span", b).textContent = c.nombre;
      b.addEventListener("click", () => { cerrarMenus(); elegir(f, c, pref); });
      m.append(b);
    });
  }
  const usados = new Set(cands.map((c) => clave(c.nombre)));
  const otros = (f.doc?.segs || []).map((s, i) => ({ s, i }))
    .filter(({ s }) => s.texto.length >= 3 && s.texto.length <= 80 && /\p{L}{2}/u.test(s.texto) && !usados.has(clave(s.texto)))
    .slice(0, 14);
  if (otros.length) {
    if (cands.length) m.append(el("<hr>"));
    m.append(el(`<div class="titulo mono">Otros textos del documento</div>`));
    for (const { s, i } of otros) {
      const b = el(`<button type="button" role="menuitem"><span></span></button>`);
      $("span", b).textContent = s.texto;
      b.addEventListener("click", () => { cerrarMenus(); elegir(f, { nombre: s.texto, seg: i, prefijo: null }, pref); });
      m.append(b);
    }
  }
  m.append(el("<hr>"));
  const linea = f.res?.mejor?.vector || cands.find((c) => c.vector)?.vector;
  if (linea) {
    const corregir = el(`<button type="button" role="menuitem">Corregir letras de este nombre…</button>`);
    corregir.addEventListener("click", () => { cerrarMenus(); corregirLetras(f, linea); });
    m.append(corregir);
  }
  const escribir = el(`<button type="button" role="menuitem">Escribir otro nombre…</button>`);
  escribir.addEventListener("click", () => { cerrarMenus(); const i = $(`tr[data-id="${f.id}"] .nuevo input`, raiz); i?.focus(); i?.select(); });
  const original = el(`<button type="button" role="menuitem">Volver al nombre original</button>`);
  original.addEventListener("click", () => { cerrarMenus(); f.nuevo = f.base; f.estado = null; pintar(); });
  m.append(escribir, original);
  document.body.append(m);
  const r = ancla.getBoundingClientRect();
  const alto = m.offsetHeight;
  m.style.left = `${Math.max(12, Math.min(r.left, innerWidth - m.offsetWidth - 12))}px`;
  m.style.top = `${r.bottom + alto + 8 > innerHeight ? Math.max(12, r.top - alto - 6) : r.bottom + 6}px`;
  setTimeout(() => document.addEventListener("pointerdown", function fuera(e) {
    if (!m.contains(e.target)) { m.remove(); document.removeEventListener("pointerdown", fuera); }
  }), 0);
}

async function elegir(f, cand, pref) {
  f.nuevo = formatear(cand.nombre, pref.patron, pref.modo);
  f.estado = { texto: "✓ Elegido", tipo: "ok", fijo: true };
  pintar();
  if (!f.doc) return;
  const regla = crearRegla(f.doc, cand);
  guardarRegla(regla);
  // ¿Hay más documentos con el mismo formato? Se ofrece aplicar la misma elección
  const iguales = [];
  for (const o of filas) {
    if (o === f || !o.doc) continue;
    const { cand: c, calidad } = aplicarRegla(o.doc, regla);
    if (!c || calidad < 2) continue;
    const nombre = formatear(c.nombre, pref.patron, pref.modo);
    if (nombre !== o.nuevo) iguales.push({ o, nombre });
  }
  if (!iguales.length) return;
  const lista = iguales.slice(0, 8).map(({ o, nombre }) => `<li><b>${esc(nombre)}</b> <span class="mono">· ${esc(o.archivo.name)}</span></li>`).join("");
  const si = await dialogo({
    titulo: "Mismo formato",
    texto: `Elegiste «${cand.nombre}». Encontré ${iguales.length} documento${iguales.length === 1 ? "" : "s"} más con el mismo formato. En esa misma parte dicen:`,
    html: `<ul class="lista-corta">${lista}${iguales.length > 8 ? `<li>…y ${iguales.length - 8} más</li>` : ""}</ul><p>¿Aplico la misma elección a esos documentos?</p>`,
    botones: [{ texto: "No, solo este", valor: false, tipo: "fantasma" }, { texto: "Sí, aplicar", valor: true, tipo: "primario" }],
  });
  if (!si) return;
  for (const { o, nombre } of iguales) { o.nuevo = nombre; o.estado = { texto: "✓ Mismo formato", tipo: "ok", fijo: true }; }
  evitarRepetidos();
  pintar();
}

// Si dos documentos dicen el mismo nombre, al segundo se le agrega un número
function evitarRepetidos() {
  const vistos = new Map();
  for (const f of filas) {
    const k = (f.nuevo + f.ext).toLocaleLowerCase("es");
    const n = vistos.get(k) || 0;
    vistos.set(k, n + 1);
    if (n > 0 && f.estado) {
      let i = n + 1, nombre;
      do nombre = `${f.nuevo} (${i++})`; while (vistos.has((nombre + f.ext).toLocaleLowerCase("es")));
      vistos.set((nombre + f.ext).toLocaleLowerCase("es"), 1);
      f.nuevo = nombre;
      f.estado = { ...f.estado, info: `${f.estado.info ? f.estado.info + "\n" : ""}Ese nombre ya estaba en otro archivo; se agregó un número.` };
    }
  }
}

// Pone el nombre sugerido y el estado de cada fila a partir de lo leído en los documentos
function aplicarResultados(listos, pref) {
  const resultados = buscar(listos.map((f) => f.doc), cargarReglas());
  let encontrados = 0, recordados = 0, revisar = 0, faltan = 0;
  listos.forEach((f, i) => {
    const r = (f.res = resultados[i]);
    const d = f.doc;
    if (!r.mejor) {
      f.estado = !d.segs.length && !r.cands.length
        ? { texto: d.error ? "No se pudo leer" : "Sin texto legible", tipo: "alerta", info: d.error || "No encontré texto en este documento." }
        : r.cands.length ? { texto: "Elige una opción ▾", tipo: "alerta" } : { texto: "No encontré el nombre", tipo: "mal" };
      if (r.cands.length) revisar++;
      return;
    }
    encontrados++;
    f.nuevo = formatear(r.mejor.nombre, pref.patron, pref.modo);
    let info = `${r.cands.length} opción${r.cands.length === 1 ? "" : "es"} encontrada${r.cands.length === 1 ? "" : "s"}: usa ▾ para cambiar.`;
    if (d.ocr && !r.deDibujo) info += "\nSe leyó como imagen (OCR): revisa la ortografía.";
    if (r.deDibujo && r.mejor.nombre.includes("?")) {
      faltan++;
      f.estado = { texto: "Faltan letras ▾", tipo: "alerta", info: "Hay letras que todavía no conozco (_): usa ▾ › «Corregir letras de este nombre»." };
    } else if (r.deDibujo) f.estado = { texto: "✦ Leído del diploma", tipo: "ok", info: info + "\nLeído letra por letra desde el dibujo del PDF." };
    else if (r.deRegla) { recordados++; f.estado = { texto: "✦ Formato recordado", tipo: "info", info }; }
    else if (r.deCapa) f.estado = { texto: r.seguro ? "✦ Detectado (capa)" : "✦ Revisar (capa)", tipo: r.seguro ? "ok" : "alerta", info: info + "\nTomado del nombre de la capa de Illustrator que se ve en este PDF." };
    else if (r.seguro) f.estado = { texto: "✦ Detectado", tipo: "ok", info };
    else { revisar++; f.estado = { texto: d.ocr ? "✦ Revisar (OCR) ▾" : "✦ Revisar ▾", tipo: "alerta", info }; }
  });
  evitarRepetidos();
  return { encontrados, recordados, revisar, faltan };
}

// «Corregir letras de este nombre»: el usuario escribe el nombre tal como se ve y se aprenden sus letras
async function corregirLetras(f, linea) {
  const letras = linea.letras.length;
  let texto = await dialogo({
    titulo: "Corregir letras del nombre",
    texto: "Este nombre está dibujado en el PDF (sus letras son figuras, no texto). Escríbelo tal como se ve, respetando mayúsculas y tildes. Solo hay que hacerlo una vez: recordaré estas letras para los demás diplomas.",
    html: `<div class="vista-dibujo">${svgLinea(linea)}</div>
      <div class="campo"><label for="letras-nombre">Nombre como aparece (${letras} letras, sin contar espacios)</label>
      <input type="text" id="letras-nombre" spellcheck="false" autocomplete="off"><small data-cuenta></small></div>`,
    botones: [{ texto: "Cancelar", valor: null, tipo: "fantasma" }, { texto: "Guardar letras", valor: "ok", tipo: "primario" }],
    alAbrir: (d) => {
      const i = $("#letras-nombre", d);
      i.value = linea.texto.includes("?") ? "" : linea.texto;
      i.placeholder = linea.texto.replaceAll("?", "_");
      const contar = () => {
        const n = [...i.value].filter((c) => c.trim()).length;
        $("[data-cuenta]", d).textContent = `${n} de ${letras} letras`;
        $("[data-cuenta]", d).style.color = n === letras ? "var(--exito)" : "";
      };
      i.addEventListener("input", contar);
      contar();
      d.addEventListener("close", () => (d.dataset.valor = i.value), { once: true });
      d.addEventListener("submit", () => (d.dataset.valor = i.value));
      setTimeout(() => i.focus(), 50);
      corregirLetras.dialogo = d;
    },
  });
  if (texto !== "ok") return;
  texto = corregirLetras.dialogo.dataset.valor.trim();
  if (!aprenderLinea(linea, texto)) {
    const n = [...texto].filter((c) => c.trim()).length;
    return aviso(`El nombre dibujado tiene ${letras} letras y escribiste ${n}. Revisa que no falte ni sobre ninguna.`, "mal");
  }
  // Con las letras nuevas se vuelven a leer todos los nombres dibujados de la lista
  const conDibujo = filas.filter((x) => x.doc?.segs?.some((s) => s.vector));
  for (const x of conDibujo) for (const s of x.doc.segs) if (s.vector) s.texto = decodificar(s.vector);
  aplicarResultados(filas.filter((x) => x.doc), preferencias());
  pintar();
  aviso(`Aprendí las letras de «${texto}». Revisé de nuevo los ${conDibujo.length} documentos con nombres dibujados.`);
}

// ------------------------------------------------ Detectar nombres
async function sugerir() {
  if (!filas.length) {
    $("[data-guia]", raiz).hidden = false;
    return aviso("Primero agrega los PDF de los diplomas, certificados o constancias.");
  }
  if (leyendo) return;
  const pref = preferencias();
  const seleccionados = filas.filter((f) => f.sel).length;
  const reglas = cargarReglas();
  const ok = await dialogo({
    titulo: "Detectar nombres",
    texto: "Leo cada documento, encuentro el nombre de la persona y lo pongo en «Nuevo nombre». Funciona con diplomas, certificados y constancias; puedes corregir cualquier nombre antes de descargar.",
    html: `
      <button type="button" class="enlace" data-como>¿Cómo funciona?</button>
      <div class="opciones-radio">
        <label><input type="radio" name="alcance" value="todos" ${seleccionados ? "" : "checked"}> Todos los archivos de la lista (${filas.length})</label>
        <label><input type="radio" name="alcance" value="sel" ${seleccionados ? "checked" : "disabled"}> Solo los seleccionados (${seleccionados})</label>
      </div>
      <div class="campo"><label for="patron">Formato del nombre</label>
        <input type="text" id="patron" value="${esc(pref.patron)}" spellcheck="false">
        <small>{nombre} es donde va el nombre. Ejemplo: Diploma - {nombre}</small></div>
      <div class="opciones-radio">
        <label><input type="radio" name="modo" value="0" ${pref.modo === 0 ? "checked" : ""}> Nombre Propio (María Pérez)</label>
        <label><input type="radio" name="modo" value="1" ${pref.modo === 1 ? "checked" : ""}> MAYÚSCULAS (MARÍA PÉREZ)</label>
        <label><input type="radio" name="modo" value="2" ${pref.modo === 2 ? "checked" : ""}> Tal como aparece en el documento</label>
      </div>
      <div class="vista-previa" data-vista></div>
      ${reglas.length ? `<button type="button" class="boton fantasma chico" data-olvidar>Olvidar formatos aprendidos (${reglas.length})</button>` : ""}`,
    botones: [{ texto: "Cancelar", valor: false, tipo: "fantasma" }, { texto: "Detectar nombres", valor: true, tipo: "primario" }],
    alAbrir: (d) => {
      $("[data-como]", d).addEventListener("click", () => {
        d.close();
        const guia = $("[data-guia]", raiz);
        guia.hidden = false;
        guia.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      const actualizar = () => {
        pref.patron = $("#patron", d).value;
        pref.modo = Number($("input[name=modo]:checked", d).value);
        pref.alcance = $("input[name=alcance]:checked", d).value;
        $("[data-vista]", d).innerHTML = `Vista previa: <b>${esc(formatear("MARÍA JOSÉ PÉREZ DE LA CRUZ", pref.patron, pref.modo))}</b>`;
      };
      d.addEventListener("input", actualizar);
      d.addEventListener("change", actualizar);
      $("[data-olvidar]", d)?.addEventListener("click", async (e) => {
        if (await confirmar("Olvidar formatos", "¿Olvidar los formatos de diploma que me enseñaste? Las próximas sugerencias volverán a empezar desde cero.", "Olvidar")) {
          olvidarReglas();
          e.target.remove();
        }
      });
      actualizar();
    },
  });
  if (!ok) return;
  try { localStorage.setItem("enoch-sugerir", JSON.stringify({ patron: pref.patron, modo: pref.modo })); } catch {}

  const objetivo = (pref.alcance === "sel" ? filas.filter((f) => f.sel) : filas);
  const legibles = objetivo.filter((f) => LEIBLES.includes(extension(f.archivo.name)));
  if (!legibles.length) return aviso("«Detectar nombres» funciona con archivos PDF e imágenes (JPG, PNG…).");

  leyendo = { detener: false };
  const barra = $("[data-progreso]", raiz), detener = $("[data-detener]", raiz);
  barra.hidden = false;
  detener.hidden = false;
  resumen();
  const pista = $("[data-pista]", raiz);
  let hechos = 0;
  for (const f of legibles) {
    if (leyendo.detener) break;
    $("[data-resumen]", raiz).textContent = `Leyendo ${hechos + 1} de ${legibles.length}…`;
    if (!f.doc) {
      f.estado = { texto: "Leyendo…", tipo: "trabajando" };
      refrescarEstados();
      const t0 = performance.now();
      f.doc = await leerDocumento(f.archivo);
      if (f.doc.ocr && performance.now() - t0 > 2500) pista.textContent = "Algunos documentos son imágenes: los leo con OCR (tarda un poco más).";
    }
    hechos++;
    $("div", barra).style.width = `${(hechos / legibles.length) * 100}%`;
  }

  const listos = legibles.filter((f) => f.doc);
  const { encontrados, recordados, revisar, faltan } = aplicarResultados(listos, pref);
  const detenido = leyendo.detener;
  leyendo = null;
  barra.hidden = true;
  detener.hidden = true;
  $("div", barra).style.width = "0";
  pintar();

  let msg = `Encontré un nombre en ${encontrados} de ${legibles.length} documento${legibles.length === 1 ? "" : "s"}${detenido ? " (lectura detenida)" : ""}.`;
  if (recordados) msg += ` ${recordados} con un formato que ya me habías enseñado.`;
  if (revisar) msg += ` Revisa los ${revisar} marcados en ámbar.`;
  if (faltan) msg += ` En ${faltan} el nombre está dibujado con letras que todavía no conozco: usa ▾ › «Corregir letras de este nombre» y las aprenderé.`;
  if (encontrados < legibles.length) msg += " Recuerda: esta función está hecha para diplomas, certificados y constancias. En otros documentos escribe el nombre a mano.";
  await dialogo({
    titulo: "Detectar nombres",
    texto: msg,
    html: `<p>Si un nombre no es el correcto, haz clic en la flecha ▾ junto al «Nuevo nombre» para ver las otras opciones encontradas en ese documento. Al elegir una, puedo aplicar la misma elección a los documentos que tengan el mismo formato.</p><p>Cuando todo esté bien, presiona «Descargar renombrados».</p>`,
  });
}

// ------------------------------------------------ descarga
async function descargarTodo() {
  validar();
  const malos = filas.filter((f) => f.error);
  if (malos.length) {
    refrescarEstados();
    return aviso(`Hay ${malos.length} nombre${malos.length === 1 ? "" : "s"} con problemas. Revisa los marcados en rojo.`, "mal");
  }
  const lista = filas.map((f) => ({ nombre: f.nuevo.trim() + f.ext, blob: f.archivo }));
  const cambios = filas.filter((f) => f.nuevo.trim() !== f.base).length;
  if (lista.length === 1) {
    descargar(lista[0].blob, lista[0].nombre);
  } else {
    const barra = $("[data-progreso]", raiz);
    barra.hidden = false;
    $("[data-resumen]", raiz).textContent = "Preparando el ZIP…";
    const total = filas.reduce((s, f) => s + f.archivo.size, 0);
    try {
      const zip = await empacarZip(lista, (p) => ($("div", barra).style.width = `${p * 100}%`));
      descargar(zip, `ENOCH - ${lista.length} archivos renombrados.zip`);
    } catch (e) {
      aviso(`No se pudo crear el ZIP (${peso(total)}): ${e.message}`, "mal");
    } finally {
      barra.hidden = true;
      $("div", barra).style.width = "0";
    }
  }
  for (const f of filas) if (f.nuevo.trim() !== f.base) f.estado = { texto: "✓ Renombrado", tipo: "ok", fijo: true };
  pintar();
  aviso(`${cambios} archivo${cambios === 1 ? "" : "s"} renombrado${cambios === 1 ? "" : "s"}. ${lista.length > 1 ? "Se descargó el ZIP." : "Se descargó el archivo."}`);
}
