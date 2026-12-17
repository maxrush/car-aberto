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
  it("a contagem de campos vem do dicionário e não sobra pendência na página", () => {
    expect(html).toContain(`${dicionario.length} campos`);
    expect(html).not.toContain("A confirmar");
  });
  it("diz o que a hospedagem registra e dá um canal para solicitações", () => {
    expect(html).toContain("Vercel");
    expect(html).toContain("registros técnicos padrão de requisição HTTP");
    expect(html).toContain('href="mailto:fabio@studiorush.com.br"');
    expect(html).toContain("Issues do repositório");
  });
  it("declara os terceiros que o mapa aciona", () => {
    expect(html).toContain("OpenFreeMap");
    expect(html).toContain("Hugging Face");
  });
});
