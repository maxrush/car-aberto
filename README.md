# CAR Aberto

Camada leve de dados do Cadastro Ambiental Rural (CAR). Protótipo para o Desafio 3 do InovaCAR (Enap).
Uma vez por mês um ETL lê as bases públicas oficiais e gera arquivos leves (Parquet, GeoParquet, PMTiles),
que serão servidos por uma API e um site com filtros antes do download.

**Estado atual:** CSV nacional em Parquet por UF, geometria de DF, SP e AC, indicadores, índice de códigos, manifest,
PMTiles e script de publicação (modo seco). API, site e publicação ainda não existem.

## Fontes

- CSV "Temas Ambientais" do Sicar (Dataprev, via dados.gov.br), licença CC-BY. Fonte: Sicar/MGI.
- WFS público do Sicar: <https://geoserver.car.gov.br/geoserver/sicar/wfs>.

Não usamos `consulta.car.gov.br` (tem captcha) nem o arquivo de proprietários/posseiros.

## Como rodar

Requer Python 3.11 ou mais novo.

```bash
python -m venv .venv
.venv/Scripts/python -m pip install -e "./etl[test]"      # Linux: .venv/bin/python
.venv/Scripts/python -m car_etl.download_temas              # 3,6 GB, retomável
.venv/Scripts/python -m car_etl.temas_to_parquet
.venv/Scripts/python -m car_etl.perfil                      # docs/dicionario.md e .json
.venv/Scripts/python -m car_etl.medir                       # recorte de município x CSV nacional
.venv/Scripts/python -m car_etl.wfs_collect --uf df
.venv/Scripts/python -m car_etl.geom_to_geoparquet --uf df   # corrige geometrias inválidas
.venv/Scripts/python -m car_etl.indicators                  # possivel_deficit_rl (preliminar) nas partições
.venv/Scripts/python -m car_etl.index_codes                 # índice por hex (não publicado); --buscar CODIGO
.venv/Scripts/python -m car_etl.tiles --uf df               # PMTiles sem Linux (GDAL do DuckDB)
.venv/Scripts/python -m car_etl.tiles_check data/out/tiles/uf=df.pmtiles
.venv/Scripts/python -m car_etl.manifest                    # gera e valida data/out/manifest.json
.venv/Scripts/python -m car_etl.publish_hf                  # modo seco: só mostra o plano
.venv/Scripts/python -m pytest etl/tests
```

Os dados ficam em `data/`, que não é versionado. O WFS é instável: se a coleta cair, rode o mesmo comando
de novo e ela continua das páginas que já estão salvas.

## LGPD

Não coletamos nome, CPF nem CNPJ. Publicamos apenas dados que já são públicos, com atribuição à fonte.

## Licença

[GNU AGPL-3.0](LICENSE).

## Contato

A definir antes de o repositório se tornar público.
