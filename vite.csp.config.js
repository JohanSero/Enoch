// Solo para probar en local con la misma política de seguridad que envía .htaccess en Hostinger
import base from "./vite.config.js";
import { readFileSync } from "node:fs";
const csp = readFileSync("public/.htaccess", "utf8").match(/Content-Security-Policy "([^"]+)"/)[1];
export default { ...base, preview: { headers: { "Content-Security-Policy": csp } } };
