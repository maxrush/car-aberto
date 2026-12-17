"""Saiu CSV novo? Compara o ETag do CSV da fonte (HEAD) com o do manifest publicado.

Não baixa o CSV e não usa credenciais. Imprime o resultado e, se rodar no GitHub Actions, grava
`nova_versao=true|false` em $GITHUB_OUTPUT e um resumo em $GITHUB_STEP_SUMMARY.
"""
import argparse
import json
import os
from pathlib import Path

import httpx

from . import config

MANIFEST_PUBLICO = os.getenv(
    "CAR_MANIFEST_URL", "https://huggingface.co/datasets/maxrush/car-aberto/resolve/main/manifest.json")


def comparar(remoto: dict, publicado: dict) -> dict:
    """remoto: cabeçalhos do HEAD; publicado: manifest.json. `nova_versao` só é true se o ETag difere."""
    ets = publicado["fontes"]["temas_ambientais_csv"]
    return {
        "nova_versao": remoto["etag"] != ets["etag"],
        "etag_fonte": remoto["etag"], "last_modified_fonte": remoto["last_modified"],
        "etag_publicado": ets["etag"], "last_modified_publicado": ets["last_modified"],
        "versao_publicada": publicado["versao"],
    }


def verificar(cliente: httpx.Client, manifest: str) -> dict:
    h = cliente.head(config.TEMAS_CSV_URL)
    h.raise_for_status()
    remoto = {"etag": h.headers["etag"], "last_modified": h.headers["last-modified"]}
    if manifest.startswith(("http://", "https://")):
        r = cliente.get(manifest, follow_redirects=True)
        r.raise_for_status()
        publicado = r.json()
    else:
        publicado = json.loads(Path(manifest).read_text(encoding="utf-8"))
    return comparar(remoto, publicado)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--manifest", default=MANIFEST_PUBLICO, help="URL ou caminho do manifest.json publicado")
    args = ap.parse_args()
    with httpx.Client(timeout=60, headers={"User-Agent": config.USER_AGENT}) as cliente:
        res = verificar(cliente, args.manifest)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    if saida := os.getenv("GITHUB_OUTPUT"):
        with open(saida, "a", encoding="utf-8") as f:
            f.write(f"nova_versao={'true' if res['nova_versao'] else 'false'}\n")
    if resumo := os.getenv("GITHUB_STEP_SUMMARY"):
        with open(resumo, "a", encoding="utf-8") as f:
            f.write("### Versão do CSV\n\n" + (
                f"**Saiu versão nova** ({res['last_modified_fonte']}); a publicada é {res['versao_publicada']} "
                f"({res['last_modified_publicado']}).\n" if res["nova_versao"] else
                f"Sem versão nova: o ETag da fonte é o da versão publicada ({res['versao_publicada']}).\n"))


if __name__ == "__main__":
    main()
