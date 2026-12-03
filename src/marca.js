// Ícono de ENOCH y símbolo de Johan Serø (manual de marca), dibujados en SVG.

const PARADAS = `<stop offset="0" stop-color="#0a6fa8"/><stop offset=".55" stop-color="#22d8ff"/>
  <stop offset=".82" stop-color="#8af0ff"/><stop offset="1" stop-color="#f4f6fa"/>`;

let n = 0;

// Baldosa grafito con las dos flechas de intercambio en el degradado de marca (mismas proporciones que el .exe)
export function iconoEnoch({ animado = false } = {}) {
  const id = `enoch-g${++n}`;
  const s = 120, a = 0.25 * s, b = 0.75 * s, h = 0.13 * s, y1 = 0.37 * s, y2 = 0.63 * s, w = 0.09 * s;
  const flecha = (y, derecha, clase) =>
    derecha
      ? `<path class="${clase}" d="M${a} ${y}H${b}M${b - h} ${y - h}L${b} ${y}L${b - h} ${y + h}"/>`
      : `<path class="${clase}" d="M${b} ${y}H${a}M${a + h} ${y - h}L${a} ${y}L${a + h} ${y + h}"/>`;
  return `<svg viewBox="0 0 120 120" aria-hidden="true" class="icono-enoch${animado ? " animado" : ""}">
    <defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${0.18 * s}" y1="${0.82 * s}" x2="${0.82 * s}" y2="${0.18 * s}">${PARADAS}</linearGradient>
    <clipPath id="${id}c"><rect width="120" height="120" rx="${0.24 * s}"/></clipPath></defs>
    <rect width="120" height="120" rx="${0.24 * s}" fill="#111114"/>
    <rect x=".7" y=".7" width="118.6" height="118.6" rx="${0.24 * s - 0.6}" fill="none" stroke="#3a3a42" stroke-width="1.4"/>
    <g clip-path="url(#${id}c)" fill="none" stroke="url(#${id})" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">
      ${flecha(y1, true, "flecha-arriba")}${flecha(y2, false, "flecha-abajo")}
    </g>
  </svg>`;
}

// Símbolo: anillo de grosor X = 0,27 R, rayo de 0,9 X con un corte de 1/3 X a cada lado, eje a 45°
export function simboloSero({ clase = "" } = {}) {
  const id = `sero-${++n}`;
  const R = 20, X = R * 0.27;
  const rayo = [[-0.93, 0.92], [-0.29, -0.24], [0.29, 0.24], [0.95, -0.95]].map(([x, y]) => `${x * R},${y * R}`).join(" ");
  return `<svg class="simbolo ${clase}" viewBox="-22 -22 44 44" aria-hidden="true">
    <defs>
      <linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="${-0.93 * R}" y1="${0.92 * R}" x2="${0.95 * R}" y2="${-0.95 * R}">${PARADAS}</linearGradient>
      <mask id="${id}m" maskUnits="userSpaceOnUse" x="-30" y="-30" width="60" height="60">
        <rect x="-30" y="-30" width="60" height="60" fill="#fff"/>
        <polyline points="${rayo}" fill="none" stroke="#000" stroke-width="${X * 0.9 + (2 * X) / 3}" stroke-linejoin="miter"/>
      </mask>
    </defs>
    <g mask="url(#${id}m)"><circle class="anillo" r="${R - X / 2}" fill="none" stroke="currentColor" stroke-width="${X}" pathLength="1" transform="rotate(-40)"/></g>
    <polyline class="rayo" points="${rayo}" fill="none" stroke="url(#${id}g)" stroke-width="${X * 0.9}" stroke-linejoin="miter" pathLength="1"/>
  </svg>`;
}

// Animación de inicio: ícono con rebote y flechas que entran desde lados opuestos, título, lema y firma.
// Se muestra una vez por sesión del navegador; un clic la salta.
export function intro() {
  let ya = false;
  try { ya = sessionStorage.getItem("enoch-intro") === "1"; sessionStorage.setItem("enoch-intro", "1"); } catch {}
  if (ya || new URLSearchParams(location.search).get("intro") === "0") return Promise.resolve();

  document.documentElement.classList.add("con-intro");
  const el = document.createElement("div");
  el.id = "intro";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `
    <div class="intro-luces"></div>
    <div class="intro-centro">
      <div class="intro-icono">${iconoEnoch({ animado: true })}</div>
      <h1 class="intro-titulo">ENOCH</h1>
      <p class="intro-lema">RENOMBRA · UNE · COMPRIME · CONVIERTE</p>
    </div>
    <div class="intro-firma">
      <span class="intro-creado">CREADO POR</span>
      <div class="intro-marca">${simboloSero({ clase: "intro-simbolo" })}<span class="wordmark">JOHAN SER<b>Ø</b></span></div>
    </div>`;
  document.body.prepend(el);

  return new Promise((listo) => {
    let saliendo = false;
    const salir = () => {
      if (saliendo) return;
      saliendo = true;
      el.classList.add("saliendo");
      document.documentElement.classList.remove("con-intro");
      document.documentElement.classList.add("entrada");
      setTimeout(() => document.documentElement.classList.remove("entrada"), 1400);
      setTimeout(() => { el.remove(); listo(); }, 560);
    };
    el.addEventListener("click", salir);
    setTimeout(salir, 2900);
  });
}
