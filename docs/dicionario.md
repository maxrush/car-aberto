# Dicionário de dados (gerado por `python -m car_etl.perfil`)

8.273.658 imóveis, uma linha por imóvel. Descrições em `etl/mapping/campos.json`; "a confirmar" marca o que a fonte não documenta.

## Campos

| Campo | Tabelas | Tipo | Fonte | Descrição | Exemplo |
|---|---|---|---|---|---|
| `cod_car_norm` | atributos, geometria | VARCHAR | CSV e WFS | Código do imóvel no CAR, no formato UF-IBGE-32 hex. Chave de junção entre as fontes; idêntico nas duas. | DF-5300108-0000AE7221F4458582BE077E36495213 |
| `uf` | atributos, geometria | VARCHAR | CSV e WFS | Sigla da UF do imóvel. | df |
| `municipio` | atributos, geometria | VARCHAR | CSV e WFS | Nome do município. No CSV vem em maiúsculas; no WFS, com capitalização normal. | Brasília |
| `codigo_ibge` | atributos | INTEGER | CSV | Código IBGE do município (7 dígitos). No WFS: cod_municipio_ibge. | 1200013 |
| `area_do_imovel` | atributos | DOUBLE | CSV | Área total do imóvel. Unidade presumida: hectares (a confirmar na documentação oficial). No DF coincide com `area` do WFS (0 diferenças acima de 0,01). | 68.8499 |
| `registro_car` | atributos | VARCHAR | CSV | Código do imóvel como vem no CSV. Igual a cod_car_norm; mantido por constar do contrato de dados. | AC-1200013-001F0594BF9D428F8E9D280171D6C6C8 |
| `situacao_cadastro` | atributos | VARCHAR | CSV | Situação do cadastro. AT, PE e SU aparecem no CSV; o WFS ainda tem CA. Significados oficiais (IN MMA nº 2/2014, art. 51; Res. SFB nº 3/2018): AT ativo, PE pendente, SU suspenso, CA cancelado. RE aparece em 1 imóvel e não tem significado confirmado. | AT |
| `condicao_cadastro` | atributos | VARCHAR | CSV | Condição do cadastro no processo de análise, no texto da fonte (maiúsculas, espaço duplo). 20 valores no CSV. | ANALISADO COM PENDÊNCIAS  AGUARDANDO RETIFICAÇÃO E/OU APRESE |
| `area_liquida` | atributos | DOUBLE | CSV | Área líquida do imóvel. Só preenchida após análise. Unidade presumida: hectares. Definição exata a confirmar. | 68.8499 |
| `area_remanescente_vegetacao_nativa` | atributos | DOUBLE | CSV | Área de remanescente de vegetação nativa. Vazia quando o imóvel não foi analisado. Unidade presumida: hectares. | 21.680353 |
| `area_reserva_legal_proposta` | atributos | DOUBLE | CSV | Área de reserva legal proposta. Unidade presumida: hectares. | 0.0 |
| `area_preservacao_permanente` | atributos | DOUBLE | CSV | Área de preservação permanente (APP). Unidade presumida: hectares. | 0.0 |
| `area_nao_classificada` | atributos | DOUBLE | CSV | Área não classificada nos temas. Unidade presumida: hectares. | 0.0 |
| `solicitacao_adesao_pra` | atributos | VARCHAR | CSV | Se há solicitação de adesão ao Programa de Regularização Ambiental, como na fonte: Sim ou Nao. | Sim |
| `latitude` | atributos | DOUBLE | CSV | Latitude do imóvel, em graus. Sistema de referência não informado na fonte (a confirmar). | -9.92906654 |
| `longitude` | atributos | DOUBLE | CSV | Longitude do imóvel, em graus. Sistema de referência não informado na fonte (a confirmar). | -67.09328773 |
| `data_inscricao` | atributos | TIMESTAMP WITH TIME ZONE | CSV | Data e hora da inscrição do imóvel no CAR. UTC (a fonte traz horário de Brasília). No WFS: dat_criacao. | 2016-08-04 02:06:29.500000+00:00 |
| `data_alteracao_condicao_cadastro` | atributos | TIMESTAMP WITH TIME ZONE | CSV | Data e hora da última alteração da condição. Vazia em cerca de 46% dos imóveis, sobretudo nos inscritos até 2020. UTC. | None |
| `area_rural_consolidada` | atributos | DOUBLE | CSV | Área rural consolidada. Unidade presumida: hectares. | 47.169525 |
| `area_servidao_administrativa` | atributos | DOUBLE | CSV | Área de servidão administrativa. Unidade presumida: hectares. | 0.0 |
| `tipo_imovel_rural` | atributos | VARCHAR | CSV | Tipo do imóvel: IRU (Imóvel Rural), AST (Assentamento da Reforma Agrária) ou PCT (Povos e Comunidades Tradicionais), conforme o Sicar. No WFS: tipo_imovel. | IRU |
| `modulos_fiscais` | atributos | DOUBLE | CSV | Área do imóvel em módulos fiscais. No WFS: m_fiscal. | 0.6885 |
| `area_uso_restrito` | atributos | DOUBLE | CSV | Área de uso restrito. Unidade presumida: hectares. | 0.0 |
| `area_reserva_legal_averbada` | atributos | DOUBLE | CSV | Área de reserva legal averbada. Unidade presumida: hectares. | 0.0 |
| `area_reserva_legal_aprovada_nao_averbada` | atributos | DOUBLE | CSV | Área de reserva legal aprovada e não averbada. Unidade presumida: hectares. | 0.0 |
| `area_pousio` | atributos | DOUBLE | CSV | Área em pousio. Unidade presumida: hectares. | 0.0 |
| `data_ultima_retificacao` | atributos | TIMESTAMP WITH TIME ZONE | CSV | Data e hora da última retificação. Vazia em 0 imóveis. UTC. | 2016-08-04 02:06:29.500000+00:00 |
| `registros_na_fonte` | atributos | BIGINT | derivado | Quantas linhas o código tinha no CSV, que traz uma linha por alteração de condição. O projeto mantém só a mais recente. | 1 |
| `condicao_norm` | atributos, geometria | VARCHAR | derivado | Condição agrupada em categorias. Agrupamento feito pelo projeto, não pela fonte. | aguardando_analise |
| `adesao_pra` | atributos | BOOLEAN | derivado | Mesmo dado em booleano. Indica solicitação de adesão, não adesão concluída. | True |
| `analisado_em` | atributos | TIMESTAMP WITH TIME ZONE | derivado | Mesmo valor, usado no filtro 'analisado desde'. Não significa que o imóvel foi analisado: depende só da data de alteração da condição. | None |
| `possivel_deficit_rl` | atributos | BOOLEAN | derivado | Indicador preliminar baseado em dados declaratórios: verdadeiro se o imóvel tem mais de 4 módulos fiscais e a RL declarada (proposta + averbada + aprovada não averbada) é menor que 20% da área. Nulo se faltar dado. Piso conservador; não substitui análise ambiental nem diferencia biomas. Fórmula na seção abaixo. | False |
| `cod_imovel` | geometria | VARCHAR | WFS | Código do imóvel como vem no WFS. Igual a cod_car_norm. | DF-5300108-0000AE7221F4458582BE077E36495213 |
| `status_imovel` | geometria | VARCHAR | WFS | Situação do cadastro (AT, PE, SU, CA; no histórico também RE). Equivale a situacao_cadastro. | AT |
| `dat_criacao` | geometria | TIMESTAMP WITH TIME ZONE | WFS | Data e hora de criação do cadastro, em UTC. Equivale a data_inscricao. | 2019-05-14 22:30:08.576000+00:00 |
| `data_atualizacao` | geometria | TIMESTAMP WITH TIME ZONE | WFS | Data da última atualização. Só existe na camada atual (não no histórico) e pode ser nula. | 2021-08-25 14:06:51.287000+00:00 |
| `area` | geometria | DOUBLE | WFS | Área do imóvel. Equivale a area_do_imovel. | 9.8043 |
| `condicao` | geometria | VARCHAR | WFS | Condição do cadastro, em outra grafia que a do CSV (ex.: 'Aguardando análise'). Mapeada para condicao_norm (etl/mapping/condicao.csv). | Aguardando análise |
| `cod_municipio_ibge` | geometria | INTEGER | WFS | Código IBGE do município. Equivale a codigo_ibge. | 5300108 |
| `m_fiscal` | geometria | DOUBLE | WFS | Módulos fiscais. Equivale a modulos_fiscais. | 1.9609 |
| `tipo_imovel` | geometria | VARCHAR | WFS | Tipo do imóvel. Equivale a tipo_imovel_rural. | IRU |
| `geometry` | geometria | VARCHAR | WFS | Contorno do imóvel (MultiPolygon, EPSG:4674, ordem lon/lat). Existe só para as UFs coletadas. | MULTIPOLYGON (((-47.79738734 -15.96258249, -47.79639143 -15. |

## Fórmula de `possivel_deficit_rl`

> **Indicador preliminar baseado em dados declaratórios.** Usa piso conservador de 20% da área e não substitui análise ambiental nem diferencia biomas (na Amazônia Legal a exigência de RL é maior). Não é conclusão jurídica sobre o imóvel.

- `RL declarada` = `area_reserva_legal_proposta` + `area_reserva_legal_averbada` + `area_reserva_legal_aprovada_nao_averbada` (o que for nulo conta zero; nula se as três forem nulas). Somar nunca aponta déficit onde a soma o cobre; a fonte não traz coluna de "RL a recompor".
- `possivel_deficit_rl` = `modulos_fiscais > 4` **e** `RL declarada < 20% × area_do_imovel`.
- Nulo se faltar `modulos_fiscais`, `area_do_imovel` (ou ela for 0) ou toda a RL.
- Unidades presumidas em hectares (a confirmar); a fórmula só compara áreas entre si.

| Valor | Imóveis |
|---|---:|
| verdadeiro | 200918 |
| falso | 8041312 |
| nulo | 31428 |

## Valores de `situacao_cadastro`

| Valor | Imóveis |
|---|---:|
| AT | 7927505 |
| PE | 210386 |
| SU | 135766 |
| RE | 1 |

## Valores de `condicao_cadastro`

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

## Valores de `condicao_norm`

| Valor | Imóveis |
|---|---:|
| aguardando_analise | 6011361 |
| analisado_pendencias | 843409 |
| analisado_conforme | 673115 |
| revisado_aguardando_aceite | 627371 |
| em_analise | 112769 |
| retificacao | 5625 |
| cancelado | 8 |

## Valores de `tipo_imovel_rural`

| Valor | Imóveis |
|---|---:|
| IRU | 8242858 |
| AST | 27196 |
| PCT | 3604 |

## Valores de `solicitacao_adesao_pra`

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
