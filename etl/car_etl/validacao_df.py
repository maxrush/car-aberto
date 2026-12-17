"""Gera `docs/validacao_df.png`: os polígonos do GeoParquet do DF desenhados em longitude/latitude,
coloridos por `condicao_norm`. Serve para conferir a olho que a geometria cai no formato do DF
(critério da S1.8 sem QGIS). Não substitui abrir o arquivo num SIG.
"""
import json
import math
from pathlib import Path

import duckdb
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
from matplotlib.patches import Patch

from . import config

CORES = {"aguardando_analise": "#4e79a7", "em_analise": "#f28e2b", "analisado_conforme": "#59a14f",
         "analisado_pendencias": "#e15759", "revisado_aguardando_aceite": "#b07aa1", "retificacao": "#9c755f",
         "cancelado": "#bab0ac", "outro": "#000000"}


def desenhar(geom: Path, destino: Path) -> dict:
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial")
    linhas = con.execute(
        "SELECT condicao_norm, ST_AsGeoJSON(geometry) FROM read_parquet(?) WHERE geometry IS NOT NULL", [str(geom)]
    ).fetchall()
    por_cor: dict[str, list] = {}
    xs, ys = [], []
    for cond, gj in linhas:
        g = json.loads(gj)
        aneis = [g["coordinates"][0]] if g["type"] == "Polygon" else [p[0] for p in g["coordinates"]]
        for anel in aneis:  # só o anel externo: basta para conferir a localização
            por_cor.setdefault(cond, []).append(anel)
            xs += [p[0] for p in anel]
            ys += [p[1] for p in anel]
    fig, ax = plt.subplots(figsize=(9, 9), dpi=110)
    for cond in sorted(por_cor, key=lambda c: c != "cancelado"):  # cancelados por baixo
        aneis = por_cor[cond]
        ax.add_collection(PolyCollection(aneis, facecolors=CORES.get(cond, "#000"), edgecolors="none", alpha=0.85))
    ax.set_xlim(min(xs), max(xs))
    ax.set_ylim(min(ys), max(ys))
    ax.set_aspect(1 / math.cos(math.radians(15.8)))
    ax.set_xlabel("longitude (EPSG:4674)")
    ax.set_ylabel("latitude")
    total = f"{len(linhas):,}".replace(",", ".")
    ax.set_title(f"DF: {total} imóveis do WFS do Sicar, por condição")
    ax.legend(handles=[Patch(color=CORES[c], label=f"{c} ({len(por_cor[c])})") for c in CORES if c in por_cor],
              loc="lower left", fontsize=8, title="condicao_norm (anéis externos)")
    ax.grid(alpha=0.25)
    destino.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(destino, bbox_inches="tight")
    plt.close(fig)
    return {"imoveis": len(linhas), "bbox": [min(xs), min(ys), max(xs), max(ys)], "bytes": destino.stat().st_size}


def main() -> None:
    print(desenhar(config.DATA_DIR / "out" / "geom" / "uf=df" / "imoveis.parquet", config.ROOT / "docs" / "validacao_df.png"))


if __name__ == "__main__":
    main()
