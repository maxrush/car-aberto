"""Mede o que custa consultar um município no Parquet em vez de baixar o CSV nacional.

Tamanho de leitura = bytes comprimidos dos row groups cujo intervalo de `codigo_ibge` contém o
município, mais o rodapé: é o que uma leitura por HTTP Range transferiria. Estimativa a partir dos
metadados; medir de verdade depois de publicar.
"""
import argparse
import time

import duckdb
import pyarrow.parquet as pq

from . import config

MUNICIPIOS = {"Brasília": ("DF", 5300108), "Campinas": ("SP", 3509502), "Sorriso": ("MT", 5107925)}


def medir(uf: str, ibge: int) -> dict:
    arquivo = config.DATA_DIR / "out" / "atributos" / f"uf={uf}" / "part.parquet"
    meta = pq.ParquetFile(arquivo).metadata
    coluna = [meta.row_group(0).column(i).path_in_schema for i in range(meta.num_columns)].index("codigo_ibge")
    lidos = 0
    for g in range(meta.num_row_groups):
        est = meta.row_group(g).column(coluna).statistics
        if est.min <= ibge <= est.max:
            lidos += sum(
                meta.row_group(g).column(c).total_compressed_size for c in range(meta.num_columns)
            )
    con = duckdb.connect()
    t0 = time.perf_counter()
    n, area = con.execute(
        "SELECT count(*), sum(area_do_imovel) FROM read_parquet(?) WHERE codigo_ibge = ?",
        [str(arquivo), ibge],
    ).fetchall()[0]
    tempo = time.perf_counter() - t0
    csv = config.DATA_DIR / "staging" / f"recorte_{ibge}.csv"
    con.execute(
        "COPY (SELECT * FROM read_parquet(?) WHERE codigo_ibge = ?) TO ? (FORMAT csv, HEADER)",
        [str(arquivo), ibge, str(csv)],
    )
    tam_csv = csv.stat().st_size
    csv.unlink()
    return {"uf": uf, "ibge": ibge, "imoveis": n, "area_ha": area, "tempo_consulta_s": tempo,
            "parquet_uf_bytes": arquivo.stat().st_size, "leitura_range_bytes": lidos,
            "recorte_csv_bytes": tam_csv}


def main() -> None:
    argparse.ArgumentParser(description=__doc__).parse_args()
    csv_nacional = config.DATA_DIR / "raw" / "temas.csv"
    base = csv_nacional.stat().st_size
    print(f"| Município | Imóveis | Consulta local | Leitura Range (estim.) | Recorte em CSV | Fração do CSV nacional ({base:,} B) |".replace(",", "."))
    print("|---|---:|---:|---:|---:|---:|")
    for nome, (uf, ibge) in MUNICIPIOS.items():
        r = medir(uf, ibge)
        print(f"| {nome} ({uf}) | {r['imoveis']} | {r['tempo_consulta_s']:.2f} s | "
              f"{r['leitura_range_bytes'] / 1024:.0f} KB (de {r['parquet_uf_bytes'] / 1e6:.0f} MB da UF) | "
              f"{r['recorte_csv_bytes'] / 1024:.0f} KB | 1/{base / r['recorte_csv_bytes']:.0f} |")


if __name__ == "__main__":
    main()
