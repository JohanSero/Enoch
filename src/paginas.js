// Secciones Unir, Comprimir y Convertir: una lista de archivos con opciones y un botón principal.
import { $, $$, el, esc, aviso, dialogo, zonaSoltar, soltarEn, partes, extension, ordenNatural, descargar, empacarZip, peso, ICONOS } from "./util.js";
import { miniatura } from "./lector.js";
import { unir, comprimirPdf, UNIBLES, ErrorProtegido } from "./motor.js";
import { LEGIBLES, FORMATOS, decodificarImagen, codificar } from "./imagenes.js";
import { archivosCargados } from "./renombrar.js";

let sigId = 1;

// ------------------------------------------------ lista de archivos reutilizable
export function crearLista({ caja, permitidos, vacio, ordenable, alCambiar: avisar, rechazo }) {
  let items = [], creada = false;
  // No se avisa durante el primer pintado: la sección todavía está armando sus controles
  const alCambiar = () => creada && avisar();
  const api = {
    get items() { return items; },
    agregar(archivos) {
      const ok = [], no = [];
      for (const a of archivos) (permitidos.includes(extension(a.name)) ? ok : no).push(a);
      if (no.length) {
        const nombres = no.slice(0, 8).map((a) => `<li>${esc(a.name)}</li>`).join("") + (no.length > 8 ? `<li>…y ${no.length - 8} más</li>` : "");
        dialogo({ titulo: "Algunos archivos no se agregaron", texto: rechazo, html: `<ul class="lista-corta">${nombres}</ul>` });
      }
      ok.sort((a, b) => ordenNatural(a.name, b.name));
      items.push(...ok.map((archivo) => ({ id: sigId++, archivo, mini: undefined, estado: null, salida: null })));
      api.pintar();
      cargarMinis();
    },
    limpiar() { items.forEach(liberar); items = []; api.pintar(); },
    pintar() {
      caja.innerHTML = "";
      if (!items.length) { caja.append(vacio()); alCambiar(); return; }
      const t = el(`<div class="tabla-envoltura"><table class="archivos"><thead><tr>
        ${ordenable ? `<th class="c-check">#</th>` : ""}<th class="c-mini">Vista</th><th>Archivo</th><th class="c-tipo">Peso</th><th class="c-estado">Estado</th><th class="c-mover"></th>
        </tr></thead><tbody></tbody></table></div>`);
      const tb = $("tbody", t);
      items.forEach((it, i) => {
        tb.append(el(`<tr data-id="${it.id}">
          ${ordenable ? `<td class="c-check"><span class="tipo">${i + 1}</span></td>` : ""}
          <td class="c-mini"><div class="mini">${mini(it)}</div></td>
          <td class="nombre-actual" style="color:var(--tinta)">${esc(it.archivo.name)}</td>
          <td class="c-tipo"><span class="tipo">${peso(it.archivo.size)}</span></td>
          <td class="c-estado" data-estado>${estadoHtml(it)}</td>
          <td class="c-mover">${ordenable ? `<button class="mover" data-subir title="Subir">${ICONOS.arriba}</button><button class="mover" data-bajar title="Bajar">${ICONOS.abajo}</button>` : ""}<button class="mover quitar" data-quitar title="Quitar">${ICONOS.quitar}</button></td>
        </tr>`));
      });
      t.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        const id = Number(b.closest("tr")?.dataset.id);
        const i = items.findIndex((x) => x.id === id);
        if (i < 0) return;
        if (b.matches("[data-quitar]")) { liberar(items[i]); items.splice(i, 1); }
        else if (b.matches("[data-subir]") && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
        else if (b.matches("[data-bajar]") && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
        else if (b.matches("[data-bajar-salida]")) { const s = items[i].salida; return descargar(s.blob, s.nombre); }
        else return;
        api.pintar();
      });
      caja.append(t);
      alCambiar();
    },
    estado(it, e) {
      it.estado = e;
      const celda = $(`tr[data-id="${it.id}"] [data-estado]`, caja);
      if (celda) celda.innerHTML = estadoHtml(it);
    },
  };
  const liberar = (it) => it.mini && URL.revokeObjectURL(it.mini);
  const mini = (it) => (it.mini ? `<img src="${it.mini}" alt="">` : `<span class="ext">${esc(extension(it.archivo.name).toUpperCase().slice(0, 4))}</span>`);
  const estadoHtml = (it) => {
    if (it.salida) return `<div class="resultado">${it.estado ? `<span class="insignia ${it.estado.tipo}">${esc(it.estado.texto)}</span>` : ""}<button class="boton chico" data-bajar-salida>${ICONOS.descarga} Descargar</button></div>`;
    return it.estado ? `<span class="insignia ${it.estado.tipo}" title="${esc(it.estado.info || "")}">${esc(it.estado.texto)}</span>` : `<span class="insignia">Listo para empezar</span>`;
  };
  let cargando = false;
  async function cargarMinis() {
    if (cargando) return;
    cargando = true;
    for (let it; (it = items.find((x) => x.mini === undefined)); ) {
      it.mini = null;
      try {
        const ext = extension(it.archivo.name);
        if (ext === "pdf" || /^(jpe?g|png|gif|webp|avif|bmp|svg)$/.test(ext)) it.mini = await miniatura(it.archivo, 200);
      } catch {}
      const c = $(`tr[data-id="${it.id}"] .mini`, caja);
      if (c) c.innerHTML = mini(it);
    }
    cargando = false;
  }
  api.pintar();
  creada = true;
  return api;
}

export function niveles(nombre, opciones, elegido) {
  return `<div class="niveles">${opciones.map(([v, t, d]) =>
    `<label class="nivel"><input type="radio" name="${nombre}" value="${v}" ${v === elegido ? "checked" : ""}><strong>${t}</strong><span>${d}</span></label>`).join("")}</div>`;
}

export function estructura({ titulo, sub, botonAgregar, aviso: avisoHtml = "", opciones, primario, extraAcciones = "" }) {
  return el(`<section class="seccion">
    <div class="seccion-cabeza">
      <div><h1>${titulo}</h1><p>${sub}</p></div>
      <div class="acciones">
        <label class="boton">${ICONOS.mas} ${botonAgregar}<input type="file" multiple hidden data-agregar></label>
        ${extraAcciones}
        <button class="boton fantasma" data-limpiar>Limpiar</button>
      </div>
    </div>
    ${avisoHtml}
    <div class="tarjeta caja" data-caja></div>
    <div class="tarjeta bloque">${opciones}</div>
    <div class="tarjeta barra-final">
      <div class="estado"><strong data-resumen></strong><span data-pista></span></div>
      <div class="progreso" data-progreso hidden><div></div></div>
      <button class="boton" data-zip hidden>${ICONOS.descarga} Descargar todo (ZIP)</button>
      <button class="boton primario" data-primario>${primario}</button>
    </div>
  </section>`);
}

export function progreso(raiz, p) {
  const b = $("[data-progreso]", raiz);
  b.hidden = p === null;
  $("div", b).style.width = `${(p || 0) * 100}%`;
}

// ================================================ UNIR
export function montarUnir(contenedor) {
  const raiz = estructura({
    titulo: "Unir archivos en PDF",
    sub: "Junta PDF e imágenes en un solo PDF, en el orden de la lista.",
    botonAgregar: "Agregar",
    extraAcciones: `<button class="boton fantasma" data-traer>Traer de Renombrar</button><button class="boton fantasma" data-ordenar>Ordenar por nombre</button>`,
    opciones: `<span class="mono">Nivel de compresión</span>
      ${niveles("nivel-unir", [
        ["ninguna", "Sin compresión", "Une los archivos tal cual, sin modificar nada."],
        ["baja", "Baja", "Quita datos ocultos y repetidos. Se ve igual."],
        ["media", "Media", "Además reduce las imágenes (~150 ppp)."],
        ["alta", "Alta", "Imágenes livianas (~96 ppp), para correo o WhatsApp."],
      ], "baja")}
      <div class="fila-campos"><div class="campo"><label for="nombre-unido">Nombre del PDF</label><input type="text" id="nombre-unido" value="Documento unido" spellcheck="false"></div></div>`,
    primario: "Unir en un PDF",
  });
  contenedor.append(raiz);
  const lista = crearLista({
    caja: $("[data-caja]", raiz),
    permitidos: UNIBLES,
    ordenable: true,
    rechazo: "Para unir se pueden usar archivos PDF e imágenes (JPG, PNG, WebP, HEIC, TIF, GIF, BMP).",
    vacio: () => zonaSoltar({ titulo: "Arrastra aquí los archivos que quieres unir", tipos: "PDF · JPG · PNG · WEBP · HEIC · TIF · GIF", accept: ".pdf,image/*,.heic,.heif,.tif,.tiff", alRecibir: (a) => lista.agregar(a) }),
    alCambiar: () => resumen(),
  });
  function resumen() {
    const n = lista.items.length;
    $("[data-resumen]", raiz).textContent = n ? `${n} archivo${n === 1 ? "" : "s"} para unir` : "Sin archivos";
    $("[data-pista]", raiz).textContent = n ? "Se unirán en el orden de la lista. Usa ▲ / ▼ para cambiarlo." : "Agrega o arrastra archivos a la caja para empezar.";
    $("[data-primario]", raiz).disabled = n < 1;
  };
  resumen();
  $("[data-agregar]", raiz).addEventListener("change", (e) => { lista.agregar([...e.target.files]); e.target.value = ""; });
  $("[data-limpiar]", raiz).addEventListener("click", () => lista.limpiar());
  $("[data-ordenar]", raiz).addEventListener("click", () => { lista.items.sort((a, b) => ordenNatural(a.archivo.name, b.archivo.name)); lista.pintar(); });
  $("[data-traer]", raiz).addEventListener("click", () => {
    const a = archivosCargados();
    if (!a.length) return aviso("En la sección Renombrar no hay archivos cargados.");
    lista.agregar(a);
  });
  soltarEn(raiz, (a) => lista.agregar(a));

  $("[data-primario]", raiz).addEventListener("click", async (e) => {
    const boton = e.currentTarget;
    const nivel = $("input[name=nivel-unir]:checked", raiz).value;
    let nombre = $("#nombre-unido", raiz).value.trim().replace(/[\\/:*?"<>|]/g, "") || "Documento unido";
    if (!/\.pdf$/i.test(nombre)) nombre += ".pdf";
    boton.disabled = true;
    progreso(raiz, 0);
    const entrada = lista.items.reduce((s, it) => s + it.archivo.size, 0);
    try {
      const r = await unir(lista.items.map((it) => it.archivo), nivel, (p, txt) => {
        progreso(raiz, p);
        if (txt) $("[data-resumen]", raiz).textContent = txt;
      });
      descargar(r.blob, nombre);
      const unidos = lista.items.length - r.omitidos.length;
      const ahorro = entrada > r.blob.size ? ` (${Math.min(99, Math.round(100 - (r.blob.size * 100) / entrada))} % más liviano)` : "";
      await dialogo({
        titulo: "PDF unido",
        texto: `Listo: ${unidos} archivo${unidos === 1 ? "" : "s"}, ${r.paginas} página${r.paginas === 1 ? "" : "s"}, ${peso(r.blob.size)}${ahorro}. Se descargó «${nombre}».`,
        html: r.omitidos.length ? `<p>No se pudieron incluir:</p><ul class="lista-corta">${r.omitidos.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "",
      });
    } catch (err) {
      aviso(`No se pudo unir: ${err.message}`, "mal");
    } finally {
      boton.disabled = false;
      progreso(raiz, null);
      resumen();
    }
  });
}

// ================================================ COMPRIMIR
export function montarComprimir(contenedor) {
  const raiz = estructura({
    titulo: "Comprimir PDF",
    sub: "Cada PDF se comprime aparte. Tu original no se modifica.",
    botonAgregar: "Agregar PDF",
    aviso: `<div class="aviso-solo">${ICONOS.alerta}<span>Esta sección comprime <b>solo archivos PDF</b>. Para reducir fotos e imágenes, usa la sección «Convertir».</span></div>`,
    opciones: `<span class="mono">Nivel de compresión</span>
      ${niveles("nivel-comp", [
        ["baja", "Baja", "Quita datos ocultos y repetidos. Se ve exactamente igual."],
        ["media", "Media", "Reduce las imágenes a ~150 ppp. Ideal para correo."],
        ["alta", "Alta", "Imágenes a ~96 ppp. Lo más liviano, para WhatsApp."],
      ], "media")}`,
    primario: "Comprimir PDF",
  });
  contenedor.append(raiz);
  const lista = crearLista({
    caja: $("[data-caja]", raiz),
    permitidos: ["pdf"],
    rechazo: "Por ahora ENOCH comprime solo archivos PDF. Si son imágenes, puedes reducirlas en «Convertir» o volverlas PDF en «Unir».",
    vacio: () => zonaSoltar({ titulo: "Arrastra aquí los PDF que quieres comprimir", tipos: "SOLO ARCHIVOS .PDF", accept: ".pdf,application/pdf", alRecibir: (a) => lista.agregar(a) }),
    alCambiar: () => resumen(),
  });
  function resumen() {
    const n = lista.items.length;
    $("[data-resumen]", raiz).textContent = n ? `${n} PDF para comprimir` : "Sin archivos";
    $("[data-pista]", raiz).textContent = n ? "Cada PDF se guarda como una copia nueva «… (comprimido).pdf»." : "Agrega o arrastra PDF a la caja para empezar.";
    $("[data-primario]", raiz).disabled = !n;
    $("[data-zip]", raiz).hidden = lista.items.filter((x) => x.salida).length < 2;
  };
  resumen();
  $("[data-agregar]", raiz).setAttribute("accept", ".pdf,application/pdf");
  $("[data-agregar]", raiz).addEventListener("change", (e) => { lista.agregar([...e.target.files]); e.target.value = ""; });
  $("[data-limpiar]", raiz).addEventListener("click", () => lista.limpiar());
  soltarEn(raiz, (a) => lista.agregar(a));
  $("[data-zip]", raiz).addEventListener("click", async () => {
    const salidas = lista.items.filter((x) => x.salida).map((x) => x.salida);
    progreso(raiz, 0);
    descargar(await empacarZip(salidas.map((s) => ({ nombre: s.nombre, blob: s.blob })), (p) => progreso(raiz, p)), "ENOCH - PDF comprimidos.zip");
    progreso(raiz, null);
  });

  $("[data-primario]", raiz).addEventListener("click", async (e) => {
    const boton = e.currentTarget;
    const nivel = $("input[name=nivel-comp]:checked", raiz).value;
    boton.disabled = true;
    let antes = 0, despues = 0, ok = 0, iguales = 0;
    const items = lista.items;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      $("[data-resumen]", raiz).textContent = `Comprimiendo ${i + 1} de ${items.length}…`;
      lista.estado(it, { texto: "Comprimiendo…", tipo: "trabajando" });
      it.salida = null;
      try {
        const blob = await comprimirPdf(it.archivo, nivel, (p) => progreso(raiz, (i + p) / items.length));
        if (blob.size > it.archivo.size * 0.98) {
          iguales++;
          lista.estado(it, { texto: "Ya estaba optimizado", tipo: "" });
        } else {
          ok++;
          antes += it.archivo.size;
          despues += blob.size;
          it.salida = { blob, nombre: `${partes(it.archivo.name).base} (comprimido).pdf` };
          lista.estado(it, { texto: `${peso(blob.size)} · −${Math.min(99, Math.round(100 - (blob.size * 100) / it.archivo.size))} %`, tipo: "ok" });
        }
      } catch (err) {
        lista.estado(it, { texto: err instanceof ErrorProtegido ? "Protegido con contraseña" : "No se pudo leer", tipo: "mal", info: err.message });
      }
    }
    progreso(raiz, null);
    boton.disabled = false;
    resumen();
    const salidas = items.filter((x) => x.salida);
    if (salidas.length === 1) descargar(salidas[0].salida.blob, salidas[0].salida.nombre);
    let msg = `${ok} de ${items.length} PDF comprimido${ok === 1 ? "" : "s"}`;
    if (antes) msg += `: ${peso(antes)} → ${peso(despues)} (${Math.min(99, Math.round(100 - (despues * 100) / antes))} % menos)`;
    msg += ".";
    if (iguales) msg += ` ${iguales} ya estaba${iguales === 1 ? "" : "n"} optimizado${iguales === 1 ? " y no se cambió" : "s y no se cambiaron"}.`;
    await dialogo({
      titulo: "Compresión lista",
      texto: msg,
      html: `<p>${salidas.length > 1 ? "Descarga cada uno desde la lista o todos juntos con «Descargar todo (ZIP)»." : salidas.length ? "Se descargó la copia comprimida." : ""} Los archivos originales no se modificaron.</p>
        <p style="font-size:12.5px">Nota: la copia conserva todas las páginas tal como se ven, pero no el índice de marcadores del PDF.</p>`,
    });
  });
}

// ================================================ CONVERTIR IMÁGENES
export function montarConvertir(contenedor) {
  const raiz = estructura({
    titulo: "Convertir imágenes",
    sub: "Cambia el formato de tus fotos e imágenes y, si quieres, redúcelas de tamaño.",
    botonAgregar: "Agregar imágenes",
    opciones: `<span class="mono">Convertir a</span>
      ${niveles("formato", Object.entries(FORMATOS).map(([k, f]) => [k, f.nombre, f.nota]), "jpg")}
      <div class="fila-campos">
        <div class="campo" data-calidad><label for="calidad">Calidad · <span data-valor>85</span> %</label><input type="range" id="calidad" min="40" max="100" value="85"><small>Menos calidad = archivo más liviano.</small></div>
        <div class="campo"><label for="lado">Tamaño máximo</label>
          <select id="lado">
            <option value="0">Original (sin cambiar)</option><option value="3840">3840 px · 4K</option><option value="2560">2560 px</option>
            <option value="1920">1920 px · Full HD</option><option value="1280">1280 px · redes y web</option><option value="800">800 px · miniatura</option>
          </select><small>Medida del lado más largo. Nunca se agranda.</small></div>
      </div>`,
    primario: "Convertir",
  });
  contenedor.append(raiz);
  const lista = crearLista({
    caja: $("[data-caja]", raiz),
    permitidos: LEGIBLES,
    rechazo: "Aquí se convierten imágenes: JPG, PNG, WebP, AVIF, HEIC (iPhone), TIF, GIF, BMP y SVG. Para PDF usa «Unir» o «Comprimir».",
    vacio: () => zonaSoltar({ titulo: "Arrastra aquí tus imágenes", tipos: "JPG · PNG · WEBP · AVIF · HEIC · TIF · GIF · BMP · SVG", accept: "image/*,.heic,.heif,.tif,.tiff", alRecibir: (a) => lista.agregar(a) }),
    alCambiar: () => resumen(),
  });
  function resumen() {
    const n = lista.items.length;
    $("[data-resumen]", raiz).textContent = n ? `${n} imagen${n === 1 ? "" : "es"}` : "Sin imágenes";
    $("[data-pista]", raiz).textContent = n ? "Las fotos de iPhone (HEIC) también funcionan." : "Agrega o arrastra imágenes a la caja para empezar.";
    $("[data-primario]", raiz).disabled = !n;
    $("[data-zip]", raiz).hidden = lista.items.filter((x) => x.salida).length < 2;
  };
  resumen();
  const calidad = $("#calidad", raiz);
  const actualizar = () => {
    const f = FORMATOS[$("input[name=formato]:checked", raiz).value];
    $("[data-calidad]", raiz).hidden = !f.calidad;
    $("[data-valor]", raiz).textContent = calidad.value;
  };
  raiz.addEventListener("input", actualizar);
  raiz.addEventListener("change", actualizar);
  actualizar();
  $("[data-agregar]", raiz).setAttribute("accept", "image/*,.heic,.heif,.tif,.tiff");
  $("[data-agregar]", raiz).addEventListener("change", (e) => { lista.agregar([...e.target.files]); e.target.value = ""; });
  $("[data-limpiar]", raiz).addEventListener("click", () => lista.limpiar());
  soltarEn(raiz, (a) => lista.agregar(a));
  $("[data-zip]", raiz).addEventListener("click", async () => {
    const salidas = lista.items.filter((x) => x.salida).map((x) => x.salida);
    progreso(raiz, 0);
    descargar(await empacarZip(salidas, (p) => progreso(raiz, p)), "ENOCH - imagenes convertidas.zip");
    progreso(raiz, null);
  });

  $("[data-primario]", raiz).addEventListener("click", async (e) => {
    const boton = e.currentTarget;
    const formato = $("input[name=formato]:checked", raiz).value;
    const opciones = { formato, calidad: Number(calidad.value) / 100, lado: Number($("#lado", raiz).value) };
    boton.disabled = true;
    const items = lista.items;
    let ok = 0, antes = 0, despues = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      $("[data-resumen]", raiz).textContent = `Convirtiendo ${i + 1} de ${items.length}…`;
      progreso(raiz, i / items.length);
      lista.estado(it, { texto: "Convirtiendo…", tipo: "trabajando" });
      it.salida = null;
      try {
        const bmp = await decodificarImagen(it.archivo);
        const blob = await codificar(bmp, opciones);
        bmp.close?.();
        it.salida = { blob, nombre: `${partes(it.archivo.name).base}.${FORMATOS[formato].ext}` };
        ok++;
        antes += it.archivo.size;
        despues += blob.size;
        const dif = Math.min(99, Math.round(100 - (blob.size * 100) / it.archivo.size));
        lista.estado(it, { texto: `${FORMATOS[formato].nombre} · ${peso(blob.size)}${dif > 0 ? ` · −${dif} %` : ""}`, tipo: "ok" });
      } catch (err) {
        lista.estado(it, { texto: "No se pudo convertir", tipo: "mal", info: err.message });
      }
    }
    progreso(raiz, null);
    boton.disabled = false;
    resumen();
    const salidas = items.filter((x) => x.salida);
    if (salidas.length === 1) descargar(salidas[0].salida.blob, salidas[0].salida.nombre);
    else if (salidas.length > 1) {
      progreso(raiz, 0);
      descargar(await empacarZip(salidas.map((x) => x.salida), (p) => progreso(raiz, p)), "ENOCH - imagenes convertidas.zip");
      progreso(raiz, null);
    }
    aviso(`${ok} de ${items.length} convertida${ok === 1 ? "" : "s"}${antes ? ` · ${peso(antes)} → ${peso(despues)}` : ""}.${salidas.length > 1 ? " Se descargó el ZIP." : ""}`);
  });
}
