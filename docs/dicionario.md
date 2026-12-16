# Dicionário de dados (v0, gerado por `python -m car_etl.perfil`)

8.273.658 imóveis (uma linha por imóvel). Descrições de cada campo entram na S1.10.

## Campos

| Campo | Tipo |
|---|---|
| `cod_car_norm` | VARCHAR |
| `uf` | VARCHAR |
| `municipio` | VARCHAR |
| `codigo_ibge` | INTEGER |
| `area_do_imovel` | DOUBLE |
| `registro_car` | VARCHAR |
| `situacao_cadastro` | VARCHAR |
| `condicao_cadastro` | VARCHAR |
| `area_liquida` | DOUBLE |
| `area_remanescente_vegetacao_nativa` | DOUBLE |
| `area_reserva_legal_proposta` | DOUBLE |
| `area_preservacao_permanente` | DOUBLE |
| `area_nao_classificada` | DOUBLE |
| `solicitacao_adesao_pra` | VARCHAR |
| `latitude` | DOUBLE |
| `longitude` | DOUBLE |
| `data_inscricao` | TIMESTAMP WITH TIME ZONE |
| `data_alteracao_condicao_cadastro` | TIMESTAMP WITH TIME ZONE |
| `area_rural_consolidada` | DOUBLE |
| `area_servidao_administrativa` | DOUBLE |
| `tipo_imovel_rural` | VARCHAR |
| `modulos_fiscais` | DOUBLE |
| `area_uso_restrito` | DOUBLE |
| `area_reserva_legal_averbada` | DOUBLE |
| `area_reserva_legal_aprovada_nao_averbada` | DOUBLE |
| `area_pousio` | DOUBLE |
| `data_ultima_retificacao` | TIMESTAMP WITH TIME ZONE |
| `registros_na_fonte` | BIGINT |
| `condicao_norm` | VARCHAR |
| `adesao_pra` | BOOLEAN |
| `analisado_em` | TIMESTAMP WITH TIME ZONE |

## `situacao_cadastro`

| Valor | Imóveis |
|---|---:|
| AT | 7927505 |
| PE | 210386 |
| SU | 135766 |
| RE | 1 |

## `condicao_cadastro`

| Valor | Imóveis |
|---|---:|
| AGUARDANDO ANÁLISE  NÃO PASSÍVEL DE REVISÃO DE DADOS | 4092689 |
| AGUARDANDO ANÁLISE  PASSÍVEL DE REVISÃO DE DADOS | 1787631 |
| REVISADO  AGUARDANDO ACEITE PELO PROPRIETÁRIO/POSSUIDOR | 627371 |
| ANALISADO COM PENDÊNCIAS  AGUARDANDO RETIFICAÇÃO E/OU APRESENTAÇÃO DE DOCUMENTOS | 600864 |
| ANALISADO  EM CONFORMIDADE COM A LEI Nº 12.651/2012 | 455367 |
| ANALISADO  EM CONFORMIDADE COM A LEI Nº 12.651/2012  COM ATIVOS AMBIENTAIS | 188605 |
| ANALISADO  AGUARDANDO REGULARIZAÇÃO AMBIENTAL (LEI Nº 12.651/2012) | 181630 |
| EM ANÁLISE | 106950 |
| REVISADO  AGUARDANDO ANÁLISE DA EQUIPE | 95604 |
| ANALISADO COM PENDÊNCIAS  AGUARDANDO RETIFICAÇÃO | 49686 |
| AGUARDANDO ANÁLISE  APÓS ATENDIMENTO DA NOTIFICAÇÃO | 30375 |
| ANALISADO SEM PENDÊNCIAS | 29143 |
| ANALISADO COM PENDÊNCIAS  AGUARDANDO APRESENTAÇÃO DE DOCUMENTOS | 8497 |
| EM PROCESSO DE REVISÃO DE DADOS | 5819 |
| EM RETIFICAÇÃO DINAMIZADA | 5625 |
| REVISADO  AGUARDANDO ANÁLISE DA REGULARIDADE AMBIENTAL | 5062 |
| ANALISADO  EM REGULARIZAÇÃO AMBIENTAL (LEI Nº 12.651/2012) | 2680 |
| ANALISADO COM PENDÊNCIAS  AGUARDANDO ATENDIMENTO A OUTRAS RESTRIÇÕES | 50 |
| CANCELADO POR DECISÃO ADMINISTRATIVA | 8 |
| ANALISADO  EM REGULARIZAÇÃO AMBIENTAL (LEI Nº 12.651/2012)  COM ATIVOS AMBIENTAIS | 2 |

## `condicao_norm`

| Valor | Imóveis |
|---|---:|
| aguardando_analise | 6011361 |
| analisado_pendencias | 843409 |
| analisado_conforme | 673115 |
| revisado_aguardando_aceite | 627371 |
| em_analise | 112769 |
| retificacao | 5625 |
| cancelado | 8 |

## `tipo_imovel_rural`

| Valor | Imóveis |
|---|---:|
| IRU | 8242858 |
| AST | 27196 |
| PCT | 3604 |

## `solicitacao_adesao_pra`

| Valor | Imóveis |
|---|---:|
| Sim | 4686606 |
| Nao | 3587052 |

## Cobertura de `analisado_em` por ano de inscrição

| Ano | Imóveis | Com data | % |
|---|---:|---:|---:|
| 2014 | 83854 | 13875 | 16.5 |
| 2015 | 579465 | 149711 | 25.8 |
| 2016 | 1082914 | 220628 | 20.4 |
| 2017 | 547072 | 128603 | 23.5 |
| 2018 | 513283 | 150739 | 29.4 |
| 2019 | 731894 | 221469 | 30.3 |
| 2020 | 493001 | 135284 | 27.4 |
| 2021 | 516175 | 328630 | 63.7 |
| 2022 | 546800 | 403161 | 73.7 |
| 2023 | 648723 | 476827 | 73.5 |
| 2024 | 731325 | 564465 | 77.2 |
| 2025 | 878635 | 761054 | 86.6 |
| 2026 | 920517 | 897505 | 97.5 |
