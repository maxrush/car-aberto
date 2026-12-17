import { municipioResumo } from "@/lib/handlers";
import { executar } from "../../../rota";

export async function GET(_: Request, { params }: { params: Promise<{ ibge: string }> }) {
  const { ibge } = await params;
  return executar(() => municipioResumo(ibge));
}
