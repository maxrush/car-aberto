"""Normalizações compartilhadas entre CSV e WFS. A tabela de condições entra na S1.6."""
import re

_COD = re.compile(r"^([A-Z]{2})-(\d{7})-([0-9A-F]{32})$")


def cod_car_norm(cod: str) -> str:
    """Chave de junção UF-IBGE-32HEX. Falha em vez de inventar um código."""
    match = _COD.match((cod or "").strip().upper())
    if not match:
        raise ValueError(f"código do CAR fora do formato UF-IBGE-32HEX: {cod!r}")
    return "-".join(match.groups())
