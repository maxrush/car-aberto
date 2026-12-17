# Contrato de dados (do plano; ainda não implementado por inteiro)

## 5. Contrato de dados

### 5.1 Identificadores
- `cod_imovel` / `registro_car`: código original da fonte.
- **`cod_car_norm`** (chave de junção): `UF-COD_IBGE-` + últimos 32 hex em maiúsculas. Ex.: `DF-5300108-0000AE7221F4458582BE077E36495213` e `DF-5300108-5FBFB1A26CE9421AAB5CB63C5F091B1D` viram `DF-5300108-` + 32 hex. **[NÃO VERIFICADO]** se os 32 hex são únicos e estáveis entre as fontes; medir na S1.9.
- `cod_municipio_ibge` / `codigo_ibge`: inteiro de 7 dígitos.
- `uf`: sigla de 2 letras, maiúscula.

### 5.2 Tabelas publicadas
| Tabela / arquivo | Origem | Partição | Campos principais | Tamanho |
|---|---|---|---|---|
| `atributos/uf=<UF>/part.parquet` | CSV Temas | UF (e opcionalmente município em row groups ordenados) | `cod_car_norm, registro_car, uf, municipio, codigo_ibge, area_do_imovel, situacao_cadastro, condicao_cadastro, condicao_norm, area_liquida, area_remanescente_vegetacao_nativa, area_reserva_legal_proposta, area_reserva_legal_averbada, area_reserva_legal_aprovada_nao_averbada, area_preservacao_permanente, area_nao_classificada, area_rural_consolidada, area_servidao_administrativa, area_uso_restrito, area_pousio, solicitacao_adesao_pra, adesao_pra, latitude, longitude, data_inscricao, data_alteracao_condicao_cadastro, analisado_em, data_ultima_retificacao, tipo_imovel_rural, modulos_fiscais, possivel_deficit_rl` | Nacional **[ESTIMATIVA]** 0,5 a 1 GB em zstd (a proposta estima isso) |
| `geom/uf=<UF>/imoveis.parquet` (GeoParquet) | WFS `sicar_imoveis_<uf>` | UF | `cod_car_norm, cod_imovel, status_imovel, dat_criacao, data_atualizacao, area, condicao, condicao_norm, uf, municipio, cod_municipio_ibge, m_fiscal, tipo_imovel, geometry` | DF **[ESTIMATIVA]** poucos MB. SP **[ESTIMATIVA]** dezenas a poucas centenas de MB |
| `tiles/uf=<UF>.pmtiles` | GeoParquet | UF | `cod_car_norm, condicao_norm, area` | **[ESTIMATIVA]** DF pequeno; SP dezenas de MB |
| `indice/codigos.parquet` | junção | ordenado por `cod_car_norm` | `cod_car_norm, uf, codigo_ibge` | **[ESTIMATIVA]** dezenas de MB para 8,6 milhões |
| `municipios/resumo.parquet` | agregação | nacional | `codigo_ibge, uf, municipio, total_imoveis, por_status, por_condicao_norm, area_total, analisados_ultimo_mes, possivel_deficit_rl, adesao_pra` | **[ESTIMATIVA]** poucos MB |
| `mudancas/changelog_AAAA-MM.parquet` | diff | mês | `cod_car_norm, uf, codigo_ibge, tipo_mudanca, campo, valor_antes, valor_depois, data_evento, mes, metodo` (`tipo_mudanca`: novo, status, condicao, area, retificacao, removido; `metodo`: real ou simulado) | **[ESTIMATIVA]** dezenas de MB. Vem com `changelog_AAAA-MM.meta.json` (método, janela, tipos cobertos). Gerado em `data/staging/mudancas/` e só entra em `data/out` e no manifest quando for publicado |
| `dicionario.json` | gerado + revisão | n/a | campos, tipos, descrições, valores de domínio | KB |
| `manifest.json` | gerado | versão AAAA-MM | fontes, ETag, Last-Modified, data da carga, arquivos, tamanhos, SHA-256, contagens | KB |

### 5.3 Domínios conhecidos
- `status_imovel` / `situacao_cadastro`: `AT` (ativo), `PE` (pendente), `SU` (suspenso), `CA` (cancelado), segundo a proposta. No histórico apareceu `RE` **[VERIFICADO na amostra]**; confirmar o significado.
- `tipo_imovel`: `IRU`, `AST`, `PCT`.
- `condicao_norm`: aguardando_analise, em_analise, analisado_conforme, analisado_pendencias, revisado_aguardando_aceite, retificacao, cancelado, outro. A tabela de mapeamento fica em `etl/mapping/condicao.csv`.

### 5.4 Cadência de atualização
- **Mensal.** O CSV oficial é mensal; a versão atual é de 17/11/2026. **[NÃO VERIFICADO]** o dia exato em que sai a próxima versão. Checar com `HEAD` (ETag/Last-Modified) uma vez por semana.
- O WFS parece ser atualizado com mais frequência **[NÃO VERIFICADO]**. No protótipo, a geometria é coletada uma vez por UF.
- A execução é local. O cron do GitHub Actions fica desligado até haver cota.

### 5.5 LGPD
- Não há nome, CPF nem CNPJ em nenhuma tabela. O arquivo de proprietários nunca é baixado.
- Publicar só o que já é público, com atribuição à fonte.
