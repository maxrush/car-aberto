"""Gera docs/dicionario.md e docs/dicionario.json a partir do Parquet publicado e de campos.json."""
import json

import duckdb

from . import config
from .indicators import LIMITE_MODULOS_FISCAIS, PISO_RL

SAIDA = config.DATA_DIR / "out"
NACIONAL = (SAIDA / "atributos" / "*" / "part.parquet").as_posix()
GEOMETRIA_DF = (SAIDA / "geom" / "uf=df" / "imoveis.parquet").as_posix()
CAMPOS = config.ROOT / "etl" / "mapping" / "campos.json"
CATEGORICOS = ["situacao_cadastro", "condicao_cadastro", "condicao_norm", "tipo_imovel_rural",
               "solicitacao_adesao_pra"]


def _conexao() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial; SET TimeZone = 'UTC'")
    return con


def dicionario(con) -> list[dict]:
    """Campos das duas tabelas, com tipo e exemplo lidos dos arquivos e descrição de campos.json."""
    descricao = json.loads(CAMPOS.read_text(encoding="utf-8"))
    consultas = {
        "atributos": f"SELECT * FROM read_parquet('{NACIONAL}') WHERE area_liquida IS NOT NULL LIMIT 1",
        "geometria": f"SELECT * REPLACE (ST_AsText(geometry) AS geometry) "
                     f"FROM read_parquet('{GEOMETRIA_DF}') ORDER BY cod_car_norm LIMIT 1",
    }
    campos: dict[str, dict] = {}
    for tabela, consulta in consultas.items():
        cursor = con.execute(consulta)
        valores = cursor.fetchall()[0]
        for (nome, tipo, *_), valor in zip(cursor.description, valores):
            campo = campos.setdefault(nome, {"campo": nome, "tabelas": [], "tipo": str(tipo)})
            campo["tabelas"].append(tabela)
            campo["exemplo"] = None if valor is None else str(valor)[:60]
    faltando = sorted(set(campos) - set(descricao))
    if faltando:
        raise SystemExit(f"Campos sem descrição em campos.json: {faltando}")
    return [campos[nome] | descricao[nome] for nome in campos]


def markdown(con, campos: list[dict]) -> str:
    total = con.execute(f"SELECT count(*) FROM read_parquet('{NACIONAL}')").fetchall()[0][0]
    md = [
        "# Dicionário de dados (gerado por `python -m car_etl.perfil`)",
        "",
        f"{total:,}".replace(",", ".") + " imóveis, uma linha por imóvel. Descrições em "
        "`etl/mapping/campos.json`; \"a confirmar\" marca o que a fonte não documenta.",
        "", "## Campos", "",
        "| Campo | Tabelas | Tipo | Fonte | Descrição | Exemplo |", "|---|---|---|---|---|---|",
    ]
    for c in campos:
        md.append(f"| `{c['campo']}` | {', '.join(c['tabelas'])} | {c['tipo']} | {c['fonte']} | "
                  f"{c['descricao']} | {c['exemplo']} |")
    v, f, n = con.execute(
        f"SELECT count(*) FILTER (WHERE possivel_deficit_rl), count(*) FILTER (WHERE NOT possivel_deficit_rl), "
        f"count(*) FILTER (WHERE possivel_deficit_rl IS NULL) FROM read_parquet('{NACIONAL}')"
    ).fetchall()[0]
    md += [
        "", "## Fórmula de `possivel_deficit_rl`", "",
        "> **Indicador preliminar baseado em dados declaratórios.** Usa piso conservador de 20% da área e "
        "não substitui análise ambiental nem diferencia biomas (na Amazônia Legal a exigência de RL é maior). "
        "Não é conclusão jurídica sobre o imóvel.", "",
        f"- `RL declarada` = `area_reserva_legal_proposta` + `area_reserva_legal_averbada` + "
        f"`area_reserva_legal_aprovada_nao_averbada` (o que for nulo conta zero; nula se as três forem nulas). "
        f"Somar nunca aponta déficit onde a soma o cobre; a fonte não traz coluna de \"RL a recompor\".",
        f"- `possivel_deficit_rl` = `modulos_fiscais > {LIMITE_MODULOS_FISCAIS}` **e** "
        f"`RL declarada < {PISO_RL:.0%} × area_do_imovel`.",
        "- Nulo se faltar `modulos_fiscais`, `area_do_imovel` (ou ela for 0) ou toda a RL.",
        "- Unidades presumidas em hectares (a confirmar); a fórmula só compara áreas entre si.", "",
        "| Valor | Imóveis |", "|---|---:|",
        f"| verdadeiro | {v} |", f"| falso | {f} |", f"| nulo | {n} |",
    ]
    for coluna in CATEGORICOS:
        md += ["", f"## Valores de `{coluna}`", "", "| Valor | Imóveis |", "|---|---:|"]
        for valor, n in con.execute(
            f"SELECT {coluna}, count(*) FROM read_parquet('{NACIONAL}') GROUP BY 1 ORDER BY 2 DESC, 1"
        ).fetchall():
            md.append(f"| {valor} | {n} |")
    md += ["", "## Cobertura de `analisado_em` por ano de inscrição", "",
           "| Ano | Imóveis | Com data | % |", "|---|---:|---:|---:|"]
    for ano, n, com in con.execute(
        f"SELECT year(data_inscricao), count(*), count(analisado_em) "
        f"FROM read_parquet('{NACIONAL}') GROUP BY 1 ORDER BY 1"
    ).fetchall():
        md.append(f"| {ano} | {n} | {com} | {100 * com / n:.1f} |")
    return "\n".join(md) + "\n"


def main() -> None:
    docs = config.ROOT / "docs"
    con = _conexao()
    campos = dicionario(con)
    (docs / "dicionario.json").write_text(
        json.dumps(campos, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    (docs / "dicionario.md").write_text(markdown(con, campos), encoding="utf-8", newline="\n")
    # Cópia para o site: com Root Directory = web na Vercel, docs/ fica fora da raiz do projeto.
    site = config.ROOT / "web" / "data"
    site.mkdir(parents=True, exist_ok=True)
    (site / "dicionario.json").write_text((docs / "dicionario.json").read_text(encoding="utf-8"), encoding="utf-8", newline="\n")
    print(f"{len(campos)} campos -> {docs} e {site}")


if __name__ == "__main__":
    main()
