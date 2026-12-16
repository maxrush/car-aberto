# Arquitetura

```
CSV Temas Ambientais (Dataprev) --\
                                    ETL local (Python + DuckDB) -> Parquet / GeoParquet / PMTiles
WFS do Sicar (geometria) ----------/                                  |
                                                                  CDN gratuita -> API (Vercel) -> site e mapa
```

Implementado até agora: coleta do WFS e conversão para GeoParquet.
