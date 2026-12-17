"""PMTiles por UF a partir do GeoParquet de geometrias (S2.4), sem Linux: usa o driver PMTiles do GDAL
embutido no DuckDB. Camada `imoveis` com só `cod_car_norm`, `condicao_norm` e `area`.

Dois cuidados que o driver exige:
1. O cabeçalho sai com zoom 0 a 5 (padrão). MapLibre usa o cabeçalho para decidir o que pedir, então
   `corrigir_cabecalho` grava o zoom real (offsets 100 e 101, tamanho fixo, sem mexer em mais nada).
2. O driver descarta feições quando o tile passa do limite de tamanho, sem avisar. `completude` conta
   os imóveis distintos que sobrevivem em cada zoom; o relatório diz o menor zoom em que está completo.
   Abaixo dele o mapa não deve desenhar imóveis (usar o resumo por município).
"""
import argparse
import gzip
import json
import shutil
import struct
from pathlib import Path

import duckdb

from . import config
from .tiles_check import inspecionar


def _con() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute("INSTALL spatial; LOAD spatial; SET geometry_always_xy = true")
    return con


def corrigir_cabecalho(arquivo: Path, zoom_min: int, zoom_max: int) -> None:
    with arquivo.open("r+b") as f:
        f.seek(100)
        f.write(bytes([zoom_min, zoom_max]))


def corrigir_metadados(arquivo: Path, nome: str, zoom_min: int, zoom_max: int) -> None:
    """Reescreve o bloco de metadados (TileJSON) com o zoom real, nome e atribuição, e o zoom central do
    cabeçalho. O GDAL deixa `minzoom 0`, `maxzoom 5` e o nome do arquivo temporário, e o pmtiles.io mostra isso.
    Layout do arquivo: cabeçalho, diretório raiz, metadados, diretórios de folha, tiles. Só os offsets de
    folhas e tiles se deslocam; os offsets dentro dos diretórios são relativos a essas seções.
    """
    with arquivo.open("rb") as f:
        h = bytearray(f.read(127))
        ro, rl, mo, ml, lo, ll, do, dl = struct.unpack("<8Q", h[8:72])
        if not (ro == 127 and mo == ro + rl and lo == mo + ml and do == lo + ll):
            raise SystemExit(f"{arquivo}: layout inesperado, metadados não reescritos")
        f.seek(ro)
        raiz = f.read(rl)
        f.seek(mo)
        meta = json.loads(gzip.decompress(f.read(ml)))
        meta.update({"name": nome, "description": "Imóveis do Cadastro Ambiental Rural (CAR), camada imoveis",
                     "minzoom": str(zoom_min), "maxzoom": str(zoom_max),
                     "attribution": "Fonte: Sicar/MGI (CC-BY). CAR Aberto"})
        centro = meta["center"].split(",")
        meta["center"] = f"{centro[0]},{centro[1]},{zoom_min}"
        for camada in meta.get("vector_layers", []):
            camada.update({"minzoom": zoom_min, "maxzoom": zoom_max})
        novo = gzip.compress(json.dumps(meta, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
        h[32:40] = struct.pack("<Q", len(novo))
        h[40:48] = struct.pack("<Q", ro + rl + len(novo))  # início das folhas
        h[56:64] = struct.pack("<Q", ro + rl + len(novo) + ll)  # início dos tiles
        h[118] = zoom_min  # zoom central
        tmp = arquivo.with_suffix(".meta.tmp")
        with tmp.open("wb") as g:
            g.write(h)
            g.write(raiz)
            g.write(novo)
            f.seek(lo)
            shutil.copyfileobj(f, g, 1 << 22)
    tmp.replace(arquivo)


def completude(arquivo: Path, esperado: int, zoom_min: int, zoom_max: int) -> dict[int, int]:
    con = _con()
    return {
        z: con.execute(
            "SELECT count(DISTINCT cod_car_norm) FROM ST_Read(?, open_options=[?])", [str(arquivo), f"ZOOM_LEVEL={z}"]
        ).fetchall()[0][0]
        for z in range(zoom_min, zoom_max + 1)
    }


def gerar(geom: Path, destino: Path, zoom_min: int = 8, zoom_max: int = 14) -> dict:
    con = _con()
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_name(destino.stem + ".tmp.pmtiles")
    tmp.unlink(missing_ok=True)
    esperado = con.execute(
        "SELECT count(*) FROM read_parquet(?) WHERE geometry IS NOT NULL", [str(geom)]
    ).fetchall()[0][0]
    con.execute(
        f"COPY (SELECT cod_car_norm, condicao_norm, area, geometry FROM read_parquet('{geom.as_posix()}') "
        f"WHERE geometry IS NOT NULL) TO '{tmp.as_posix()}' WITH (FORMAT GDAL, DRIVER 'PMTiles', SRS 'EPSG:4674', "
        f"LAYER_CREATION_OPTIONS ('MINZOOM={zoom_min}', 'MAXZOOM={zoom_max}', 'NAME=imoveis'))"
    )
    info = inspecionar(tmp)  # lê o diretório, não o cabeçalho
    corrigir_cabecalho(tmp, info["zoom_min"], info["zoom_max"])
    corrigir_metadados(tmp, f"car-aberto {destino.stem}", info["zoom_min"], info["zoom_max"])
    por_zoom = completude(tmp, esperado, info["zoom_min"], info["zoom_max"])
    tmp.replace(destino)
    completos = [z for z, n in por_zoom.items() if n == esperado]
    quase = [z for z, n in por_zoom.items() if n >= 0.999 * esperado]
    return {"imoveis_com_geometria": esperado, "bytes": destino.stat().st_size, "zoom_min": info["zoom_min"],
            "zoom_max": info["zoom_max"], "maior_tile_bytes": info["maior_tile_bytes"],
            "menor_zoom_completo": min(completos) if completos else None,
            "menor_zoom_99_9": min(quase) if quase else None,
            "imoveis_por_zoom": por_zoom, "perdidos_por_zoom": {z: esperado - n for z, n in por_zoom.items()}}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--corrigir-existentes", action="store_true", help="só corrige cabeçalho e metadados de data/out/tiles/*.pmtiles")
    ap.add_argument("--uf", type=str.lower, choices=config.UFS)
    ap.add_argument("--zoom-min", type=int, default=8)
    ap.add_argument("--zoom-max", type=int, default=14)
    args = ap.parse_args()
    out = config.DATA_DIR / "out"
    if args.corrigir_existentes:
        for arq in sorted((out / "tiles").glob("uf=*.pmtiles")):
            info = inspecionar(arq)
            corrigir_cabecalho(arq, info["zoom_min"], info["zoom_max"])
            corrigir_metadados(arq, f"car-aberto {arq.stem}", info["zoom_min"], info["zoom_max"])
            print(arq.name, "corrigido:", info["zoom_min"], info["zoom_max"])
        return
    if not args.uf:
        ap.error("informe --uf ou --corrigir-existentes")
    r = gerar(out / "geom" / f"uf={args.uf}" / "imoveis.parquet", out / "tiles" / f"uf={args.uf}.pmtiles",
              args.zoom_min, args.zoom_max)
    print(json.dumps(r, indent=1))


if __name__ == "__main__":
    main()
