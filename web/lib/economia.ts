// Medidor de economia (S4.3): bytes que a API entrega ou lê × o que custaria obter o mesmo sem ela.
// Não conta o uso real do site (não há banco de dados nem contador: custo zero). Mede operações-modelo ao vivo.
import referencias from "@/data/referencias.json";
import { manifest, medirLeituras } from "./fonte";
import { filtros, imovel } from "./handlers";
import { LIMITE_MAXIMO, medirBytes } from "./exportar";
import { normalizar } from "./codigo";

export const COD_EXEMPLO = "DF-5300108-0000AE7221F4458582BE077E36495213";
export const MUN_EXEMPLO = { uf: "SP", mun: "3509502" }; // Campinas

export type Cenario = {
  id: string;
  titulo: string;
  descricao: string;
  ao_vivo: boolean;
  rotulo_servido: string;
  servido_bytes: number;
  lido_da_fonte_bytes: number | null;
  tempo_ms: number | null;
  referencias: { nome: string; bytes: number; fator: number }[];
  nota?: string;
};

// 3 algarismos significativos: o fator vem de medições com margem, não de uma conta exata.
const fator = (ref: number, servido: number) => (servido > 0 ? Number((ref / servido).toPrecision(3)) : 0);

export async function medirEconomia(entrada: { cod?: string; uf?: string; mun?: string } = {}) {
  const m = await manifest();
  const csvNacional = m.fontes.temas_ambientais_csv.bytes as number;
  const arquivos = new Map<string, number>((m.arquivos as { caminho: string; bytes: number }[]).map((a) => [a.caminho, a.bytes]));
  const cenarios: Cenario[] = [];

  // 1. Ficha de um imóvel
  const cod = normalizar(entrada.cod || COD_EXEMPLO);
  let t0 = performance.now();
  const ficha = await medirLeituras(async () => (await imovel(cod.cod)).text());
  const tFicha = Math.round(performance.now() - t0);
  const ufFicha = cod.uf;
  const parquetUfFicha = arquivos.get(`atributos/uf=${ufFicha}/part.parquet`);
  cenarios.push({
    id: "ficha", titulo: `Ficha de um imóvel (${cod.cod})`, ao_vivo: true,
    descricao: "Resposta JSON de /api/v1/imovel/{cod}. Sem a API, achar um imóvel exige o arquivo de atributos inteiro.",
    nota: "\"Lido dos arquivos\" é o que o servidor busca no Hugging Face para montar a resposta; não chega ao usuário. Em UFs pequenas, como o DF, o arquivo todo cabe em poucos blocos, então a leitura se aproxima do arquivo inteiro.",
    rotulo_servido: "Entregue pela API ao usuário", servido_bytes: Buffer.byteLength(ficha.valor, "utf-8"), lido_da_fonte_bytes: ficha.bytes, tempo_ms: tFicha,
    referencias: [
      { nome: "CSV nacional da fonte (download completo)", bytes: csvNacional, fator: fator(csvNacional, Buffer.byteLength(ficha.valor, "utf-8")) },
      ...(parquetUfFicha ? [{ nome: `Parquet de atributos de ${ufFicha} publicado`, bytes: parquetUfFicha, fator: fator(parquetUfFicha, Buffer.byteLength(ficha.valor, "utf-8")) }] : []),
    ],
  });

  // 2. Recorte de um município em CSV
  const uf = (entrada.uf || MUN_EXEMPLO.uf).toUpperCase();
  const mun = entrada.mun || MUN_EXEMPLO.mun;
  const f = filtros(new URLSearchParams({ uf, mun }));
  t0 = performance.now();
  const recorte = await medirLeituras(() => medirBytes(f, "csv", LIMITE_MAXIMO));
  const tRecorte = Math.round(performance.now() - t0);
  const parquetUf = arquivos.get(`atributos/uf=${uf}/part.parquet`);
  cenarios.push({
    id: "recorte", titulo: `Recorte de município em CSV (IBGE ${mun}, ${uf})`, ao_vivo: true,
    descricao: `CSV do município, até ${LIMITE_MAXIMO.toLocaleString("pt-BR")} linhas, gerado agora por /api/v1/exportar.`,
    rotulo_servido: "Entregue pela API ao usuário", servido_bytes: recorte.valor, lido_da_fonte_bytes: recorte.bytes, tempo_ms: tRecorte,
    referencias: [
      { nome: "CSV nacional da fonte (download completo)", bytes: csvNacional, fator: fator(csvNacional, recorte.valor) },
      ...(parquetUf ? [{ nome: `Parquet de atributos de ${uf} publicado`, bytes: parquetUf, fator: fator(parquetUf, recorte.valor) }] : []),
    ],
  });

  // 3. Mapa do DF (medido no navegador, não ao vivo)
  const mapa = referencias.mapa_medido;
  const wfsDf = referencias.wfs_geojson.DF.bytes;
  const tilesDf = arquivos.get("tiles/uf=df.pmtiles") ?? 0;
  cenarios.push({
    id: "mapa", titulo: "Abrir o mapa do DF (zoom 12)", ao_vivo: false,
    descricao: "Bytes lidos dos PMTiles pelo navegador. Valor medido à mão no painel do mapa; não é recalculado aqui.",
    rotulo_servido: "Lido pelo navegador, direto do Hugging Face (sem passar pela API)", servido_bytes: mapa.bytes_aproximado, lido_da_fonte_bytes: null, tempo_ms: null,
    referencias: [
      { nome: "GeoJSON do DF inteiro pelo WFS (páginas baixadas na coleta)", bytes: wfsDf, fator: fator(wfsDf, mapa.bytes_aproximado) },
      ...(tilesDf ? [{ nome: "PMTiles do DF inteiro publicado", bytes: tilesDf, fator: fator(tilesDf, mapa.bytes_aproximado) }] : []),
    ],
    nota: `${mapa.pedidos} pedidos; ${mapa.como}. O valor é o arredondamento de "147 KB".`,
  });

  return { versao_dados: m.versao as string, csv_nacional_bytes: csvNacional, referencias_geradas_em: referencias.gerado_em, cenarios };
}

export type Economia = Awaited<ReturnType<typeof medirEconomia>>;
