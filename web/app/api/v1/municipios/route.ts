import { listarMunicipios } from "@/lib/explorar";
import { ErroApi, json } from "@/lib/http";
import { UFS } from "@/lib/codigo";
import { executar } from "../rota";

export async function GET(request: Request) {
  return executar(async () => {
    const uf = new URL(request.url).searchParams.get("uf")?.toUpperCase() ?? "";
    if (!UFS.has(uf)) throw new ErroApi(400, "Parâmetro uf inválido.", "Informe a sigla da UF, como DF.");
    return json({ uf, municipios: await listarMunicipios(uf) });
  });
}
