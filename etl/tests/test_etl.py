import csv
import json
import ssl

import duckdb
import httpx
import pytest

from car_etl import download_temas, temas_to_parquet, wfs_collect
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
