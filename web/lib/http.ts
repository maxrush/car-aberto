export const CACHE = "public, s-maxage=86400, stale-while-revalidate=604800";
export const CORS = { "access-control-allow-origin": "*" };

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

export function celulaCsv(v: unknown): string {
  if (v === null || v === undefined) return "";
  const t = v instanceof Date ? v.toISOString() : String(v);
  return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}
export const linhaCsv = (l: Record<string, unknown>, colunas: string[]) => colunas.map((c) => celulaCsv(l[c])).join(",") + "\n";
export const cabecalhoCsv = (colunas: string[]) => colunas.join(",") + "\n";

export function csv(linhas: Record<string, unknown>[], colunas: string[]): Response {
  const corpo = cabecalhoCsv(colunas) + linhas.map((l) => linhaCsv(l, colunas)).join("");
  return new Response(corpo, { headers: { "content-type": "text/csv; charset=utf-8", ...CORS, "cache-control": CACHE } });
}

export function data(v: unknown): string | null {
  return v instanceof Date && !isNaN(v.getTime()) ? v.toISOString().slice(0, 10) : null;
}
export function instante(v: unknown): string | null {
  return v instanceof Date && !isNaN(v.getTime()) ? v.toISOString() : null;
}
