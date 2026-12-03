import { defineConfig } from "vite";
import { viteStaticCopy } from "vite-plugin-static-copy";

// El OCR (Tesseract) y los recursos de pdf.js se sirven desde el propio subdominio: nada se descarga de terceros.
const plano = (src, dest) => ({ src, dest, rename: { stripBase: true } });

export default defineConfig({
  base: "/",
  build: { target: "es2022", chunkSizeWarningLimit: 2000 },
  optimizeDeps: { exclude: ["@jsquash/avif"] },
  worker: { format: "es" },
  plugins: [
    viteStaticCopy({
      targets: [
        plano("node_modules/tesseract.js/dist/worker.min.js", "ocr"),
        plano("node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "ocr/core"),
        plano("node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "ocr/core"),
        plano("node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "ocr/core"),
        plano("node_modules/@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz", "ocr/lang"),
        // pdf.js: mapas de caracteres, fuentes estándar y decodificadores (JPEG 2000, JBIG2)
        plano("node_modules/pdfjs-dist/cmaps/*", "pdfjs/cmaps"),
        plano("node_modules/pdfjs-dist/standard_fonts/*", "pdfjs/standard_fonts"),
        plano("node_modules/pdfjs-dist/wasm/*", "pdfjs/wasm"),
        plano("node_modules/pdfjs-dist/iccs/*", "pdfjs/iccs"),
        // qpdf (bloquear y desbloquear PDF)
        plano("node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm", "qpdf"),
      ],
    }),
  ],
});
