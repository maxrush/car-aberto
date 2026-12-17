// Testes contra os dados reais de ../data/out (precisa do ETL rodado). Números esperados conferidos à parte no DuckDB.
import { createServer, type Server } from "node:http";
import { open, stat } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { busca, imovel, manifestoPublico, municipioResumo } from "@/lib/handlers";
import { erro } from "@/lib/http";

const DF = "DF-5300108-0000AE7221F4458582BE077E36495213";
const get = async (f: () => Promise<Response>) => {
  try { return await f(); } catch (e) { return erro(e); }
};
const q = (s: string) => new URLSearchParams(s);

describe("/imovel", () => {
  it("devolve a ficha do imóvel do DF", async () => {
    const r = await get(() => imovel(DF));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("s-maxage=86400");
    const j = await r.json();
    expect(j).toMatchObject({ cod_car_norm: DF, uf: "DF", municipio: "BRASÍLIA", codigo_ibge: 5300108, condicao_norm: "aguardando_analise",
      area_ha: 9.8043, possivel_deficit_rl: false, geometria_disponivel: true, versao_dados: "2026-12" });
    expect(j.datas.inscricao).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(j.avisos[0]).toContain("indicador preliminar");
  });
  it("aceita minúsculas, 404 para inexistente, 400 para formato ruim", async () => {
    expect((await get(() => imovel(DF.toLowerCase()))).status).toBe(200);
    expect((await get(() => imovel("DF-5300108-" + "F".repeat(32)))).status).toBe(404);
    expect((await get(() => imovel("RJ-3304557-" + "A".repeat(32)))).status).toBe(404); // UF sem partição publicada
    const ruim = await get(() => imovel("abc"));
    expect(ruim.status).toBe(400);
    expect((await ruim.json()).erro).toContain("formato");
  });
  it("acha imóvel cujo código embute município e UF diferentes dos atuais (via tabela de divergentes)", async () => {
    const { ler } = await import("@/lib/fonte");
    const div = await ler("indice/codigos_divergentes.parquet");
    expect(div.length).toBe(19431);
    const mesmaUf = div.find((d) => d.cod_car_norm.startsWith(d.uf));
    const outraUf = div.find((d) => !d.cod_car_norm.startsWith(d.uf))!;
    for (const d of [mesmaUf!, outraUf]) {
      const j = await (await get(() => imovel(d.cod_car_norm))).json();
      expect(j).toMatchObject({ cod_car_norm: d.cod_car_norm, uf: d.uf, codigo_ibge: Number(d.codigo_ibge) });
    }
  });
  it("informa geometria_disponivel=false em UF sem geometria coletada", async () => {
    const { ler } = await import("@/lib/fonte");
    const [r] = await ler("atributos/uf=RO/part.parquet", { columns: ["cod_car_norm"], filter: { codigo_ibge: 1100015 } });
    const j = await (await get(() => imovel(r.cod_car_norm))).json();
    expect(j.geometria_disponivel).toBe(false);
  });
});

describe("/busca", () => {
  it("filtra por município e conta o total", async () => {
    const j = await (await get(() => busca(q("mun=3509502&limit=2")))).json();
    expect(j).toMatchObject({ total: 2425, page: 1, limit: 2, versao_dados: "2026-12" });
    expect(j.itens).toHaveLength(2);
    expect(j.itens[0]).toMatchObject({ uf: "SP", codigo_ibge: 3509502, municipio: "CAMPINAS" });
    expect(j.filtros).toEqual({ uf: "SP", mun: 3509502 });
  });
  it("aplica filtros combinados (valores conferidos no DuckDB)", async () => {
    const total = async (s: string) => (await (await get(() => busca(q(s)))).json()).total;
    expect(await total("mun=3509502&deficit_rl=true")).toBe(123);
    expect(await total("mun=3509502&analisado_desde=2026-11-01")).toBe(101);
    expect(await total("mun=3509502&pra=true&tipo=IRU&area_min=10&area_max=50&mf_min=1")).toBe(165);
    expect(await total("mun=3509502&condicao=analisado_pendencias&status=AT")).toBe(312);
  });
  it("pagina sem repetir itens", async () => {
    const a = await (await get(() => busca(q("mun=3509502&limit=100&page=1")))).json();
    const b = await (await get(() => busca(q("mun=3509502&limit=100&page=2")))).json();
    const ids = new Set([...a.itens, ...b.itens].map((i: any) => i.cod_car_norm));
    expect(ids.size).toBe(200);
  });
  it("exporta CSV", async () => {
    const r = await get(() => busca(q("mun=3509502&limit=3&formato=csv")));
    expect(r.headers.get("content-type")).toContain("text/csv");
    const linhas = (await r.text()).trim().split("\n");
    expect(linhas).toHaveLength(4);
    expect(linhas[0].startsWith("cod_car_norm,uf,codigo_ibge,municipio")).toBe(true);
  });
  it.each([
    ["", 400, "uf ou mun"], ["uf=XX", 400, "uf inválido"], ["mun=123", 400, "mun inválido"], ["uf=DF&mun=3509502", 400, "não combinam"],
    ["mun=3509502&limit=5000", 400, "limit"], ["mun=3509502&page=0", 400, "page"], ["mun=3509502&deficit_rl=talvez", 400, "deficit_rl"],
    ["mun=3509502&analisado_desde=ontem", 400, "analisado_desde"], ["mun=3509502&condicao=foo", 400, "condicao"],
    ["uf=MG", 400, "informe mun"],
  ])("rejeita %s", async (qs, status, trecho) => {
    const r = await get(() => busca(q(qs)));
    expect(r.status).toBe(status);
    expect(JSON.stringify(await r.json())).toContain(trecho);
  });
  it("UF inteira sem mun funciona quando é pequena (AC)", async () => {
    expect((await (await get(() => busca(q("uf=AC&limit=1")))).json()).total).toBe(57494);
  });
});

describe("/municipio/{ibge}/resumo e /manifest", () => {
  it("resumo de Campinas bate com a base", async () => {
    const j = await (await get(() => municipioResumo("3509502"))).json();
    expect(j).toMatchObject({ codigo_ibge: 3509502, uf: "SP", municipio: "CAMPINAS", total_imoveis: 2425, analisados_ultimo_mes: 59,
      possivel_deficit_rl: 123, adesao_pra: 769 });
    expect(Object.values(j.por_status).reduce((a: number, b: any) => a + b, 0)).toBe(2425);
  });
  it("404 e 400", async () => {
    expect((await get(() => municipioResumo("1234567"))).status).toBe(404);
    expect((await get(() => municipioResumo("12"))).status).toBe(400);
  });
  it("manifest", async () => {
    const j = await (await get(manifestoPublico)).json();
    expect(j.versao).toBe("2026-12");
    expect(j.arquivos.some((a: any) => a.caminho === "municipios/resumo.parquet")).toBe(true);
  });
});

// Mesmo código lendo por HTTP Range, como será no Hugging Face. Conta os bytes que o servidor entregou.
describe("leitura por HTTP Range", () => {
  let servidor: Server, bytes = 0, requisicoes = 0;
  const raiz = path.resolve(process.cwd(), "../data/out");
  const anterior = process.env.CAR_DATA_BASE;
  beforeAll(async () => {
    servidor = createServer(async (req, res) => {
      const arq = path.join(raiz, decodeURIComponent(req.url!.split("?")[0]));
      const { size } = await stat(arq);
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
      const ini = m ? Number(m[1]) : 0, fim = m && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      const n = fim - ini + 1;
      const cab = { "content-length": req.method === "HEAD" ? size : n, "content-range": `bytes ${ini}-${fim}/${size}`, "accept-ranges": "bytes" };
      if (req.method === "HEAD") { res.writeHead(200, cab); return res.end(); }
      const fh = await open(arq, "r");
      const buf = Buffer.alloc(n);
      await fh.read(buf, 0, n, ini);
      await fh.close();
      bytes += n; requisicoes++;
      res.writeHead(m ? 206 : 200, cab);
      res.end(buf);
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    process.env.CAR_DATA_BASE = `http://127.0.0.1:${(servidor.address() as any).port}`;
  });
  afterAll(() => { servidor.close(); anterior === undefined ? delete process.env.CAR_DATA_BASE : (process.env.CAR_DATA_BASE = anterior); });

  it("ficha de um imóvel de SP lê só uma fração do arquivo da UF", async () => {
    const { ler } = await import("@/lib/fonte");
    const [r] = await ler("atributos/uf=SP/part.parquet", { columns: ["cod_car_norm"], filter: { codigo_ibge: 3509502 } });
    bytes = 0; requisicoes = 0;
    const t0 = performance.now();
    const resp = await get(() => imovel(r.cod_car_norm));
    const ms = Math.round(performance.now() - t0);
    expect(resp.status).toBe(200);
    const tamanho = (await stat(path.join(raiz, "atributos/uf=SP/part.parquet"))).size;
    console.log(`imovel por Range: ${(bytes / 1024).toFixed(0)} KB em ${requisicoes} requisições, ${ms} ms (arquivo da UF: ${(tamanho / 1048576).toFixed(0)} MB)`);
    expect(bytes).toBeLessThan(tamanho / 5);
  });
});
