import { normalizar, UF_POR_IBGE, UFS } from "./codigo";
import { abrir, ler, manifest, type Linha } from "./fonte";
import { csv, data, ErroApi, instante, json } from "./http";

async function contexto() {
  const m = await manifest();
  const csvInfo = m.fontes.temas_ambientais_csv;
  const d = new Date(csvInfo.last_modified);
  const dia = `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
  return { m, versao: m.versao as string, fonteAtributos: `CSV Temas Ambientais, dados.gov.br (${dia})` };
}

// ---------- /imovel/{cod} ----------
export async function obterImovel(cod: string) {
  const { uf, ibge, cod: codigo } = normalizar(cod);
  const { m, versao, fonteAtributos } = await contexto();
  const procurar = (u: string, i: number) =>
    ler(`atributos/uf=${u}/part.parquet`, { filter: { codigo_ibge: i, cod_car_norm: codigo } }).then((l) => l[0], () => undefined);
  let r = await procurar(uf, ibge);
  if (!r) {
    // O código embute a UF e o município da inscrição; em ~0,23% dos imóveis o local atual é outro.
    const [div] = await ler("indice/codigos_divergentes.parquet", { filter: { cod_car_norm: codigo } }).catch(() => []);
    if (div) r = await procurar(div.uf, Number(div.codigo_ibge));
  }
  if (!r) throw new ErroApi(404, "Imóvel não encontrado nesta versão dos dados.", codigo);
  let geometria = false;
  if ((m.contagens.ufs_com_geometria as string[]).includes(String(r.uf).toLowerCase())) {
    geometria = (await ler(`geom/uf=${String(r.uf).toLowerCase()}/imoveis.parquet`, { columns: ["cod_car_norm"], filter: { cod_car_norm: codigo } })).length > 0;
  }
  return {
    cod_car_norm: r.cod_car_norm, uf: r.uf, municipio: r.municipio, codigo_ibge: Number(r.codigo_ibge),
    status: r.situacao_cadastro, condicao: r.condicao_cadastro, condicao_norm: r.condicao_norm,
    tipo_imovel: r.tipo_imovel_rural, area_ha: r.area_do_imovel, modulos_fiscais: r.modulos_fiscais,
    temas: {
      vegetacao_nativa_ha: r.area_remanescente_vegetacao_nativa, app_ha: r.area_preservacao_permanente,
      reserva_legal_proposta_ha: r.area_reserva_legal_proposta, reserva_legal_averbada_ha: r.area_reserva_legal_averbada,
      reserva_legal_aprovada_nao_averbada_ha: r.area_reserva_legal_aprovada_nao_averbada,
      area_liquida_ha: r.area_liquida, area_rural_consolidada_ha: r.area_rural_consolidada,
      area_uso_restrito_ha: r.area_uso_restrito, area_servidao_administrativa_ha: r.area_servidao_administrativa,
      area_pousio_ha: r.area_pousio, area_nao_classificada_ha: r.area_nao_classificada,
    },
    adesao_pra: r.adesao_pra, possivel_deficit_rl: r.possivel_deficit_rl,
    datas: { inscricao: data(r.data_inscricao), ultima_retificacao: data(r.data_ultima_retificacao), alteracao_condicao: data(r.analisado_em) },
    geometria_disponivel: geometria,
    fonte: { atributos: fonteAtributos, geometria: "WFS Sicar" },
    avisos: [
      "possivel_deficit_rl é indicador preliminar baseado em dados declaratórios (piso de 20%, sem diferenciar biomas); não substitui análise ambiental.",
      "Unidades de área presumidas em hectares (a confirmar na documentação oficial).",
    ],
    versao_dados: versao,
  };
}

export type Ficha = Awaited<ReturnType<typeof obterImovel>>;

export async function imovel(cod: string): Promise<Response> {
  return json(await obterImovel(cod));
}

// ---------- /busca ----------
export const PARAMETROS_BUSCA = ["uf", "mun", "tipo", "status", "condicao", "area_min", "area_max", "mf_min", "mf_max", "analisado_desde", "deficit_rl", "pra", "page", "limit", "formato"];
export const CONDICOES = new Set(["aguardando_analise", "em_analise", "analisado_conforme", "analisado_pendencias", "revisado_aguardando_aceite", "retificacao", "cancelado", "outro"]);
const LIMITE_LINHAS_UF_SEM_MUN = 1_000_000;
const COLUNAS_BUSCA = ["cod_car_norm", "codigo_ibge", "municipio", "situacao_cadastro", "condicao_norm", "area_do_imovel", "analisado_em",
  "tipo_imovel_rural", "modulos_fiscais", "possivel_deficit_rl", "adesao_pra"];
export const COLUNAS_CSV = ["cod_car_norm", "uf", "codigo_ibge", "municipio", "status", "condicao_norm", "tipo_imovel", "area_ha", "modulos_fiscais",
  "analisado_em", "possivel_deficit_rl", "adesao_pra"];

function numero(q: URLSearchParams, nome: string): number | undefined {
  const v = q.get(nome);
  if (v === null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new ErroApi(400, `Parâmetro ${nome} inválido.`, `Esperado número, recebido "${v}".`);
  return n;
}
function booleano(q: URLSearchParams, nome: string): boolean | undefined {
  const v = q.get(nome);
  if (v === null || v === "") return undefined;
  if (v !== "true" && v !== "false") throw new ErroApi(400, `Parâmetro ${nome} inválido.`, "Use true ou false.");
  return v === "true";
}

export type Filtros = {
  uf: string; mun?: number; tipo?: string; status?: string; condicao?: string; area_min?: number; area_max?: number;
  mf_min?: number; mf_max?: number; analisado_desde?: string; deficit_rl?: boolean; pra?: boolean;
};

export function filtros(q: URLSearchParams): Filtros {
  let uf = q.get("uf")?.toUpperCase();
  const mun = numero(q, "mun");
  if (mun !== undefined) {
    if (!/^\d{7}$/.test(String(mun))) throw new ErroApi(400, "Parâmetro mun inválido.", "Código IBGE de 7 dígitos.");
    const ufMun = UF_POR_IBGE[String(mun).slice(0, 2)];
    if (!ufMun) throw new ErroApi(400, "Parâmetro mun inválido.", "Prefixo de UF desconhecido.");
    if (uf && uf !== ufMun) throw new ErroApi(400, "uf e mun não combinam.", `mun ${mun} é de ${ufMun}.`);
    uf = ufMun;
  }
  if (!uf) throw new ErroApi(400, "Informe uf ou mun.", "A busca lê uma UF por vez; sem isso teria de varrer o país inteiro.");
  if (!UFS.has(uf)) throw new ErroApi(400, "Parâmetro uf inválido.", `"${uf}" não é uma UF.`);
  const f: Filtros = { uf, mun };
  const tipo = q.get("tipo")?.toUpperCase();
  if (tipo) { if (!["IRU", "AST", "PCT"].includes(tipo)) throw new ErroApi(400, "Parâmetro tipo inválido.", "IRU, AST ou PCT."); f.tipo = tipo; }
  const status = q.get("status")?.toUpperCase();
  if (status) { if (!/^[A-Z]{2}$/.test(status)) throw new ErroApi(400, "Parâmetro status inválido.", "Sigla de 2 letras (AT, PE, SU, CA)."); f.status = status; }
  const cond = q.get("condicao");
  if (cond) { if (!CONDICOES.has(cond)) throw new ErroApi(400, "Parâmetro condicao inválido.", `Valores: ${[...CONDICOES].join(", ")}.`); f.condicao = cond; }
  f.area_min = numero(q, "area_min"); f.area_max = numero(q, "area_max");
  f.mf_min = numero(q, "mf_min"); f.mf_max = numero(q, "mf_max");
  const desde = q.get("analisado_desde");
  if (desde) { if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || isNaN(Date.parse(desde))) throw new ErroApi(400, "Parâmetro analisado_desde inválido.", "AAAA-MM-DD."); f.analisado_desde = desde; }
  f.deficit_rl = booleano(q, "deficit_rl"); f.pra = booleano(q, "pra");
  return f;
}

function filtroParquet(f: Filtros): Record<string, unknown> {
  const e: Record<string, unknown>[] = [];
  const faixa = (campo: string, min?: number, max?: number) => {
    if (min !== undefined) e.push({ [campo]: { $gte: min } });
    if (max !== undefined) e.push({ [campo]: { $lte: max } });
  };
  if (f.mun !== undefined) e.push({ codigo_ibge: f.mun });
  if (f.tipo) e.push({ tipo_imovel_rural: f.tipo });
  if (f.status) e.push({ situacao_cadastro: f.status });
  if (f.condicao) e.push({ condicao_norm: f.condicao });
  faixa("area_do_imovel", f.area_min, f.area_max);
  faixa("modulos_fiscais", f.mf_min, f.mf_max);
  if (f.analisado_desde) e.push({ analisado_em: { $gte: new Date(`${f.analisado_desde}T00:00:00Z`) } });
  if (f.deficit_rl !== undefined) e.push({ possivel_deficit_rl: f.deficit_rl });
  if (f.pra !== undefined) e.push({ adesao_pra: f.pra });
  return e.length ? { $and: e } : {};
}

export async function buscarTodos(f: Filtros): Promise<Linha[]> {
  const arq = `atributos/uf=${f.uf}/part.parquet`;
  let aberto;
  try { aberto = await abrir(arq); } catch { return []; }
  if (f.mun === undefined && Number(aberto.metadata.num_rows) > LIMITE_LINHAS_UF_SEM_MUN)
    throw new ErroApi(400, `Para ${f.uf} informe mun.`, `A UF tem ${aberto.metadata.num_rows} imóveis; a busca sem município leria tudo.`);
  return ler(arq, { columns: COLUNAS_BUSCA, filter: filtroParquet(f) });
}

export const item = (r: Linha, uf: string) => ({
  cod_car_norm: r.cod_car_norm, uf, codigo_ibge: Number(r.codigo_ibge), municipio: r.municipio, status: r.situacao_cadastro,
  condicao_norm: r.condicao_norm, tipo_imovel: r.tipo_imovel_rural, area_ha: r.area_do_imovel, modulos_fiscais: r.modulos_fiscais,
  analisado_em: data(r.analisado_em), possivel_deficit_rl: r.possivel_deficit_rl, adesao_pra: r.adesao_pra,
});

export async function busca(q: URLSearchParams): Promise<Response> {
  const f = filtros(q);
  const page = numero(q, "page") ?? 1;
  const limit = numero(q, "limit") ?? 100;
  if (!Number.isInteger(page) || page < 1) throw new ErroApi(400, "Parâmetro page inválido.", "Inteiro a partir de 1.");
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new ErroApi(400, "Parâmetro limit inválido.", "Inteiro de 1 a 1000 (padrão 100).");
  const formato = q.get("formato") ?? "json";
  if (formato !== "json" && formato !== "csv") throw new ErroApi(400, "Parâmetro formato inválido.", "json ou csv.");
  const { versao } = await contexto();
  const todos = await buscarTodos(f);
  const pagina = todos.slice((page - 1) * limit, page * limit).map((r) => item(r, f.uf));
  if (formato === "csv") return csv(pagina.map((l) => ({ ...l, analisado_em: l.analisado_em })), COLUNAS_CSV);
  const aplicados = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined));
  return json({ total: todos.length, page, limit, filtros: aplicados, itens: pagina, versao_dados: versao });
}

// ---------- /municipio/{ibge}/resumo ----------
// A coluna é JSON; o hyparquet pode devolver o objeto já decodificado ou o texto.
const objeto = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
let resumo: Promise<Map<number, Linha>> | undefined;
export function limparCacheResumo() { resumo = undefined; }

export async function municipioResumo(ibge: string): Promise<Response> {
  if (!/^\d{7}$/.test(ibge)) throw new ErroApi(400, "Código IBGE inválido.", "7 dígitos.");
  resumo ??= ler("municipios/resumo.parquet").then((l) => new Map(l.map((r) => [Number(r.codigo_ibge), r])));
  const r = (await resumo).get(Number(ibge));
  if (!r) throw new ErroApi(404, "Município sem imóveis nesta versão dos dados.", ibge);
  const { versao } = await contexto();
  return json({
    codigo_ibge: Number(r.codigo_ibge), uf: r.uf, municipio: r.municipio, total_imoveis: Number(r.total_imoveis),
    por_status: objeto(r.por_status), por_condicao_norm: objeto(r.por_condicao_norm), area_total_ha: r.area_total,
    analisados_ultimo_mes: Number(r.analisados_ultimo_mes), possivel_deficit_rl: Number(r.possivel_deficit_rl),
    adesao_pra: Number(r.adesao_pra), latitude_mediana: r.latitude_mediana, longitude_mediana: r.longitude_mediana,
    avisos: ["possivel_deficit_rl é a contagem de imóveis com o indicador preliminar baseado em dados declaratórios."],
    versao_dados: versao,
  });
}

// ---------- /manifest ----------
export async function manifestoPublico(): Promise<Response> {
  return json(await manifest());
}
