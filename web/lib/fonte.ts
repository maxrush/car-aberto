// Acesso aos arquivos Parquet. CAR_DATA_BASE é uma URL (https://huggingface.co/datasets/<repo>/resolve/main/<AAAA-MM>)
// ou uma pasta local (padrão ../data/out). Leitura por HTTP Range: só os blocos necessários.
import { asyncBufferFromFile, asyncBufferFromUrl, cachedAsyncBuffer, parquetMetadataAsync, parquetReadObjects } from "hyparquet";
import type { AsyncBuffer, FileMetaData } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import path from "node:path";

export type Linha = Record<string, any>;
export type Aberto = { file: AsyncBuffer; metadata: FileMetaData };

export function base(): string {
  return process.env.CAR_DATA_BASE ?? path.resolve(/*turbopackIgnore: true*/ process.cwd(), "../data/out");
}

// O changelog fica em <base>/mudancas/. Enquanto ele não é publicado, CAR_MUDANCAS_BASE aponta a pasta
// que contém changelog_AAAA-MM.parquet e .meta.json (ex.: data/staging/mudancas).
function localizar(relativo: string): { raiz: string; rel: string } {
  const alt = process.env.CAR_MUDANCAS_BASE;
  if (alt && relativo.startsWith("mudancas/")) return { raiz: alt, rel: relativo.slice("mudancas/".length) };
  return { raiz: base(), rel: relativo };
}

const abertos = new Map<string, Promise<Aberto>>();

export function abrir(relativo: string): Promise<Aberto> {
  const { raiz: b, rel } = localizar(relativo);
  const chave = `${b}|${rel}`;
  let p = abertos.get(chave);
  if (!p) {
    p = (async () => {
      const file = /^https?:\/\//.test(b)
        ? cachedAsyncBuffer(await asyncBufferFromUrl({ url: `${b.replace(/\/$/, "")}/${rel}` }))
        : await asyncBufferFromFile(path.join(/*turbopackIgnore: true*/ b, rel));
      return { file, metadata: await parquetMetadataAsync(file) };
    })();
    abertos.set(chave, p);
    p.catch(() => abertos.delete(chave)); // não guarda falha
  }
  return p;
}

export async function existe(relativo: string): Promise<boolean> {
  try {
    await abrir(relativo);
    return true;
  } catch {
    return false;
  }
}

// hyparquet só poda blocos por estatística com operador explícito: {campo: 5} lê tudo, {campo: {$eq: 5}} poda.
function explicito(f: any): any {
  if (Array.isArray(f)) return f.map(explicito);
  if (f && typeof f === "object" && !(f instanceof Date)) {
    return Object.fromEntries(Object.entries(f).map(([k, v]) => {
      if (k.startsWith("$")) return [k, explicito(v)];
      const op = v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).every((x) => x.startsWith("$"));
      return [k, op ? v : { $eq: v }];
    }));
  }
  return f;
}

export async function ler(relativo: string, opcoes: { columns?: string[]; filter?: Record<string, unknown> } = {}): Promise<Linha[]> {
  const { file, metadata } = await abrir(relativo);
  return parquetReadObjects({ file, metadata, compressors, ...opcoes, ...(opcoes.filter ? { filter: explicito(opcoes.filter) } : {}) } as any) as Promise<Linha[]>;
}

export async function manifest(): Promise<Linha> {
  const b = base();
  if (/^https?:\/\//.test(b)) {
    const r = await fetch(`${b.replace(/\/$/, "")}/manifest.json`);
    if (!r.ok) throw new Error(`manifest.json: HTTP ${r.status}`);
    return r.json();
  }
  const { readFile } = await import("node:fs/promises");
  return JSON.parse(await readFile(path.join(/*turbopackIgnore: true*/ b, "manifest.json"), "utf-8"));
}

/** JSON ao lado dos Parquet (URL ou arquivo local). Devolve undefined se não existir. */
export async function lerJson(relativo: string): Promise<Linha | undefined> {
  const { raiz, rel } = localizar(relativo);
  if (/^https?:\/\//.test(raiz)) {
    const r = await fetch(`${raiz.replace(/\/$/, "")}/${rel}`);
    if (r.status === 404) return undefined;
    if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`);
    return r.json();
  }
  const { readFile } = await import("node:fs/promises");
  try {
    return JSON.parse(await readFile(path.join(/*turbopackIgnore: true*/ raiz, rel), "utf-8"));
  } catch (e: any) {
    if (e?.code === "ENOENT") return undefined;
    throw e;
  }
}
