"""Coleta a geometria dos imóveis de uma UF no WFS do Sicar: em série, com retry e retomada."""
import argparse
import json
import logging
import ssl
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

import httpx
from tenacity import before_sleep_log, retry, retry_if_exception_type, stop_after_attempt, wait_exponential

from . import config

log = logging.getLogger("wfs_collect")


class RespostaInvalida(Exception):
    """O servidor respondeu, mas o conteúdo não serve (XML de erro, JSON cortado etc.)."""


_com_retry = retry(
    retry=retry_if_exception_type((httpx.HTTPError, RespostaInvalida)),
    stop=stop_after_attempt(5),
    wait=wait_exponential(multiplier=5, max=60),
    before_sleep=before_sleep_log(log, logging.WARNING),
    reraise=True,
)


def contexto_tls() -> ssl.SSLContext:
    """TLS do GeoServer do Sicar.

    O servidor só negocia AES256-GCM-SHA384 (troca de chave RSA, sem forward secrecy), que o
    Python deixa fora do padrão. Acrescentamos só essa cifra; certificado e hostname continuam
    sendo verificados. Os dados trafegados são públicos.
    """
    ctx = ssl.create_default_context()
    ctx.set_ciphers("DEFAULT:AES256-GCM-SHA384")
    return ctx


def _params(uf: str, camada: str = "imoveis", **extra) -> dict:
    return {
        "service": "WFS",
        "version": "2.0.0",
        "request": "GetFeature",
        "typeNames": f"sicar:sicar_{camada}_{uf}",
        **extra,
    }


@_com_retry
def contar(client: httpx.Client, uf: str, camada: str = "imoveis") -> int:
    resp = client.get(config.WFS_URL, params=_params(uf, camada, resultType="hits"))
    resp.raise_for_status()
    try:
        return int(ET.fromstring(resp.content).attrib["numberMatched"])
    except (ET.ParseError, KeyError, ValueError) as erro:
        raise RespostaInvalida(f"hits sem numberMatched: {resp.text[:200]}") from erro


def _validar(corpo: bytes, esperado: int) -> None:
    try:
        feicoes = json.loads(corpo)["features"]
    except (ValueError, KeyError, TypeError) as erro:
        raise RespostaInvalida(f"página não é GeoJSON: {corpo[:200]!r}") from erro
    if len(feicoes) != esperado:
        raise RespostaInvalida(f"página com {len(feicoes)} feições, esperadas {esperado}")


@_com_retry
def baixar_pagina(client: httpx.Client, uf: str, start: int, page_size: int, esperado: int,
                  camada: str = "imoveis") -> bytes:
    resp = client.get(
        config.WFS_URL,
        params=_params(
            uf,
            camada,
            count=page_size,
            startIndex=start,
            sortBy="cod_imovel",
            outputFormat="application/json",
        ),
    )
    resp.raise_for_status()
    _validar(resp.content, esperado)
    return resp.content


def _pagina_salva_ok(arquivo: Path, esperado: int) -> bool:
    if not arquivo.exists():
        return False
    try:
        _validar(arquivo.read_bytes(), esperado)
    except RespostaInvalida:
        return False
    return True


def coletar(uf: str, out: Path, page_size: int, pausa: float, client: httpx.Client,
            camada: str = "imoveis") -> dict:
    out.mkdir(parents=True, exist_ok=True)
    total = contar(client, uf, camada)
    meta_path = out / "meta.json"
    meta = {"uf": uf, "camada": camada, "total": total, "page_size": page_size}

    if meta_path.exists():
        anterior = json.loads(meta_path.read_text(encoding="utf-8"))
        if (anterior["total"], anterior["page_size"]) != (total, page_size):
            raise SystemExit(
                f"A base mudou desde a coleta anterior (total {anterior['total']} -> {total}, "
                f"page_size {anterior['page_size']} -> {page_size}). Páginas antigas e novas não "
                f"combinam: apague ou renomeie {out} e colete de novo."
            )
    else:
        meta["iniciado_em"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
        meta_path.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    inicios = range(0, total, page_size)
    log.info("uf=%s total=%d páginas=%d", uf, total, len(inicios))
    baixadas = 0
    for numero, start in enumerate(inicios, 1):
        arquivo = out / f"page_{numero:04d}.geojson"
        esperado = min(page_size, total - start)
        if _pagina_salva_ok(arquivo, esperado):
            log.info("página %d já salva, pulando", numero)
            continue
        if baixadas:
            time.sleep(pausa)
        t0 = time.monotonic()
        corpo = baixar_pagina(client, uf, start, page_size, esperado, camada)
        tmp = arquivo.with_suffix(".tmp")
        tmp.write_bytes(corpo)
        tmp.replace(arquivo)
        baixadas += 1
        log.info(
            "página %d/%d feições=%d bytes=%d tempo=%.1fs",
            numero, len(inicios), esperado, len(corpo), time.monotonic() - t0,
        )
    return {"total": total, "paginas": len(inicios), "baixadas": baixadas}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--uf", required=True, type=str.lower, choices=config.UFS)
    ap.add_argument("--page-size", type=int, default=config.MAX_PAGE_SIZE)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--sleep", type=float, default=3.0)
    ap.add_argument("--camada", choices=["imoveis", "imoveis_historico"], default="imoveis",
                    help="imoveis (atual) ou imoveis_historico (versões antigas e retificadas)")
    args = ap.parse_args()
    if not 1 <= args.page_size <= config.MAX_PAGE_SIZE:
        ap.error(f"--page-size deve ficar entre 1 e {config.MAX_PAGE_SIZE}")

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    out = args.out or config.DATA_DIR / "raw" / ("wfs" if args.camada == "imoveis" else "wfs_historico") / args.uf
    with httpx.Client(
        timeout=120, verify=contexto_tls(), headers={"User-Agent": config.USER_AGENT}
    ) as client:
        resumo = coletar(args.uf, out, args.page_size, args.sleep, client, args.camada)
    log.info("fim: %s -> %s", resumo, out)


if __name__ == "__main__":
    main()
