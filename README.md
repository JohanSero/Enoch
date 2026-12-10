# ENOCH web · enoch.johansero.com

Renombra, une, divide, edita, comprime, protege y convierte archivos **en el navegador**: los archivos nunca salen del dispositivo.
Creado por Johan Serø.

| Sección | Qué hace |
|---|---|
| **Renombrar** | Cambia muchos nombres a la vez. «Detectar nombres» lee el nombre de la persona dentro de cada diploma, certificado o constancia (texto, OCR en español y letras convertidas a contornos en Illustrator). Descarga un ZIP con los archivos renombrados. |
| **Unir** | Une PDF e imágenes (JPG, PNG, WebP, HEIC, TIF, GIF…) en un solo PDF, con compresión opcional. |
| **Comprimir** | Reduce el peso de los PDF: quita datos ocultos (p. ej. la copia del .ai que deja Illustrator) y, en Media/Alta, recomprime las imágenes. |
| **Convertir** | Imágenes entre JPG, PNG, WebP y AVIF (lee también HEIC de iPhone, TIF, GIF, BMP y SVG), con calidad y tamaño máximo. |
| **Dividir** | Separa un PDF: cada página aparte, cada N páginas, por rangos («1-3, 5, 8-») o extrayendo las páginas marcadas en las miniaturas. |
| **Editar** | Organiza páginas (girar, duplicar, borrar, reordenar) y escribe, firma, pone fecha e imágenes, tapa o resalta sobre ellas. «Cambiar texto» (experimental) tapa una línea con el color del fondo y escribe encima con una letra parecida. Opción para borrar de verdad lo tapado (la página se vuelve imagen). |
| **Firmar** | La firma de Editar, pero directa: al subir el PDF pide la firma (dibujada o desde una foto, con fondo transparente) y permite repetirla en todas las páginas. Es una firma visual, no una firma digital certificada. |
| **Proteger** | Pone contraseña (AES-256) y limita imprimir, copiar o modificar, o quita la protección de un PDF cuya contraseña se conoce (qpdf en WebAssembly). No adivina contraseñas. |
| **PDF a Markdown** | Extrae el texto con títulos, listas, párrafos y negritas; quita encabezados y números de página repetidos; usa OCR en páginas escaneadas. |

## Trabajar en local

```powershell
npm install
npm run dev
```

- `npm run build`: arma la app en `dist/`.
- `npm run probar`: arma y sirve `dist/` con la misma política de seguridad (CSP) que envía `.htaccess` en Hostinger.
- `npm run imagenes`: vuelve a generar `public/icono-180.png` y `public/compartir.png` (solo si cambia la marca).

## Cómo se publica

Igual que johansero.com:

1. Cada vez que se sube un cambio a la rama `main` de GitHub, la acción **Armar y publicar** (`.github/workflows/publicar.yml`) arma la app.
2. La acción deja el resultado en la rama `publicar`.
3. Hostinger toma la rama `publicar` y la pone en línea en **enoch.johansero.com**.

### Configuración inicial en Hostinger (una sola vez)

1. **hPanel → Dominios → Subdominios**: crea `enoch` en johansero.com. Hostinger crea la carpeta, por ejemplo `public_html/enoch`.
2. **hPanel → Avanzado → Git**: agrega el repositorio de ENOCH.
   - Rama: `publicar`.
   - Carpeta de instalación: la del subdominio.
3. Activa **Implementación automática** y copia la URL del webhook en GitHub (**Settings → Webhooks**), para que cada publicación se actualice sola.
4. **hPanel → Seguridad → SSL**: confirma que el subdominio tenga certificado. El `.htaccess` ya obliga a usar HTTPS.

## Notas técnicas

- **Sin servidor y sin servicios de terceros.**
  - pdf.js, Tesseract (OCR + idioma español), qpdf, el codificador AVIF y las fuentes se sirven desde el propio subdominio.
  - La CSP solo permite conexiones a `'self'`.
- **Memoria del navegador (`localStorage`):**
  - Las letras que el usuario enseña con «Corregir letras» se guardan en `enoch-letras`.
  - Las reglas de «mismo formato» se guardan en `enoch-formatos`.
- **Letras dibujadas:**
  - La biblioteca semilla está en `src/letras-semilla.js` y es la misma del programa de escritorio.
  - Las figuras se miden a 32×32 con un desplazamiento de medio píxel (`mascara()` en `src/vectores.js`) para que coincidan con las que mide Windows.
