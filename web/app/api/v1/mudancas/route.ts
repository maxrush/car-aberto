import { mudancas } from "@/lib/mudancas";
import { executar } from "../rota";

export async function GET(req: Request) {
  return executar(() => mudancas(new URL(req.url).searchParams));
}
