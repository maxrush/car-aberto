"""Converte as páginas GeoJSON do WFS de uma UF em um GeoParquet (EPSG:4674).

A fonte pode trazer o mesmo código mais de uma vez (versão antiga e retificada). Fica a linha de
`dat_criacao` mais recente, como no CSV, e a quantidade removida é informada.
"""
import argparse
import json
from pathlib import Path

import duckdb

from . import config
from .normalize import CHAVE_CONDICAO_SQL, MAPA_CONDICAO, cod_car_norm


def converter(raw: Path, destino: Path) -> dict:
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
        sql = f"CREATE TABLE bruto AS {select}" if i == 0 else f"INSERT INTO bruto BY NAME {select}"
        con.execute(sql, [str(pagina)])

    linhas = con.execute("SELECT count(*) FROM bruto").fetchone()[0]
    if linhas != meta["total"]:
        raise SystemExit(f"Contagem não fecha: {linhas} linhas lidas, {meta['total']} no WFS.")
    con.execute(
        "CREATE TABLE imoveis AS SELECT * FROM bruto QUALIFY row_number() OVER "
        "(PARTITION BY cod_car_norm ORDER BY dat_criacao DESC NULLS LAST, cod_imovel) = 1"
    )
    imoveis = con.execute("SELECT count(*) FROM imoveis").fetchone()[0]
    con.execute("CREATE TABLE mapa AS SELECT * FROM read_csv(?, header=true, all_varchar=true)", [str(MAPA_CONDICAO)])
    con.execute(
        "CREATE TABLE final AS SELECT i.*, coalesce(m.condicao_norm, 'outro') AS condicao_norm "
        "FROM imoveis i LEFT JOIN mapa m ON m.condicao_original = "
        + CHAVE_CONDICAO_SQL.format(col="i.condicao")
    )
    sem_mapa = con.execute(
        "SELECT condicao, count(*) FROM final WHERE condicao_norm = 'outro' GROUP BY 1"
    ).fetchall()

    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix(".tmp")
    con.execute(
        "COPY (SELECT * FROM final ORDER BY cod_car_norm) TO ? (FORMAT parquet, COMPRESSION zstd)",
        [str(tmp)],
    )
    tmp.replace(destino)
    return {"linhas_wfs": linhas, "imoveis": imoveis, "duplicadas_removidas": linhas - imoveis, "condicoes_sem_mapa": sem_mapa,
            "bytes": destino.stat().st_size}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--uf", required=True, type=str.lower, choices=config.UFS)
    args = ap.parse_args()
    destino = config.DATA_DIR / "out" / "geom" / f"uf={args.uf}" / "imoveis.parquet"
    print(converter(config.DATA_DIR / "raw" / "wfs" / args.uf, destino), "->", destino)


if __name__ == "__main__":
    main()
