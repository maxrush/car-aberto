import { imovel } from "@/lib/handlers";
import { executar } from "../../rota";

export async function GET(_: Request, { params }: { params: Promise<{ cod: string }> }) {
  const { cod } = await params;
  return executar(() => imovel(cod));
}
