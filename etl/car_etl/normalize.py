"""Normalizações compartilhadas entre CSV e WFS."""
import re
from pathlib import Path

COD_REGEX = r"^[A-Z]{2}-[0-9]{7}-[0-9A-F]{32}$"  # usado também em SQL
_COD = re.compile(COD_REGEX)


def cod_car_norm(cod: str) -> str:
    """Chave de junção UF-IBGE-32HEX. Falha em vez de inventar um código."""
    match = _COD.match((cod or "").strip().upper())
    if not match:
        raise ValueError(f"código do CAR fora do formato UF-IBGE-32HEX: {cod!r}")
    return match.group(0)


MAPA_CONDICAO = Path(__file__).resolve().parents[1] / "mapping" / "condicao.csv"
# Chave de busca na tabela: maiúsculas, espaços colapsados (o CSV usa espaço duplo; o WFS usa vírgula).
CHAVE_CONDICAO_SQL = "trim(regexp_replace(upper({col}), '\\s+', ' ', 'g'))"
