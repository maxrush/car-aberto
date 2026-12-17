import { gerar, limiteDe, medirBytes, ORCAMENTO_MS } from "@/lib/exportar";
import { previa } from "@/lib/explorar";
import { buscarTodos, filtros } from "@/lib/handlers";
import { CORS, ErroApi, json } from "@/lib/http";
import { executar } from "../rota";

export const maxDuration = 60;

export async function GET(request: Request) {
  return executar(async () => {
    const prazo = performance.now() + ORCAMENTO_MS;
    const q = new URL(request.url).searchParams;
    const f = filtros(q);
    const formato = q.get("formato") ?? "csv";
    if (formato !== "csv" && formato !== "geojson") throw new ErroApi(400, "Parâmetro formato inválido.", "csv ou geojson.");
    const limite = limiteDe(q, formato);
    const linhas = await buscarTodos(f);

    if (q.get("medir") === "true") {
      const t = Date.now();
      const real = await medirBytes(f, formato, limite, linhas);
      const p = await previa(f, linhas, limite);
      const estimado = formato === "csv" ? p.tamanho_estimado_bytes.csv : p.tamanho_estimado_bytes.geojson;
      return json({
        formato, total: linhas.length, exportados: Math.min(linhas.length, limite), limite,
        tamanho_real_bytes: real, tamanho_estimado_bytes: estimado,
        erro_estimativa: estimado === null || real === 0 ? null : Math.abs(estimado - real) / real,
        base_nacional_csv_bytes: p.comparacao.base_nacional_csv_bytes, fracao_da_base: real / p.comparacao.base_nacional_csv_bytes,
        tempo_ms: Date.now() - t,
      });
    }

    // Antecipa o erro de "sem geometria" para responder 400 em vez de abrir um stream que falha no meio.
    const gerador = gerar(f, formato, limite, linhas, { prazo });
    const primeiro = await gerador.next();
    const enc = new TextEncoder();
    const corpo = new ReadableStream({
      async start(c) { if (!primeiro.done) c.enqueue(enc.encode(primeiro.value)); },
      async pull(c) {
        const n = await gerador.next();
        if (n.done) c.close(); else c.enqueue(enc.encode(n.value));
      },
    });
    const nome = `car-aberto-${f.mun ?? f.uf}.${formato === "csv" ? "csv" : "geojson"}`;
    return new Response(corpo, {
      headers: {
        "content-type": formato === "csv" ? "text/csv; charset=utf-8" : "application/geo+json; charset=utf-8",
        "content-disposition": `attachment; filename="${nome}"`,
        "x-car-total-encontrado": String(linhas.length),
        "x-car-total-exportado": String(Math.min(linhas.length, limite)),
        ...CORS,
      },
    });
  });
}
