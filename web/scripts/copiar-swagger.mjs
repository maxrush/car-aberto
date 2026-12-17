// Copia o Swagger UI de node_modules para public/swagger (pasta fora do Git), para servir sem CDN externo.
import { cpSync, mkdirSync } from "node:fs";

mkdirSync("public/swagger", { recursive: true });
for (const f of ["swagger-ui-bundle.js", "swagger-ui.css", "swagger-ui-standalone-preset.js"]) {
  cpSync(`node_modules/swagger-ui-dist/${f}`, `public/swagger/${f}`);
}
console.log("swagger-ui copiado para public/swagger");
