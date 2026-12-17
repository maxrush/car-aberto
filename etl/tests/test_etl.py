import csv
import json
import ssl
from pathlib import Path

import duckdb
import pyarrow as pa
import pyarrow.parquet as pq
import httpx
import pytest

from car_etl import index_codes, indicators, manifest, resumo_municipios, download_temas, geom_to_geoparquet, normalize, temas_to_parquet, wfs_collect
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


def test_publish_hf_modo_seco_e_verificacao(tmp_path, monkeypatch, capsys):
    from car_etl import publish_hf
    raw, out = tmp_path / "raw", tmp_path / "out"
    raw.mkdir()
    (out / "atributos" / "uf=DF").mkdir(parents=True)
    (raw / "temas.meta.json").write_text(json.dumps({
        "url": "u", "bytes": 1, "etag": '"a"', "last_modified": "Tue, 15 Dec 2026 16:40:15 GMT", "baixado_em": "x"}))
    duckdb.sql(f"COPY (SELECT 1 AS x) TO '{(out / 'atributos' / 'uf=DF' / 'part.parquet').as_posix()}' (FORMAT parquet)")
    manifest.gerar(raw, out)
    monkeypatch.delenv("HF_TOKEN", raising=False)
    monkeypatch.delenv("HF_DATASET_REPO", raising=False)
    monkeypatch.setattr("sys.argv", ["publish_hf", "--out", str(out)])
    publish_hf.main()  # modo seco: não exige token e não toca a rede
    assert "Modo seco" in capsys.readouterr().out
    monkeypatch.setattr("sys.argv", ["publish_hf", "--out", str(out), "--enviar"])
    with pytest.raises(SystemExit, match="Nada foi enviado"):
        publish_hf.main()
    p = publish_hf.plano(out)

    def resposta(cors, status=206):
        def h(req):
            assert req.headers["range"] == "bytes=0-100" and "/2026-12/atributos/uf=DF/part.parquet" in str(req.url)
            return httpx.Response(status, content=b"x" * 101, headers={"access-control-allow-origin": "*"} if cors else {})
        return httpx.Client(transport=httpx.MockTransport(h))
    assert publish_hf.verificar(p, "u/d", resposta(True)) == []
    assert any("sem CORS" in e for e in publish_hf.verificar(p, "u/d", resposta(False)))
    assert any("Range devolveu 200" in e for e in publish_hf.verificar(p, "u/d", resposta(True, 200)))


def test_tiles_check_diretorio_com_offsets_contiguos():
    from car_etl import tiles_check
    # 3 entradas: ids 1,2,3 (deltas 1,1,1), runs 1, comprimentos 10, 20, 30, offsets 1 (=0), 0, 0 (contíguos)
    bruto = bytes([3, 1, 1, 1, 1, 1, 1, 10, 20, 30, 1, 0, 0])
    assert tiles_check._diretorio(bruto) == [(1, 1, 10, 0), (2, 1, 20, 10), (3, 1, 30, 30)]
    assert [tiles_check.zoom_do_id(i) for i in (0, 1, 4, 5, 20, 21)] == [0, 1, 1, 2, 2, 3]


def test_tiles_gera_pmtiles_com_cabecalho_corrigido_e_completude(tmp_path):
    from car_etl import tiles, tiles_check
    geom = tmp_path / "imoveis.parquet"
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial")
    con.execute("CREATE TABLE t (cod_car_norm VARCHAR, condicao_norm VARCHAR, area DOUBLE, geometry GEOMETRY('EPSG:4674'))")
    for i in range(3):
        x = -47.9 + i * 0.01
        con.execute("INSERT INTO t VALUES (?, 'em_analise', 1.0, ST_GeomFromText(?))",
                    [f"DF-5300108-{i:032X}", f"POLYGON(({x} -15.8, {x + 0.005} -15.8, {x + 0.005} -15.795, {x} -15.795, {x} -15.8))"])
    con.execute("INSERT INTO t VALUES ('DF-5300108-" + "F" * 32 + "', 'em_analise', 1.0, NULL)")  # sem geometria: fica fora
    con.execute(f"COPY t TO '{geom.as_posix()}' (FORMAT parquet)")
    r = tiles.gerar(geom, tmp_path / "t" / "uf=df.pmtiles", zoom_min=8, zoom_max=10)
    assert r["imoveis_com_geometria"] == 3 and r["menor_zoom_completo"] == 8
    arq = tmp_path / "t" / "uf=df.pmtiles"
    cab = arq.read_bytes()[:127]
    assert (cab[100], cab[101]) == (8, 10)  # cabeçalho com o zoom real, não 0 e 5
    assert tiles_check.inspecionar(arq)["zoom_max"] == 10
    # metadados (TileJSON, o que o pmtiles.io mostra) também com o zoom real, nome e atribuição
    import gzip, struct
    ro, rl, mo, ml = struct.unpack("<4Q", cab[8:40])
    meta = json.loads(gzip.decompress(arq.read_bytes()[mo:mo + ml]))
    assert (meta["minzoom"], meta["maxzoom"], meta["name"]) == ("8", "10", "car-aberto uf=df")
    assert (meta["vector_layers"][0]["minzoom"], meta["vector_layers"][0]["maxzoom"]) == (8, 10) and "Sicar" in meta["attribution"]
    assert cab[118] == 8
    # offsets deslocados continuam certos: os tiles decodificam e a contagem bate com a do cabeçalho
    assert tiles_check.inspecionar(arq)["tiles"] == struct.unpack("<Q", cab[72:80])[0] > 0
    r2 = tiles.completude(arq, 3, 8, 10)  # GDAL ainda lê o arquivo reescrito
    assert r2[10] == 3


def test_resumo_municipios_conta_por_status_condicao_e_janela(tmp_path):
    atrib = tmp_path / "atributos" / "uf=DF"
    atrib.mkdir(parents=True)
    duckdb.sql(f"""COPY (SELECT * FROM (VALUES
      ('DF', 5300108, 'BRASILIA', 'AT', 'em_analise', 10.0, TIMESTAMPTZ '2026-12-10 00:00:00+00', true, true, -15.8, -47.9),
      ('DF', 5300108, 'BRASILIA', 'AT', 'cancelado', 5.0, TIMESTAMPTZ '2026-10-01 00:00:00+00', false, false, -15.7, -47.8),
      ('DF', 5300108, 'BRASILIA', 'CA', 'cancelado', 1.0, NULL, NULL, NULL, -15.9, -48.0))
      t(uf, codigo_ibge, municipio, situacao_cadastro, condicao_norm, area_do_imovel, analisado_em, possivel_deficit_rl, adesao_pra, latitude, longitude))
      TO '{(atrib / 'part.parquet').as_posix()}' (FORMAT parquet)""")
    r = resumo_municipios.gerar(tmp_path / "atributos", tmp_path / "m" / "resumo.parquet", "2026-12-15T16:40:15+00:00")
    assert (r["municipios"], r["imoveis"]) == (1, 3)
    linha = duckdb.sql(f"select total_imoveis, por_status, por_condicao_norm, area_total, analisados_ultimo_mes, "
                       f"possivel_deficit_rl, adesao_pra from '{(tmp_path / 'm' / 'resumo.parquet').as_posix()}'").fetchall()[0]
    assert linha[0] == 3 and json.loads(linha[1]) == {"AT": 2, "CA": 1}
    assert json.loads(linha[2]) == {"em_analise": 1, "cancelado": 2}
    assert linha[3:] == (16.0, 1, 1, 1)  # só o de 10/12 cai nos 30 dias antes de 15/12


def test_index_codes_acha_codigo_com_municipio_ou_uf_divergente(tmp_path):
    atributos = tmp_path / "atributos"
    for uf in ("SP", "RJ"):
        (atributos / f"uf={uf}").mkdir(parents=True)
    # o código embute 3509502 (Campinas), mas o imóvel hoje está em 3500105; e um código "SP" que hoje é do RJ
    d = {"SP": [("SP-3509502-" + "A" * 32, 3500105), ("SP-3509502-" + "B" * 32, 3509502)], "RJ": [("SP-3550308-" + "C" * 32, 3304557)]}
    for uf, itens in d.items():
        itens = sorted(itens, key=lambda x: (x[1], x[0]))
        pq.write_table(pa.table({"uf": [uf] * len(itens), "codigo_ibge": pa.array([i[1] for i in itens], pa.int32()),
                                 "cod_car_norm": [i[0] for i in itens], "municipio": ["X"] * len(itens)}),
                       atributos / f"uf={uf}" / "part.parquet", row_group_size=1)
    div = tmp_path / "indice" / "codigos_divergentes.parquet"
    assert index_codes.gerar_divergentes(atributos, div) == {"divergentes": 2, "uf_diferente": 1, "bytes": div.stat().st_size}
    assert index_codes.localizar("SP-3509502-" + "A" * 32, atributos)["encontrado"] is False  # sem a tabela, falso negativo
    r = index_codes.localizar("SP-3509502-" + "A" * 32, atributos, div)
    assert (r["encontrado"], r["codigo_ibge"], r.get("via_divergentes")) == (True, 3500105, True)
    assert index_codes.localizar("SP-3550308-" + "C" * 32, atributos, div)["uf"] == "RJ"
    assert index_codes.localizar("SP-3509502-" + "B" * 32, atributos, div).get("via_divergentes") is None
    assert index_codes.localizar("SP-3509502-" + "D" * 32, atributos, div)["encontrado"] is False


def test_geoparquet_usa_blocos_pequenos_com_estatisticas_disjuntas(tmp_path, monkeypatch):
    # Blocos grandes obrigavam o site a decodificar ~90 MB para exportar um município (21 s). O mínimo do DuckDB é 2048.
    monkeypatch.setattr(geom_to_geoparquet, "LINHAS_POR_BLOCO", 2048)
    poligono = {"type": "Polygon", "coordinates": [[[-47.9, -15.8], [-47.8, -15.8], [-47.8, -15.7], [-47.9, -15.7], [-47.9, -15.8]]]}
    feicoes = [{"type": "Feature", "id": f"sicar.{i}", "geometry": {"type": "MultiPolygon", "coordinates": [poligono["coordinates"]]},
                "properties": {"cod_imovel": f"DF-5300108-{i:032X}", "status_imovel": "AT", "dat_criacao": "2026-01-01T00:00:00Z",
                               "data_atualizacao": "2026-01-01T00:00:00Z", "area": 1.0, "condicao": "Aguardando análise", "uf": "DF",
                               "municipio": "X", "cod_municipio_ibge": 5300108, "m_fiscal": 1.0, "tipo_imovel": "IRU"}} for i in range(5000)]
    raw = tmp_path / "raw"
    raw.mkdir()
    (raw / "page_0001.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feicoes}), encoding="utf-8")
    (raw / "meta.json").write_text(json.dumps({"total": 5000}))
    destino = tmp_path / "g.parquet"
    geom_to_geoparquet.converter(raw, destino)
    import pyarrow.parquet as pq
    meta = pq.ParquetFile(destino).metadata
    assert meta.num_row_groups >= 2
    col = next(i for i in range(meta.num_columns) if meta.row_group(0).column(i).path_in_schema == "cod_car_norm")
    faixas = [(meta.row_group(g).column(col).statistics.min, meta.row_group(g).column(col).statistics.max) for g in range(meta.num_row_groups)]
    assert all(a[1] < b[0] for a, b in zip(faixas, faixas[1:]))


# --- S4.1: changelog mensal -------------------------------------------------------------------

def _atributos(pasta, linhas):
    """linhas: (cod, situacao, condicao, area, inscricao, retificacao, analisado)."""
    con = duckdb.connect()
    con.execute("SET TimeZone = 'UTC'")
    con.execute("CREATE TABLE t(cod_car_norm VARCHAR, uf VARCHAR, codigo_ibge INTEGER, situacao_cadastro VARCHAR, "
                "condicao_cadastro VARCHAR, area_do_imovel DOUBLE, data_inscricao TIMESTAMPTZ, "
                "data_ultima_retificacao TIMESTAMPTZ, analisado_em TIMESTAMPTZ)")
    con.executemany("INSERT INTO t VALUES (?, 'DF', 5300108, ?, ?, ?, ?, ?, ?)", linhas)
    (pasta / "uf=DF").mkdir(parents=True)
    con.execute(f"COPY t TO '{(pasta / 'uf=DF' / 'part.parquet').as_posix()}' (FORMAT parquet)")


def _changelog(arquivo):
    con = duckdb.connect()
    return con.execute(
        "SELECT cod_car_norm, tipo_mudanca, campo, valor_antes, valor_depois, metodo "
        f"FROM read_parquet('{arquivo.as_posix()}') ORDER BY 1, 2").fetchall()


def test_diff_real_cobre_os_cinco_tipos_e_ignora_ruido_de_area(tmp_path):
    from car_etl import diff_monthly
    antes, depois = tmp_path / "antes", tmp_path / "depois"
    _atributos(antes, [
        ("A", "AT", "EM ANALISE", 10.0, "2020-01-01", "2020-01-01", "2020-02-01"),
        ("B", "AT", "EM ANALISE", 5.0, "2020-01-01", "2020-01-01", "2020-02-01"),
        ("C", "AT", "EM ANALISE", 1.0, "2020-01-01", "2020-01-01", "2020-02-01"),
        ("E", "AT", "EM ANALISE", 5.00005, "2020-01-01", "2020-01-01", "2020-02-01"),
    ])
    _atributos(depois, [
        ("A", "SU", "ANALISADO", 10.5, "2020-01-01", "2026-12-01", "2026-11-20"),
        ("B", "AT", "EM ANALISE", 5.0, "2020-01-01", "2020-01-01", "2020-02-01"),
        ("D", "PE", "AGUARDANDO", 2.0, "2026-12-02", "2026-12-02", None),
        ("E", "AT", "EM ANALISE", 5.00006, "2020-01-01", "2020-01-01", "2020-02-01"),
    ])
    destino = tmp_path / "out" / "changelog_2026-12.parquet"
    resumo = diff_monthly.comparar_cargas(antes, depois, "2026-12", destino)
    assert resumo["contagens"] == {"novo": 1, "status": 1, "condicao": 1, "area": 1, "retificacao": 1, "removido": 1}
    assert _changelog(destino) == [
        ("A", "area", "area_do_imovel", "10.0", "10.5", "real"),
        ("A", "condicao", "condicao_cadastro", "EM ANALISE", "ANALISADO", "real"),
        ("A", "retificacao", "data_ultima_retificacao", "2020-01-01 00:00:00+00", "2026-12-01 00:00:00+00", "real"),
        ("A", "status", "situacao_cadastro", "AT", "SU", "real"),
        ("C", "removido", "cadastro", "AT", None, "real"),
        ("D", "novo", "cadastro", None, "PE", "real"),
    ]


def _historico_wfs(pasta, versoes):
    pasta.mkdir(parents=True)
    feicoes = [{"properties": {"cod_imovel": c, "dat_criacao": d, "area": a, "status_imovel": "RE"}} for c, d, a in versoes]
    (pasta / "page_0001.geojson").write_text(json.dumps({"features": feicoes}), encoding="utf-8")


def test_diff_simulado_so_conta_versoes_dentro_da_janela_e_declara_o_que_nao_cobre(tmp_path):
    from car_etl import diff_monthly
    _historico_wfs(tmp_path / "hist", [
        ("P", "2026-05-01T00:00:00Z", 10.0), ("P", "2026-12-01T00:00:00Z", 11.0),
        ("Q", "2026-01-01T00:00:00Z", 3.0),
        ("S", "2026-06-01T00:00:00Z", 4.0),
    ])
    con = duckdb.connect()
    con.execute("SET TimeZone = 'UTC'")
    con.execute("CREATE TABLE cur(cod_car_norm VARCHAR, dat_criacao TIMESTAMPTZ, area DOUBLE)")
    con.executemany("INSERT INTO cur VALUES (?, ?, ?)", [
        ("P", "2026-12-10T00:00:00Z", 11.0), ("Q", "2026-02-01T00:00:00Z", 3.0),
        ("R", "2026-12-05T00:00:00Z", 7.0),
        ("S", "2026-11-17T00:00:00Z", 4.5),  # exatamente no limite inferior: fora
    ])
    con.execute(f"COPY cur TO '{(tmp_path / 'cur.parquet').as_posix()}' (FORMAT parquet)")
    _atributos(tmp_path / "atr", [
        ("P", "AT", "X", 11.0, "2019-01-01", "2026-12-10", None),
        ("Q", "AT", "X", 3.0, "2018-01-01", "2026-02-01", None),
        ("R", "PE", "X", 7.0, "2026-12-05", "2026-12-05", None),
        ("S", "AT", "X", 4.5, "2019-01-01", "2026-11-17", None),
    ])
    destino = tmp_path / "out" / "changelog_2026-12.parquet"
    resumo = diff_monthly.simular_por_wfs(
        "DF", tmp_path / "hist", tmp_path / "cur.parquet", tmp_path / "atr" / "uf=DF" / "part.parquet",
        "2026-11-17T00:00:00Z", "2026-12-15T16:40:15Z", "2026-12", destino)
    assert resumo["contagens"]["novo"] == 1 and resumo["contagens"]["retificacao"] == 2
    assert resumo["contagens"]["area"] == 1
    assert resumo["contagens"]["status"] == 0 and resumo["contagens"]["condicao"] == 0
    assert set(resumo["tipos_cobertos"]) == {"novo", "area", "retificacao"}
    assert {"status", "condicao", "removido"} <= set(resumo["tipos_nao_cobertos"])
    linhas = _changelog(destino)
    assert {l[5] for l in linhas} == {"simulado"}
    assert ("P", "area", "area_do_imovel", "10.0", "11.0", "simulado") in linhas
    assert ("R", "novo", "cadastro", None, "PE", "simulado") in linhas
    assert not [l for l in linhas if l[0] in ("Q", "S")]


def test_referencias_somam_o_tamanho_real_das_paginas_do_wfs(tmp_path):
    from car_etl import referencias
    (tmp_path / "df").mkdir()
    (tmp_path / "df" / "page_0001.geojson").write_bytes(b"x" * 100)
    (tmp_path / "df" / "page_0002.geojson").write_bytes(b"x" * 50)
    (tmp_path / "df" / "meta.json").write_text('{"total": 7}', encoding="utf-8")
    (tmp_path / "vazia").mkdir()
    ref = referencias.gerar(tmp_path, tmp_path / "saida" / "ref.json")
    assert ref["wfs_geojson"] == {"DF": {"bytes": 150, "paginas": 2, "imoveis": 7}}
    assert json.loads((tmp_path / "saida" / "ref.json").read_text(encoding="utf-8"))["mapa_medido"]["nao_ao_vivo"] is True


# --- S4.4: workflow mensal desligado ----------------------------------------------------------

WORKFLOW = Path(__file__).resolve().parents[2] / ".github" / "workflows" / "etl-mensal.yml"


def _wf():
    import yaml
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))


def test_workflow_so_roda_a_mao_e_sem_segredos():
    wf = _wf()
    gatilhos = wf.get("on", wf.get(True))  # YAML 1.1 lê a chave `on` como True
    assert set(gatilhos) == {"workflow_dispatch"}
    assert wf["permissions"] == {"contents": "read"}
    texto = WORKFLOW.read_text(encoding="utf-8")
    assert "secrets." not in texto and "HF_TOKEN" not in texto
    assert "publish_hf" not in texto  # publicar continua sendo uma ação local e deliberada


def test_workflow_chama_so_modulos_que_existem():
    import re
    texto = WORKFLOW.read_text(encoding="utf-8")
    modulos = set(re.findall(r"python -m car_etl\.(\w+)", texto))
    assert {"verificar_versao", "download_temas", "temas_to_parquet"} <= modulos
    for m in modulos:
        assert (Path(__file__).resolve().parents[1] / "car_etl" / f"{m}.py").exists(), m


def test_verificar_versao_so_acusa_nova_quando_o_etag_muda():
    from car_etl import verificar_versao
    publicado = {"versao": "2026-12", "fontes": {"temas_ambientais_csv": {"etag": '"a"', "last_modified": "15/12"}}}
    igual = verificar_versao.comparar({"etag": '"a"', "last_modified": "15/12"}, publicado)
    nova = verificar_versao.comparar({"etag": '"b"', "last_modified": "15/01"}, publicado)
    assert igual["nova_versao"] is False and nova["nova_versao"] is True
    assert nova["versao_publicada"] == "2026-12"


def test_percentil_posto_mais_proximo():
    from car_etl.medir_vercel import percentil, resumir
    v = list(range(1, 101))
    assert percentil(v, 50) == 50 and percentil(v, 95) == 95 and percentil(v, 100) == 100
    assert percentil([7], 95) == 7
    assert percentil([10, 20, 30, 40], 50) == 20  # n=4: posto 2
    assert resumir([1, 2, 3, 4, 100])["p95"] == 100
    with pytest.raises(ValueError):
        percentil([], 50)
