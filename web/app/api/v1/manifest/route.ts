import { manifestoPublico } from "@/lib/handlers";
import { executar } from "../rota";

export async function GET() {
  return executar(manifestoPublico);
}
