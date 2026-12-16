"""Baixa o CSV nacional de Temas Ambientais, retomando de onde parou."""
import argparse
import json
import logging
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx

from . import config

log = logging.getLogger("download_temas")


def cabecalhos(client: httpx.Client) -> dict:
    r = client.head(config.TEMAS_CSV_URL)
    r.raise_for_status()
    return {
        "url": config.TEMAS_CSV_URL,
        "bytes": int(r.headers["content-length"]),
        "etag": r.headers["etag"],
        "last_modified": r.headers["last-modified"],
    }


def baixar(client: httpx.Client, destino: Path, tentativas: int = 10, pausa: float = 5) -> dict:
    """Baixa para destino.part e só renomeia quando o tamanho confere."""
    destino.parent.mkdir(parents=True, exist_ok=True)
    meta_path = destino.with_suffix(".meta.json")
    parcial = destino.with_suffix(".part")
    atual = cabecalhos(client)
    anterior = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    mesma = anterior.get("etag") == atual["etag"]

    if mesma and destino.exists() and destino.stat().st_size == atual["bytes"]:
        log.info("já baixado e sem versão nova (%s)", atual["last_modified"])
        return anterior
    if not mesma:
        parcial.unlink(missing_ok=True)  # pedaço de outra versão não se emenda
        if destino.exists():
            raise SystemExit(
                f"Saiu versão nova ({atual['last_modified']}). Guarde ou renomeie {destino} "
                f"e {meta_path.name} antes: a comparação mensal precisa da versão anterior."
            )
    meta_path.write_text(json.dumps(atual, indent=2), encoding="utf-8")

    for tentativa in range(1, tentativas + 1):
        inicio = parcial.stat().st_size if parcial.exists() else 0
        if inicio >= atual["bytes"]:
            break
        # If-Match: se a base for trocada no meio, o servidor responde 412 em vez de misturar versões
        pedido = {"Range": f"bytes={inicio}-", "If-Match": atual["etag"]} if inicio else {}
        try:
            with client.stream("GET", config.TEMAS_CSV_URL, headers=pedido) as r:
                r.raise_for_status()
                if inicio and r.status_code != 206:
                    raise SystemExit(f"Servidor ignorou o Range (HTTP {r.status_code}); apague {parcial}.")
                if r.headers.get("etag") != atual["etag"]:
                    raise SystemExit("A versão mudou durante o download; rode de novo.")
                marco, t0 = inicio, time.monotonic()
                with parcial.open("ab") as f:
                    for bloco in r.iter_bytes(1 << 20):
                        f.write(bloco)
                        feito = f.tell()
                        if feito - marco >= 250_000_000:
                            marco = feito
                            log.info("%.0f%% (%.1f MB/s)", 100 * feito / atual["bytes"],
                                     (feito - inicio) / 1e6 / (time.monotonic() - t0))
        except httpx.TransportError as erro:
            log.warning("tentativa %d/%d caiu: %r", tentativa, tentativas, erro)
            time.sleep(pausa)

    tamanho = parcial.stat().st_size if parcial.exists() else 0
    if tamanho != atual["bytes"]:
        raise SystemExit(f"Download incompleto: {tamanho} de {atual['bytes']} bytes. Rode de novo.")
    parcial.replace(destino)
    atual["baixado_em"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    meta_path.write_text(json.dumps(atual, indent=2), encoding="utf-8")
    return atual


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", type=Path, default=config.DATA_DIR / "raw" / "temas.csv")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    with httpx.Client(timeout=120, headers={"User-Agent": config.USER_AGENT}) as client:
        meta = baixar(client, args.out)
    log.info("fim: %d bytes, %s", meta["bytes"], meta["last_modified"])


if __name__ == "__main__":
    main()
