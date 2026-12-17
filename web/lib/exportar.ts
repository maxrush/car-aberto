// Exportação em CSV e GeoJSON (S3.5). Gera em pedaços (stream) para não montar o arquivo inteiro na memória.
import { buscarTodos, COLUNAS_CSV, item, type Filtros } from "./handlers";
import { ler, manifest, type Linha } from "./fonte";
import { cabecalhoCsv, ErroApi, linhaCsv } from "./http";

export const LIMITE_PADRAO = 10_000;
export const LIMITE_MAXIMO = 50_000; // CSV: só atributos
// GeoJSON lê geometria e é bem mais lento. Medido na Vercel (S4.5): SP com 20.000 levou 31,6 s; com 50.000 a função
// estourou os 60 s no meio do envio e o arquivo saiu cortado, com status 200. Por isso o teto próprio.
export const LIMITE_MAXIMO_GEOJSON = 20_000;
export const ORCAMENTO_MS = 50_000; // dentro dos 60 s de maxDuration da rota, com folga para fechar a resposta
const LOTE_GEOMETRIA = 2_000;

export type Formato = "csv" | "geojson";
export const limiteMaximo = (formato: Formato) => (formato === "geojson" ? LIMITE_MAXIMO_GEOJSON : LIMITE_MAXIMO);

export function limiteDe(q: URLSearchParams, formato: Formato = "csv"): number {
  const v = q.get("limite");
  if (v === null || v === "") return Math.min(LIMITE_PADRAO, limiteMaximo(formato));
  const n = Number(v);
  const max = limiteMaximo(formato);
  if (!Number.isInteger(n) || n < 1 || n > max)
    throw new ErroApi(400, "Parâmetro limite inválido.",
      formato === "geojson"
        ? `Inteiro de 1 a ${max} para GeoJSON (limite de tempo da função). Use CSV (até ${LIMITE_MAXIMO}) ou um recorte menor.`
        : `Inteiro de 1 a ${max} (padrão ${LIMITE_PADRAO}).`);
  return n;
}

const arredonda = (v: any): any => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : Array.isArray(v) ? v.map(arredonda) : v);
export const geometriaGeoJson = (g: any) => (g ? { type: g.type, coordinates: arredonda(g.coordinates) } : null);

export type OpcoesGerar = { prazo?: number; agora?: () => number };

/**
 * `prazo` (em ms no relógio de `agora`) limita o tempo da geração. Estourou:
 * - GeoJSON fecha o arquivo como JSON válido, com "truncado": true, e diz quantas feições saíram;
 * - CSV não tem como avisar dentro do arquivo, então levanta erro e a conexão cai (falha visível, nunca um arquivo cortado em silêncio).
 */
export async function* gerar(f: Filtros, formato: Formato, limite: number, linhas?: Linha[], { prazo, agora = () => performance.now() }: OpcoesGerar = {}): AsyncGenerator<string> {
  const todos = (linhas ?? (await buscarTodos(f))).slice(0, limite);
  const estourou = () => prazo !== undefined && agora() > prazo;
  if (formato === "csv") {
    yield cabecalhoCsv(COLUNAS_CSV);
    let n = 0;
    for (const r of todos) {
      if (n % 1000 === 0 && estourou()) throw new ErroApi(504, "Tempo esgotado ao gerar o CSV.", `${n} de ${todos.length} linhas; o arquivo está incompleto. Use um recorte menor.`);
      yield linhaCsv(item(r, f.uf), COLUNAS_CSV);
      n++;
    }
    return;
  }
  const m = await manifest();
  const temGeometria = (m.contagens.ufs_com_geometria as string[]).includes(f.uf.toLowerCase());
  if (!temGeometria) throw new ErroApi(400, `Sem geometria coletada para ${f.uf}.`, "O GeoJSON existe só para UFs com geometria (hoje DF, SP e AC). Use CSV.");
  yield '{"type":"FeatureCollection","features":[\n';
  let primeiro = true;
  let exportados = 0;
  let truncado = false;
  for (let i = 0; i < todos.length; i += LOTE_GEOMETRIA) {
    if (estourou()) { truncado = true; break; }
    const lote = todos.slice(i, i + LOTE_GEOMETRIA);
    const geoms = new Map<string, any>();
    for (const g of await ler(`geom/uf=${f.uf.toLowerCase()}/imoveis.parquet`, { columns: ["cod_car_norm", "geometry"], filter: { cod_car_norm: { $in: lote.map((r) => r.cod_car_norm) } } }))
      geoms.set(g.cod_car_norm, g.geometry);
    for (const r of lote) {
      const feature = JSON.stringify({ type: "Feature", properties: item(r, f.uf), geometry: geometriaGeoJson(geoms.get(r.cod_car_norm)) });
      yield (primeiro ? "" : ",\n") + feature;
      primeiro = false;
      exportados++;
    }
  }
  yield truncado
    ? `\n],"truncado":true,"exportados":${exportados},"solicitados":${todos.length},"motivo":"tempo esgotado; refaça com um recorte menor ou com limite menor"}\n`
    : "\n]}\n";
}

/** Bytes médios de uma feature GeoJSON (propriedades + geometria real), medidos numa amostra de linhas. */
export async function bytesMedioFeature(f: Filtros, amostra: Linha[]): Promise<number> {
  const geoms = new Map<string, any>();
  for (const g of await ler(`geom/uf=${f.uf.toLowerCase()}/imoveis.parquet`, { columns: ["cod_car_norm", "geometry"], filter: { cod_car_norm: { $in: amostra.map((r) => r.cod_car_norm) } } }))
    geoms.set(g.cod_car_norm, g.geometry);
  let total = 0;
  for (const r of amostra) total += Buffer.byteLength(JSON.stringify({ type: "Feature", properties: item(r, f.uf), geometry: geometriaGeoJson(geoms.get(r.cod_car_norm)) }), "utf-8") + 2; // ",\n"
  return amostra.length ? total / amostra.length : 0;
}

export async function medirBytes(f: Filtros, formato: Formato, limite: number, linhas?: Linha[]): Promise<number> {
  let total = 0;
  for await (const parte of gerar(f, formato, limite, linhas)) total += Buffer.byteLength(parte, "utf-8");
  return total;
}
