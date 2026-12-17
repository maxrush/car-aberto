import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FichaView, URL_DEMONSTRATIVO } from "@/app/imovel/[cod]/ficha";
import { CONDICOES } from "@/lib/condicoes";
import { obterImovel } from "@/lib/handlers";
import { ROTULOS, ROTULOS_DATAS, ROTULOS_FONTE, ROTULOS_TEMAS } from "@/lib/rotulos";

const DF = "DF-5300108-0000AE7221F4458582BE077E36495213";

describe("ficha (S3.2)", () => {
  it("todo campo da API tem rótulo em português e aparece na página", async () => {
    const f = await obterImovel(DF);
    const html = renderToStaticMarkup(<FichaView f={f} />);
    const semRotulo = Object.keys(f).filter((k) => !["temas", "datas", "fonte", "avisos"].includes(k) && !(k in ROTULOS));
    expect(semRotulo).toEqual([]);
    expect(Object.keys(f.temas).filter((k) => !(k in ROTULOS_TEMAS))).toEqual([]);
    expect(Object.keys(f.datas).filter((k) => !(k in ROTULOS_DATAS))).toEqual([]);
    expect(Object.keys(f.fonte).filter((k) => !(k in ROTULOS_FONTE))).toEqual([]);
    for (const r of [...Object.values(ROTULOS), ...Object.values(ROTULOS_TEMAS), ...Object.values(ROTULOS_DATAS), ...Object.values(ROTULOS_FONTE)])
      expect(html, r).toContain(r.replace(/&/g, "&amp;"));
  });
  it("mostra valores reais, condição explicada, aviso do indicador e link oficial", async () => {
    const html = renderToStaticMarkup(<FichaView f={await obterImovel(DF)} />);
    expect(html).toContain("BRASÍLIA / DF");
    expect(html).toContain("9,8043 ha");
    expect(html).toContain(CONDICOES.aguardando_analise.explicacao.replace(/"/g, "&quot;"));
    expect(html).toContain("Indicador preliminar baseado em dados declaratórios");
    expect(html).toContain(`href="${URL_DEMONSTRATIVO}"`);
    expect(html).toContain("O CAR Aberto não acessa esse serviço");
  });
  it("valores nulos aparecem como 'Sem informação', não como vazio", () => {
    const html = renderToStaticMarkup(<FichaView f={{ ...fichaVazia }} />);
    expect(html).toContain("Sem informação");
    expect(html).not.toContain("null");
    expect(html).not.toContain("undefined");
  });
  it("toda categoria de condicao_norm do ETL tem explicação", () => {
    for (const c of ["aguardando_analise", "em_analise", "analisado_conforme", "analisado_pendencias", "revisado_aguardando_aceite", "retificacao", "cancelado", "outro"])
      expect(CONDICOES[c]?.explicacao.length).toBeGreaterThan(20);
  });
});

const fichaVazia = {
  cod_car_norm: "XX-0000000-" + "0".repeat(32), uf: "XX", municipio: "Teste", codigo_ibge: 0, status: null, condicao: null,
  condicao_norm: "outro", tipo_imovel: null, area_ha: null, modulos_fiscais: null,
  temas: Object.fromEntries(Object.keys(ROTULOS_TEMAS).map((k) => [k, null])), adesao_pra: null, possivel_deficit_rl: null,
  datas: { inscricao: null, ultima_retificacao: null, alteracao_condicao: null }, geometria_disponivel: false,
  fonte: { atributos: "a", geometria: "b" }, avisos: [], versao_dados: "2026-12",
} as any;

describe("tempo visível (S3.8)", () => {
  it("a ficha mostra o tempo de montagem e a versão dos dados", async () => {
    const html = renderToStaticMarkup(<FichaView f={await obterImovel(DF)} ms={123} />);
    expect(html).toContain("Ficha montada em 123 ms");
    expect(html).toContain("versão 2026-12");
  });
  it("sem tempo informado, a linha não aparece", async () => {
    expect(renderToStaticMarkup(<FichaView f={await obterImovel(DF)} />)).not.toContain("Ficha montada em");
  });
});
