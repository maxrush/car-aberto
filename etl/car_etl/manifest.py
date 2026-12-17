"""Manifest da versão dos dados (S2.5): fontes, ETag, data da carga, arquivos, tamanhos, SHA-256 e contagens.

`gerar` descreve `data/out`; `validar` confere o manifest contra os arquivos (existência, tamanho,
SHA-256, contagem de linhas) e falha com a lista das divergências.
"""
import argparse
import hashlib
import json
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

import pyarrow.parquet as pq

from . import config

ESQUEMA = 1


def sha256(arquivo: Path) -> str:
    h = hashlib.sha256()
    with arquivo.open("rb") as f:
        for bloco in iter(lambda: f.read(1 << 20), b""):
            h.update(bloco)
    return h.hexdigest()


def _versao(last_modified: str) -> str:
    return parsedate_to_datetime(last_modified).astimezone(timezone.utc).strftime("%Y-%m")


def _fontes(raw: Path) -> dict:
    meta = json.loads((raw / "temas.meta.json").read_text(encoding="utf-8"))
    wfs = {}
    for m in sorted(raw.glob("wfs/*/meta.json")):
        wfs[m.parent.name] = json.loads(m.read_text(encoding="utf-8")).get("total")
    return {
        "temas_ambientais_csv": {k: meta[k] for k in ("url", "bytes", "etag", "last_modified", "baixado_em")},
        "wfs_sicar": {"url": config.WFS_URL, "camada": "sicar:sicar_imoveis_<uf>", "total_por_uf": wfs},
    }


def _arquivos(out: Path) -> list[dict]:
    itens = []
    for arq in sorted(p for p in out.rglob("*") if p.is_file() and p.name != "manifest.json" and p.suffix != ".tmp"):
        item = {"caminho": arq.relative_to(out).as_posix(), "bytes": arq.stat().st_size, "sha256": sha256(arq)}
        if arq.suffix == ".parquet":
            item["linhas"] = pq.read_metadata(arq).num_rows
        itens.append(item)
    return itens


def gerar(raw: Path, out: Path, versao: str | None = None) -> dict:
    fontes = _fontes(raw)
    arquivos = _arquivos(out)
    soma = lambda prefixo: sum(a["linhas"] for a in arquivos if a["caminho"].startswith(prefixo))
    manifest = {
        "esquema": ESQUEMA,
        "versao": versao or _versao(fontes["temas_ambientais_csv"]["last_modified"]),
        "gerado_em": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "fontes": fontes,
        "contagens": {
            "imoveis_atributos": soma("atributos/"),
            "imoveis_com_geometria": soma("geom/"),
            "ufs_com_geometria": sorted(a["caminho"].split("/")[1][3:] for a in arquivos
                                        if a["caminho"].startswith("geom/")),
        },
        "arquivos": arquivos,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                                       encoding="utf-8", newline="\n")
    return manifest


def validar(out: Path) -> list[str]:
    """Devolve a lista de divergências entre o manifest e os arquivos. Vazia = íntegro."""
    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    erros = []
    if manifest.get("esquema") != ESQUEMA:
        erros.append(f"esquema {manifest.get('esquema')} != {ESQUEMA}")
    for campo in ("versao", "gerado_em", "fontes", "contagens", "arquivos"):
        if campo not in manifest:
            erros.append(f"campo ausente: {campo}")
    if erros:
        return erros
    ets = manifest["fontes"]["temas_ambientais_csv"]
    for campo in ("etag", "last_modified", "baixado_em"):
        if not ets.get(campo):
            erros.append(f"fonte do CSV sem {campo}")
    declarados = set()
    for a in manifest["arquivos"]:
        declarados.add(a["caminho"])
        arq = out / a["caminho"]
        if not arq.is_file():
            erros.append(f"ausente: {a['caminho']}")
            continue
        if arq.stat().st_size != a["bytes"]:
            erros.append(f"tamanho diferente: {a['caminho']}")
        elif sha256(arq) != a["sha256"]:
            erros.append(f"sha256 diferente: {a['caminho']}")
        if "linhas" in a and pq.read_metadata(arq).num_rows != a["linhas"]:
            erros.append(f"linhas diferentes: {a['caminho']}")
    extras = {p.relative_to(out).as_posix() for p in out.rglob("*") if p.is_file() and p.name != "manifest.json"
              and p.suffix != ".tmp"} - declarados
    erros += [f"fora do manifest: {e}" for e in sorted(extras)]
    c = manifest["contagens"]
    if c["imoveis_atributos"] != sum(a["linhas"] for a in manifest["arquivos"] if a["caminho"].startswith("atributos/")):
        erros.append("contagem de atributos não confere com os arquivos")
    return erros


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--raw", type=Path, default=config.DATA_DIR / "raw")
    ap.add_argument("--out", type=Path, default=config.DATA_DIR / "out")
    ap.add_argument("--versao", help="AAAA-MM; padrão: mês do Last-Modified do CSV")
    ap.add_argument("--validar", action="store_true", help="só confere o manifest existente")
    args = ap.parse_args()
    if not args.validar:
        m = gerar(args.raw, args.out, args.versao)
        print(f"manifest {m['versao']}: {len(m['arquivos'])} arquivos, {m['contagens']}")
    erros = validar(args.out)
    if erros:
        raise SystemExit("Manifest inválido:\n" + "\n".join(erros))
    print("manifest válido")


if __name__ == "__main__":
    main()
