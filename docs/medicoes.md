# Medições

Só números medidos, com data e comando.

## 16/12/2026: geometria do DF

| Item | Valor |
|---|---|
| Imóveis no WFS (`resultType=hits`) | 21.057 (em 14/12 eram 21.055) |
| Páginas / GeoJSON bruto | 3 páginas, 27.476.199 bytes |
| Tempo de download por página | 3,1 a 4,3 s |
| GeoParquet (zstd) | 9.884.020 bytes |
| Códigos únicos | 21.057 |
| Geometrias inválidas (`ST_IsValid`) | 7 |

Comandos: `python -m car_etl.wfs_collect --uf df` e `python -m car_etl.geom_to_geoparquet --uf df`.

## TLS do GeoServer do Sicar

O servidor só negocia `AES256-GCM-SHA384` (TLS 1.2, troca de chave RSA). O Python não oferece essa cifra por
padrão e o handshake falha; o coletor a acrescenta, mantendo a verificação do certificado.
