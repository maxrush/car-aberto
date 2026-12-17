import { previa } from "@/lib/explorar";
import { filtros } from "@/lib/handlers";
import { json } from "@/lib/http";
import { executar } from "../../rota";

export async function GET(request: Request) {
  return executar(async () => {
    const f = filtros(new URL(request.url).searchParams);
    return json({ filtros: Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined)), ...(await previa(f)) });
  });
}
