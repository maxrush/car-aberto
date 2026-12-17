import { describe, expect, it } from "vitest";
import { GET } from "@/app/buscar/route";
import { normalizar } from "@/lib/codigo";

const HEX = "0000AE7221F4458582BE077E36495213";
const COD = `DF-5300108-${HEX}`;
const buscar = async (cod: string) => GET(new Request(`http://x/buscar?cod=${encodeURIComponent(cod)}`));

describe("normalizar código (S3.1)", () => {
  it.each([
    [COD], [COD.toLowerCase()], [`  ${COD}  `], [COD.replaceAll("-", "")], [COD.replaceAll("-", " ")],
    [`DF-5300108-${HEX.slice(4)}`], // sem os zeros à esquerda
    [`df 5300108 ${HEX.slice(4).toLowerCase()}`],
  ])("aceita %s", (entrada) => expect(normalizar(entrada).cod).toBe(COD));
  it.each([[""], ["abc"], ["DF-530010-" + HEX], ["DF-5300108-" + HEX + "0"], ["DF-5300108-ZZ" + HEX.slice(2)], ["12-5300108-" + HEX]])(
    "rejeita %s", (entrada) => expect(() => normalizar(entrada)).toThrow(),
  );
});

describe("/buscar", () => {
  it("código bom redireciona para a ficha", async () => {
    const r = await buscar(COD.toLowerCase());
    expect([r.status, r.headers.get("location")]).toEqual([303, `/imovel/${COD}`]);
  });
  it("código sem zeros também", async () => {
    expect((await buscar(`DF-5300108-${HEX.slice(4)}`)).headers.get("location")).toBe(`/imovel/${COD}`);
  });
  it("código ruim volta à inicial com mensagem clara e o texto digitado", async () => {
    const loc = (await buscar("abc")).headers.get("location")!;
    const q = new URL(loc, "http://x").searchParams;
    expect(q.get("cod")).toBe("abc");
    expect(q.get("erro")).toContain("não tem o formato de um código do CAR");
  });
  it("vazio pede o código", async () => {
    expect(new URL((await buscar("  ")).headers.get("location")!, "http://x").searchParams.get("erro")).toContain("Digite");
  });
});
