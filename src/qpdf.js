// Bloquear y desbloquear PDF con qpdf (compilado a WebAssembly). Se carga solo cuando se usa.
// ENOCH nunca adivina contraseñas: para quitar la contraseña de apertura hay que conocerla.

const BASE = new URL(import.meta.env.BASE_URL, location.href).href;

export class ErrorContrasena extends Error {}

let modulo = null;
function motor() {
  if (!modulo) {
    modulo = (async () => {
      const { default: crear } = await import("@neslinesli93/qpdf-wasm");
      const errores = [];
      const q = await crear({
        locateFile: () => BASE + "qpdf/qpdf.wasm",
        noInitialRun: true,
        print: () => {},
        printErr: (t) => errores.push(String(t)),
      });
      q.errores = errores;
      return q;
    })();
    modulo.catch(() => { modulo = null; });
  }
  return modulo;
}

// Corre qpdf con el PDF de entrada en /entrada.pdf; devuelve { codigo, salida, errores }
async function correr(args, entrada, conSalida = true) {
  const q = await motor();
  q.errores.length = 0;
  q.FS.writeFile("/entrada.pdf", entrada);
  let codigo;
  try { codigo = q.callMain(args); } catch (e) { codigo = typeof e?.status === "number" ? e.status : 2; }
  let salida = null;
  // Código 3 = terminó con advertencias (el archivo sirve igual)
  if (conSalida && (codigo === 0 || codigo === 3)) {
    try { salida = q.FS.readFile("/salida.pdf"); } catch {}
  }
  for (const f of ["/entrada.pdf", "/salida.pdf"]) try { q.FS.unlink(f); } catch {}
  return { codigo, salida, errores: q.errores.join("\n") };
}

// ¿Tiene cifrado? La clave /Encrypt va siempre en el diccionario del trailer, que nunca está comprimido.
function tieneCifrado(bytes) {
  const s = new TextDecoder("latin1").decode(bytes);
  return s.includes("/Encrypt");
}

// "libre" | "con-clave" (pide contraseña para abrirse) | "restringido" (solo límites de imprimir, copiar…)
// qpdf escribe sus errores directo en la consola, así que no se leen: se decide por los códigos de salida.
// --is-encrypted devuelve 0 si está cifrado y se pudo abrir sin contraseña; si la necesita, falla con 2.
export async function estadoPdf(bytes) {
  if (!tieneCifrado(bytes)) return "libre";
  const r = await correr(["--is-encrypted", "/entrada.pdf"], bytes, false);
  return r.codigo === 0 ? "restringido" : "con-clave";
}

// Quita la protección. Si el PDF pide contraseña para abrirse, hay que darla.
export async function desbloquear(bytes, clave = "") {
  const r = await correr(["--decrypt", `--password=${clave}`, "/entrada.pdf", "/salida.pdf"], bytes);
  if (r.salida) return r.salida;
  if (/invalid password/i.test(r.errores) || (await estadoPdf(bytes)) === "con-clave") throw new ErrorContrasena(clave ? "contraseña incorrecta" : "pide contraseña");
  throw new Error(r.errores.split("\n").pop() || "no se pudo desbloquear");
}

// Protege con AES-256. «abrir» puede ir vacío si solo se quieren limitar permisos.
// La contraseña de permisos (propietario) es aleatoria: así nadie puede saltarse los límites con la de abrir.
export async function bloquear(bytes, { abrir = "", imprimir = true, copiar = true, modificar = true }) {
  if ((await estadoPdf(bytes)) === "con-clave") throw new ErrorContrasena("ya tiene contraseña");
  const dueno = Array.from(crypto.getRandomValues(new Uint8Array(18)), (b) => b.toString(16).padStart(2, "0")).join("");
  const permisos = [];
  if (!imprimir) permisos.push("--print=none");
  if (!copiar) permisos.push("--extract=n");
  if (!modificar) permisos.push("--modify=none");
  const r = await correr(["--encrypt", abrir, dueno, "256", ...permisos, "--", "/entrada.pdf", "/salida.pdf"], bytes);
  if (r.salida) return r.salida;
  if (/invalid password/i.test(r.errores)) throw new ErrorContrasena("ya tiene contraseña");
  throw new Error(r.errores.split("\n").pop() || "no se pudo proteger");
}
