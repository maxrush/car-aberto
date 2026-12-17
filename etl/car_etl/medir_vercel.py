"""Medições contra o site em produção (S4.5): frio x quente, exportação grande, carga leve, cabeçalhos de cache.

Só faz GET em URLs públicas do próprio projeto, sem credenciais. Cada pedido usa `_=<n>` único quando quer
passar pelo código da função (o CDN guarda por URL completa; sem isso, o 2º pedido seria HIT).
Grava tudo em JSON (`--out`) para o relatório citar números rastreáveis.
"""
import argparse
import json
import statistics
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import duckdb
import httpx

from . import config

COD_DF = "DF-5300108-0000AE7221F4458582BE077E36495213"
CABECALHOS = ("cache-control", "x-vercel-cache", "age", "x-vercel-id", "content-type", "content-encoding", "content-length")


def percentil(valores: list[float], p: float) -> float:
    """Posto mais próximo (nearest-rank): p em 0..100."""
    if not valores:
        raise ValueError("sem valores")
    ordenados = sorted(valores)
    k = max(1, -(-len(ordenados) * p // 100))  # teto
    return ordenados[int(k) - 1]


def resumir(ms: list[float]) -> dict:
    return {"n": len(ms), "min": round(min(ms)), "p50": round(percentil(ms, 50)), "p95": round(percentil(ms, 95)),
            "max": round(max(ms)), "media": round(statistics.fmean(ms))}


def pedir(cliente: httpx.Client, url: str, params: dict | None = None, timeout: float = 120) -> dict:
    """Um GET em fluxo: tempo até os cabeçalhos (ttfb), tempo total e bytes recebidos."""
    t0 = time.perf_counter()
    try:
        with cliente.stream("GET", url, params=params, timeout=timeout) as r:
            ttfb = (time.perf_counter() - t0) * 1000
            n = 0
            for bloco in r.iter_raw(1 << 16):
                n += len(bloco)
            total = (time.perf_counter() - t0) * 1000
            return {"status": r.status_code, "ttfb_ms": round(ttfb), "total_ms": round(total), "bytes": n,
                    "cabecalhos": {k: r.headers.get(k) for k in CABECALHOS if r.headers.get(k) is not None}}
    except httpx.HTTPError as e:
        return {"status": None, "erro": f"{type(e).__name__}: {e}", "total_ms": round((time.perf_counter() - t0) * 1000)}


def codigos_de_teste(n: int) -> list[str]:
    """n códigos reais, espaçados por igual, de DF e SP (arquivos locais de atributos). Determinístico."""
    con = duckdb.connect()
    por_uf = {"DF": n // 2, "SP": n - n // 2}
    saida = []
    for uf, k in por_uf.items():
        pasta = (config.DATA_DIR / "out" / "atributos" / f"uf={uf}" / "part.parquet").as_posix()
        linhas = [r[0] for r in con.execute(f"SELECT cod_car_norm FROM read_parquet('{pasta}') ORDER BY 1").fetchall()]
        saida += [linhas[i * len(linhas) // k] for i in range(k)]
    return saida


def etapa_rotas(c: httpx.Client, base: str, rodadas: int) -> dict:
    """Primeiro pedido de cada rota (o mais próximo de 'frio' que dá para provocar) e depois repetições que furam o CDN."""
    alvos = {
        "imovel": (f"{base}/api/v1/imovel/{COD_DF}", {}),
        "busca_preview_df": (f"{base}/api/v1/busca/preview", {"uf": "DF"}),
        "busca_preview_campinas": (f"{base}/api/v1/busca/preview", {"uf": "SP", "mun": "3509502"}),
        "exportar_csv_campinas": (f"{base}/api/v1/exportar", {"uf": "SP", "mun": "3509502", "formato": "csv"}),
        "exportar_geojson_campinas": (f"{base}/api/v1/exportar", {"uf": "SP", "mun": "3509502", "formato": "geojson"}),
    }
    saida = {}
    for nome, (url, params) in alvos.items():
        primeiro = pedir(c, url, {**params, "_": "f0"})
        quentes = [pedir(c, url, {**params, "_": f"q{i}"}) for i in range(1, rodadas + 1)]
        hit = pedir(c, url, {**params, "_": "q1"})  # repete a URL do 1º quente: deve vir do CDN
        saida[nome] = {"primeiro": primeiro, "quentes": quentes, "repeticao_mesma_url": hit,
                       "quentes_total_ms": resumir([q["total_ms"] for q in quentes if q["status"] == 200]) if any(q["status"] == 200 for q in quentes) else None}
        time.sleep(1)
    return saida


def etapa_exportar(c: httpx.Client, base: str) -> list[dict]:
    """Escalada de GeoJSON até achar o limite de duração ou de tamanho. Para no primeiro erro."""
    casos = [("DF", 1000), ("DF", 5000), ("AC", 5000), ("AC", 20000), ("AC", 50000)]
    saida = []
    for uf, limite in casos:
        r = pedir(c, f"{base}/api/v1/exportar", {"uf": uf, "formato": "geojson", "limite": limite, "_": f"x{uf}{limite}"}, timeout=180)
        r.update({"uf": uf, "limite": limite})
        saida.append(r)
        print(f"  geojson {uf} limite={limite}: {r.get('status')} {r.get('total_ms')} ms {r.get('bytes', 0):,} bytes {r.get('erro', '')}", flush=True)
        if r["status"] != 200:
            break
        time.sleep(2)
    return saida


def etapa_carga(c: httpx.Client, base: str, n: int, simultaneos: int) -> dict:
    codigos = codigos_de_teste(n)

    def um(cod):
        return pedir(c, f"{base}/api/v1/imovel/{cod}")

    t0 = time.perf_counter()
    with ThreadPoolExecutor(simultaneos) as ex:
        miss = list(ex.map(um, codigos))
    dur_miss = time.perf_counter() - t0
    ok = [r for r in miss if r["status"] == 200]
    caches = {}
    for r in miss:
        k = r.get("cabecalhos", {}).get("x-vercel-cache", "?")
        caches[k] = caches.get(k, 0) + 1

    url_fixa = f"{base}/api/v1/imovel/{COD_DF}"
    pedir(c, url_fixa)  # garante que está no CDN
    t0 = time.perf_counter()
    with ThreadPoolExecutor(simultaneos) as ex:
        hit = list(ex.map(lambda _: pedir(c, url_fixa), range(n * 2)))
    dur_hit = time.perf_counter() - t0
    hit_ok = [r for r in hit if r["status"] == 200]
    caches_hit = {}
    for r in hit:
        k = r.get("cabecalhos", {}).get("x-vercel-cache", "?")
        caches_hit[k] = caches_hit.get(k, 0) + 1
    return {
        "codigos_distintos": {"pedidos": n, "simultaneos": simultaneos, "duracao_s": round(dur_miss, 1), "status_200": len(ok),
                              "x_vercel_cache": caches, "total_ms": resumir([r["total_ms"] for r in ok]) if ok else None,
                              "erros": [r for r in miss if r["status"] != 200][:3]},
        "mesma_url": {"pedidos": n * 2, "simultaneos": simultaneos, "duracao_s": round(dur_hit, 1), "status_200": len(hit_ok),
                      "x_vercel_cache": caches_hit, "total_ms": resumir([r["total_ms"] for r in hit_ok]) if hit_ok else None,
                      "erros": [r for r in hit if r["status"] != 200][:3]},
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base", default="https://car-aberto.vercel.app")
    ap.add_argument("--etapa", choices=["rotas", "exportar", "carga"], action="append", required=True)
    ap.add_argument("--rodadas", type=int, default=5)
    ap.add_argument("--pedidos", type=int, default=40)
    ap.add_argument("--simultaneos", type=int, default=4)
    ap.add_argument("--out", type=Path, default=config.DATA_DIR / "staging" / "vercel")
    args = ap.parse_args()
    base = args.base.rstrip("/")
    resultado = {"base": base, "em": datetime.now(timezone.utc).isoformat(timespec="seconds")}
    with httpx.Client(headers={"User-Agent": config.USER_AGENT}, follow_redirects=False) as c:
        if "rotas" in args.etapa:
            resultado["rotas"] = etapa_rotas(c, base, args.rodadas)
        if "exportar" in args.etapa:
            resultado["exportar_geojson"] = etapa_exportar(c, base)
        if "carga" in args.etapa:
            resultado["carga"] = etapa_carga(c, base, args.pedidos, args.simultaneos)
    args.out.mkdir(parents=True, exist_ok=True)
    arquivo = args.out / f"medicao_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}_{'_'.join(args.etapa)}.json"
    arquivo.write_text(json.dumps(resultado, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"gravado {arquivo}")


if __name__ == "__main__":
    main()
