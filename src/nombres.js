// Detección del nombre de la persona en diplomas. Port de NameFinder.cs (ENOCH de escritorio).
const palabras = (s) => new Set(s.split(/\s+/).filter(Boolean));

const ROLES =
  "rector rectora vicerrector vicerrectora director directora subdirector subdirectora coordinador coordinadora " +
  "gerente decano decana secretario secretaria presidente presidenta representante jefe jefa instructor instructora " +
  "alcalde alcaldesa gobernador gobernadora ministro ministra supervisor supervisora administrador administradora " +
  "vicepresidente vicepresidenta fundador fundadora ceo lider";
const CARGOS = palabras(ROLES);

// Palabras de plantilla (no forman parte de un nombre de persona)
const PLANTILLA = palabras(
  "diploma diplomas certificado certificados certificacion certifica certificamos constancia constar reconocimiento " +
  "otorga otorgan otorgado otorgada otorgamos confiere presente curso cursos seminario taller diplomado programa modulo " +
  "universidad instituto colegio escuela fundacion corporacion academia facultad institucion centro rector rectora director directora " +
  "coordinador coordinadora gerente decano decana secretario secretaria presidente presidenta representante legal academica " +
  "academico firma fecha ciudad horas hora intensidad participacion asistencia aprobacion aprobado haber culminado " +
  "satisfactoriamente realizado realizada durante enero febrero marzo abril mayo junio julio agosto septiembre setiembre " +
  "octubre noviembre diciembre certificate awarded completion course this that has the for and titulo grado tecnico " +
  "tecnologo profesional especializacion maestria doctorado bachiller identificado identificada cedula documento " +
  "marketing digital ventas gestion administracion formacion educacion capacitacion evento congreso conferencia " +
  "ingenieria contaduria derecho medicina enfermeria psicologia licenciatura pregrado posgrado aprendiz lider liderazgo " +
  "excelencia merito honor honores mencion felicitaciones graduando graduado graduada egresado egresada estudiante " +
  "participante asistente ponente conferencista docente profesor profesora tutor tutora " + ROLES);

// Instituciones, países, ciudades: «República de Colombia» no es una persona
const INSTITUCION = palabras(
  "republica colombia mexico peru chile argentina ecuador venezuela bolivia paraguay uruguay panama guatemala honduras " +
  "nicaragua cuba dominicana espana nacional nacion ministerio gobierno departamento departamental gobernacion alcaldia " +
  "municipio municipal distrito distrital servicio camara comercio empresa empresas sociedad asociacion federacion liga " +
  "club junta consejo comite oficina direccion unidad sistema grupo equipo area sede campus sas ltda inc policia ejercito " +
  "armada fuerza fuerzas registraduria contraloria procuraduria fiscalia superintendencia agencia ministra ministro " +
  "bogota medellin cali barranquilla cartagena bucaramanga pereira manizales cucuta ibague villavicencio monteria neiva " +
  "popayan sincelejo valledupar tunja quibdo riohacha yopal florencia leticia antioquia cundinamarca atlantico bolivar " +
  "santander boyaca caldas risaralda quindio tolima huila narino cauca cordoba sucre cesar magdalena guajira meta casanare " +
  "choco caqueta amazonas putumayo arauca vichada guaviare vaupes guainia valle pacifico caribe andina oriente occidente " +
  "norte sur regional seccional internacional mundial global latinoamericana latinoamericano iberoamericana americana " +
  "tecnologica tecnologico pedagogica politecnico politecnica superior publica privada autonoma catolica pontificia " +
  "cooperativa comunitaria");

// Nombres de pila frecuentes: si el texto empieza con uno, casi seguro es una persona
const DE_PILA = palabras(
  "maria jose juan luis carlos jorge andres camilo sebastian daniel david diego felipe alejandro santiago mateo nicolas " +
  "samuel miguel angel gabriel julian julio cesar oscar fernando ricardo eduardo javier francisco antonio manuel rafael " +
  "pedro pablo alberto alvaro hernan hector hugo ivan jaime jairo jesus john jhon jhonatan jonathan kevin leonardo " +
  "mauricio mario martin nestor omar orlando raul ruben sergio william wilson edwin fabian german gustavo gonzalo " +
  "guillermo humberto enrique esteban emilio ernesto fredy freddy harold henry jair jefferson joel johan jhoan " +
  "cristian christian brayan bryan duvan dylan edgar elkin fabio gerardo gilberto gregorio ignacio isaac jacobo joaquin " +
  "lorenzo lucas marco marcos matias maximiliano moises nelson octavio rodrigo rodolfo roberto rolando salvador simon " +
  "tomas victor vicente wilmer yesid yeison yefferson alexander alex alexis anderson arturo augusto benjamin bernardo " +
  "cristobal dario elias emanuel emmanuel ezequiel fidel franco gael hernando horacio ismael jeronimo leandro leon " +
  "luciano marcelo mariano norberto patricio ramiro reinaldo renato ronald saul teodoro ulises valentin " +
  "wilfredo yamid albeiro aldemar arley didier eider ferney jhonny jhony milton ovidio robinson uriel " +
  "ana laura sofia valentina isabella camila daniela mariana gabriela natalia andrea carolina catalina juliana paula " +
  "alejandra adriana angela angelica beatriz carmen claudia cristina diana elena elizabeth esperanza estefania " +
  "fernanda gloria isabel jennifer jenny johana johanna jessica karen katherine kelly leidy lina liliana lorena lucia " +
  "luisa luz manuela margarita maritza marta martha melissa monica nancy olga patricia paola pilar rosa sandra sara " +
  "silvia sonia susana tatiana teresa vanessa veronica viviana ximena yolanda yuliana yurani zulma alba alicia amparo " +
  "antonia aura blanca brenda carla cecilia clara constanza dayana deisy dora edith emilia emily erika esther eva " +
  "flor francy gina graciela helena ines irene jazmin julieta karina karol ingrid lady lida lilia luciana " +
  "magda marcela mercedes miriam mirian nataly nathalia nelly nidia noemi nora nubia olivia pamela raquel rocio " +
  "rosario ruth salome stella stephanie tania valeria vanesa victoria violeta wendy yaneth yenny yesenia yessica " +
  "yineth yuli yulieth zoraida abigail agustina alison allison anabel antonella aracely ariana astrid brigitte " +
  "candelaria celeste consuelo dalia dolores elisa eliana emma estela fabiola fatima francisca gisela guadalupe " +
  "hilda iris isabela josefina juana judith julia kimberly lucy mabel maira mayra maryory melany mia micaela " +
  "milena mireya nayeli nicole noelia regina rebeca renata rubi samanta samantha selena shirley silvana " +
  "susan tamara valery vivian yadira yazmin zoe dary deyanira marleny marlene yurany leydi mildred");

export const CONECTORES = palabras("de del la las los y e da das do dos van von di le");

const EN_LINEA = /(?:certifica(?:mos|n)?\s+que|hace(?:n|mos)?\s+constar\s+que|otorga(?:n|mos)?(?:\s+(?:el|la|este|esta|presente|diploma|certificado|reconocimiento|menci[oó]n))*\s+a|confiere(?:n)?(?:\s+(?:el|la|presente|diploma|certificado|t[ií]tulo))*\s+a|a\s+favor\s+de|a\s+nombre\s+de|reconocimiento\s+a|otorgad[oa]\s+a|entregad[oa]\s+a|certifies\s+that|awarded\s+to|presented\s+to)\s*:?\s+(.+)$/i;
const CORTAR = /\s*(?:,|;|\bidentificad|\bcon\s+(?:c|d|t|n)|\bc\.?\s?c\b|\bpor\b|\bquien\b|\bha\b|\bhan\b|\basisti|\bparticip|\bcurs[oó]\b|\bcomplet|\baprob|\bal\b|\ben\b|\bdurante\b|\bhas\b|\bfor\b)/i;

export const plano = (s) => s.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase();
export const clave = (s) => plano(s).replace(/[^\p{L}]/gu, "");
const esMinuscula = (c) => c !== c.toUpperCase() && c === c.toLowerCase();

export function disparador(previo) {
  const p = plano(previo).trim().replace(/[:,. ]+$/, "").trim();
  return p === "a" || p.endsWith(" a") || p.endsWith(" que") || p.endsWith("a favor de") || p.endsWith("a nombre de") ||
    p.endsWith(" to") || p.endsWith("that") || p.endsWith("otorga") || p.endsWith("confiere");
}

function limpiar(s) {
  s = s.replace(/\s+/g, " ").trim().replace(/^[:,;.\-–—"'“” ]+|[:,;.\-–—"'“” ]+$/g, "");
  s = s.replace(/^(?:sr|sra|srta|señor|señora|señorita)\.?\s+/i, "");
  return s.trim();
}

// Forma mínima de un nombre: letras, 2 a 8 palabras, sin números
function forma(c) {
  if (c.length < 4 || c.length > 80) return false;
  if (!/^[\p{L}? \-'’.]+$/u.test(c)) return false;
  const w = c.split(" ");
  if (w.length < 2 || w.length > 8) return false;
  if (w.filter((x) => x.replace(/\.$/, "").length === 1).length > 2) return false;
  return (c.match(/[\p{L}?]/gu) || []).length >= 4;
}

// Qué tan «de persona» es un texto (sin mirar su posición en el documento)
function puntajeNombre(c) {
  let s = 0;
  const w = c.split(" ").map((x) => plano(x).replace(/^[.\-']+|[.\-']+$/g, ""));
  s -= 60 * w.filter((x) => PLANTILLA.has(x)).length + 90 * w.filter((x) => INSTITUCION.has(x)).length;
  s -= 50 * c.split(" ").filter((x) => x && esMinuscula(x[0]) && !CONECTORES.has(plano(x))).length;
  if (w.length && DE_PILA.has(w[0])) s += 30;
  else if (w.length > 1 && DE_PILA.has(w[1])) s += 15;
  else s -= 5;
  const reales = w.filter((x) => !CONECTORES.has(x)).length;
  if (reales >= 2 && reales <= 5) s += 10;
  if (w.length && CONECTORES.has(w[0])) s -= 40;
  return s;
}

export const CAPA = "@capa";

// Capas con nombre de persona. «fuerte»: el archivo trae varias capas con nombres (diplomas por lotes en
// Illustrator), así que la capa que tiene dibujo es la de este diploma.
function candidatosCapa(d) {
  const conNombre = d.capas.map((l) => ({ ops: l.ops, nombre: limpiar(l.titulo) }))
    .filter((l) => forma(l.nombre) && puntajeNombre(l.nombre) >= -10);
  const fuerte = conNombre.length >= 3;
  const cands = conNombre.filter((l) => l.ops >= 5).sort((a, b) => b.ops - a.ops)
    .map((l) => ({ nombre: l.nombre, puntaje: (fuerte ? 200 : 40) + puntajeNombre(l.nombre), seg: -1, prefijo: CAPA }));
  return { cands, fuerte };
}

// docs: [{ segs, capas, ocr }] → [{ cands, mejor, seguro, deRegla, deCapa }]
export function buscar(docs, reglas = []) {
  const frec = new Map();
  for (const d of docs) {
    const vistos = new Set();
    for (const s of d.segs) { const k = clave(s.texto); if (k && !vistos.has(k)) { vistos.add(k); frec.set(k, (frec.get(k) || 0) + 1); } }
  }
  const n = docs.filter((d) => d.segs.length).length;
  const umbral = n >= 2 ? Math.max(2, Math.ceil(n * 0.5)) : Infinity;

  return docs.map((d) => {
    const r = { cands: [], mejor: null, seguro: false, deRegla: false, deCapa: false };
    const { cands: deCapas, fuerte } = candidatosCapa(d);
    if (!d.segs.length) {
      r.cands = deCapas;
      if (fuerte && deCapas.length) Object.assign(r, { mejor: deCapas[0], seguro: deCapas.length === 1, deCapa: true });
      return r;
    }
    const segs = d.segs;
    const max = Math.max(...segs.map((s) => s.tam), 0.01);
    const esPlantilla = (s) => (frec.get(clave(s.texto)) || 0) >= umbral;
    const hayPlantilla = n >= 2 && segs.some(esPlantilla);

    const porNombre = new Map();
    segs.forEach((seg, i) => {
      const tmpl = esPlantilla(seg);
      const opciones = [];
      const m = seg.texto.match(EN_LINEA);
      if (m) {
        let resto = m[1];
        const corte = resto.match(CORTAR);
        if (corte && corte.index > 0) resto = resto.slice(0, corte.index);
        opciones.push([resto, plano(seg.texto.slice(0, seg.texto.length - m[1].length)).trim()]);
      }
      opciones.push([seg.texto, null]);
      const firmante = i + 1 < segs.length && plano(segs[i + 1].texto).split(" ").some((x) => CARGOS.has(x.replace(/[.,:]/g, "")));

      for (const [texto, prefijo] of opciones) {
        const c = limpiar(texto);
        if (!forma(c)) continue;
        let s = (50 * seg.tam) / max + puntajeNombre(c);
        if (i > 0 && disparador(segs[i - 1].texto)) s += 45;
        if (prefijo !== null) s += 45;
        if (hayPlantilla && !tmpl) s += 30;
        if (tmpl && prefijo === null) s -= 60;
        if (firmante && prefijo === null) s -= 35;
        if (seg.vector) s += c.includes("?") ? 10 : 30; // leído letra por letra desde el dibujo
        const k = clave(c) + (c.includes("?") ? "?" + i : "");
        const previo = porNombre.get(k);
        if (!previo || previo.puntaje < s) porNombre.set(k, { nombre: c, puntaje: s, seg: i, prefijo, vector: seg.vector || null });
      }
    });
    const conocidos = new Set([...porNombre.values()].map((c) => clave(c.nombre)));
    r.cands = [...porNombre.values(), ...deCapas.filter((c) => !conocidos.has(clave(c.nombre)))]
      .sort((a, b) => b.puntaje - a.puntaje).slice(0, 8);

    // Nombre dibujado leído completo: es lo más confiable. Si no, la capa de Illustrator como respaldo.
    const vec = r.cands.find((c) => c.vector && c.puntaje > 25);
    if (vec && !vec.nombre.includes("?")) {
      r.cands = [vec, ...r.cands.filter((c) => c !== vec)];
      Object.assign(r, { mejor: vec, seguro: true, deDibujo: true });
    } else if (fuerte && deCapas.length) {
      const lc = deCapas[0];
      r.cands = [lc, ...r.cands.filter((c) => c !== lc)];
      Object.assign(r, { mejor: lc, seguro: deCapas.length === 1, deCapa: true });
    } else if (vec) {
      r.cands = [vec, ...r.cands.filter((c) => c !== vec)];
      Object.assign(r, { mejor: vec, seguro: false, deDibujo: true });
    }

    // ¿Coincide con un formato que el usuario ya eligió antes?
    if (!r.mejor)
      for (const regla of reglas) {
        const { cand, calidad } = aplicarRegla(d, regla);
        if (!cand || calidad < 2) continue;
        r.cands = [cand, ...r.cands.filter((c) => clave(c.nombre) !== clave(cand.nombre))];
        Object.assign(r, { mejor: cand, seguro: true, deRegla: true });
        break;
      }

    if (!r.mejor && r.cands.length && r.cands[0].puntaje > 25) {
      r.mejor = r.cands[0];
      const margen = r.cands.length > 1 ? r.mejor.puntaje - r.cands[1].puntaje : 99;
      r.seguro = !d.ocr && r.mejor.puntaje >= 80 && margen >= 20;
    }
    return r;
  });
}

// ------------------------------------------------ formatos aprendidos («mismo formato»)
export function crearRegla(d, c) {
  if (c.seg < 0 || c.prefijo === CAPA) return { prefijo: CAPA, previo: "", siguiente: "", razon: 0 };
  const segs = d.segs;
  const max = Math.max(...segs.map((s) => s.tam), 0.01);
  return {
    previo: c.seg > 0 ? clave(segs[c.seg - 1].texto) : "",
    siguiente: c.seg + 1 < segs.length ? clave(segs[c.seg + 1].texto) : "",
    razon: segs[c.seg].tam / max,
    prefijo: c.prefijo,
  };
}

// Busca en otro documento el texto que está en la misma parte. calidad >= 2 es confiable.
export function aplicarRegla(d, regla) {
  if (regla.prefijo === CAPA) {
    const { cands } = candidatosCapa(d);
    return cands.length ? { cand: cands[0], calidad: 3 } : { cand: null, calidad: 0 };
  }
  if (!d.segs.length) return { cand: null, calidad: 0 };
  const segs = d.segs;
  const max = Math.max(...segs.map((s) => s.tam), 0.01);
  let mejor = null, calidad = 0, mejorDif = Infinity;
  segs.forEach((seg, j) => {
    let q = 0, texto = seg.texto;
    if (regla.prefijo) {
      const p = plano(seg.texto);
      if (p.length !== seg.texto.length || !p.startsWith(regla.prefijo)) return;
      texto = seg.texto.slice(regla.prefijo.length).replace(/^[ :]+/, "");
      const corte = texto.match(CORTAR);
      if (corte && corte.index > 0) texto = texto.slice(0, corte.index);
      q = 3;
    } else {
      if (regla.previo && j > 0 && clave(segs[j - 1].texto) === regla.previo) q += 2;
      if (regla.siguiente && j + 1 < segs.length && clave(segs[j + 1].texto) === regla.siguiente) q += 1;
      if (!q) return;
    }
    const dif = Math.abs(seg.tam / max - regla.razon);
    if (dif > 0.25) q--;
    const c = limpiar(texto);
    if (!forma(c)) return;
    if (q > calidad || (q === calidad && dif < mejorDif)) {
      calidad = q;
      mejorDif = dif;
      mejor = { nombre: c, puntaje: 999, seg: j, prefijo: regla.prefijo, vector: seg.vector || null };
    }
  });
  return { cand: mejor, calidad };
}

const LLAVE = "enoch-formatos";
export function cargarReglas() {
  try { return JSON.parse(localStorage.getItem(LLAVE) || "[]"); } catch { return []; }
}
export function guardarRegla(r) {
  const igual = (x) => x.previo === r.previo && x.siguiente === r.siguiente && x.prefijo === r.prefijo;
  const reglas = [r, ...cargarReglas().filter((x) => !igual(x))].slice(0, 60);
  try { localStorage.setItem(LLAVE, JSON.stringify(reglas)); } catch {}
}
export function olvidarReglas() { try { localStorage.removeItem(LLAVE); } catch {} }

// ------------------------------------------------ formato del nombre sugerido
export function formatear(nombre, patron, modo) {
  const n = modo === 0 ? tipoTitulo(nombre) : modo === 1 ? nombre.toLocaleUpperCase("es") : nombre;
  const p = !patron?.trim() || !patron.includes("{nombre}") ? "{nombre}" : patron;
  let r = p.replaceAll("{nombre}", n.replaceAll("?", "_")).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "");
  r = r.replace(/\s+/g, " ").trim().replace(/[. ]+$/, "");
  return r.length > 150 ? r.slice(0, 150).trim() : r;
}

export function tipoTitulo(s) {
  return s.toLocaleLowerCase("es").split(" ").map((w, i) => {
    if (i > 0 && CONECTORES.has(plano(w))) return w;
    let inicio = true, out = "";
    for (const ch of w) {
      if (inicio && /\p{L}/u.test(ch)) { out += ch.toLocaleUpperCase("es"); inicio = false; }
      else { out += ch; if (ch === "-" || ch === "'" || ch === "’") inicio = true; }
    }
    return out;
  }).join(" ");
}
