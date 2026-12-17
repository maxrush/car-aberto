export const CACHE = "public, s-maxage=86400, stale-while-revalidate=604800";
const CORS = { "access-control-allow-origin": "*" };

export function json(corpo: unknown, status = 200, cache = true): Response {
  const texto = JSON.stringify(corpo, (_, v) => (typeof v === "bigint" ? Number(v) : v));
  return new Response(texto, {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS, ...(cache && status === 200 ? { "cache-control": CACHE } : {}) },
  });
}

export class ErroApi extends Error {
  constructor(public status: number, mensagem: string, public detalhe?: string) {
    super(mensagem);
  }
}

export function erro(e: unknown): Response {
  if (e instanceof ErroApi) return json({ erro: e.message, ...(e.detalhe ? { detalhe: e.detalhe } : {}) }, e.status, false);
  console.error(e);
  return json({ erro: "Erro interno ao ler os dados." }, 500, false);
}

export function csv(linhas: Record<string, unknown>[], colunas: string[]): Response {
  const celula = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = v instanceof Date ? v.toISOString() : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const corpo = [colunas.join(","), ...linhas.map((l) => colunas.map((c) => celula(l[c])).join(","))].join("\n") + "\n";
  return new Response(corpo, { headers: { "content-type": "text/csv; charset=utf-8", ...CORS, "cache-control": CACHE } });
}

export function data(v: unknown): string | null {
  return v instanceof Date && !isNaN(v.getTime()) ? v.toISOString().slice(0, 10) : null;
}
export function instante(v: unknown): string | null {
  return v instanceof Date && !isNaN(v.getTime()) ? v.toISOString() : null;
}
