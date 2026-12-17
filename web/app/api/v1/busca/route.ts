import { busca } from "@/lib/handlers";
import { executar } from "../rota";

export async function GET(request: Request) {
  return executar(() => busca(new URL(request.url).searchParams));
}
