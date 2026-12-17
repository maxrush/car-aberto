// Prévia antes do download (S3.3 e S3.4): quantos imóveis, tamanho estimado em CSV e GeoJSON, comparação com a base inteira.
import { buscarTodos, COLUNAS_CSV, item, type Filtros } from "./handlers";
import { ler, manifest, type Linha } from "./fonte";
import { bytesMedioFeature } from "./exportar";
import { cabecalhoCsv, linhaCsv } from "./http";

export const AMOSTRA = 600;
const ENVELOPE_GEOJSON = '{"type":"FeatureCollection","features":[\n]}\n'.length;

let municipiosCache: Promise<Linha[]> | undefined;
export function limparCacheMunicipios() { municipiosCache = undefined; }
const resumo = () => (municipiosCache ??= ler("municipios/resumo.parquet"));

export async function listarMunicipios(uf: string) {
  return (await resumo())
    .filter((m) => m.uf === uf)
    .map((m) => ({ codigo_ibge: Number(m.codigo_ibge), municipio: m.municipio as string, total_imoveis: Number(m.total_imoveis) }))
    .sort((a, b) => a.municipio.localeCompare(b.municipio, "pt-BR"));
}

/** n linhas espaçadas por igual ao longo da lista (amostra sistemática, sem sorteio: o resultado é repetível). */
export function amostrar<T>(lista: T[], n = AMOSTRA): T[] {
  if (lista.length <= n) return lista;
  return Array.from({ length: n }, (_, i) => lista[Math.floor((i * lista.length) / n)]);
}

export type Previa = {
  total: number;
  exportados: number;
  amostra: number;
  tamanho_estimado_bytes: { csv: number; geojson: number | null };
  comparacao: { base_nacional_csv_bytes: number; fracao_csv: number; vezes_menor_csv: number | null };
  avisos: string[];
};

export async function previa(f: Filtros, linhas?: Linha[], limite = Infinity): Promise<Previa> {
  const encontrados = linhas ?? (await buscarTodos(f));
  const todos = encontrados.slice(0, limite); // a exportação leva as primeiras `limite` linhas
  const n = todos.length;
  const m = await manifest();
  const base = Number(m.fontes.temas_ambientais_csv.bytes);
  const amostrarLinhas = amostrar(todos);
  const amostra = amostrarLinhas.map((r) => item(r, f.uf));
  const tem = amostra.length > 0;

  const bytes = (s: string) => Buffer.byteLength(s, "utf-8");
  const csv = tem ? bytes(cabecalhoCsv(COLUNAS_CSV)) + n * (amostra.reduce((a, l) => a + bytes(linhaCsv(l, COLUNAS_CSV)), 0) / amostra.length) : bytes(cabecalhoCsv(COLUNAS_CSV));

  // GeoJSON: atributos medidos na amostra + tamanho médio da geometria do município (publicado no resumo).
  let geojson: number | null = null;
  const avisos: string[] = [];
  if ((m.contagens.ufs_com_geometria as string[]).includes(f.uf.toLowerCase())) {
    // Mede propriedades e geometria reais das mesmas linhas da amostra (a média por município errava muito com filtros de área).
    const porFeature = tem ? await bytesMedioFeature(f, amostrarLinhas) : 0;
    geojson = ENVELOPE_GEOJSON + n * porFeature;
    if (n > 0) avisos.push(`O tamanho do GeoJSON é extrapolado de ${amostrarLinhas.length} geometrias reais; recortes muito heterogêneos podem variar mais.`);
  } else {
    avisos.push(`Sem geometria coletada para ${f.uf}: só CSV por enquanto.`);
  }
  return {
    total: encontrados.length, exportados: n, amostra: amostra.length,
    tamanho_estimado_bytes: { csv: Math.round(csv), geojson: geojson === null ? null : Math.round(geojson) },
    comparacao: { base_nacional_csv_bytes: base, fracao_csv: csv / base, vezes_menor_csv: csv > 0 ? Math.round(base / csv) : null },
    avisos,
  };
}

// Unidades decimais (1 GB = 10^9 B), como em downloads e no Hugging Face.
export function formatarBytes(b: number): string {
  const f = (v: number, d: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: d });
  if (b < 1e3) return `${b} B`;
  if (b < 1e6) return `${f(b / 1e3, 1)} KB`;
  if (b < 1e9) return `${f(b / 1e6, 1)} MB`;
  return `${f(b / 1e9, 2)} GB`;
}

/** Um ponto por município (mediana das coordenadas dos imóveis) para o mapa nos zooms em que ainda não há polígonos. */
export async function municipiosParaMapa() {
  const todos = await resumo();
  const comPonto = todos.filter((m) => m.latitude_mediana !== null && m.longitude_mediana !== null);
  return {
    type: "FeatureCollection" as const,
    features: comPonto.map((m) => ({
      type: "Feature" as const,
      properties: { codigo_ibge: Number(m.codigo_ibge), municipio: m.municipio as string, uf: m.uf as string, total_imoveis: Number(m.total_imoveis) },
      geometry: { type: "Point" as const, coordinates: [Number(m.longitude_mediana), Number(m.latitude_mediana)] },
    })),
    municipios_sem_coordenada: todos.length - comPonto.length,
  };
}
