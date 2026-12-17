"""Índice de códigos do CAR (S2.3) e localização de um código sem varrer os dados.

O código `UF-IBGE(7)-HEX(32)` já traz a UF e o município. Como as partições de atributos estão
ordenadas por `codigo_ibge, cod_car_norm`, `localizar` usa só as estatísticas dos blocos do Parquet
e abre o único bloco que pode conter o código.

O índice (`data/staging/indice/codigos.parquet`, fora da publicação por decisão de 17/12) serve a quem informa só os 32 caracteres finais: uma linha por
imóvel (hex, uf, codigo_ibge), ordenada por hex, em blocos pequenos para poda por estatística.
"""
import argparse
from pathlib import Path

import duckdb
import pyarrow.parquet as pq

from . import config
from .normalize import cod_car_norm

BLOCO_INDICE = 50_000
DIVERGENTES = "indice/codigos_divergentes.parquet"


def gerar(atributos: Path, destino: Path) -> dict:
    con = duckdb.connect()
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix(".tmp")
    con.execute(
        f"COPY (SELECT right(cod_car_norm, 32) AS hex, uf, codigo_ibge::INTEGER AS codigo_ibge "
        f"FROM read_parquet('{atributos.as_posix()}/uf=*/part.parquet') ORDER BY hex) "
        f"TO '{tmp.as_posix()}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE {BLOCO_INDICE})"
    )
    tmp.replace(destino)
    n = pq.read_metadata(destino).num_rows
    return {"linhas": n, "bytes": destino.stat().st_size, "blocos": pq.read_metadata(destino).num_row_groups}


def gerar_divergentes(atributos: Path, destino: Path) -> dict:
    """Imóveis cujo código embute UF ou município diferente dos de `uf`/`codigo_ibge` (o município mudou
    depois da inscrição). Pequena (<1 MB), publicada: sem ela, localizar pelo código daria falso "não existe".
    """
    con = duckdb.connect()
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix(".tmp")
    con.execute(
        f"COPY (SELECT cod_car_norm, uf, codigo_ibge::INTEGER AS codigo_ibge "
        f"FROM read_parquet('{atributos.as_posix()}/uf=*/part.parquet') "
        f"WHERE substr(cod_car_norm, 4, 7)::INTEGER <> codigo_ibge OR left(cod_car_norm, 2) <> uf "
        f"ORDER BY cod_car_norm) TO '{tmp.as_posix()}' (FORMAT parquet, COMPRESSION zstd)"
    )
    tmp.replace(destino)
    n, outra_uf = con.execute(
        "SELECT count(*), count(*) FILTER (WHERE left(cod_car_norm, 2) <> uf) FROM read_parquet(?)", [str(destino)]
    ).fetchall()[0]
    return {"divergentes": n, "uf_diferente": outra_uf, "bytes": destino.stat().st_size}


def _blocos_candidatos(arquivo: Path, coluna: str, valor) -> list[int]:
    meta = pq.read_metadata(arquivo)
    idx = meta.schema.names.index(coluna)
    achados = []
    for i in range(meta.num_row_groups):
        est = meta.row_group(i).column(idx).statistics
        if est is not None and est.has_min_max and est.min <= valor <= est.max:
            achados.append(i)
    return achados


def localizar(codigo: str, atributos: Path, divergentes: Path | None = None) -> dict:
    """Acha o imóvel pelo código completo. Retorna a linha e quantos blocos foram abertos.

    Primeiro pelo que o código embute (UF e município). Se não achar e houver a tabela de divergentes,
    procura nela o local real. Sem achar em nenhuma das duas, o código não existe nesta versão.
    """
    cod = cod_car_norm(codigo)
    r = _localizar_em(cod, cod[:2], int(cod[3:10]), atributos)
    if r["encontrado"] or divergentes is None or not divergentes.exists():
        return r
    achado = duckdb.sql(f"SELECT uf, codigo_ibge FROM read_parquet('{divergentes.as_posix()}') WHERE cod_car_norm = '{cod}'").fetchall()
    return _localizar_em(cod, achado[0][0], achado[0][1], atributos) | {"via_divergentes": True} if achado else r


def _localizar_em(cod: str, uf: str, ibge: int, atributos: Path) -> dict:
    arquivo = atributos / f"uf={uf}" / "part.parquet"
    if not arquivo.exists():
        return {"encontrado": False, "uf": uf, "codigo_ibge": ibge, "blocos_abertos": 0}
    blocos = [b for b in _blocos_candidatos(arquivo, "codigo_ibge", ibge)
              if b in _blocos_candidatos(arquivo, "cod_car_norm", cod)]
    pf = pq.ParquetFile(arquivo)
    linha = None
    if blocos:
        tabela = pf.read_row_groups(blocos, columns=["cod_car_norm", "uf", "municipio", "codigo_ibge"])
        for r in tabela.to_pylist():
            if r["cod_car_norm"] == cod:
                linha = r
                break
    return {"encontrado": linha is not None, "uf": uf, "codigo_ibge": ibge, "municipio": (linha or {}).get("municipio"),
            "blocos_abertos": len(blocos), "blocos_total": pf.num_row_groups}


def localizar_por_hex(hexa: str, indice: Path) -> list[dict]:
    """Acha UF e município só com os 32 caracteres finais, abrindo só os blocos do índice que cabem."""
    hexa = hexa.strip().upper()
    blocos = _blocos_candidatos(indice, "hex", hexa)
    if not blocos:
        return []
    tabela = pq.ParquetFile(indice).read_row_groups(blocos)
    return [r for r in tabela.to_pylist() if r["hex"] == hexa]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--atributos", type=Path, default=config.DATA_DIR / "out" / "atributos")
    ap.add_argument("--indice", type=Path, default=config.DATA_DIR / "staging" / "indice" / "codigos.parquet")
    ap.add_argument("--divergentes", type=Path, default=config.DATA_DIR / "out" / DIVERGENTES)
    ap.add_argument("--buscar", help="código completo ou 32 hex para testar a busca")
    args = ap.parse_args()
    if args.buscar:
        if len(args.buscar) == 32:
            print(localizar_por_hex(args.buscar, args.indice))
        else:
            print(localizar(args.buscar, args.atributos, args.divergentes))
        return
    print("divergentes:", gerar_divergentes(args.atributos, args.divergentes))
    print("índice por hex (staging, não publicado):", gerar(args.atributos, args.indice))


if __name__ == "__main__":
    main()
