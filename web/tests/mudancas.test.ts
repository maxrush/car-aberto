// Contra data/staging/mudancas (gerado por `python -m car_etl.diff_monthly simulado --uf df ...`).
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { mudancas } from "@/lib/mudancas";
import { erro } from "@/lib/http";

const get = async (qs: string) => {
  try { return await mudancas(new URLSearchParams(qs)); } catch (e) { return erro(e); }
};

// CAR_TESTE_REMOTO=1 + CAR_DATA_BASE=<URL do HF>: lê o changelog publicado, sem o override local.
beforeAll(() => {
  if (process.env.CAR_TESTE_REMOTO) delete process.env.CAR_MUDANCAS_BASE;
  else process.env.CAR_MUDANCAS_BASE = path.resolve(__dirname, "../../data/out/mudancas");
});

describe("/mudancas", () => {
  it("devolve contagens por tipo e declara que é simulado, sem esconder o que não cobre", async () => {
    const r = await get("mes=2026-12");
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.metodo).toBe("simulado");
    expect(j.metodo_descricao).toContain("Simulação");
    expect(j.contagens_por_tipo).toEqual({ novo: 42, status: 0, condicao: 0, area: 7, retificacao: 29, removido: 0 });
    expect(j.total).toBe(78);
    expect(j.tipos_cobertos.sort()).toEqual(["area", "novo", "retificacao"]);
    expect(Object.keys(j.tipos_nao_cobertos).sort()).toEqual(["condicao", "removido", "status"]);
    expect(j.ufs_cobertas).toEqual(["DF"]);
    expect(j.avisos.join(" ")).toContain("Simulação");
    expect(j.avisos.join(" ")).toContain("A confirmar");
    expect(j.por_uf).toEqual([expect.objectContaining({ uf: "DF", total: 78 })]);
  });

  it("usa o mês da versão dos dados quando mes não vem", async () => {
    const j = await (await get("")).json();
    expect(j.mes).toBe("2026-12");
    expect(j.versao_dados).toBe("2026-12");
  });

  it("filtra por UF e município e lista o município com nome", async () => {
    const uf = await (await get("uf=df")).json();
    expect(uf.filtros.uf).toBe("DF");
    expect(uf.por_municipio[0]).toMatchObject({ codigo_ibge: 5300108, municipio: "BRASÍLIA" });
    expect(uf.por_uf).toBeUndefined();
    const mun = await (await get("uf=DF&municipio=5300108")).json();
    expect(mun.total).toBe(78);
    expect(mun.por_municipio).toBeUndefined();
  });

  it("filtra por tipo e respeita o limite, do mais recente ao mais antigo", async () => {
    const j = await (await get("tipo=retificacao&limite=5")).json();
    expect(j.itens_total_filtro).toBe(29);
    expect(j.itens_exibidos).toBe(5);
    expect(j.itens.every((i: any) => i.tipo_mudanca === "retificacao")).toBe(true);
    const datas = j.itens.map((i: any) => i.data_evento);
    expect([...datas].sort().reverse()).toEqual(datas);
    // contagens continuam sendo do filtro de local, não do tipo
    expect(j.total).toBe(78);
  });

  it("mudança de área traz valores antes e depois", async () => {
    const j = await (await get("tipo=area")).json();
    expect(j.itens).toHaveLength(7);
    const x = j.itens.find((i: any) => i.cod_car_norm === "DF-5300108-E4574F0508634676837E173AE75320F8");
    expect(x).toMatchObject({ campo: "area_do_imovel", valor_antes: "61.4124", valor_depois: "238.5118" });
  });

  it("UF fora da cobertura não parece 'sem mudanças'", async () => {
    const j = await (await get("uf=SP")).json();
    expect(j.total).toBe(0);
    expect(j.avisos.join(" ")).toContain("não medido");
  });

  it("recusa parâmetros ruins e mês inexistente", async () => {
    expect((await get("mes=2026-13")).status).toBe(400);
    expect((await get("mes=../../out/manifest")).status).toBe(400);
    expect((await get("mes=2020-01")).status).toBe(404);
    expect((await get("uf=XX")).status).toBe(400);
    expect((await get("municipio=5300108")).status).toBe(400);
    expect((await get("uf=DF&municipio=53")).status).toBe(400);
    expect((await get("tipo=inventado")).status).toBe(400);
    expect((await get("limite=0")).status).toBe(400);
    expect((await get("limite=1001")).status).toBe(400);
    const j = await (await get("tipo=inventado")).json();
    expect(j.detalhe).toContain("retificacao");
  });
});
