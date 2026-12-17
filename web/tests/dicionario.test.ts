import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import dicionario from "@/data/dicionario.json";
import { ROTULOS } from "@/lib/rotulos";

describe("dicionário (S3.7)", () => {
  it("a cópia do site é idêntica a docs/dicionario.json (rodar car_etl.perfil se falhar)", () => {
    const docs = readFileSync("../docs/dicionario.json", "utf-8");
    const site = readFileSync("data/dicionario.json", "utf-8");
    expect(site).toBe(docs);
  });
  it("todo campo tem descrição, tipo e tabela; nomes únicos", () => {
    const nomes = dicionario.map((c) => c.campo);
    expect(new Set(nomes).size).toBe(nomes.length);
    for (const c of dicionario) {
      expect(c.descricao.length, c.campo).toBeGreaterThan(10);
      expect(c.tipo, c.campo).toBeTruthy();
      expect(c.tabelas.length, c.campo).toBeGreaterThan(0);
    }
  });
  it("nenhum campo publicado é dado pessoal (nome, documento, contato, titular) — LGPD", () => {
    const pessoal = /(^|_)(nome|cpf|cnpj|rg|proprietario|posseiro|titular|email|e_mail|telefone|celular|endereco)(_|$)/i;
    expect(dicionario.map((c) => c.campo).filter((c) => pessoal.test(c))).toEqual([]);
  });
  it("o campo derivado possivel_deficit_rl e as chaves da ficha estão documentados", () => {
    const nomes = new Set(dicionario.map((c) => c.campo));
    for (const k of ["possivel_deficit_rl", "condicao_norm", "cod_car_norm", "geometry"]) expect(nomes.has(k), k).toBe(true);
    expect(dicionario.find((c) => c.campo === "possivel_deficit_rl")!.fonte).toBe("derivado");
    expect(Object.keys(ROTULOS).length).toBeGreaterThan(5);
  });
});
