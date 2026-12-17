import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { URL_DEMONSTRATIVO } from "@/app/imovel/[cod]/ficha";
import Privacidade from "@/app/privacidade/page";
import { FONTES } from "@/app/privacidade/fontes";
import dicionario from "@/data/dicionario.json";

describe("privacidade (S4.6)", () => {
  const html = renderToStaticMarkup(<Privacidade />);
  it("diz que não há nome, CPF nem CNPJ e que o arquivo de proprietários não foi baixado", () => {
    expect(html).toContain("Não há nome, CPF nem CNPJ");
    expect(html).toContain("nunca foi baixado");
  });
  it("lista as fontes oficiais, com o mesmo link de demonstrativo da ficha", () => {
    for (const f of FONTES) {
      expect(html).toContain(f.nome.replace(/&/g, "&amp;"));
      if (f.url) expect(html).toContain(`href="${f.url}"`);
    }
    expect(FONTES.some((f) => f.url === URL_DEMONSTRATIVO)).toBe(true);
    expect(html).toContain("geoserver.car.gov.br/geoserver/sicar/wfs");
  });
  it("a contagem de campos vem do dicionário e o que ainda não se sabe aparece como A confirmar", () => {
    expect(html).toContain(`${dicionario.length} campos`);
    expect((html.match(/A confirmar/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
  it("declara os terceiros que o mapa aciona", () => {
    expect(html).toContain("OpenFreeMap");
    expect(html).toContain("Hugging Face");
  });
});
