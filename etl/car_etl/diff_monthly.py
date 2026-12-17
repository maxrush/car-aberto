"""Changelog mensal (S4.1): o que mudou entre duas cargas do CAR.

Dois métodos, e o arquivo diz qual foi usado (`metodo` em cada linha e no `.meta.json`):

- `real`: compara os Parquet de atributos de duas cargas do CSV. Cobre os cinco tipos:
  novo, status, condicao, area e retificacao (mais `removido`, para não perder código que sumiu).
- `simulado`: usado quando ainda não saiu CSV novo. Reconstrói uma janela de datas a partir das
  versões do WFS (`sicar_imoveis_historico_<uf>` + camada atual). Cobre só novo, area e retificacao:
  o histórico do WFS não traz `condicao` e marca quase todas as versões antigas com status RE
  (versão substituída), então status e condição não são inferidos. É uma simulação, não uma carga real.

Colunas: cod_car_norm, uf, codigo_ibge, tipo_mudanca, campo, valor_antes, valor_depois,
data_evento, mes, metodo. `data_evento` vale quando a fonte informa a data da mudança.
"""
import argparse
import json
import logging
from datetime import datetime, timezone
from pathlib import Path

import duckdb

from . import config

log = logging.getLogger("diff_monthly")

TOLERANCIA_AREA_HA = 1e-4
TIPOS = ("novo", "status", "condicao", "area", "retificacao", "removido")
COLUNAS = ("cod_car_norm, uf, codigo_ibge, tipo_mudanca, campo, valor_antes, valor_depois, "
           "data_evento, mes, metodo")


def _glob(pasta: Path) -> str:
    return (pasta / "uf=*" / "*.parquet").as_posix().replace("'", "''")


def _gravar(con: duckdb.DuckDBPyConnection, consulta: str, destino: Path) -> dict:
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_suffix(".tmp")
    alvo = tmp.as_posix().replace("'", "''")
    # Ordem por UF e município: a API lê só os blocos da UF/município pedidos (estatísticas disjuntas).
    con.execute(f"COPY ({consulta} ORDER BY uf, codigo_ibge, tipo_mudanca, cod_car_norm, campo) "
                f"TO '{alvo}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 20000)")
    tmp.replace(destino)
    por_tipo = dict(con.execute(
        f"SELECT tipo_mudanca, count(*) FROM read_parquet('{destino.as_posix()}') GROUP BY 1 ORDER BY 1"
    ).fetchall())
    return {t: por_tipo.get(t, 0) for t in TIPOS}


def comparar_cargas(antes: Path, depois: Path, mes: str, destino: Path) -> dict:
    """Método real: duas pastas de atributos (`uf=XX/*.parquet`) de cargas diferentes."""
    con = duckdb.connect()
    con.execute("SET TimeZone = 'UTC'")
    cols = ("cod_car_norm, uf, codigo_ibge, situacao_cadastro, condicao_cadastro, area_do_imovel, "
            "data_inscricao, data_ultima_retificacao, analisado_em")
    con.execute(f"CREATE VIEW a AS SELECT {cols} FROM read_parquet('{_glob(antes)}', hive_partitioning=false)")
    con.execute(f"CREATE VIEW d AS SELECT {cols} FROM read_parquet('{_glob(depois)}', hive_partitioning=false)")
    para = lambda t, c, ant, dep, ev, extra="": (
        f"SELECT d.cod_car_norm, d.uf, d.codigo_ibge, '{t}' AS tipo_mudanca, '{c}' AS campo, "
        f"CAST({ant} AS VARCHAR) AS valor_antes, CAST({dep} AS VARCHAR) AS valor_depois, "
        f"CAST({ev} AS TIMESTAMPTZ) AS data_evento, '{mes}' AS mes, 'real' AS metodo "
        f"FROM d JOIN a USING (cod_car_norm) WHERE {extra}")
    partes = [
        "SELECT d.cod_car_norm, d.uf, d.codigo_ibge, 'novo', 'cadastro', NULL, d.situacao_cadastro, "
        f"d.data_inscricao, '{mes}', 'real' FROM d ANTI JOIN a USING (cod_car_norm)",
        "SELECT a.cod_car_norm, a.uf, a.codigo_ibge, 'removido', 'cadastro', a.situacao_cadastro, NULL, "
        f"NULL::TIMESTAMPTZ, '{mes}', 'real' FROM a ANTI JOIN d USING (cod_car_norm)",
        para("status", "situacao_cadastro", "a.situacao_cadastro", "d.situacao_cadastro", "NULL",
             "a.situacao_cadastro IS DISTINCT FROM d.situacao_cadastro"),
        para("condicao", "condicao_cadastro", "a.condicao_cadastro", "d.condicao_cadastro", "d.analisado_em",
             "a.condicao_cadastro IS DISTINCT FROM d.condicao_cadastro"),
        para("area", "area_do_imovel", "a.area_do_imovel", "d.area_do_imovel", "NULL",
             f"abs(coalesce(a.area_do_imovel, -1) - coalesce(d.area_do_imovel, -1)) > {TOLERANCIA_AREA_HA}"),
        para("retificacao", "data_ultima_retificacao", "a.data_ultima_retificacao", "d.data_ultima_retificacao",
             "d.data_ultima_retificacao", "a.data_ultima_retificacao IS DISTINCT FROM d.data_ultima_retificacao"),
    ]
    # As consultas de novo/removido têm 10 colunas na mesma ordem; o nome vem da primeira parte.
    consulta = "SELECT * FROM (" + " UNION ALL ".join(partes) + f") t({COLUNAS})"
    contagens = _gravar(con, consulta, destino)
    con.close()
    return {"metodo": "real", "tipos_cobertos": list(TIPOS), "contagens": contagens}


def _versoes_historico(paginas: Path) -> list[tuple]:
    linhas = []
    for pagina in sorted(paginas.glob("page_*.geojson")):
        for f in json.loads(pagina.read_text(encoding="utf-8"))["features"]:
            p = f["properties"]
            linhas.append((p["cod_imovel"], p["dat_criacao"], p["area"]))
    return linhas


def simular_por_wfs(uf: str, historico: Path, atual: Path, atributos: Path, desde: str, ate: str,
                    mes: str, destino: Path) -> dict:
    """Método simulado: versões do WFS (histórico + atual) e inscrições do CSV dentro de (desde, ate].

    `atual` é o GeoParquet da UF (cod_car_norm, dat_criacao, area); `atributos`, o Parquet de
    atributos da UF (data_inscricao, codigo_ibge). Datas em UTC.
    """
    versoes = _versoes_historico(historico)
    if not versoes:
        raise SystemExit(f"Histórico vazio em {historico}")
    con = duckdb.connect()
    con.execute("SET TimeZone = 'UTC'")
    con.execute("CREATE TABLE h(cod VARCHAR, dat TIMESTAMPTZ, area DOUBLE)")
    con.executemany("INSERT INTO h VALUES (?, ?, ?)", versoes)
    con.execute(f"CREATE VIEW cur AS SELECT cod_car_norm AS cod, dat_criacao AS dat, area "
                f"FROM read_parquet('{atual.as_posix()}')")
    con.execute(f"CREATE VIEW csv AS SELECT cod_car_norm, uf, codigo_ibge, situacao_cadastro, data_inscricao "
                f"FROM read_parquet('{atributos.as_posix()}')")
    con.execute("""CREATE TABLE cadeia AS
        SELECT cod, dat, area, 0 AS origem FROM h
        UNION ALL SELECT cod, dat, area, 1 FROM cur""")
    con.execute("""CREATE TABLE transicao AS
        SELECT cod, dat AS depois_dat, area AS depois_area,
               lag(dat) OVER w AS antes_dat, lag(area) OVER w AS antes_area
        FROM cadeia WINDOW w AS (PARTITION BY cod ORDER BY dat, origem)""")
    # (desde, ate]: o limite inferior não entra.
    na_janela = f"depois_dat > '{desde}'::TIMESTAMPTZ AND depois_dat <= '{ate}'::TIMESTAMPTZ"
    base = ("SELECT c.cod_car_norm, c.uf, c.codigo_ibge, '{t}' AS tipo_mudanca, '{c}' AS campo, "
            "CAST({a} AS VARCHAR) AS valor_antes, CAST({d} AS VARCHAR) AS valor_depois, "
            "CAST(t.depois_dat AS TIMESTAMPTZ) AS data_evento, '" + mes + "' AS mes, 'simulado' AS metodo "
            "FROM transicao t JOIN csv c ON c.cod_car_norm = t.cod "
            "WHERE t.antes_dat IS NOT NULL AND " + na_janela + "{extra}")
    partes = [
        "SELECT cod_car_norm, uf, codigo_ibge, 'novo', 'cadastro', NULL, situacao_cadastro, data_inscricao, "
        f"'{mes}', 'simulado' FROM csv WHERE data_inscricao > '{desde}'::TIMESTAMPTZ "
        f"AND data_inscricao <= '{ate}'::TIMESTAMPTZ",
        base.format(t="retificacao", c="versao_dat_criacao", a="t.antes_dat", d="t.depois_dat", extra=""),
        base.format(t="area", c="area_do_imovel", a="t.antes_area", d="t.depois_area",
                    extra=f" AND abs(coalesce(t.antes_area, -1) - coalesce(t.depois_area, -1)) > {TOLERANCIA_AREA_HA}"),
    ]
    consulta = "SELECT * FROM (" + " UNION ALL ".join(partes) + f") t({COLUNAS})"
    contagens = _gravar(con, consulta, destino)

    # Conferências que entram no .meta.json, para o painel não afirmar além do que se mediu.
    fora_de_ordem = con.execute(
        "SELECT count(*) FROM (SELECT cod FROM cadeia GROUP BY cod HAVING "
        "max(dat) FILTER (WHERE origem = 0) > max(dat) FILTER (WHERE origem = 1))").fetchone()[0]
    sem_atributos = con.execute(
        "SELECT count(DISTINCT cod) FROM cadeia WHERE cod NOT IN (SELECT cod_car_norm FROM csv)").fetchone()[0]
    codigos_historico = con.execute("SELECT count(DISTINCT cod) FROM h").fetchone()[0]
    descartadas = con.execute(
        f"SELECT count(*) FROM transicao WHERE antes_dat IS NOT NULL AND {na_janela} "
        "AND cod NOT IN (SELECT cod_car_norm FROM csv)").fetchone()[0]
    con.close()
    return {
        "metodo": "simulado",
        "tipos_cobertos": ["novo", "area", "retificacao"],
        "tipos_nao_cobertos": {
            "status": "o histórico do WFS marca versões antigas como RE (substituída), não a situação da época",
            "condicao": "o histórico do WFS não tem condição",
            "removido": "não há segunda carga para saber o que saiu",
        },
        "ufs": [uf.upper()],
        "contagens": contagens,
        "conferencias": {
            "codigos_no_historico": codigos_historico,
            "codigos_sem_atributos_no_csv": sem_atributos,
            "transicoes_na_janela_descartadas_por_codigo_fora_do_csv": descartadas,
            "codigos_com_versao_antiga_posterior_a_atual": fora_de_ordem,
        },
    }


def escrever_meta(destino: Path, mes: str, resumo: dict, extra: dict) -> Path:
    meta = destino.with_suffix(".meta.json")
    meta.write_text(json.dumps({
        "mes": mes, "gerado_em": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "arquivo": destino.name, **resumo, **extra}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return meta


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="metodo", required=True)
    saida = argparse.ArgumentParser(add_help=False)
    saida.add_argument("--mes", required=True, help="AAAA-MM da carga nova")
    saida.add_argument("--out", type=Path, default=config.DATA_DIR / "staging" / "mudancas")
    r = sub.add_parser("real", parents=[saida], help="compara dois atributos/ de cargas diferentes")
    r.add_argument("--antes", type=Path, required=True)
    r.add_argument("--depois", type=Path, default=config.DATA_DIR / "out" / "atributos")
    s = sub.add_parser("simulado", parents=[saida], help="reconstrói uma janela pelo histórico do WFS")
    s.add_argument("--uf", required=True, type=str.lower, choices=config.UFS)
    s.add_argument("--desde", required=True, help="início da janela (exclusivo), ISO em UTC")
    s.add_argument("--ate", required=True, help="fim da janela (inclusivo), ISO em UTC")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    destino = args.out / f"changelog_{args.mes}.parquet"
    if args.metodo == "real":
        resumo = comparar_cargas(args.antes, args.depois, args.mes, destino)
        extra = {"antes": str(args.antes), "depois": str(args.depois)}
    else:
        saidas = config.DATA_DIR / "out"
        uf = args.uf.upper()
        resumo = simular_por_wfs(
            uf, config.DATA_DIR / "raw" / "wfs_historico" / args.uf,
            saidas / "geom" / f"uf={uf}" / "imoveis.parquet",
            next((saidas / "atributos" / f"uf={uf}").glob("*.parquet")),
            args.desde, args.ate, args.mes, destino)
        extra = {"janela": {"desde": args.desde, "ate": args.ate, "limites": "(desde, ate]",
                            "observacao": "A data de início é suposição: o Last-Modified da carga anterior "
                                          "não foi guardado. A confirmar."},
                 "fontes": ["WFS sicar_imoveis_historico_<uf>", "WFS sicar_imoveis_<uf> (GeoParquet)",
                            "CSV Temas Ambientais (data_inscricao)"]}
    meta = escrever_meta(destino, args.mes, resumo, extra)
    log.info("%s: %s", resumo["metodo"], resumo["contagens"])
    log.info("gravado %s e %s", destino, meta.name)


if __name__ == "__main__":
    main()
