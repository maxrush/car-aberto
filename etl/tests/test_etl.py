import json
import ssl

import httpx
import pytest

from car_etl import wfs_collect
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
