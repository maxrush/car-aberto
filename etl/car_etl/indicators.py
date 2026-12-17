"""Indicadores derivados dos atributos (S2.2).

`analisado_em` e `adesao_pra` nascem em `temas_to_parquet`. Aqui fica `possivel_deficit_rl`, com a
fórmula num lugar só, usada pela conversão do CSV e por este comando, que a recalcula nas
partições já geradas sem reler o CSV.

AVISO: `possivel_deficit_rl` é um indicador preliminar baseado em dados declaratórios. Usa piso
conservador de 20% e não substitui análise ambiental nem diferencia biomas.
"""
import argparse
from pathlib import Path

import duckdb

from . import config

# Reserva legal declarada: soma das três colunas de RL do CSV (proposta, averbada, aprovada e não
# averbada). Somar é a escolha conservadora: nunca aponta déficit onde a soma o cobre. Nulo se as
# três forem nulas. Não existe coluna de "RL a recompor" na fonte.
RL_DECLARADA_SQL = (
    "CASE WHEN area_reserva_legal_proposta IS NULL AND area_reserva_legal_averbada IS NULL "
    "AND area_reserva_legal_aprovada_nao_averbada IS NULL THEN NULL ELSE "
    "coalesce(area_reserva_legal_proposta, 0) + coalesce(area_reserva_legal_averbada, 0) "
    "+ coalesce(area_reserva_legal_aprovada_nao_averbada, 0) END"
)

# Verdadeiro se o imóvel tem mais de 4 módulos fiscais E a RL declarada é menor que 20% da área.
# Nulo quando falta dado (módulos, área, área > 0 ou RL declarada).
LIMITE_MODULOS_FISCAIS = 4
PISO_RL = 0.20
DEFICIT_RL_SQL = (
    f"CASE WHEN modulos_fiscais IS NULL OR area_do_imovel IS NULL OR area_do_imovel <= 0 "
    f"OR ({RL_DECLARADA_SQL}) IS NULL THEN NULL "
    f"ELSE (modulos_fiscais > {LIMITE_MODULOS_FISCAIS} "
    f"AND ({RL_DECLARADA_SQL}) < {PISO_RL} * area_do_imovel) END"
)


def recalcular(particao: Path) -> dict:
    """Reescreve uma partição com `possivel_deficit_rl` (idempotente), mantendo ordem e blocos."""
    con = duckdb.connect()
    alvo = str(particao).replace("'", "''")
    colunas = [r[0] for r in con.execute(f"DESCRIBE SELECT * FROM '{alvo}'").fetchall()]
    excluir = " EXCLUDE (possivel_deficit_rl)" if "possivel_deficit_rl" in colunas else ""
    tmp = particao.with_suffix(".tmp")
    con.execute(
        f"COPY (SELECT *{excluir}, {DEFICIT_RL_SQL} AS possivel_deficit_rl FROM '{alvo}') "
        f"TO '{str(tmp).replace(chr(39), chr(39) * 2)}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 20000)"
    )
    tmp.replace(particao)
    verdadeiro, falso, nulo = con.execute(
        f"SELECT count(*) FILTER (WHERE possivel_deficit_rl), count(*) FILTER (WHERE NOT possivel_deficit_rl), "
        f"count(*) FILTER (WHERE possivel_deficit_rl IS NULL) FROM '{alvo}'"
    ).fetchone()
    return {"verdadeiro": verdadeiro, "falso": falso, "nulo": nulo}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--atributos", type=Path, default=config.DATA_DIR / "out" / "atributos")
    args = ap.parse_args()
    total = {"verdadeiro": 0, "falso": 0, "nulo": 0}
    for part in sorted(args.atributos.glob("uf=*/part.parquet")):
        r = recalcular(part)
        total = {k: total[k] + r[k] for k in total}
        print(part.parent.name, r)
    print("total", total)


if __name__ == "__main__":
    main()
