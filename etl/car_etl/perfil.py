"""Gera docs/dicionario.md (valores e cobertura) a partir do Parquet publicado."""
import duckdb

from . import config

NACIONAL = (config.DATA_DIR / "out" / "atributos" / "*" / "part.parquet").as_posix()
CATEGORICOS = ["situacao_cadastro", "condicao_cadastro", "condicao_norm", "tipo_imovel_rural",
               "solicitacao_adesao_pra"]


def gerar() -> str:
    con = duckdb.connect()
    con.execute("SET TimeZone = 'UTC'")
    con.execute(f"CREATE VIEW i AS SELECT * FROM read_parquet('{NACIONAL}')")
    total = con.execute("SELECT count(*) FROM i").fetchall()[0][0]
    md = [
        "# Dicionário de dados (v0, gerado por `python -m car_etl.perfil`)",
        "",
        f"{total:,} imóveis (uma linha por imóvel). Descrições de cada campo entram na S1.10.".replace(",", ".", 2),
        "", "## Campos", "", "| Campo | Tipo |", "|---|---|",
    ]
    md += [f"| `{c[0]}` | {c[1]} |" for c in con.execute("DESCRIBE i").fetchall()]
    for coluna in CATEGORICOS:
        md += ["", f"## `{coluna}`", "", "| Valor | Imóveis |", "|---|---:|"]
        for valor, n in con.execute(
            f"SELECT {coluna}, count(*) FROM i GROUP BY 1 ORDER BY 2 DESC, 1"
        ).fetchall():
            md.append(f"| {valor} | {n} |")
    md += [
        "", "## Cobertura de `analisado_em` por ano de inscrição", "",
        "| Ano | Imóveis | Com data | % |", "|---|---:|---:|---:|",
    ]
    for ano, n, com in con.execute(
        "SELECT year(data_inscricao), count(*), count(analisado_em) FROM i GROUP BY 1 ORDER BY 1"
    ).fetchall():
        md.append(f"| {ano} | {n} | {com} | {100 * com / n:.1f} |")
    return "\n".join(md) + "\n"


def main() -> None:
    destino = config.ROOT / "docs" / "dicionario.md"
    destino.write_text(gerar(), encoding="utf-8", newline="\n")
    print(destino)


if __name__ == "__main__":
    main()
