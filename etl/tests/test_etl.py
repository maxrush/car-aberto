import csv
import json
import ssl

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
import httpx
import pytest

from car_etl import index_codes, indicators, manifest, download_temas, geom_to_geoparquet, normalize, temas_to_parquet, wfs_collect
from car_etl.normalize import cod_car_norm

PEQUENA = "DF-5300108-0000AE7221F4458582BE077E36495213"


def test_cod_car_norm_mantem_os_32_hex():
    assert cod_car_norm(PEQUENA.lower()) == PEQUENA


@pytest.mark.parametrize("ruim", ["", "DF-5300108-AE7221F4458582BE077E36495213", "DF-53-" + "A" * 32])
def test_cod_car_norm_recusa_fora_do_formato(ruim):
    with pytest.raises(ValueError):
        cod_car_norm(ruim)


def test_tls_continua_verificando_certificado():
    ctx = wfs_collect.contexto_tls()
    assert ctx.verify_mode == ssl.CERT_REQUIRED and ctx.check_hostname


def _servidor(total, pedidos, cair_em=None):
    def responder(request):
        q = request.url.params
        if q.get("resultType") == "hits":
            return httpx.Response(200, text=f'<r numberMatched="{total}"/>')
        start, count = int(q["startIndex"]), int(q["count"])
        if start == cair_em:
            return httpx.Response(503)
        pedidos.append(start)
        return httpx.Response(200, json={"features": [{}] * min(count, total - start)})

    return httpx.Client(transport=httpx.MockTransport(responder))


def test_retoma_sem_baixar_de_novo_o_que_ja_esta_salvo(tmp_path, monkeypatch):
    for funcao in (wfs_collect.contar, wfs_collect.baixar_pagina):
        monkeypatch.setattr(funcao.retry, "sleep", lambda _: None)
    pedidos = []
    with pytest.raises(httpx.HTTPStatusError):
        wfs_collect.coletar("df", tmp_path, 2, 0, _servidor(5, pedidos, cair_em=4))
    assert pedidos == [0, 2]

    pedidos.clear()
    resumo = wfs_collect.coletar("df", tmp_path, 2, 0, _servidor(5, pedidos))
    assert pedidos == [4] and resumo["baixadas"] == 1
    assert len(json.loads((tmp_path / "page_0003.geojson").read_text())["features"]) == 1


def test_para_se_o_total_mudou(tmp_path):
    wfs_collect.coletar("df", tmp_path, 2, 0, _servidor(2, []))
    with pytest.raises(SystemExit):
        wfs_collect.coletar("df", tmp_path, 2, 0, _servidor(3, []))


def _s3(corpo, pedidos, etag='"v1"'):
    def responder(request):
        h = {"etag": etag, "last-modified": "x", "content-length": str(len(corpo))}
        if request.method == "HEAD":
            return httpx.Response(200, headers=h)
        faixa = request.headers.get("range")
        pedidos.append(faixa)
        inicio = int(faixa[6:-1]) if faixa else 0
        h["content-length"] = str(len(corpo) - inicio)
        return httpx.Response(206 if faixa else 200, headers=h, content=corpo[inicio:])

    return httpx.Client(transport=httpx.MockTransport(responder))


def test_download_retoma_do_pedaco_salvo(tmp_path):
    destino = tmp_path / "temas.csv"
    (tmp_path / "temas.meta.json").write_text(json.dumps({"etag": '"v1"'}))
    (tmp_path / "temas.part").write_bytes(b"abc")
    pedidos = []
    download_temas.baixar(_s3(b"abcdef", pedidos), destino)
    assert destino.read_bytes() == b"abcdef" and pedidos == ["bytes=3-"]


def test_download_nao_sobrescreve_versao_anterior(tmp_path):
    destino = tmp_path / "temas.csv"
    download_temas.baixar(_s3(b"antiga", []), destino)
    with pytest.raises(SystemExit):
        download_temas.baixar(_s3(b"nova!!", [], etag='"v2"'), destino)
    assert destino.read_bytes() == b"antiga"


def test_parquet_fica_com_uma_linha_por_imovel(tmp_path):
    base = dict.fromkeys(temas_to_parquet.TIPOS, "")
    base |= {"uf": "DF", "codigo_ibge": "5300108", "registro_car": PEQUENA,
             "solicitacao_adesao_pra": "Sim", "condicao_cadastro": "EM  ANÁLISE",
             "data_ultima_retificacao": "2020-01-01 00:00:00"}
    linhas = [
        base | {"data_alteracao_condicao_cadastro": "2024-01-01 00:00:00", "area_do_imovel": "1"},
        base | {"data_alteracao_condicao_cadastro": "2025-01-01 00:00:00", "area_do_imovel": "2"},
        base | {"registro_car": "DF-5300108-" + "A" * 32, "condicao_cadastro": "NOVIDADE"},
    ]
    fonte = tmp_path / "t.csv"
    with fonte.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(base))
        w.writeheader()
        w.writerows(linhas)
    resumo = temas_to_parquet.converter(fonte, tmp_path / "out", tmp_path / "stg")
    assert (resumo["linhas_csv"], resumo["imoveis"]) == (3, 2)
    assert resumo["condicoes_sem_mapa"] == [("NOVIDADE", 1)]
    saida = (tmp_path / "out" / "uf=DF" / "part.parquet").as_posix()
    assert duckdb.sql(
        f"select condicao_norm, area_do_imovel, adesao_pra, registros_na_fonte "
        f"from '{saida}' where cod_car_norm = '{PEQUENA}'"
    ).fetchall() == [("em_analise", 2.0, True, 2)]
    assert duckdb.sql(
        f"select epoch(data_ultima_retificacao) from '{saida}' where cod_car_norm = '{PEQUENA}'"
    ).fetchall()[0][0] == 1577847600  # 2020-01-01 00:00 em Brasília = 03:00 UTC


def test_mapa_de_condicoes_tem_chaves_unicas_e_categorias_conhecidas():
    linhas = list(csv.DictReader(normalize.MAPA_CONDICAO.open(encoding="utf-8")))
    chaves = [l["condicao_original"] for l in linhas]
    assert len(chaves) == len(set(chaves))
    assert all(c == c.upper() and "  " not in c for c in chaves)
    assert {l["condicao_norm"] for l in linhas} <= {
        "aguardando_analise", "em_analise", "analisado_conforme", "analisado_pendencias",
        "revisado_aguardando_aceite", "retificacao", "cancelado"}


def test_geoparquet_remove_duplicata_e_mapeia_condicao(tmp_path):
    def feicao(n, cod, criacao, condicao):
        return {"type": "Feature", "id": f"f.{n}", "geometry": {"type": "MultiPolygon", "coordinates": [[[[0, 0], [0, 1], [1, 1], [0, 0]]]]},
                "properties": {"cod_imovel": cod, "status_imovel": "AT", "dat_criacao": criacao, "area": 1.0,
                               "condicao": condicao, "uf": "DF", "municipio": "X", "cod_municipio_ibge": 5300108,
                               "m_fiscal": 1.0, "tipo_imovel": "IRU"}}
    outro = "DF-5300108-" + "B" * 32
    pagina = {"type": "FeatureCollection", "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:EPSG::4674"}},
              "features": [feicao(1, PEQUENA, "2026-01-01T00:00:00Z", "Aguardando análise"),
                           feicao(2, PEQUENA, "2026-06-01T00:00:00Z", "Analisado, em conformidade com a Lei nº 12.651/2012"),
                           feicao(3, outro, "2026-06-01T00:00:00Z", "Grafia nova")]}
    raw = tmp_path / "raw"
    raw.mkdir()
    (raw / "page_0001.geojson").write_text(json.dumps(pagina), encoding="utf-8")
    (raw / "meta.json").write_text(json.dumps({"total": 3}))
    r = geom_to_geoparquet.converter(raw, tmp_path / "g.parquet")
    assert (r["imoveis"], r["duplicadas_removidas"]) == (2, 1)
    assert r["condicoes_sem_mapa"] == [("Grafia nova", 1)]
    assert duckdb.sql(f"select condicao_norm from '{(tmp_path / 'g.parquet').as_posix()}' "
                      f"where cod_car_norm = '{PEQUENA}'").fetchall() == [("analisado_conforme",)]


def test_geoparquet_corrige_geometria_invalida(tmp_path):
    gravata = [[[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]]]  # polígono autointersectante
    pagina = {"type": "FeatureCollection", "crs": {"type": "name", "properties": {"name": "urn:ogc:def:crs:EPSG::4674"}},
              "features": [{"type": "Feature", "id": "f.1", "geometry": {"type": "Polygon", "coordinates": gravata},
                            "properties": {"cod_imovel": PEQUENA, "status_imovel": "AT", "dat_criacao": "2026-01-01T00:00:00Z",
                                           "area": 1.0, "condicao": "Aguardando análise", "uf": "DF", "municipio": "X",
                                           "cod_municipio_ibge": 5300108, "m_fiscal": 1.0, "tipo_imovel": "IRU"}}]}
    raw = tmp_path / "raw"
    raw.mkdir()
    (raw / "page_0001.geojson").write_text(json.dumps(pagina), encoding="utf-8")
    (raw / "meta.json").write_text(json.dumps({"total": 1}))
    r = geom_to_geoparquet.converter(raw, tmp_path / "g.parquet")
    assert (r["geometrias_corrigidas"], r["geometrias_sem_reparo"]) == (1, 0)
    saida = (tmp_path / "g.parquet").as_posix()
    duckdb.sql("INSTALL spatial; LOAD spatial")
    assert duckdb.sql(f"select ST_IsValid(geometry), ST_Area(geometry) > 0 from '{saida}'").fetchall() == [(True, True)]


@pytest.mark.parametrize("mf, area, prop, averb, aprov, esperado", [
    (5.0, 100.0, 10.0, None, None, True),     # >4 MF e RL de 10% (<20%)
    (5.0, 100.0, 20.0, None, None, False),    # exatamente 20% não é déficit
    (5.0, 100.0, 5.0, 10.0, 4.0, True),       # soma das três = 19 (<20): déficit
    (4.0, 100.0, 0.0, 0.0, 0.0, False),       # 4 MF não passa de 4
    (5.0, 100.0, 0.0, 0.0, 0.0, True),        # sem RL declarada (zero), grande
    (5.0, 100.0, None, None, None, None),     # sem dado de RL: nulo
    (None, 100.0, 0.0, 0.0, 0.0, None),       # sem módulos fiscais: nulo
    (5.0, 0.0, 0.0, 0.0, 0.0, None),          # área zero: nulo
    (5.0, 100.0, None, 25.0, None, False),    # só a averbada já cobre 20%
])
def test_possivel_deficit_rl(mf, area, prop, averb, aprov, esperado):
    con = duckdb.connect()
    con.execute("CREATE TABLE t (modulos_fiscais DOUBLE, area_do_imovel DOUBLE, area_reserva_legal_proposta DOUBLE, "
                "area_reserva_legal_averbada DOUBLE, area_reserva_legal_aprovada_nao_averbada DOUBLE)")
    con.execute("INSERT INTO t VALUES (?, ?, ?, ?, ?)", [mf, area, prop, averb, aprov])
    assert con.execute(f"SELECT {indicators.DEFICIT_RL_SQL} FROM t").fetchall()[0][0] is esperado


def test_indicators_recalcula_particao_e_e_idempotente(tmp_path):
    p = tmp_path / "uf=XX" / "part.parquet"
    p.parent.mkdir()
    duckdb.sql(f"COPY (SELECT 'a' AS cod_car_norm, 5.0 AS modulos_fiscais, 100.0 AS area_do_imovel, 1.0 AS area_reserva_legal_proposta, "
               f"0.0 AS area_reserva_legal_averbada, 0.0 AS area_reserva_legal_aprovada_nao_averbada) TO '{p.as_posix()}' (FORMAT parquet)")
    assert indicators.recalcular(p) == {"verdadeiro": 1, "falso": 0, "nulo": 0}
    assert indicators.recalcular(p) == {"verdadeiro": 1, "falso": 0, "nulo": 0}


def test_index_codes_localiza_abrindo_um_bloco_so(tmp_path):
    atributos = tmp_path / "atributos"
    linhas = [("SP", 3509502 + (i // 4), f"SP-{3509502 + (i // 4)}-{i:032X}", "CAMPINAS" if i < 4 else "OUTRA") for i in range(12)]
    (atributos / "uf=SP").mkdir(parents=True)
    ordenadas = sorted(linhas, key=lambda l: (l[1], l[2]))
    tabela = pa.table({"uf": [l[0] for l in ordenadas], "codigo_ibge": pa.array([l[1] for l in ordenadas], pa.int32()),
                       "cod_car_norm": [l[2] for l in ordenadas], "municipio": [l[3] for l in ordenadas]})
    pq.write_table(tabela, atributos / "uf=SP" / "part.parquet", row_group_size=4)
    r = index_codes.localizar(linhas[5][2], atributos)
    assert (r["encontrado"], r["municipio"], r["blocos_abertos"], r["blocos_total"]) == (True, "OUTRA", 1, 3)
    assert index_codes.localizar("SP-3509502-" + "F" * 32, atributos)["encontrado"] is False
    assert index_codes.localizar("RJ-3304557-" + "A" * 32, atributos)["encontrado"] is False  # UF sem partição
    info = index_codes.gerar(atributos, tmp_path / "indice" / "codigos.parquet")
    assert info["linhas"] == 12
    assert index_codes.localizar_por_hex(linhas[7][2][11:].lower(), tmp_path / "indice" / "codigos.parquet") == [
        {"hex": linhas[7][2][11:], "uf": "SP", "codigo_ibge": 3509503}]


def test_manifest_gera_valida_e_detecta_adulteracao(tmp_path):
    raw, out = tmp_path / "raw", tmp_path / "out"
    (raw / "wfs" / "df").mkdir(parents=True)
    (out / "atributos" / "uf=DF").mkdir(parents=True)
    (raw / "wfs" / "df" / "meta.json").write_text(json.dumps({"total": 2}))
    (raw / "temas.meta.json").write_text(json.dumps({
        "url": "https://x/y.csv", "bytes": 10, "etag": '"abc"', "last_modified": "Tue, 15 Dec 2026 16:40:15 GMT",
        "baixado_em": "2026-12-16T19:50:57+00:00"}))
    part = out / "atributos" / "uf=DF" / "part.parquet"
    duckdb.sql(f"COPY (SELECT * FROM range(2) t(x)) TO '{part.as_posix()}' (FORMAT parquet)")
    m = manifest.gerar(raw, out)
    assert (m["versao"], m["contagens"]["imoveis_atributos"], m["fontes"]["wfs_sicar"]["total_por_uf"]) == ("2026-12", 2, {"df": 2})
    assert manifest.validar(out) == []
    duckdb.sql(f"COPY (SELECT * FROM range(3) t(x)) TO '{part.as_posix()}' (FORMAT parquet)")  # adulterado
    (out / "sobra.txt").write_text("x")
    erros = manifest.validar(out)
    assert any("atributos/uf=DF/part.parquet" in e for e in erros) and "fora do manifest: sobra.txt" in erros
    part.unlink()
    assert "ausente: atributos/uf=DF/part.parquet" in manifest.validar(out)
