"""Converte as páginas GeoJSON do WFS de uma UF em um GeoParquet (EPSG:4674)."""
import argparse
import json
from pathlib import Path

import duckdb

from . import config
from .normalize import cod_car_norm


def converter(raw: Path, destino: Path) -> int:
    meta = json.loads((raw / "meta.json").read_text(encoding="utf-8"))
    paginas = sorted(raw.glob("page_*.geojson"))
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial; SET TimeZone = 'UTC'")
    con.create_function("cod_car_norm", cod_car_norm, ["VARCHAR"], "VARCHAR")

    for i, pagina in enumerate(paginas):
        # OGC_FID e id são numeração do GeoServer, não dados do imóvel
        select = (
            "SELECT cod_car_norm(cod_imovel) AS cod_car_norm, "
            "* EXCLUDE (OGC_FID, id, geom), geom AS geometry FROM ST_Read(?)"
        )
        sql = f"CREATE TABLE imoveis AS {select}" if i == 0 else f"INSERT INTO imoveis BY NAME {select}"
        con.execute(sql, [str(pagina)])

    linhas, unicos = con.execute("SELECT count(*), count(DISTINCT cod_car_norm) FROM imoveis").fetchone()
    if linhas != meta["total"] or unicos != linhas:
        raise SystemExit(
            f"Contagem não fecha: {linhas} linhas, {unicos} códigos únicos, {meta['total']} no WFS."
        )

    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix(".tmp")
    con.execute(
        "COPY (SELECT * FROM imoveis ORDER BY cod_car_norm) TO ? (FORMAT parquet, COMPRESSION zstd)",
        [str(tmp)],
    )
    tmp.replace(destino)
    return linhas


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--uf", required=True, type=str.lower, choices=config.UFS)
    args = ap.parse_args()
    destino = config.DATA_DIR / "out" / "geom" / f"uf={args.uf}" / "imoveis.parquet"
    linhas = converter(config.DATA_DIR / "raw" / "wfs" / args.uf, destino)
    print(f"{linhas} imóveis -> {destino} ({destino.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
