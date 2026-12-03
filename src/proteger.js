// Sección Proteger: bloquear PDF con contraseña y permisos, o desbloquearlos conociendo la contraseña.
import { $, el, aviso, dialogo, zonaSoltar, soltarEn, partes, descargar, empacarZip, ICONOS } from "./util.js";
import { crearLista, niveles, estructura, progreso } from "./paginas.js";

const ojo = `<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;

export function montarProteger(contenedor) {
  const raiz = estructura({
    titulo: "Bloquear o desbloquear PDF",
    sub: "Ponle contraseña a tus PDF o quítasela a los que ya tienen una que conoces.",
    botonAgregar: "Agregar PDF",
    opciones: `<span class="mono">¿Qué quieres hacer?</span>
      ${niveles("modo-proteger", [
        ["bloquear", "🔒 Bloquear", "Pide una contraseña para abrir el PDF y, si quieres, impide imprimir, copiar o modificar."],
        ["desbloquear", "🔓 Desbloquear", "Quita la contraseña de un PDF del que conoces la clave, o quita los límites de imprimir y copiar."],
      ], "bloquear")}
      <div data-bloquear class="formulario-clave">
        <div class="fila-campos">
          <div class="campo"><label for="clave-abrir">Contraseña para abrir</label>
            <div class="clave"><input type="password" id="clave-abrir" autocomplete="new-password" spellcheck="false"><button type="button" class="boton fantasma chico" data-ver aria-label="Mostrar contraseña">${ojo}</button></div>
            <small>Déjala vacía si solo quieres limitar permisos.</small></div>
          <div class="campo"><label for="clave-repetir">Repite la contraseña</label>
            <input type="password" id="clave-repetir" autocomplete="new-password" spellcheck="false"><small data-coincide></small></div>
        </div>
        <div class="permisos">
          <span>Lo que se podrá hacer con el PDF:</span>
          <label><input type="checkbox" data-permiso="imprimir" checked> Imprimir</label>
          <label><input type="checkbox" data-permiso="copiar" checked> Copiar texto</label>
          <label><input type="checkbox" data-permiso="modificar" checked> Modificar</label>
        </div>
        <p class="nota-clave">${ICONOS.alerta}<span>Guarda bien la contraseña: <b>ENOCH no la guarda y no hay forma de recuperarla</b>. El cifrado es AES de 256 bits, el más fuerte que admite el formato PDF.</span></p>
      </div>
      <div data-desbloquear class="formulario-clave" hidden>
        <div class="fila-campos">
          <div class="campo"><label for="clave-quitar">Contraseña del PDF</label>
            <div class="clave"><input type="password" id="clave-quitar" autocomplete="off" spellcheck="false"><button type="button" class="boton fantasma chico" data-ver aria-label="Mostrar contraseña">${ojo}</button></div>
            <small>Solo si el PDF pide contraseña para abrirse. Si varios usan la misma, sirve para todos.</small></div>
        </div>
        <p class="nota-clave">${ICONOS.alerta}<span><b>ENOCH no adivina contraseñas.</b> Para quitar la contraseña de apertura necesitas conocerla. Si el PDF solo tiene límites (no imprimir, no copiar), se quitan sin contraseña. Úsalo solo con documentos tuyos o con permiso de su dueño.</span></p>
      </div>`,
    primario: "Bloquear PDF",
  });
  contenedor.append(raiz);

  const lista = crearLista({
    caja: $("[data-caja]", raiz),
    permitidos: ["pdf"],
    rechazo: "Aquí solo se pueden proteger o desbloquear archivos PDF.",
    vacio: () => zonaSoltar({ titulo: "Arrastra aquí tus PDF", tipos: "SOLO ARCHIVOS .PDF", accept: ".pdf,application/pdf", alRecibir: (a) => lista.agregar(a) }),
    alCambiar: () => resumen(),
  });

  const modo = () => $("input[name=modo-proteger]:checked", raiz).value;
  function resumen() {
    const n = lista.items.length, m = modo();
    $("[data-resumen]", raiz).textContent = n ? `${n} PDF para ${m === "bloquear" ? "bloquear" : "desbloquear"}` : "Sin archivos";
    $("[data-pista]", raiz).textContent = n
      ? `Cada PDF se guarda como una copia nueva «… (${m === "bloquear" ? "protegido" : "desbloqueado"}).pdf».`
      : "Agrega o arrastra PDF a la caja para empezar.";
    $("[data-primario]", raiz).textContent = m === "bloquear" ? "Bloquear PDF" : "Desbloquear PDF";
    $("[data-primario]", raiz).disabled = !n;
    $("[data-zip]", raiz).hidden = lista.items.filter((x) => x.salida).length < 2;
  }

  const coincide = () => {
    const a = $("#clave-abrir", raiz).value, b = $("#clave-repetir", raiz).value;
    const s = $("[data-coincide]", raiz);
    s.textContent = !b ? "" : a === b ? "✓ Coinciden" : "No coinciden";
    s.style.color = !b ? "" : a === b ? "var(--exito)" : "var(--peligro)";
  };
  raiz.addEventListener("change", (e) => {
    if (e.target.name !== "modo-proteger") return;
    $("[data-bloquear]", raiz).hidden = modo() !== "bloquear";
    $("[data-desbloquear]", raiz).hidden = modo() !== "desbloquear";
    lista.items.forEach((it) => { it.salida = null; it.estado = null; });
    lista.pintar();
    resumen();
  });
  raiz.addEventListener("input", (e) => { if (e.target.id === "clave-abrir" || e.target.id === "clave-repetir") coincide(); });
  raiz.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ver]");
    if (!b) return;
    const i = b.parentElement.querySelector("input");
    i.type = i.type === "password" ? "text" : "password";
    if (i.id === "clave-abrir") $("#clave-repetir", raiz).type = i.type;
  });

  resumen();
  $("[data-agregar]", raiz).setAttribute("accept", ".pdf,application/pdf");
  $("[data-agregar]", raiz).addEventListener("change", (e) => { lista.agregar([...e.target.files]); e.target.value = ""; });
  $("[data-limpiar]", raiz).addEventListener("click", () => lista.limpiar());
  soltarEn(raiz, (a) => lista.agregar(a));
  $("[data-zip]", raiz).addEventListener("click", async () => {
    const salidas = lista.items.filter((x) => x.salida).map((x) => x.salida);
    progreso(raiz, 0);
    descargar(await empacarZip(salidas, (p) => progreso(raiz, p)), modo() === "bloquear" ? "ENOCH - PDF protegidos.zip" : "ENOCH - PDF desbloqueados.zip");
    progreso(raiz, null);
  });

  $("[data-primario]", raiz).addEventListener("click", async (e) => {
    const m = modo();
    const opciones = { abrir: $("#clave-abrir", raiz).value };
    for (const c of raiz.querySelectorAll("[data-permiso]")) opciones[c.dataset.permiso] = c.checked;
    if (m === "bloquear") {
      const limita = !opciones.imprimir || !opciones.copiar || !opciones.modificar;
      if (!opciones.abrir && !limita) return aviso("Escribe una contraseña o desmarca algún permiso: así no habría nada que proteger.", "mal");
      if (opciones.abrir !== $("#clave-repetir", raiz).value) return aviso("Las dos contraseñas no coinciden.", "mal");
    }
    const clave = $("#clave-quitar", raiz).value;
    const boton = e.currentTarget;
    boton.disabled = true;
    const { estadoPdf, bloquear, desbloquear, ErrorContrasena } = await import("./qpdf.js");
    const items = lista.items;
    let ok = 0, libres = 0, piden = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      progreso(raiz, i / items.length);
      $("[data-resumen]", raiz).textContent = `${m === "bloquear" ? "Bloqueando" : "Desbloqueando"} ${i + 1} de ${items.length}…`;
      lista.estado(it, { texto: "Trabajando…", tipo: "trabajando" });
      it.salida = null;
      const base = partes(it.archivo.name).base;
      try {
        const bytes = new Uint8Array(await it.archivo.arrayBuffer());
        if (m === "bloquear") {
          const salida = await bloquear(bytes, opciones);
          it.salida = { blob: new Blob([salida], { type: "application/pdf" }), nombre: `${base} (protegido).pdf` };
          ok++;
          lista.estado(it, { texto: opciones.abrir ? "🔒 Con contraseña" : "🔒 Con permisos limitados", tipo: "ok" });
        } else {
          const estado = await estadoPdf(bytes);
          if (estado === "libre") {
            libres++;
            lista.estado(it, { texto: "No estaba protegido", tipo: "" });
            continue;
          }
          const salida = await desbloquear(bytes, clave);
          it.salida = { blob: new Blob([salida], { type: "application/pdf" }), nombre: `${base} (desbloqueado).pdf` };
          ok++;
          lista.estado(it, { texto: estado === "con-clave" ? "🔓 Contraseña quitada" : "🔓 Límites quitados", tipo: "ok" });
        }
      } catch (err) {
        if (err instanceof ErrorContrasena) {
          piden++;
          lista.estado(it, { texto: m === "bloquear" ? "Ya tiene contraseña" : clave ? "Contraseña incorrecta" : "Pide contraseña", tipo: "mal", info: "Escribe la contraseña del PDF y vuelve a intentarlo." });
        } else {
          lista.estado(it, { texto: "No se pudo procesar", tipo: "mal", info: err.message });
        }
      }
    }
    progreso(raiz, null);
    boton.disabled = false;
    resumen();
    const salidas = items.filter((x) => x.salida);
    if (salidas.length === 1) descargar(salidas[0].salida.blob, salidas[0].salida.nombre);
    let msg = `${ok} de ${items.length} PDF ${m === "bloquear" ? "protegido" : "desbloqueado"}${ok === 1 ? "" : "s"}.`;
    if (libres) msg += ` ${libres} no tenía${libres === 1 ? "" : "n"} protección.`;
    if (piden) msg += m === "bloquear"
      ? ` ${piden} ya tenía${piden === 1 ? "" : "n"} contraseña: desbloquéalo${piden === 1 ? "" : "s"} primero.`
      : clave
        ? ` ${piden} pide${piden === 1 ? "" : "n"} una contraseña que no coincide: revísala y vuelve a intentarlo.`
        : ` ${piden} pide${piden === 1 ? "" : "n"} contraseña para abrirse: escríbela en «Contraseña del PDF» y vuelve a intentarlo.`;
    await dialogo({
      titulo: m === "bloquear" ? "PDF protegidos" : "PDF desbloqueados",
      texto: msg,
      html: salidas.length > 1 ? `<p>Descarga cada uno desde la lista o todos juntos con «Descargar todo (ZIP)».</p>` : salidas.length ? "<p>Se descargó la copia. Tu archivo original no se modificó.</p>" : "",
    });
  });
}
