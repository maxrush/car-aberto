"""Resumo por município (`municipios/resumo.parquet`): base do mapa em zoom baixo e do endpoint
`/municipio/{ibge}/resumo`. Uma linha por município, calculada dos atributos nacionais.

`analisados_ultimo_mes` conta imóveis com `analisado_em` nos 30 dias anteriores à data da versão do
CSV (Last-Modified), e não à data de hoje, para o resultado ser reproduzível.
`por_status` e `por_condicao_norm` são objetos JSON em texto (contagem por valor).
`latitude_mediana`/`longitude_mediana`: mediana das coordenadas do CSV (sistema de referência a
confirmar), só para posicionar o município no mapa.
"""
import argparse
import json
from email.utils import parsedate_to_datetime
from pathlib import Path

import duckdb

from . import config


def gerar(atributos: Path, destino: Path, referencia_utc: str) -> dict:
    con = duckdb.connect()
    con.execute("SET TimeZone = 'UTC'")
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix(".tmp")
    con.execute(
        f"""COPY (
          SELECT codigo_ibge::INTEGER AS codigo_ibge, any_value(uf) AS uf, mode(municipio) AS municipio,
                 count(*) AS total_imoveis,
                 to_json(histogram(situacao_cadastro)) AS por_status,
                 to_json(histogram(condicao_norm)) AS por_condicao_norm,
                 round(sum(area_do_imovel), 4) AS area_total,
                 count(*) FILTER (WHERE analisado_em > TIMESTAMPTZ '{referencia_utc}' - INTERVAL 30 DAY
                                  AND analisado_em <= TIMESTAMPTZ '{referencia_utc}') AS analisados_ultimo_mes,
                 count(*) FILTER (WHERE possivel_deficit_rl) AS possivel_deficit_rl,
                 count(*) FILTER (WHERE adesao_pra) AS adesao_pra,
                 median(latitude) AS latitude_mediana, median(longitude) AS longitude_mediana
          FROM read_parquet('{atributos.as_posix()}/uf=*/part.parquet')
          GROUP BY codigo_ibge ORDER BY codigo_ibge
        ) TO '{tmp.as_posix()}' (FORMAT parquet, COMPRESSION zstd)"""
    )
    tmp.replace(destino)
    municipios, imoveis = con.execute(
        "SELECT count(*), sum(total_imoveis) FROM read_parquet(?)", [str(destino)]
    ).fetchall()[0]
    return {"municipios": municipios, "imoveis": int(imoveis), "bytes": destino.stat().st_size}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--atributos", type=Path, default=config.DATA_DIR / "out" / "atributos")
    ap.add_argument("--destino", type=Path, default=config.DATA_DIR / "out" / "municipios" / "resumo.parquet")
    ap.add_argument("--meta", type=Path, default=config.DATA_DIR / "raw" / "temas.meta.json")
    args = ap.parse_args()
    ref = parsedate_to_datetime(json.loads(args.meta.read_text(encoding="utf-8"))["last_modified"]).isoformat()
    r = gerar(args.atributos, args.destino, ref)
    print(r, "referência", ref)


if __name__ == "__main__":
    main()
