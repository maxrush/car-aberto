import { erro } from "@/lib/http";

export async function executar(f: () => Promise<Response>): Promise<Response> {
  try {
    return await f();
  } catch (e) {
    return erro(e);
  }
}
