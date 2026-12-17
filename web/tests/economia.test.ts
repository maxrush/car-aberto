import { describe, expect, it } from "vitest";
import { COD_EXEMPLO, medirEconomia } from "@/lib/economia";
import referencias from "@/data/referencias.json";
import { manifest } from "@/lib/fonte";

describe("economia (S4.3)", () => {
  it("mede a ficha e o recorte ao vivo e compara com os arquivos de referência", async () => {
    const e = await medirEconomia();
    const m = await manifest();
    expect(e.csv_nacional_bytes).toBe(m.fontes.temas_ambientais_csv.bytes);
    const [ficha, recorte, mapa] = e.cenarios;
    expect(ficha.titulo).toContain(COD_EXEMPLO);
    expect(ficha.ao_vivo).toBe(true);
    expect(ficha.servido_bytes).toBeGreaterThan(500);
    expect(ficha.servido_bytes).toBeLessThan(20_000);
    expect(ficha.lido_da_fonte_bytes!).toBeGreaterThan(0);
    expect(ficha.lido_da_fonte_bytes!).toBeLessThan(20_000_000); // blocos, não o arquivo de atributos inteiro
    expect(ficha.referencias[0].bytes).toBe(e.csv_nacional_bytes);
    expect(ficha.referencias[0].fator).toBeGreaterThan(10_000);
    expect(recorte.servido_bytes).toBeGreaterThan(100_000); // Campinas, ~2,4 mil imóveis
    expect(recorte.referencias[0].fator).toBeGreaterThan(100);
    expect(mapa.ao_vivo).toBe(false);
    expect(mapa.lido_da_fonte_bytes).toBeNull();
    expect(mapa.referencias[0].bytes).toBe(referencias.wfs_geojson.DF.bytes);
  });
  it("a leitura medida é a mesma em duas execuções (não depende de instância quente)", async () => {
    const a = (await medirEconomia()).cenarios[0].lido_da_fonte_bytes;
    const b = (await medirEconomia()).cenarios[0].lido_da_fonte_bytes;
    expect(b).toBe(a);
  });
  it("recusa código malformado", async () => {
    await expect(medirEconomia({ cod: "abc" })).rejects.toThrow();
  });
});
