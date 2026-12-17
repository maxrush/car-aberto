"""Lê um .pmtiles (v3) sem dependências: cabeçalho, diretório de tiles, tiles por zoom e maior tile.

Não confia nos campos de zoom do cabeçalho (o escritor do GDAL deixa o padrão): decodifica o
diretório e deduz o zoom pelo id do tile.
"""
import argparse
import gzip
import json
import struct
from pathlib import Path


def _varint(b: bytes, i: int) -> tuple[int, int]:
    n = shift = 0
    while True:
        x = b[i]
        i += 1
        n |= (x & 0x7F) << shift
        if x < 0x80:
            return n, i
        shift += 7


def _diretorio(b: bytes) -> list[tuple[int, int, int, int]]:
    b = b if b[:2] != b"\x1f\x8b" else gzip.decompress(b)
    n, i = _varint(b, 0)
    ids, runs, lens, offs = [], [], [], []
    anterior = 0
    for _ in range(n):
        d, i = _varint(b, i)
        anterior += d
        ids.append(anterior)
    for _ in range(n):
        r, i = _varint(b, i)
        runs.append(r)
    for _ in range(n):
        l, i = _varint(b, i)
        lens.append(l)
    for k in range(n):
        o, i = _varint(b, i)
        offs.append(offs[-1] + lens[k - 1] if o == 0 and k > 0 else o - 1)
    return list(zip(ids, runs, lens, offs))


def zoom_do_id(tile_id: int) -> int:
    z = 0
    while tile_id >= (4 ** (z + 1) - 1) // 3:
        z += 1
    return z


def inspecionar(arquivo: Path) -> dict:
    with arquivo.open("rb") as f:
        h = f.read(127)
        if h[:7] != b"PMTiles" or h[7] != 3:
            raise SystemExit(f"{arquivo} não é PMTiles v3")
        ro, rl, mo, ml, lo, ll, do, dl, enderecados, entradas, conteudos = struct.unpack("<11Q", h[8:96])
        tipo = h[99]
        bounds = [v / 1e7 for v in struct.unpack("<4i", h[102:118])]

        def ler(off, n):
            f.seek(off)
            return f.read(n)

        por_zoom: dict[int, int] = {}
        maior = 0
        pilha = [_diretorio(ler(ro, rl))]
        while pilha:
            for tid, run, tam, off in pilha.pop():
                if run == 0:
                    pilha.append(_diretorio(ler(lo + off, tam)))
                else:
                    z = zoom_do_id(tid)
                    por_zoom[z] = por_zoom.get(z, 0) + run
                    maior = max(maior, tam)
    return {"tiles": sum(por_zoom.values()), "enderecados_no_cabecalho": enderecados, "tipo_mvt": tipo == 1,
            "zoom_min": min(por_zoom), "zoom_max": max(por_zoom), "tiles_por_zoom": dict(sorted(por_zoom.items())),
            "maior_tile_bytes": maior, "bounds_lonlat": bounds, "bytes": arquivo.stat().st_size}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("arquivo", type=Path)
    print(json.dumps(inspecionar(ap.parse_args().arquivo), indent=1))


if __name__ == "__main__":
    main()
