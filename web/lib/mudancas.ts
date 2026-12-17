// Changelog mensal (S4.2): o que mudou entre duas cargas, por UF e município.
// O arquivo vem de `mudancas/changelog_AAAA-MM.parquet` (+ `.meta.json`) e declara se o método foi real ou simulado.
import { UFS } from "./codigo";
import { ler, lerJson, manifest, type Linha } from "./fonte";
import { listarMunicipios } from "./explorar";
import { ErroApi, instante, json } from "./http";

export const TIPOS_MUDANCA = ["novo", "status", "condicao", "area", "retificacao", "removido"] as const;
export type TipoMudanca = (typeof TIPOS_MUDANCA)[number];

export const ROTULO_TIPO: Record<TipoMudanca, string> = {
  novo: "Novos cadastros",
  status: "Mudança de situação",
  condicao: "Mudança de condição",
  area: "Mudança de área",
  retificacao: "Retificações",
  removido: "Cadastros que saíram da base",
};

export const LIMITE_PADRAO = 100;
export const LIMITE_MAXIMO = 1000;

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
type Contagens = Record<TipoMudanca, number>;
const zeros = (): Contagens => Object.fromEntries(TIPOS_MUDANCA.map((t) => [t, 0])) as Contagens;

export type Meta = {
  mes: string;
  metodo: "real" | "simulado";
  tipos_cobertos: string[];
  tipos_nao_cobertos?: Record<string, string>;
  ufs?: string[];
  janela?: { desde: string; ate: string; limites: string; observacao?: string };
  gerado_em?: string;
  conferencias?: Record<string, number>;
};

export async function mesPadrao(): Promise<string> {
  return (await manifest()).versao as string;
}

export async function lerMeta(mes: string): Promise<Meta> {
  if (!MES.test(mes)) throw new ErroApi(400, "Parâmetro mes inválido.", "Use AAAA-MM, por exemplo 2026-12.");
  const meta = await lerJson(`mudancas/changelog_${mes}.meta.json`);
  if (!meta) throw new ErroApi(404, "Sem changelog para este mês nesta versão dos dados.", mes);
  return meta as Meta;
}

export type ParamsMudancas = { mes: string | null; uf: string | null; municipio: number | null; tipo: TipoMudanca | null; limite: number };

export function parametros(q: URLSearchParams): Omit<ParamsMudancas, "mes"> & { mes: string | null } {
  const ufBruta = (q.get("uf") ?? "").trim().toUpperCase();
  if (ufBruta && !UFS.has(ufBruta)) throw new ErroApi(400, "Parâmetro uf inválido.", `"${ufBruta}" não é uma UF.`);
  const mun = (q.get("municipio") ?? "").trim();
  if (mun && !/^\d{7}$/.test(mun)) throw new ErroApi(400, "Parâmetro municipio inválido.", "Use o código IBGE de 7 dígitos.");
  if (mun && !ufBruta) throw new ErroApi(400, "Informe a uf junto com o município.");
  const tipo = (q.get("tipo") ?? "").trim();
  if (tipo && !(TIPOS_MUDANCA as readonly string[]).includes(tipo)) {
    throw new ErroApi(400, "Parâmetro tipo inválido.", `Valores aceitos: ${TIPOS_MUDANCA.join(", ")}.`);
  }
  const lim = q.get("limite");
  let limite = LIMITE_PADRAO;
  if (lim !== null && lim !== "") {
    if (!/^\d+$/.test(lim) || Number(lim) < 1 || Number(lim) > LIMITE_MAXIMO) {
      throw new ErroApi(400, "Parâmetro limite inválido.", `Use um inteiro de 1 a ${LIMITE_MAXIMO}.`);
    }
    limite = Number(lim);
  }
  return { mes: (q.get("mes") ?? "").trim() || null, uf: ufBruta || null, municipio: mun ? Number(mun) : null, tipo: (tipo || null) as TipoMudanca | null, limite };
}

function aviso(meta: Meta): string[] {
  const avisos: string[] = [];
  if (meta.metodo === "simulado") {
    avisos.push(
      "Simulação: ainda não saiu uma segunda carga do CSV para comparar. As mudanças foram reconstituídas pelas versões do WFS do Sicar " +
      `${meta.ufs ? `(só ${meta.ufs.join(", ")})` : ""} e cobrem apenas ${meta.tipos_cobertos.join(", ")}.`,
    );
    for (const [tipo, motivo] of Object.entries(meta.tipos_nao_cobertos ?? {})) avisos.push(`Não coberto (${tipo}): ${motivo}.`);
  }
  if (meta.janela?.observacao) avisos.push(`Janela: ${meta.janela.observacao}`);
  return avisos;
}

export async function obterMudancas(q: URLSearchParams) {
  const p = parametros(q);
  const mes = p.mes ?? (await mesPadrao());
  const meta = await lerMeta(mes);
  const arquivo = `mudancas/changelog_${mes}.parquet`;
  const filtro: Record<string, unknown> = {};
  if (p.uf) filtro.uf = p.uf;
  if (p.municipio) filtro.codigo_ibge = p.municipio;

  const avisos = aviso(meta);
  const ufForaDaCobertura = !!(p.uf && meta.ufs && !meta.ufs.includes(p.uf));
  if (ufForaDaCobertura) {
    avisos.push(`${p.uf} não faz parte deste changelog (cobre ${meta.ufs!.join(", ")}). Zero aqui significa "não medido", não "sem mudanças".`);
  }

  const t0 = performance.now();
  const base: Linha[] = await ler(arquivo, { columns: ["uf", "codigo_ibge", "tipo_mudanca"], filter: filtro });
  const contagens = zeros();
  const porUf = new Map<string, Contagens>();
  const porMun = new Map<number, Contagens>();
  for (const r of base) {
    const t = r.tipo_mudanca as TipoMudanca;
    contagens[t] += 1;
    const u = porUf.get(r.uf) ?? porUf.set(r.uf, zeros()).get(r.uf)!;
    u[t] += 1;
    const m = Number(r.codigo_ibge);
    const c = porMun.get(m) ?? porMun.set(m, zeros()).get(m)!;
    c[t] += 1;
  }
  const soma = (c: Contagens) => Object.values(c).reduce((a, b) => a + b, 0);

  let por_municipio: unknown = undefined;
  if (p.uf && !p.municipio) {
    const nomes = new Map((await listarMunicipios(p.uf)).map((m) => [m.codigo_ibge, m.municipio]));
    por_municipio = [...porMun.entries()]
      .map(([ibge, c]) => ({ codigo_ibge: ibge, municipio: nomes.get(ibge) ?? null, total: soma(c), contagens: c }))
      .sort((a, b) => b.total - a.total || a.codigo_ibge - b.codigo_ibge);
  }
  const por_uf = p.uf ? undefined : [...porUf.entries()].map(([uf, c]) => ({ uf, total: soma(c), contagens: c })).sort((a, b) => b.total - a.total);

  const itensBrutos: Linha[] = await ler(arquivo, { filter: { ...filtro, ...(p.tipo ? { tipo_mudanca: p.tipo } : {}) } });
  const ordenados = itensBrutos
    .map((r) => ({
      cod_car_norm: r.cod_car_norm as string, uf: r.uf as string, codigo_ibge: Number(r.codigo_ibge), tipo_mudanca: r.tipo_mudanca as string,
      campo: r.campo as string, valor_antes: r.valor_antes ?? null, valor_depois: r.valor_depois ?? null,
      data_evento: r.data_evento ? instante(r.data_evento) : null,
    }))
    .sort((a, b) => (b.data_evento ?? "").localeCompare(a.data_evento ?? "") || a.cod_car_norm.localeCompare(b.cod_car_norm));
  const itens = ordenados.slice(0, p.limite);

  return {
    mes,
    versao_dados: await mesPadrao(),
    metodo: meta.metodo,
    metodo_descricao: meta.metodo === "real" ? "Comparação entre duas cargas reais do CSV." : "Simulação pelo histórico do WFS do Sicar; não é uma segunda carga do CSV.",
    janela: meta.janela ?? null,
    ufs_cobertas: meta.ufs ?? "todas",
    tipos_cobertos: meta.tipos_cobertos,
    tipos_nao_cobertos: meta.tipos_nao_cobertos ?? {},
    filtros: { uf: p.uf, municipio: p.municipio, tipo: p.tipo },
    total: soma(contagens),
    contagens_por_tipo: contagens,
    ...(por_uf ? { por_uf } : {}),
    ...(por_municipio ? { por_municipio } : {}),
    itens_exibidos: itens.length,
    itens_total_filtro: ordenados.length,
    itens,
    gerado_em: meta.gerado_em ?? null,
    tempo_leitura_ms: Math.round(performance.now() - t0),
    avisos,
  };
}

export type Mudancas = Awaited<ReturnType<typeof obterMudancas>>;

export async function mudancas(q: URLSearchParams): Promise<Response> {
  return json(await obterMudancas(q));
}
