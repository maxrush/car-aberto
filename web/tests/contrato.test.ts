// O openapi.json não pode divergir do código: rotas, parâmetros, enum e campos das respostas.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mudancas } from "@/lib/mudancas";
import { busca, CONDICOES, imovel, manifestoPublico, municipioResumo, PARAMETROS_BUSCA } from "@/lib/handlers";

const spec = JSON.parse(readFileSync("public/openapi.json", "utf-8"));
const schema = (n: string) => spec.components.schemas[n];

function rotas(dir: string, base = ""): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return rotas(p, `${base}/${nome}`);
    return nome === "route.ts" ? [base.replace(/\[(\w+)\]/g, "{$1}")] : [];
  });
}

describe("openapi.json x código", () => {
  it("mesmas rotas que app/api/v1", () => {
    expect(Object.keys(spec.paths).sort()).toEqual(rotas("app/api/v1").sort());
  });
  it("parâmetros de /busca = os que o código lê", () => {
    const nomes = spec.paths["/busca"].get.parameters.map((p: any) => p.name);
    expect([...nomes].sort()).toEqual([...PARAMETROS_BUSCA].sort());
  });
  it("enum de condicao = categorias do código", () => {
    const p = spec.paths["/busca"].get.parameters.find((x: any) => x.name === "condicao");
    expect([...p.schema.enum].sort()).toEqual([...CONDICOES].sort());
  });
  it.each([
    ["Imovel", () => imovel("DF-5300108-0000AE7221F4458582BE077E36495213")],
    ["Busca", () => busca(new URLSearchParams("mun=3509502&limit=1"))],
    ["ResumoMunicipio", () => municipioResumo("3509502")],
    ["Manifest", manifestoPublico],
  ])("campos de %s = campos da resposta", async (nome, chamar) => {
    const corpo = await (await chamar()).json();
    const s = schema(nome);
    expect(Object.keys(corpo).sort()).toEqual(Object.keys(s.properties).sort());
    for (const r of s.required) expect(corpo).toHaveProperty(r);
    if (nome === "Busca") expect(Object.keys(corpo.itens[0]).sort()).toEqual(Object.keys(schema("ItemBusca").properties).sort());
  });
});

describe("openapi.json: referências", () => {
  it("todo $ref aponta para algo que existe", () => {
    const spec = JSON.parse(readFileSync("public/openapi.json", "utf-8"));
    const refs = [...JSON.stringify(spec).matchAll(/"\$ref":\s*"#\/([^"]+)"/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(5);
    for (const r of refs) {
      const destino = r.split("/").reduce((o: any, k: string) => o?.[k], spec);
      expect(destino, `#/${r}`).toBeDefined();
    }
  });
});

describe("openapi.json: /mudancas", () => {
  const pasta = path.resolve(__dirname, "../../data/staging/mudancas");
  it.each([["", "por_uf"], ["uf=DF", "por_municipio"]])("campos da resposta (%s) estão no schema, com os obrigatórios", async (qs, extra) => {
    process.env.CAR_MUDANCAS_BASE = pasta;
    const corpo = await (await mudancas(new URLSearchParams(qs))).json();
    const s = schema("Mudancas");
    for (const k of Object.keys(corpo)) expect(s.properties, k).toHaveProperty(k);
    for (const r of s.required) expect(corpo).toHaveProperty(r);
    expect(corpo).toHaveProperty(extra);
    expect(Object.keys(corpo.itens[0]).sort()).toEqual(Object.keys(s.properties.itens.items.properties).sort());
    expect(Object.keys(corpo.contagens_por_tipo).sort()).toEqual(Object.keys(schema("ContagemMudancas").properties).sort());
  });
  it("parâmetros e enum de tipo = os do código", async () => {
    const { TIPOS_MUDANCA } = await import("@/lib/mudancas");
    const ps = spec.paths["/mudancas"].get.parameters;
    expect(ps.map((x: any) => x.name).sort()).toEqual(["limite", "mes", "municipio", "tipo", "uf"]);
    expect([...ps.find((x: any) => x.name === "tipo").schema.enum]).toEqual([...TIPOS_MUDANCA]);
  });
});
