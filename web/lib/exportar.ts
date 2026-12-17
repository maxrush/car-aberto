// Exportação em CSV e GeoJSON (S3.5). Gera em pedaços (stream) para não montar o arquivo inteiro na memória.
import { buscarTodos, COLUNAS_CSV, item, type Filtros } from "./handlers";
import { ler, manifest, type Linha } from "./fonte";
import { cabecalhoCsv, ErroApi, linhaCsv } from "./http";

export const LIMITE_PADRAO = 10_000;
export const LIMITE_MAXIMO = 50_000;
const LOTE_GEOMETRIA = 2_000;

export function limiteDe(q: URLSearchParams): number {
  const v = q.get("limite");
  if (v === null || v === "") return LIMITE_PADRAO;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > LIMITE_MAXIMO)
    throw new ErroApi(400, "Parâmetro limite inválido.", `Inteiro de 1 a ${LIMITE_MAXIMO} (padrão ${LIMITE_PADRAO}).`);
  return n;
}

const arredonda = (v: any): any => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : Array.isArray(v) ? v.map(arredonda) : v);
export const geometriaGeoJson = (g: any) => (g ? { type: g.type, coordinates: arredonda(g.coordinates) } : null);

export async function* gerar(f: Filtros, formato: "csv" | "geojson", limite: number, linhas?: Linha[]): AsyncGenerator<string> {
  const todos = (linhas ?? (await buscarTodos(f))).slice(0, limite);
  if (formato === "csv") {
    yield cabecalhoCsv(COLUNAS_CSV);
    for (const r of todos) yield linhaCsv(item(r, f.uf), COLUNAS_CSV);
    return;
  }
  const m = await manifest();
  const temGeometria = (m.contagens.ufs_com_geometria as string[]).includes(f.uf.toLowerCase());
  if (!temGeometria) throw new ErroApi(400, `Sem geometria coletada para ${f.uf}.`, "O GeoJSON existe só para UFs com geometria (hoje DF, SP e AC). Use CSV.");
  yield '{"type":"FeatureCollection","features":[\n';
  let primeiro = true;
  for (let i = 0; i < todos.length; i += LOTE_GEOMETRIA) {
    const lote = todos.slice(i, i + LOTE_GEOMETRIA);
    const geoms = new Map<string, any>();
    for (const g of await ler(`geom/uf=${f.uf.toLowerCase()}/imoveis.parquet`, { columns: ["cod_car_norm", "geometry"], filter: { cod_car_norm: { $in: lote.map((r) => r.cod_car_norm) } } }))
      geoms.set(g.cod_car_norm, g.geometry);
    for (const r of lote) {
      const feature = JSON.stringify({ type: "Feature", properties: item(r, f.uf), geometry: geometriaGeoJson(geoms.get(r.cod_car_norm)) });
      yield (primeiro ? "" : ",\n") + feature;
      primeiro = false;
    }
  }
  yield "\n]}\n";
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

export async function medirBytes(f: Filtros, formato: "csv" | "geojson", limite: number, linhas?: Linha[]): Promise<number> {
  let total = 0;
  for await (const parte of gerar(f, formato, limite, linhas)) total += Buffer.byteLength(parte, "utf-8");
  return total;
}
