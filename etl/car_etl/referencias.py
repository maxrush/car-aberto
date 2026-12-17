"""Referências para o medidor de economia (S4.3): o que custaria obter os mesmos dados sem a API.

Soma o tamanho das páginas GeoJSON que o WFS devolveu na coleta (o que um cliente baixaria para ter a
geometria da UF inteira) e grava `web/data/referencias.json`. O CSV nacional vem do manifest em tempo de
execução, não daqui. O tamanho do mapa é uma medição manual no navegador, registrada como tal.
"""
import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from . import config

# Medido à mão no navegador (docs/medicoes.md, S3.8): DF, zoom 12, só PMTiles e resumo por município.
# O painel do mapa mostrava "147 KB em 9 pedidos"; o valor em bytes é o arredondamento desse número.
MAPA_MEDIDO = {
    "uf": "DF", "zoom": 12, "bytes_aproximado": 147_000, "pedidos": 9,
    "como": "contagem dos Range dos PMTiles no navegador, em 17/12/2026; sem o mapa de fundo",
    "nao_ao_vivo": True,
}


def somar_wfs(raw_wfs: Path) -> dict:
    saida = {}
    for pasta in sorted(p for p in raw_wfs.iterdir() if p.is_dir()):
        paginas = sorted(pasta.glob("page_*.geojson"))
        if not paginas:
            continue
        meta = json.loads((pasta / "meta.json").read_text(encoding="utf-8")) if (pasta / "meta.json").exists() else {}
        saida[pasta.name.upper()] = {
            "bytes": sum(p.stat().st_size for p in paginas),
            "paginas": len(paginas),
            "imoveis": meta.get("total"),
        }
    return saida


def gerar(raw_wfs: Path, destino: Path) -> dict:
    ref = {
        "gerado_em": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "wfs_geojson": somar_wfs(raw_wfs),
        "mapa_medido": MAPA_MEDIDO,
    }
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(ref, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    return ref


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--raw-wfs", type=Path, default=config.DATA_DIR / "raw" / "wfs")
    ap.add_argument("--out", type=Path, default=config.ROOT / "web" / "data" / "referencias.json")
    args = ap.parse_args()
    ref = gerar(args.raw_wfs, args.out)
    for uf, v in ref["wfs_geojson"].items():
        print(f"{uf}: {v['bytes']:,} bytes em {v['paginas']} páginas")
    print(f"gravado {args.out}")


if __name__ == "__main__":
    main()
