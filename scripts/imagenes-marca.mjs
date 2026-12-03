// Genera public/icono-180.png (ícono de iPhone) y public/compartir.png (vista previa al compartir el enlace).
// Uso: npm run imagenes   ·   Solo hace falta volver a correrlo si cambia la marca.
import { Resvg } from "@resvg/resvg-js";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const fuentes = ["Poppins-Regular", "Poppins-Medium", "Poppins-SemiBold", "Poppins-Bold", "JetBrainsMono-Regular", "JetBrainsMono-Medium"]
  .map((f) => `${raiz}public/fuentes/${f}.ttf`);

const PARADAS = `<stop offset="0" stop-color="#0a6fa8"/><stop offset=".55" stop-color="#22d8ff"/><stop offset=".82" stop-color="#8af0ff"/><stop offset="1" stop-color="#f4f6fa"/>`;

// Mosaico del ícono (mismas medidas que iconoEnoch en src/marca.js), dibujado en un cuadro de 120
function mosaico(id, { redondeo = true } = {}) {
  const s = 120, a = 0.25 * s, b = 0.75 * s, h = 0.13 * s, y1 = 0.37 * s, y2 = 0.63 * s, w = 0.09 * s, r = redondeo ? 0.24 * s : 0;
  return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${0.18 * s}" y1="${0.82 * s}" x2="${0.82 * s}" y2="${0.18 * s}">${PARADAS}</linearGradient></defs>
    <rect width="120" height="120" rx="${r}" fill="#111114"/>
    ${redondeo ? `<rect x=".7" y=".7" width="118.6" height="118.6" rx="${r - 0.6}" fill="none" stroke="#3a3a42" stroke-width="1.4"/>` : ""}
    <g fill="none" stroke="url(#${id})" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">
      <path d="M${a} ${y1}H${b}M${b - h} ${y1 - h}L${b} ${y1}L${b - h} ${y1 + h}"/>
      <path d="M${b} ${y2}H${a}M${a + h} ${y2 - h}L${a} ${y2}L${a + h} ${y2 + h}"/>
    </g>`;
}

function png(svg, ancho, archivo) {
  const r = new Resvg(svg, { fitTo: { mode: "width", value: ancho }, font: { fontFiles: fuentes, loadSystemFonts: false, defaultFontFamily: "Poppins" } });
  writeFileSync(`${raiz}public/${archivo}`, r.render().asPng());
  console.log("✓", archivo);
}

// iPhone redondea las esquinas por su cuenta: el ícono va a sangre
png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${mosaico("i", { redondeo: false })}</svg>`, 180, "icono-180.png");

// Vista previa para WhatsApp, LinkedIn, etc. (1200 × 630)
png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="luz" cx="1050" cy="60" r="620" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#22d8ff" stop-opacity=".22"/><stop offset="1" stop-color="#22d8ff" stop-opacity="0"/></radialGradient>
    <linearGradient id="raya" x1="0" x2="1"><stop offset="0" stop-color="#0a6fa8"/><stop offset=".7" stop-color="#22d8ff"/><stop offset="1" stop-color="#8af0ff"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="#f4f6fa"/>
  <rect width="1200" height="630" fill="url(#luz)"/>
  <g transform="translate(96 150) scale(1.6)">${mosaico("c")}</g>
  <text x="330" y="236" font-family="Poppins" font-weight="700" font-size="104" fill="#0b1526" letter-spacing="-1">ENOCH</text>
  <text x="334" y="282" font-family="JetBrains Mono" font-weight="500" font-size="21" fill="#0a6fa8" letter-spacing="3.4">RENOMBRA · UNE · COMPRIME · CONVIERTE</text>
  <rect x="96" y="388" width="88" height="5" rx="2.5" fill="url(#raya)"/>
  <text x="96" y="450" font-family="Poppins" font-weight="600" font-size="40" fill="#0b1526">Tus archivos, listos en segundos.</text>
  <text x="96" y="500" font-family="Poppins" font-weight="400" font-size="26" fill="#5b6475">Gratis y privado: todo pasa en tu navegador, nada se sube a internet.</text>
  <text x="96" y="572" font-family="Poppins" font-weight="500" font-size="21" fill="#8a93a3">enoch.johansero.com  ·  Creado por Johan Serø</text>
</svg>`, 1200, "compartir.png");
