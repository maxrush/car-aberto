import { municipiosParaMapa } from "@/lib/explorar";
import { json } from "@/lib/http";
import { executar } from "../../rota";

export async function GET() {
  return executar(async () => json(await municipiosParaMapa()));
}
