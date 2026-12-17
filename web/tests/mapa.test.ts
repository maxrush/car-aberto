import { describe, expect, it } from "vitest";
import { CONDICOES } from "@/lib/condicoes";
import { municipiosParaMapa } from "@/lib/explorar";
import { COR_CONDICAO, UFS_COM_POLIGONO } from "@/lib/mapa";

describe("mapa (S3.6)", () => {
  it("toda condição tem cor e nome na legenda", () => {
    expect(Object.keys(COR_CONDICAO).sort()).toEqual(Object.keys(CONDICOES).sort());
  });
  it("cores são distintas entre si (legenda legível)", () => {
    expect(new Set(Object.values(COR_CONDICAO)).size).toBe(Object.keys(COR_CONDICAO).length);
  });
  it("resumo por município: um ponto por município, coordenadas dentro do Brasil, soma confere", async () => {
    const fc = await municipiosParaMapa();
    expect(fc.features.length + fc.municipios_sem_coordenada).toBe(5563);
    for (const f of fc.features) {
      const [lon, lat] = f.geometry.coordinates;
      expect(lon, f.properties.municipio).toBeGreaterThan(-75);
      expect(lon).toBeLessThan(-28);
      expect(lat).toBeGreaterThan(-34);
      expect(lat).toBeLessThan(6);
    }
    const soma = fc.features.reduce((a, f) => a + f.properties.total_imoveis, 0);
    console.log(`municípios com ponto: ${fc.features.length}, sem coordenada: ${fc.municipios_sem_coordenada}, imóveis nos pontos: ${soma}`);
    expect(soma).toBeLessThanOrEqual(8273658);
    expect(soma).toBeGreaterThan(8_200_000);
  });
  it("só DF, SP e AC têm polígono, com os zooms medidos", () => {
    expect(Object.keys(UFS_COM_POLIGONO).sort()).toEqual(["AC", "DF", "SP"]);
    expect(UFS_COM_POLIGONO.SP.zoomMinimo).toBe(11);
    expect(UFS_COM_POLIGONO.DF.zoomMinimo).toBe(10);
  });
});
