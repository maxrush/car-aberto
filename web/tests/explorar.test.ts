import { describe, expect, it } from "vitest";
import { amostrar, listarMunicipios, previa } from "@/lib/explorar";
import { buscarTodos, COLUNAS_CSV, filtros, item } from "@/lib/handlers";
import { cabecalhoCsv, linhaCsv } from "@/lib/http";

const f = (qs: string) => filtros(new URLSearchParams(qs));
const contar = async (qs: string) => (await buscarTodos(f(qs))).length;

describe("filtros (S3.3): cada um muda a contagem e eles combinam", () => {
  it("DF: todos os filtros reduzem o total e a combinação reduz mais", async () => {
    const base = await contar("uf=DF");
    expect(base).toBeGreaterThan(19000);
    const casos = ["tipo=IRU", "status=AT", "condicao=analisado_conforme", "area_min=100", "area_max=10", "mf_min=1", "mf_max=1",
      "analisado_desde=2026-11-15", "deficit_rl=true", "pra=true"];
    const individuais: Record<string, number> = {};
    for (const c of casos) {
      individuais[c] = await contar(`uf=DF&${c}`);
      expect(individuais[c], c).toBeLessThan(base);
      expect(individuais[c], c).toBeGreaterThanOrEqual(0);
    }
    expect(Object.values(individuais).filter((n) => n > 0).length).toBeGreaterThanOrEqual(7);
    const combinado = await contar("uf=DF&status=AT&area_min=100&pra=true");
    expect(combinado).toBeLessThanOrEqual(Math.min(individuais["status=AT"], individuais["area_min=100"], individuais["pra=true"]));
  });
  it("município reduz o total numa UF com vários (SP) e combina com outro filtro", async () => {
    const uf = await contar("uf=SP&mun=3509502"); // Campinas
    expect(uf).toBe(2425); // confere com o resumo por município
    expect(await contar("uf=SP&mun=3509502&status=AT")).toBeLessThan(uf);
  });
  it("faixas respeitam os limites (conferência linha a linha)", async () => {
    const linhas = await buscarTodos(f("uf=DF&area_min=50&area_max=200"));
    expect(linhas.length).toBeGreaterThan(0);
    for (const l of linhas) expect(l.area_do_imovel as number).toBeGreaterThanOrEqual(50), expect(l.area_do_imovel as number).toBeLessThanOrEqual(200);
  });
  it("lista de municípios vem do resumo", async () => {
    const m = await listarMunicipios("DF");
    expect(m.find((x) => x.codigo_ibge === 5300108)?.municipio).toBe("BRASÍLIA");
  });
});

describe("estimativa de tamanho (S3.4): erro menor que 30% contra o CSV real", () => {
  const recortes = ["uf=DF", "uf=DF&tipo=IRU&status=AT", "uf=DF&area_min=100", "uf=AC&condicao=aguardando_analise", "uf=SP&mun=3509502",
    "uf=SP&mun=3550308&area_max=5", "uf=RJ&mun=3304557", "uf=AM&mun=1302603&status=AT", "uf=DF&deficit_rl=true"];
  it.each(recortes)("%s", async (qs) => {
    const filtro = f(qs);
    const linhas = await buscarTodos(filtro);
    if (linhas.length === 0) return;
    const real = Buffer.byteLength(cabecalhoCsv(COLUNAS_CSV) + linhas.map((r) => linhaCsv(item(r, filtro.uf), COLUNAS_CSV)).join(""));
    const p = await previa(filtro, linhas);
    const erro = Math.abs(p.tamanho_estimado_bytes.csv - real) / real;
    console.log(`${qs}: ${linhas.length} imóveis, real ${real} B, estimado ${p.tamanho_estimado_bytes.csv} B, erro ${(erro * 100).toFixed(1)}%`);
    expect(p.total).toBe(linhas.length);
    expect(erro).toBeLessThan(0.3);
  });
  it("amostra sistemática é repetível e cobre a lista toda", () => {
    const a = Array.from({ length: 1000 }, (_, i) => i);
    const s = amostrar(a, 10);
    expect(s).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900]);
    expect(amostrar(a, 2000)).toBe(a);
  });
  it("recorte vazio não quebra e a UF sem geometria avisa que só há CSV", async () => {
    const p = await previa(f("uf=DF&area_min=99999999"), []);
    expect(p.total).toBe(0);
    const rj = await previa(f("uf=RJ&mun=3304557"));
    expect(rj.tamanho_estimado_bytes.geojson).toBeNull();
    expect(rj.avisos.join(" ")).toContain("só CSV");
  });
  it("compara com a base inteira de 3,59 GB (3.606.715.979 B)", async () => {
    const p = await previa(f("uf=DF"));
    expect(p.comparacao.base_nacional_csv_bytes).toBe(3606715979);
    expect(p.comparacao.fracao_csv).toBeLessThan(0.01);
  });
});
