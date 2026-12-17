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
- **Só os 32 caracteres finais:** `indice/codigos.parquet` (hex, uf, codigo_ibge), 8.273.658 linhas, ordenado por hex, blocos de 50 mil: **163 MB**, 162 blocos. Gerado em ~5 s. Só vale publicar se a busca por hex puro for requisito; o contrato da API usa o código completo. **Decisão (17/12): não publicar; o índice fica em `data/staging`.

## PMTiles sem Linux (S2.4, 17/12/2026)

O DuckDB traz o GDAL com driver de **criação** de PMTiles, então não foi preciso VM nem tippecanoe. `python -m car_etl.tiles --uf XX` gera `tiles/uf=XX.pmtiles` (camada `imoveis`: `cod_car_norm`, `condicao_norm`, `area`), zooms 8 a 14.

| UF | Tamanho | Tempo | Tiles | Maior tile | Perdidos no zoom 8 / 10 / 12 / 14 |
|---|---:|---:|---:|---:|---|
| DF | 13,5 MB | ~50 s | 1.598 | 487 KB | 2.551 / 0 / 0 / 0 (de 21.057) |
| AC | 45,3 MB | ~4 min | 31.304 | 471 KB | 8.042 / 11 / 1 / 0 (de 63.374) |
| SP | 349 MB | ~35 min | 66.641 | 498 KB | 317.974 / 1.245 / 2 / 1 (de 475.017) |

**Dois defeitos do driver, tratados no código:**
1. O cabeçalho sai com zoom 0 a 5. O MapLibre usa o cabeçalho para pedir tiles, então `corrigir_cabecalho` grava o zoom real (bytes 100 e 101). Conferido no SP: cabeçalho 8/14.
   Há um terceiro lugar: o **bloco de metadados (TileJSON)**, que o pmtiles.io mostra. O GDAL o deixa com `minzoom 0`, `maxzoom 5`, nome `uf=df.tmp` e zoom central 0 (apontado pelo Fábio ao abrir o DF no pmtiles.io em 17/12; eu só havia corrigido o cabeçalho). `corrigir_metadados` reescreve esse bloco (zoom real, nome, atribuição) e desloca os offsets de folhas e tiles; `python -m car_etl.tiles --corrigir-existentes` aplica nos arquivos já gerados. Conferido nos 3 arquivos: cabeçalho e metadados 8/14, contagem de tiles igual à do cabeçalho, mesmos imóveis no zoom 14.
2. Em tile acima de ~500 KB o driver **descarta feições sem avisar**. Por isso o relatório conta os imóveis que sobrevivem em cada zoom (lendo de volta com `ZOOM_LEVEL`). Regra para o mapa: abaixo do zoom 10 não desenhar imóveis (DF 100% desde o 10; AC 99,98% no 10; **SP só 99,7% no 10**, 99,999% no 11); no zoom baixo usar o resumo por município.
- O único imóvel de SP que falta até no zoom 14 é `SP-3529906-EEE3F551CF514686BB3C35F8128E41F0` (declara 0,5161 ha): a geometria é um fiapo de 4 pontos (área ~1,5e-15 grau²), menor que um pixel em qualquer zoom.
- **Não verificado:** a renderização no MapLibre/pmtiles.io (não abri o arquivo num visualizador). A leitura de volta foi feita pelo GDAL. O driver assume WGS84; SIRGAS 2000 difere de WGS84 em menos de 1 m, irrelevante para o mapa.
- `tiles_check.py` decodifica o diretório do PMTiles (inclusive diretórios de folha) para contar tiles por zoom; o número bate com o do cabeçalho (66.641 no SP).

## Publicação e manifest (S2.5 e S2.6)

- `manifest.json` (versão 2026-12, do Last-Modified do CSV): 34 arquivos, 1,73 GB (atributos 884 MB, geom 277 MB, índice 163 MB, tiles 408 MB), SHA-256 e contagem de linhas por arquivo. `--validar` detecta arquivo alterado, ausente ou fora do manifest.
- `publish_hf` roda em modo seco por padrão. **Nunca foi executado com `--enviar` nem `--verificar`**: não há conta, token nem dataset. Os limites de tamanho e tráfego do Hugging Face continuam não verificados.

## Código do CAR x município atual, e API local (17/12/2026)

- **Achado:** em **19.431 de 8.273.658 imóveis (0,23%)** a UF ou o município **embutidos no código** diferem de `uf`/`codigo_ibge` (BA 3.135, PA 1.993, MG 1.879...); 25 têm até UF diferente. Provável mudança de município depois da inscrição (não verificado). Corrige a premissa da S2.3: o código **não** localiza sempre o imóvel. Solução: `indice/codigos_divergentes.parquet` (442 KB, publicado), segunda tentativa da ficha e de `index_codes.localizar`. Sem ele, a ficha daria 404 falso para esses imóveis.
- **Poda por estatística:** `cod_car_norm` não poda blocos nos atributos (ordem é `codigo_ibge, cod_car_norm`); quem poda é `codigo_ibge`. No `hyparquet` a poda só ocorre com operador explícito (`{$eq: x}`); `{campo: x}` lê todos os blocos.
- **Ficha de SP por HTTP Range** (servidor local com Range, 5 requisições): **5,1 MB** de 48 MB do arquivo da UF, 280 ms em localhost. O tempo pela internet e o critério "abaixo de 1 s" ficam **por medir** depois de publicar. Blocos de atributos menores reduziriam os 5 MB.
- **Servidor real** (`next start`, arquivos locais, 1ª chamada): manifest 123 ms, resumo 78 ms, ficha do DF 219 ms, busca em Campinas 58 ms.
- **Swagger:** abre em `/api-docs` e executou `/municipio/3509502/resumo` com 200 (feito no navegador).
- **Resumo por município:** 5.563 municípios, soma 8.273.658; mediana de lat/lon dentro do Brasil.
- **PNG de validação do DF** (`docs/validacao_df.png`): 21.057 polígonos dentro da caixa do DF, coerentes com um mosaico cadastral. Comparado só com a caixa, não com o limite oficial do DF; não substitui abrir no QGIS.

## Publicação no Hugging Face e API lendo de lá (17/12/2026)

- **Envio:** `publish_hf --enviar` para `maxrush/car-aberto` (dataset público), versão `2026-12`: 35 arquivos, 1,57 GB, mais `manifest.json` na raiz e em `2026-12/`. Concluído sem erro; o log não contém o token.
- **`--verificar`:** Range (206 com 101 bytes) e CORS (`access-control-allow-origin`) ok na amostra de cada pasta. Conferido à parte: os 35 arquivos e as 2 cópias do manifest existem na URL pública com o tamanho do manifest (37 de 37, 0 divergências). SHA-256 não foi conferido por download.
- **Medição de `/api/v1/imovel/{cod}` lendo do HF** (`next start` na máquina do Fábio, Brasil, `CAR_DATA_BASE` apontando para o HF; **não** foi medido a partir da Vercel, cuja região e rede podem dar outro resultado):

| Situação | Tempo |
|---|---|
| 1ª consulta de uma UF (rodapé do Parquet ainda não lido) | **3,4 a 5,6 s** (AC 5,4; SP 3,8; MG 3,4; RJ 3,7; DF 5,6) |
| Consultas seguintes na mesma UF, códigos diferentes | **0,30 a 0,60 s** (14 de 17) |
| Idem, mas pegando um bloco de geometria ainda não lido (só UFs com geometria: AC, SP) | **1,9 a 2,2 s** (3 de 17) |
| Mesmo código de novo | 0,31 s (cache do processo; não vale como medida) |
| `/manifest` a frio / `/municipio/3509502/resumo` a frio / `/busca?mun=3509502&limit=100` a frio | 1,1 s / 1,8 s / 3,0 s; quentes 0,19 a 0,23 s |

- **Leitura:** o critério "abaixo de 1 s" vale em regime quente (0,3 a 0,6 s), **não** vale na primeira consulta de cada UF por instância (3 a 6 s) nem quando a ficha cai num bloco de geometria novo (~2 s). Em função serverless, cada partida a frio paga isso. Cache de CDN só ajuda para código já consultado.
- **O que mais pesa (hipóteses, não medidas separadamente):** abrir o arquivo (HEAD + rodapé de 512 KB, com redirecionamento do HF para a CDN) e a leitura de `cod_car_norm` de um bloco de 122 mil linhas do GeoParquet (2,4 MB) só para dizer `geometria_disponivel`. Opções: gravar `geometria_disponivel` como coluna dos atributos (some a leitura da geometria, exige reenviar os atributos) e blocos de Parquet menores.

## Exportação CSV/GeoJSON (S3.5) e blocos de geometria

Medido em 17/12/2026, `next start` local lendo `data/out` (disco local, **sem rede**; pela rede o custo de ler blocos grandes seria maior).

- **Estimativa contra o arquivo real** (`/api/v1/busca/preview` x `/api/v1/exportar?medir=true`, amostra de 600 linhas reais por recorte):
  - **CSV:** erro de 0,1% a 0,4% em 9 recortes (DF, AC, SP, RJ, AM).
  - **GeoJSON:** erro de 0,1% a 23,6% em 7 recortes (DF, SP, AC), dentro dos 30% do plano. Pior caso: Campinas inteira (2.425 imóveis), −23,6%. O viés vem da cauda longa: poucas geometrias muito grandes dominam os bytes e a amostra as perde; aumentar a amostra de 300 para 600 reduziu o erro do DF de 19% para 8%, mas não o de Campinas.
  - Primeira tentativa (tamanho médio da geometria por município) **falhou**: erros de −82%, +46% e +79% quando o filtro favorecia imóveis grandes ou pequenos. Foi descartada.
- **Problema achado:** GeoJSON de Campinas (2.425 imóveis) levava **21 s**, contra 0,14 s do CSV. Causa: os GeoParquet tinham blocos (row groups) de ~90 MB (SP: 4 blocos de 122.880 linhas; DF e AC: 1 bloco só), e ler qualquer imóvel decodifica o bloco inteiro.
- **Correção no ETL** (`geom_to_geoparquet.py`, `LINHAS_POR_BLOCO = 5000`): SP 78 blocos, AC 11, DF 4. Conteúdo conferido idêntico ao anterior (contagem e hash de código, geometria, condição e área), estatísticas de `cod_car_norm` sem sobreposição, arquivos +0,2% a +1,3%.

| Exportação GeoJSON | Antes | Depois |
|---|---:|---:|
| SP, Campinas, 2.425 imóveis (3,24 MB) | 21,0 s | **2,4 s** |
| SP, capital, até 10.000 | n/m | 1,7 s |
| DF, 5.000 (5,75 MB) | n/m | 1,0 s |
| AC, Rio Branco, 5.000 (3,53 MB) | n/m | 1,4 s |

- **Pendente:** os arquivos `geom/` já publicados no Hugging Face ainda são os de blocos grandes (`manifest.json` local foi regenerado e **difere** do publicado até o reenvio de ~277 MB). Reenvio não feito: depende do Fábio.
- Limites da exportação: padrão 10.000 linhas, máximo 50.000. O tempo na Vercel (limite de duração da função) não foi medido.

### Reenvio da geometria e exportação lendo do Hugging Face (17/12/2026)

- `publish_hf --enviar`: só `geom/` (278 MB) e `manifest.json` mudaram; o resto foi pulado por hash. 35 s. `--verificar` ok (Range e CORS); manifesto publicado idêntico ao local; 35 objetos sem divergência de tamanho (SHA-256 não conferido por download).
- GeoJSON lendo do HF pela rede, `next start` na máquina do Fábio (Brasil), **não** da Vercel:

| Exportação GeoJSON | 1ª vez (a frio) | Repetida |
|---|---:|---:|
| SP, Campinas, 2.425 imóveis (3,24 MB) | 10,1 s | 1,8 s |
| DF, 5.000 (5,75 MB) | 6,7 s | n/m |
| AC, Rio Branco, 5.000 (3,53 MB) | 7,0 s | n/m |
| CSV de Campinas | 0,07 s | |
| Prévia de Campinas | 0,7 s | |

- Leitura: a primeira exportação de GeoJSON por UF paga a abertura dos arquivos e a leitura dos blocos pela rede (6 a 10 s); depois cai para ~2 s. Em função serverless a frio isso se repete. O limite de duração da função na Vercel continua sem medida.

## Mapa (S3.6)

Verificado em 17/12/2026 no navegador, `next start` local, PMTiles lidos do Hugging Face por HTTP Range, mapa de fundo OpenFreeMap (gratuito, sem chave; dependência externa).

- **Regra de zoom conferida no mapa real:** resumo por município abaixo do zoom 10 (DF, AC) e 11 (SP); polígonos a partir daí. Clique num polígono chama `window.open('/imovel/<cod>')` com o código do polígono (verificado com o código `DF-5300108-35C72ADF…`; a ficha responde 200). A abertura da aba foi interceptada por espião de teste: não vi a nova aba abrir de fato.
- **Achado nos dados:** no DF há cadastros **cancelados** com área declarada enorme e geometria sobreposta (três quadros acima de 38 mil ha, o maior com 103.414 ha, num DF de ~576 mil ha), que escurecem o mapa. Decisão de produto: o mapa **oculta cancelados por padrão**, com caixa "Mostrar cadastros cancelados", e o preenchimento fica mais transparente quanto maior a área.
- Resumo por município: 5.563 pontos (mediana das coordenadas), nenhum município sem coordenada, soma 8.273.658 imóveis. O JSON tem 1,0 MB sem compressão.
- Console sem erros da aplicação (só mensagens de uma extensão do navegador).
- **Não testado:** celular (fora de escopo), navegadores além do Chrome, desempenho com muitos polígonos em SP (mais de 100 mil no zoom 14).

## Dicionário e revisão final do site (S3.7 e S3.8)

Verificado em 17/12/2026 no Chrome, `next start` local lendo `data/out` (exceto onde indicado).

- **Dicionário:** `/dicionario` renderiza os 42 campos de `dicionario.json` (cópia em `web/data/`, gravada pelo `perfil.py`; teste falha se divergir de `docs/dicionario.json`). A fonte traz 30 textos de condição, agrupados em 7 categorias.
- **Largura:** sem estouro horizontal em 16 combinações (home, ficha, explorar e dicionário em 1920, 1280, 1024 e 800 px) e no mapa em 1280, 1024 e 800 px, com o painel dentro da área do mapa. Celular está fora do escopo (há só um ajuste básico de CSS, não testado).
- **Console:** sem erros da aplicação nas 5 telas. As únicas mensagens vêm de uma extensão do navegador.
- **Números visíveis por tela:**

| Tela | Número exibido (medido) |
|---|---|
| Busca | versão, 8.273.658 imóveis, CSV da fonte 3,61 GB, Parquet publicado 1,57 GB, leitura em 2 ms |
| Ficha | montada em ~210 ms |
| Explorar | contagem, tamanho estimado CSV/GeoJSON, tamanho real sob demanda, prévia em ~330 ms |
| Mapa | dados do CAR Aberto carregados: 147 KB em 9 pedidos (DF, zoom 12); 285 KB em 16 depois de ir a SP |
| Dicionário | 42 campos, 9,7 KB |

- O tamanho do mapa conta só leituras dos PMTiles e o resumo por município. O mapa de fundo (OpenFreeMap) fica de fora: o navegador não informa o tamanho de recursos de outra origem (a primeira versão mostrava "0 KB", o que era falso).
- **Gancho de teste do mapa (`window.__mapaCar`):** só existe em builds com `NEXT_PUBLIC_DEBUG_MAPA=1`. Verificado no artefato: build normal, 0 arquivos com a string; build de depuração, 1.
- **Não testado:** Firefox/Safari, leitores de tela, desempenho com a rede da Vercel.

## 17/12/2026: changelog mensal (S4.1)

Comando: `python -m car_etl.diff_monthly real|simulado ...`. Saída em `data/staging/mudancas/changelog_AAAA-MM.parquet` mais `.meta.json`.

**Não saiu CSV novo.** `HEAD` na URL da Dataprev em 17/12/2026: ETag `fb332b96…` e `Last-Modified` 15/12/2026 16:40 UTC, iguais aos do arquivo local. Não há segunda carga para comparar, então o `changelog_2026-12` é **simulado**.

### O que o histórico do CSV não dá
O CSV repete os demais campos a cada alteração de condição. Entre os 611.486 códigos com mais de uma linha, o texto da condição varia em **14**, a situação em 2 e a área em 3. O histórico guarda datas de análise, não os valores anteriores; por isso o CSV sozinho não reconstitui mudança de status, condição ou área.

### Simulação pelo WFS (só DF)
- Fontes: `sicar_imoveis_historico_df` (7.042 versões de 4.474 códigos; coleta em série, 1 página, 14 MB, 3 s), a camada atual (GeoParquet) e `data_inscricao` do CSV.
- Janela `(2026-11-17 00:00 UTC, 2026-12-15 16:40:15 UTC]`. **O início é suposição**: o `Last-Modified` da carga de 17/11 não foi guardado. A confirmar.
- Cada versão do WFS tem `dat_criacao`. A transição entre versões consecutivas de um código (histórico + atual) dentro da janela é uma retificação; se a área mudou mais que 0,0001 ha, também gera `area`. `novo` = `data_inscricao` na janela.
- **Não cobre** status (7.031 das 7.042 versões antigas têm `status=RE`, que parece marcar versão substituída, não a situação da época), condição (o histórico não tem) e removidos.

| Tipo | Linhas (DF) |
|---|---|
| novo | 42 |
| retificacao | 29 |
| area | 7 |
| status, condicao, removido | 0 (não cobertos pelo método) |

Conferências: toda mudança de área coincide, no mesmo instante, com uma retificação (0 exceções). 2 transições na janela foram descartadas por pertencerem a códigos que só existem no WFS (1.706 códigos nessa situação no DF). Um código tem versão antiga posterior à atual por 4 s, em 2016 (fora da janela).

### Método real
`comparar_cargas` compara duas pastas de atributos e cobre os cinco tipos mais `removido`. **Verificado só com dados sintéticos** (teste com um código para cada tipo e uma diferença de área abaixo da tolerância); ainda não rodou com duas cargas reais, porque só existe uma.

### API e página `/mudancas` (S4.2)
- `GET /api/v1/mudancas` lê `mudancas/changelog_AAAA-MM.parquet` e o `.meta.json`. Enquanto o arquivo não é publicado, `CAR_MUDANCAS_BASE` aponta a pasta (aqui `data/staging/mudancas`); em produção, sem essa variável, ele é lido de `<CAR_DATA_BASE>/mudancas/`. **Publicar exige copiar o arquivo para `data/out/mudancas/`, regenerar o manifest e rodar `publish_hf --enviar`: não feito, depende do seu pedido.**
- Servidor de produção local (`next build` + `next start`): `/api/v1/mudancas` 145 ms a frio e 7 a 70 ms depois; `mes=2020-01` dá 404; `mes=../x` dá 400. Página em 18 ms de leitura (arquivo de 4 KB; **não medido** com um changelog nacional de dezenas de MB).
- A tela mostra o método numa faixa no topo e "não medido" (não 0) nos tipos que o método não cobre. UF fora da cobertura (ex.: SP) recebe aviso explícito.
- Verificado no navegador a 1707 px: sem estouro horizontal, console só com erro de extensão. **Não verificado a 800 px.**

### Publicação do changelog (S4.2, 17/12/2026)
`mudancas/changelog_2026-12.parquet` (4.294 bytes) e `.meta.json` copiados para `data/out/mudancas/`, manifest regenerado (37 arquivos, `--validar` ok) e `publish_hf --enviar --verificar`: saída 0, 0 ocorrências do token no log, só `mudancas/` foi enviado (o resto tinha hash idêntico). Conferido: manifest publicado (raiz e `2026-12/`) idêntico ao local; tamanho remoto = local; a API lida direto do Hugging Face (`CAR_DATA_BASE=…/main/2026-12`, sem override) passa nos 7 testes de `/mudancas`. SHA-256 dos arquivos publicados não conferido por download.

## 17/12/2026: medidor de economia (S4.3)

Página `/economia` (`web/lib/economia.ts`). **Não é um contador do uso do site**: não há banco de dados (custo zero), então não há como somar acessos reais. A página mede operações-modelo e compara com a alternativa sem a API.

### Metodologia
| Item | Como é obtido |
|---|---|
| Entregue pela API | Bytes do corpo da resposta (JSON da ficha, CSV do recorte), em UTF-8, antes de compressão do servidor. Medido ao vivo a cada visita. |
| Lido dos arquivos | Soma dos intervalos (Range) pedidos aos Parquet durante a operação (`medirLeituras`, escopado por medição). Não é tráfego de rede: não depende de a instância estar quente. Fora da conta: o rodapé do Parquet (metadados), lido uma vez por instância. |
| CSV nacional | `fontes.temas_ambientais_csv.bytes` do manifest: 3.606.715.979 bytes (3,61 GB). |
| Parquet da UF | Tamanho do arquivo no manifest. Comparação informativa: mostra que a economia contra os nossos próprios arquivos é bem menor que contra a fonte. |
| WFS | Soma das páginas GeoJSON da coleta (`web/data/referencias.json`, gerado por `python -m car_etl.referencias`): DF 27.476.213 B (3 páginas), AC 56.265.753 B (7), SP 691.878.147 B (48). É o custo de baixar a UF inteira; o WFS aceita filtro por imóvel, então para uma ficha isolada não seria tão caro quanto o CSV. |
| Mapa | **Registrado, não ao vivo**: 147 KB em 9 pedidos, medido à mão no navegador (DF, zoom 12), gravado como 147.000 B (arredondamento). Os tiles vão do Hugging Face direto ao navegador, sem passar pela API. |
| Fator | Alternativa ÷ entregue, com 3 algarismos significativos. |

### Resultado (servidor local de produção, dados de `data/out`)
| Operação | Entregue | Lido dos arquivos | Contra o CSV nacional | Contra a alternativa menor |
|---|---|---|---|---|
| Ficha `DF-5300108-0000AE72…` | 1,2 KB | 2,1 MB | cerca de 3.050.000× | Parquet de DF (2 MB): 1.680× |
| CSV de Campinas (SP, 2.425 imóveis) | 311,5 KB | 688,6 KB | cerca de 11.600× | Parquet de SP (50,2 MB): 161× |
| Mapa do DF, zoom 12 | 147 KB (registrado) | n/a | n/a | GeoJSON do DF pelo WFS (27,5 MB): 187×; PMTiles do DF (13,5 MB): 92× |

Tempos locais: ficha 270 a 302 ms, recorte 56 ms (**não** são da Vercel; a S4.5 mede de lá).

### Limitações
- O fator contra o CSV nacional é grande porque a alternativa é baixar tudo; quem usasse o Parquet da UF teria uma economia muito menor.
- Na ficha do DF, o servidor lê 2,1 MB para devolver 1,2 KB: o DF é pequeno e o arquivo cabe em poucos blocos. É o mesmo ponto da otimização dos atributos (~880 MB), segurada até a medição na Vercel.
- O WFS não foi comparado em chamada por imóvel (não medido).

## 17/12/2026: medições na Vercel (S4.5)

Alvo: `https://car-aberto.vercel.app` (produção). Script: `python -m car_etl.medir_vercel` (rotas, exportar, carga); resultados brutos em `data/staging/vercel/*.json` (não versionados). Cliente: uma máquina no Brasil, uma conexão HTTP/1.1. `X-Vercel-Id: gru1::iad1`: o pedido entra no edge de São Paulo e **a função roda em `iad1` (Virgínia)**. Bytes "na rede" abaixo são os do fluxo comprimido (gzip), não os do arquivo descomprimido.

### Frio x quente, por rota
Não consegui forçar um *cold start*: "primeiro" é o primeiro pedido de cada rota nesta bateria (pode ter instância aquecida por outro motivo). "Quente" são 5 pedidos seguintes com `_=n` distinto, que furam o CDN e executam a função. Tempo total, em ms.

| Rota | Primeiro | Quentes (CDN MISS) | Mesma URL de novo (CDN) |
|---|---|---|---|
| `/api/v1/imovel/{cod}` | 1.822 | 396 a 729 (mediana 516) | 31 (HIT) |
| `/api/v1/busca/preview` (DF) | 2.068 | 1.079 a 2.834 (mediana 1.270) | 11 (HIT) |
| `/api/v1/busca/preview` (Campinas) | 1.664 | 887 a 1.040 (mediana 953) | 17 (HIT) |
| `/api/v1/exportar` CSV (Campinas) | 1.148 | 462 a 640 (mediana 574) | 594 (MISS: não cacheia) |
| `/api/v1/exportar` GeoJSON (Campinas) | 3.970 | 2.772 a 4.455 (mediana 2.810) | 2.744 (MISS) |

`busca/preview` é a rota mais lenta quando executa (cerca de 1 s): lê os atributos da UF e geometrias de uma amostra. Cai para 11 a 17 ms no CDN.

### Ficha por UF (só pedidos MISS, 20 códigos novos por UF, em série)
| UF | Linhas no arquivo de atributos | p50 | p95 |
|---|---|---|---|
| DF | 19.353 | 380 ms | 541 ms |
| RJ (sem geometria coletada) | 66.670 | 420 ms | 574 ms |
| SP | 438.770 | 460 ms | 579 ms |
| MG (sem geometria coletada) | 1.155.409 | 592 ms | 1.015 ms |

Arquivo 60× maior (DF para MG) custa +56% de latência no p50. Uma ficha de SP lê **4,8 MB** dos arquivos para devolver 1,2 KB (medido no servidor local, `medirLeituras`).

### Carga leve
Fichas de 40 códigos distintos (DF e SP), 4 pedidos simultâneos, todos furando o CDN: **40 de 40 com 200**, 9,5 s no total, **p50 833 ms, p95 2.258 ms, máx 3.109 ms**. A mesma URL 80 vezes (4 simultâneos): 80 HIT, **p50 10 ms, p95 28 ms, máx 85 ms**. É uma carga pequena de propósito: não mostra o comportamento com dezenas de acessos simultâneos nem o de instâncias novas sendo criadas.

### Exportação grande (limite de duração: 60 s, `maxDuration`)
| Formato | UF, limite | Tempo | Resultado |
|---|---|---|---|
| GeoJSON | DF 1.000 / 5.000 | 1,5 s / 1,5 s | 200, 0,2 e 1,3 MB na rede |
| GeoJSON | AC 5.000 / 20.000 / 50.000 | 2,5 s / 7,1 s / 17,1 s | 200, até 7,1 MB |
| GeoJSON | SP 5.000 / 20.000 | 12,4 s / 31,6 s | 200, 1,4 e 5,5 MB |
| GeoJSON | **SP 50.000** | **60,2 s** | **200, mas arquivo cortado** (ver abaixo) |
| CSV | SP 10.000 / 50.000 | 3,9 s / 2,6 s | 200, 0,35 e 1,7 MB na rede |

**Defeito encontrado: truncamento silencioso.** No SP com 50.000, a função chegou aos 60 s depois de já ter enviado `200`. O arquivo baixado tinha 39.962 das 50.000 feições, não terminava em `]}` e era JSON inválido (confirmado ao baixar e parsear). Nenhum aviso para quem baixa.

**Correção (commit `1e26928`, ainda não no ar):** teto de **20.000** linhas em GeoJSON (SP com 20.000 levou 31,6 s; folga de cerca de 2×) e orçamento de 50 s no gerador: GeoJSON fecha como JSON válido com `"truncado": true`, `exportados` e `solicitados`; CSV levanta erro e a conexão cai. O CSV continua em 50.000 (2,6 s medidos). Testado localmente, inclusive com relógio simulado. **Depende de você dar o push; depois é preciso refazer SP 50.000 (esperado: 400) e SP 20.000.**

### Cabeçalhos de cache (segunda chamada à mesma URL)
| Rota | Resultado |
|---|---|
| `manifest`, `busca`, `busca/preview`, `municipio/{ibge}/resumo`, `municipios`, `municipios/mapa`, `mudancas`, `imovel/{cod}` | MISS e depois **HIT** (`s-maxage=86400, stale-while-revalidate=604800` enviado pela aplicação) |
| `exportar` | sempre MISS, por decisão: um GeoJSON truncado com 200 ficaria um dia no CDN |
| Páginas `/mapa`, `/dicionario`, `/privacidade` | estáticas: PRERENDER e depois HIT |
| Páginas `/`, `/imovel/{cod}`, `/explorar`, `/mudancas`, `/economia` | dinâmicas, sem cache (`private, no-store`): home 0,25 a 1,1 s; ficha 0,64 a 1,2 s |

O cliente vê só `Cache-Control: public`: a Vercel consome `s-maxage` e `stale-while-revalidate` no CDN e não os repassa. Quem prova o cache é `X-Vercel-Cache` e `Age`. Nenhum ajuste de `s-maxage` foi necessário. Um HIT isolado do `manifest` e do `municipios` levou 0,28 a 0,43 s (variação de borda; os outros HIT ficaram em 55 a 110 ms) e não foi investigado.

### Decisão: otimização dos ~880 MB dos atributos
**Recomendação: não fazer agora.**
- A latência da ficha quase não depende do tamanho do arquivo: 60× mais linhas custam +56%, e MG (o maior) fica em p50 592 ms. O custo é fixo por pedido (borda, função em `iad1`, rodapé do Parquet e leituras Range ao Hugging Face).
- Quem repete uma consulta recebe do CDN em cerca de 10 ms; o que a otimização atacaria é só o MISS.
- A coluna `geometria_disponivel` poupa uma leitura por ficha, mas RJ (sem checagem de geometria) não saiu mais rápido que DF (com checagem): o ganho não aparece nos números.
- O problema real que as medições acharam foi outro (exportação de GeoJSON), e já tem correção.
- Se um dia valer a pena, a versão barata é só reduzir `ROW_GROUP_SIZE` dos atributos (hoje 20.000 linhas; uma ficha de SP lê 4,8 MB). Não medi o efeito na Vercel, então é hipótese; mudaria a banda lida do Hugging Face, não o formato da API.

### Não medido
Memória da função; cold start real; mais de 4 acessos simultâneos; limites do plano Hobby (cotas de banda e de tempo de função); clientes fora do Brasil; efeito de mover a função para outra região (a função está em `iad1`, o cliente e o edge em São Paulo); os 3 PMTiles servidos pelo Hugging Face ao navegador.
