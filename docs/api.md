# API v1

**Implementada em `web/` (S2.7 e S2.8), só local:** `/imovel/{cod}`, `/busca`, `/municipio/{ibge}/resumo`, `/manifest`. Contrato em `web/public/openapi.json`, página `/api-docs` (Swagger UI empacotado, sem CDN). `/busca/preview`, `/exportar`, `/mudancas` e `/dicionario` ainda não existem. Rodar: `cd web && npm install && npm run dev` (lê `../data/out`; para ler do Hugging Face, `CAR_DATA_BASE=https://huggingface.co/datasets/<repo>/resolve/main/<AAAA-MM>`). Testes: `npm test`.

Diferenças em relação à especificação abaixo: `/busca` exige `uf` ou `mun` (e `mun` para BA e MG); nomes de município vêm como na fonte (caixa alta); campos extras `avisos`, `uf` e `codigo_ibge` nos itens.

---


## 6. API v1

Base: `https://<projeto>.vercel.app/api/v1`. Tudo é `GET`, público, sem chave, com JSON em UTF-8 e cache de CDN (`Cache-Control: public, s-maxage=86400, stale-while-revalidate=604800`). Limite padrão de 100 itens por página, máximo de 1.000.

| Endpoint | Parâmetros | Descrição |
|---|---|---|
| `/imovel/{cod}` | `cod` em qualquer um dos dois formatos | Ficha completa do imóvel |
| `/busca` | `uf`, `mun` (IBGE), `tipo`, `status`, `condicao` (condicao_norm), `area_min`, `area_max`, `mf_min`, `mf_max`, `analisado_desde` (AAAA-MM-DD), `deficit_rl` (true/false), `pra` (true/false), `page`, `limit`, `formato` (json/csv) | Lista filtrada, sempre com `total` |
| `/busca/preview` | mesmos filtros de `/busca` | Só contagem e tamanho estimado por formato, antes do download |
| `/municipio/{ibge}/resumo` | n/a | Agregados do município |
| `/exportar` | mesmos filtros + `formato` (csv/geojson/geoparquet) | Recorte para download. `limite` máximo: **50.000 em CSV e 20.000 em GeoJSON** (medido na Vercel; acima disso a função estoura os 60 s). Nunca é cacheado pelo CDN. Se passar de 50 s, o GeoJSON fecha como JSON válido com `"truncado": true` e o CSV é interrompido com erro de conexão |
| `/mudancas` | `mes` (AAAA-MM), `uf`, `municipio` (IBGE, exige `uf`), `tipo` (novo, status, condicao, area, retificacao, removido; filtra só a lista), `limite` (1 a 1000, padrão 100) | O que mudou no mês: contagem por tipo, por UF ou município, lista recente e **`metodo` (real ou simulado)**. UF fora de `ufs_cobertas` volta zerada com aviso ("não medido"). Hoje: só o `changelog_2026-12` do DF, **simulado** |
| `/dicionario` | n/a | Dicionário em JSON |
| `/manifest` | n/a | Versão dos dados, datas e arquivos |

**Exemplo: `GET /api/v1/imovel/DF-5300108-0000AE7221F4458582BE077E36495213`**
```json
{
  "cod_car_norm": "DF-5300108-0000AE7221F4458582BE077E36495213",
  "uf": "DF", "municipio": "Brasília", "codigo_ibge": 5300108,
  "status": "AT", "condicao": "Aguardando análise", "condicao_norm": "aguardando_analise",
  "tipo_imovel": "IRU", "area_ha": 9.8043, "modulos_fiscais": 1.9609,
  "temas": {"vegetacao_nativa_ha": 0.0, "reserva_legal_proposta_ha": 0.0, "app_ha": 0.0},
  "adesao_pra": false, "possivel_deficit_rl": false,
  "datas": {"inscricao": "2019-05-14", "ultima_retificacao": null, "alteracao_condicao": null},
  "geometria_disponivel": true,
  "fonte": {"atributos": "CSV Temas Ambientais, dados.gov.br (17/11/2026)", "geometria": "WFS Sicar"},
  "versao_dados": "2026-11"
}
```
*(Os valores de temas são ilustrativos.)*

**Exemplo: `GET /api/v1/busca?mun=3509502&analisado_desde=2026-11-01&limit=2`**
```json
{
  "total": 37,
  "page": 1, "limit": 2,
  "filtros": {"mun": 3509502, "analisado_desde": "2026-11-01"},
  "itens": [
    {"cod_car_norm": "SP-3509502-...", "municipio": "Campinas", "status": "AT",
     "condicao_norm": "analisado_pendencias", "area_ha": 12.4, "analisado_em": "2026-11-03"}
  ],
  "versao_dados": "2026-11"
}
```
*(Números ilustrativos; substituir pelos reais.)*

**Exemplo: `GET /api/v1/busca/preview?uf=SP&mun=3509502&deficit_rl=true`**
```json
{"total": 128, "tamanho_estimado_bytes": {"csv": 24000, "geojson": 410000},
 "comparacao": {"base_nacional_csv_bytes": 3594760858}}
```

**Exemplo: `GET /api/v1/municipio/5300108/resumo`**
```json
{"codigo_ibge": 5300108, "uf": "DF", "municipio": "Brasília", "total_imoveis": 21055,
 "por_status": {"AT": 0, "PE": 0}, "por_condicao_norm": {"aguardando_analise": 0},
 "analisados_ultimo_mes": 0, "versao_dados": "2026-11"}
```
*(O total de 21.055 vem do WFS [VERIFICADO]; os demais valores devem ser calculados.)*

Erros: `400` para parâmetro inválido, `404` para código inexistente, `413` quando o recorte passa do limite de exportação, `503` quando os dados publicados estão indisponíveis. Sempre em `{"erro": "...", "detalhe": "..."}`.
