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

## 16/12/2026: CSV nacional de Temas Ambientais

| Item | Valor |
|---|---|
| Versão da fonte (`Last-Modified`) | 15/12/2026 16:40 UTC, ETag `fb332b969a43a552eda02b3795fa33aa` |
| CSV | 3.606.715.979 bytes, 11.620.155 linhas, 26 colunas |
| Imóveis (códigos únicos) | 8.273.658 |
| Parquet zstd, 27 UFs | 883.831.158 bytes |
| Conversão nesta máquina | cerca de 100 s |

Comandos: `python -m car_etl.download_temas` e `python -m car_etl.temas_to_parquet`.

### A fonte é um histórico

611.486 códigos aparecem em mais de uma linha; em 611.483 deles varia a data de alteração da condição. Há
1.158 códigos com mais de 100 linhas cada, somando 2.533.565 linhas (o maior tem 501.069). Fica uma linha
por imóvel: a da retificação mais recente e, no empate, da alteração mais recente. `registros_na_fonte`
guarda quantas linhas o código tinha.

## 16/12/2026: cruzamento CSV x WFS no DF (S1.9)

| Item | Valor |
|---|---|
| CSV / WFS | 19.353 / 21.057 |
| Nos dois | 19.353 (100% do CSV, 91,9% do WFS) |
| Só no WFS | 1.704: AT 1.323, CA 225, SU 132, PE 24 (causa não investigada) |
| Área com diferença > 0,01 ha | 0 |
| Situação diferente | 5 |

O código é idêntico nas duas fontes, sem transformação. As datas do CSV são horário de Brasília: convertidas
de `America/Sao_Paulo` para UTC, batem com o WFS em 19.352 dos 19.353 imóveis. Conferido só no DF.
