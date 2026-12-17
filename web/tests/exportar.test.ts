import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/v1/exportar/route";
import { gerar, medirBytes } from "@/lib/exportar";
import { previa } from "@/lib/explorar";
import { buscarTodos, filtros } from "@/lib/handlers";

const f = (qs: string) => filtros(new URLSearchParams(qs));
const juntar = async (g: AsyncGenerator<string>) => { let s = ""; for await (const p of g) s += p; return s; };
const req = (qs: string) => GET(new Request(`http://x/api/v1/exportar?${qs}`));

describe("exportação (S3.5)", () => {
  it("CSV tem cabeçalho e respeita o limite", async () => {
    const txt = await juntar(gerar(f("uf=DF"), "csv", 25));
    const linhas = txt.trim().split("\n");
    expect(linhas[0]).toContain("cod_car_norm,uf,codigo_ibge");
    expect(linhas.length).toBe(26);
  });
  it("GeoJSON é JSON válido, com geometria real e coordenadas com no máximo 6 casas", async () => {
    const txt = await juntar(gerar(f("uf=DF&area_min=100"), "geojson", 30));
    const fc = JSON.parse(txt);
    expect(fc.type).toBe("FeatureCollection");
    expect(fc.features.length).toBe(30);
    for (const ft of fc.features) {
      expect(["Polygon", "MultiPolygon"]).toContain(ft.geometry.type);
      expect(ft.properties.cod_car_norm).toMatch(/^DF-/);
    }
    expect(txt).not.toMatch(/\d\.\d{7,}/);
  });
  it("imóvel sem geometria vira feature com geometry null, não some", async () => {
    // AC tem 5.880 imóveis no WFS que não estão no CSV e vice-versa; procura um do CSV sem geometria
    const todos = await buscarTodos(f("uf=AC"));
    const fc = JSON.parse(await juntar(gerar(f("uf=AC"), "geojson", 3000, todos)));
    expect(fc.features.length).toBe(3000);
    const sem = fc.features.filter((x: any) => x.geometry === null).length;
    const com = fc.features.length - sem;
    expect(com).toBeGreaterThan(0);
    console.log(`AC primeiras 3000: ${com} com geometria, ${sem} sem`);
  });
  it("UF sem geometria: 400 claro no GeoJSON, CSV segue funcionando", async () => {
    const r = await req("uf=RJ&mun=3304557&formato=geojson");
    expect(r.status).toBe(400);
    expect((await r.json()).erro).toContain("Sem geometria");
    expect((await req("uf=RJ&mun=3304557&formato=csv&limite=5")).status).toBe(200);
  });
  it("limite inválido e formato inválido dão 400", async () => {
    expect((await req("uf=DF&limite=0")).status).toBe(400);
    expect((await req("uf=DF&limite=50001")).status).toBe(400);
    expect((await req("uf=DF&formato=xml")).status).toBe(400);
  });
  it("download traz cabeçalhos de total e nome de arquivo", async () => {
    const r = await req("uf=DF&limite=10");
    expect(r.headers.get("content-disposition")).toContain("car-aberto-DF.csv");
    expect(r.headers.get("x-car-total-encontrado")).toBe("19353");
    expect(r.headers.get("x-car-total-exportado")).toBe("10");
    expect((await r.text()).trim().split("\n").length).toBe(11);
  });
});

describe("estimativa do GeoJSON contra o arquivo real (S3.4/S3.5)", () => {
  const recortes = [
    "uf=DF&limite=5000", "uf=DF&area_min=100&limite=978", "uf=DF&tipo=IRU&status=AT&limite=3000", "uf=SP&mun=3509502&limite=2425",
    "uf=SP&mun=3550308&area_max=5&limite=1722", "uf=SP&mun=3509502&condicao=analisado_conforme", "uf=AC&mun=1200401&limite=5000",
  ];
  it.each(recortes)("%s", async (qs) => {
    const filtro = f(qs);
    const limite = Number(new URLSearchParams(qs).get("limite") ?? 10000);
    const linhas = await buscarTodos(filtro);
    const real = await medirBytes(filtro, "geojson", limite, linhas);
    const est = (await previa(filtro, linhas, limite)).tamanho_estimado_bytes.geojson!;
    const erro = (est - real) / real;
    console.log(`GEOJSON ${qs}: ${Math.min(linhas.length, limite)} imóveis, real ${real} B, estimado ${est} B, erro ${(erro * 100).toFixed(1)}%`);
    expect(Math.abs(erro)).toBeLessThan(0.3);
  }, 60000);
});
