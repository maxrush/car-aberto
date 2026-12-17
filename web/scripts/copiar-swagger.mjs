// Copia arquivos estáticos de node_modules para public/ (pastas fora do Git), para servir sem CDN externo:
// Swagger UI (/api-docs) e o worker do MapLibre (/mapa; o bundler não o empacota sozinho).
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("public/swagger", { recursive: true });
for (const f of ["swagger-ui-bundle.js", "swagger-ui.css", "swagger-ui-standalone-preset.js"]) {
  cpSync(`node_modules/swagger-ui-dist/${f}`, `public/swagger/${f}`);
}
mkdirSync("public/maplibre", { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  cpSync(`node_modules/maplibre-gl/dist/${f}`, `public/maplibre/${f}`);
}
console.log("swagger-ui e worker do maplibre copiados para public/");
