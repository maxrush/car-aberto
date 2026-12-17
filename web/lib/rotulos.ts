// Rótulos em português de todos os campos da ficha. O teste da ficha falha se a API ganhar um campo sem rótulo.
export const ROTULOS: Record<string, string> = {
  cod_car_norm: "Código do imóvel no CAR",
  uf: "UF",
  municipio: "Município",
  codigo_ibge: "Código IBGE do município",
  status: "Situação do cadastro",
  condicao: "Condição do cadastro (texto da fonte)",
  condicao_norm: "Condição agrupada (CAR Aberto)",
  tipo_imovel: "Tipo do imóvel",
  area_ha: "Área do imóvel",
  modulos_fiscais: "Área em módulos fiscais",
  adesao_pra: "Solicitação de adesão ao PRA",
  possivel_deficit_rl: "Possível déficit de reserva legal (indicador preliminar)",
  geometria_disponivel: "Geometria (polígono) disponível",
  versao_dados: "Versão dos dados",
};

export const ROTULOS_TEMAS: Record<string, string> = {
  vegetacao_nativa_ha: "Vegetação nativa remanescente",
  app_ha: "Área de Preservação Permanente (APP)",
  reserva_legal_proposta_ha: "Reserva legal proposta",
  reserva_legal_averbada_ha: "Reserva legal averbada",
  reserva_legal_aprovada_nao_averbada_ha: "Reserva legal aprovada e não averbada",
  area_liquida_ha: "Área líquida",
  area_rural_consolidada_ha: "Área rural consolidada",
  area_uso_restrito_ha: "Área de uso restrito",
  area_servidao_administrativa_ha: "Área de servidão administrativa",
  area_pousio_ha: "Área em pousio",
  area_nao_classificada_ha: "Área não classificada",
};

export const ROTULOS_DATAS: Record<string, string> = {
  inscricao: "Inscrição no CAR",
  ultima_retificacao: "Última retificação",
  alteracao_condicao: "Última alteração da condição (análise)",
};

export const ROTULOS_FONTE: Record<string, string> = { atributos: "Fonte dos atributos", geometria: "Fonte da geometria" };

// Significado conforme a proposta do projeto; a fonte não documenta (a confirmar).
export const STATUS: Record<string, string> = { AT: "Ativo", PE: "Pendente", SU: "Suspenso", CA: "Cancelado" };
export const TIPOS: Record<string, string> = {
  IRU: "IRU (provável: imóvel rural)",
  AST: "AST (provável: assentamento)",
  PCT: "PCT (provável: povos e comunidades tradicionais)",
};
