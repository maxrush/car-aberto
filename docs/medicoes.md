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

## 17/12/2026: recorte de município x CSV nacional (S1.11)

Comando: `python -m car_etl.medir`. A "leitura Range" soma os bytes comprimidos dos blocos do Parquet que contêm
o município, lidos dos metadados: é o que uma leitura por HTTP Range transferiria. **Estimativa**; medir de
verdade depois de publicar. A consulta é local, em DuckDB.

| Município | Imóveis | Consulta local | Leitura Range (estim.) | Recorte em CSV | Fração do CSV nacional (3.606.715.979 B) |
|---|---:|---:|---:|---:|---:|
| Brasília (DF) | 19.353 | 0,01 s | 1.930 KB (de 2 MB da UF) | 7.182 KB | 1/490 |
| Campinas (SP) | 2.425 | 0,01 s | 2.281 KB (de 50 MB da UF) | 981 KB | 1/3.592 |
| Sorriso (MT) | 2.268 | 0,01 s | 2.218 KB (de 19 MB da UF) | 912 KB | 1/3.863 |

A leitura de um município pequeno é maior que o próprio recorte (cerca de 2,2 MB contra 0,9 MB), porque cada
bloco do Parquet tem 20.000 linhas e cobre vários municípios. Blocos menores devem reduzir isso; testar antes
de publicar.

## 17/12/2026: geometria de SP e cruzamento (S1.12)

Comandos: `python -m car_etl.wfs_collect --uf sp` e `python -m car_etl.geom_to_geoparquet --uf sp`.

| Item | Valor |
|---|---|
| Imóveis no WFS | 475.026 em 48 páginas, 660 MB de GeoJSON |
| Tempo de coleta | cerca de 27 min (08:07 a 08:34), serial, pausa de 3 s; 8 a 45 s por página; nenhuma retentativa |
| GeoParquet (zstd) | 251.870.816 bytes, 475.018 imóveis |
| Geometrias inválidas | 496 (DF: 7); vindas da fonte |
| Códigos repetidos no WFS | 8 pares (versão antiga e retificada); fica o de `dat_criacao` mais recente |

O tempo por página sobe com o `startIndex` (a paginação ordenada do GeoServer fica mais lenta): ~8 s no início
e até 45 s no fim. Com o limite de 120 s por requisição ainda coube, mas UFs maiores (MG, BA) podem não caber.

| Cruzamento CSV x WFS | DF | SP |
|---|---:|---:|
| CSV | 19.353 | 438.770 |
| WFS | 21.057 | 475.018 |
| Nos dois | 19.353 | 438.770 |
| CSV sem geometria | 0 | 0 |
| Só no WFS | 1.704 | 36.248 (cancelados 23.077, ativos 13.063) |
| Datas iguais após converter para UTC | 19.352 de 19.353 | 438.239 de 438.770 |
| Área com diferença > 0,01 | 0 | 271 |
| Situação diferente | 5 | 152 |

O CSV traz só 8 cancelados no país; o WFS traz os cancelados. As diferenças restantes vêm de os dois arquivos
serem de momentos distintos (CSV de 15/12, WFS ao vivo).

Regra de duplicata do WFS conferida contra o CSV: 98 dos 47.736 imóveis de SP com mais de uma linha no CSV
têm data diferente da linha mantida no WFS.

## Terceira UF: AC (S2.1) e geometrias inválidas (17/12/2026)

- **AC no WFS:** 63.374 imóveis em 7 páginas, ~35 s no total (3,5 a 6 s por página), sem retentativa, sem duplicata.
- **Cruzamento com o CSV:** 57.494 imóveis no CSV, todos presentes no WFS. O WFS tem 5.880 a mais (CA 5.669, AT 198, PE 13). Status difere em 2; área difere (>0,01) em 12.
- **Geometrias inválidas (vêm da fonte), tratadas com `ST_MakeValid` + `ST_CollectionExtract(…, 3)` em `geom_to_geoparquet`:**

| UF | Corrigidas | Sem reparo (geometria nula) |
|---|---|---|
| DF | 7 | 0 |
| SP | 495 | 1 |
| AC | 19 | 0 |

- O imóvel sem reparo é `SP-3509700-6A978D90E62843C79DD9A705BE61D3C8` (183,0999 ha declarados): os 4 pontos colapsam num ponto. Os atributos ficam e a geometria vai nula; os tiles pulam esse caso. Se alguma geometria continuar inválida e não vazia depois da correção, a conversão aborta.

## Índice de códigos (S2.3, 17/12/2026)

- **Código completo:** `UF-IBGE-HEX` já traz UF e município. `index_codes.localizar` usa as estatísticas do Parquet (`codigo_ibge`, `cod_car_norm`) e abre 1 bloco de 22 na partição de SP (~0,5 s, quase tudo é a partida do Python). Não precisa de índice.
- **Só os 32 caracteres finais:** `indice/codigos.parquet` (hex, uf, codigo_ibge), 8.273.658 linhas, ordenado por hex, blocos de 50 mil: **163 MB**, 162 blocos. Gerado em ~5 s. Só vale publicar se a busca por hex puro for requisito; o contrato da API usa o código completo. **Decisão pendente do Fábio.**
