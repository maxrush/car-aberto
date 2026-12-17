import { normalizar } from "@/lib/codigo";
import { ErroApi } from "@/lib/http";

// Valida o código e redireciona para a ficha, ou volta à página inicial com a mensagem. Funciona sem JavaScript.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const bruto = url.searchParams.get("cod") ?? "";
  const destino = (caminho: string) => new Response(null, { status: 303, headers: { location: caminho } });
  if (!bruto.trim()) return destino("/?erro=" + encodeURIComponent("Digite o código do imóvel."));
  try {
    return destino(`/imovel/${normalizar(bruto).cod}`);
  } catch (e) {
    if (!(e instanceof ErroApi)) throw e;
    const msg = `“${bruto.trim().slice(0, 80)}” não tem o formato de um código do CAR. Esperado: UF, 7 dígitos do IBGE e o hash de 32 caracteres, como DF-5300108-0000AE7221F4458582BE077E36495213.`;
    return destino(`/?cod=${encodeURIComponent(bruto.trim().slice(0, 80))}&erro=${encodeURIComponent(msg)}`);
  }
}
