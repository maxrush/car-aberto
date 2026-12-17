"""CSV de Temas Ambientais -> Parquet por UF, com uma linha por imóvel.

A fonte traz uma linha por alteração de condição, repetindo os demais campos. Fica a linha da
retificação mais recente e, no empate, da alteração mais recente. O CSV traz horário de Brasília
(conferido contra o WFS no DF); as datas saem em UTC.
"""
import argparse
import json
import shutil
from pathlib import Path

import duckdb

from . import config
from .indicators import DEFICIT_RL_SQL
from .normalize import CHAVE_CONDICAO_SQL, COD_REGEX, MAPA_CONDICAO

FUSO = "America/Sao_Paulo"

TEXTO = ["uf", "municipio", "registro_car", "situacao_cadastro", "condicao_cadastro",
         "solicitacao_adesao_pra", "tipo_imovel_rural"]
DATAS = ["data_inscricao", "data_alteracao_condicao_cadastro", "data_ultima_retificacao"]
NUMEROS = ["area_do_imovel", "area_liquida", "area_remanescente_vegetacao_nativa",
           "area_reserva_legal_proposta", "area_preservacao_permanente", "area_nao_classificada",
           "latitude", "longitude", "area_rural_consolidada", "area_servidao_administrativa",
           "modulos_fiscais", "area_uso_restrito", "area_reserva_legal_averbada",
           "area_reserva_legal_aprovada_nao_averbada", "area_pousio"]
TIPOS = {**dict.fromkeys(TEXTO, "VARCHAR"), **dict.fromkeys(DATAS, "TIMESTAMP"),
         **dict.fromkeys(NUMEROS, "DOUBLE"), "codigo_ibge": "INTEGER"}


def converter(csv: Path, destino: Path, staging: Path) -> dict:
    staging.mkdir(parents=True, exist_ok=True)
    banco = staging / "temas.duckdb"
    banco.unlink(missing_ok=True)
    con = duckdb.connect(str(banco))
    con.execute("SET TimeZone = 'UTC'")

    with csv.open(encoding="utf-8") as f:
        colunas = f.readline().strip().split(",")
    if sorted(colunas) != sorted(TIPOS):
        raise SystemExit(f"Esquema do CSV mudou: {sorted(set(colunas) ^ set(TIPOS))}")

    con.execute(
        "CREATE TABLE raw AS SELECT * FROM read_csv(?, header=true, delim=',', quote='\"', "
        "strict_mode=true, columns=$colunas)".replace("?", "$csv"),
        {"csv": str(csv), "colunas": {c: TIPOS[c] for c in colunas}},
    )
    linhas = con.execute("SELECT count(*) FROM raw").fetchone()[0]

    ruins = con.execute(
        "SELECT count(*) FROM raw WHERE registro_car IS NULL OR NOT regexp_full_match(registro_car, ?)",
        [COD_REGEX],
    ).fetchone()[0]
    if ruins:
        raise SystemExit(f"{ruins} linhas com código do CAR fora do formato UF-IBGE-32HEX.")

    con.execute(
        "CREATE TABLE mapa AS SELECT * FROM read_csv(?, header=true, all_varchar=true)", [str(MAPA_CONDICAO)]
    )
    utc = ", ".join(f"{d} AT TIME ZONE '{FUSO}' AS {d}" for d in DATAS)
    con.execute(r"""
        CREATE TABLE imoveis AS
        WITH atual AS (
            SELECT *, count(*) OVER (PARTITION BY registro_car) AS registros_na_fonte
            FROM raw
            QUALIFY row_number() OVER (
                PARTITION BY registro_car
                ORDER BY data_ultima_retificacao DESC NULLS LAST,
                         data_alteracao_condicao_cadastro DESC NULLS LAST) = 1
        )
        SELECT a.registro_car AS cod_car_norm, a.* REPLACE (__UTC__),
               coalesce(m.condicao_norm, 'outro') AS condicao_norm,
               CASE a.solicitacao_adesao_pra WHEN 'Sim' THEN true WHEN 'Nao' THEN false END AS adesao_pra,
               a.data_alteracao_condicao_cadastro AT TIME ZONE '__FUSO__' AS analisado_em,
               __DEFICIT__ AS possivel_deficit_rl
        FROM atual a
        LEFT JOIN mapa m
          ON m.condicao_original = __CHAVE__
    """.replace("__UTC__", utc).replace("__CHAVE__", CHAVE_CONDICAO_SQL.format(col="a.condicao_cadastro")).replace("__FUSO__", FUSO).replace("__DEFICIT__", DEFICIT_RL_SQL))

    sem_mapa = con.execute(
        "SELECT condicao_cadastro, count(*) FROM imoveis WHERE condicao_norm = 'outro' GROUP BY 1"
    ).fetchall()
    ufs = [u for (u,) in con.execute("SELECT DISTINCT uf FROM imoveis ORDER BY 1").fetchall()]
    if not set(u.lower() for u in ufs) <= set(config.UFS):
        raise SystemExit(f"UF desconhecida na fonte: {ufs}")

    novo = destino.with_name(destino.name + ".novo")
    shutil.rmtree(novo, ignore_errors=True)
    for uf in ufs:
        pasta = novo / f"uf={uf}"
        pasta.mkdir(parents=True)
        alvo = str(pasta / "part.parquet").replace("'", "''")
        con.execute(
            f"COPY (SELECT * FROM imoveis WHERE uf = '{uf}' ORDER BY codigo_ibge, cod_car_norm) "
            f"TO '{alvo}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 20000)"
        )
    shutil.rmtree(destino, ignore_errors=True)
    novo.rename(destino)

    imoveis = con.execute("SELECT count(*) FROM imoveis").fetchone()[0]
    con.close()
    banco.unlink()
    return {
        "linhas_csv": linhas,
        "imoveis": imoveis,
        "particoes": len(ufs),
        "bytes_parquet": sum(p.stat().st_size for p in destino.rglob("*.parquet")),
        "condicoes_sem_mapa": sem_mapa,
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--csv", type=Path, default=config.DATA_DIR / "raw" / "temas.csv")
    args = ap.parse_args()
    resumo = converter(args.csv, config.DATA_DIR / "out" / "atributos", config.DATA_DIR / "staging")
    print(json.dumps(resumo, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
