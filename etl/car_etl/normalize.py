"""Normalizações compartilhadas entre CSV e WFS. A tabela de condições entra na S1.6."""
import re

COD_REGEX = r"^[A-Z]{2}-[0-9]{7}-[0-9A-F]{32}$"  # usado também em SQL
_COD = re.compile(COD_REGEX)


def cod_car_norm(cod: str) -> str:
    """Chave de junção UF-IBGE-32HEX. Falha em vez de inventar um código."""
    match = _COD.match((cod or "").strip().upper())
    if not match:
        raise ValueError(f"código do CAR fora do formato UF-IBGE-32HEX: {cod!r}")
    return match.group(0)
