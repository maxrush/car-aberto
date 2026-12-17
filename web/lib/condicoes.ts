// Explicação de cada categoria de `condicao_norm`. Texto do CAR Aberto a partir dos textos originais da fonte
// (etl/mapping/condicao.csv); não é definição oficial. A categoria "outro" só existe se aparecer texto sem mapa.
export const CONDICOES: Record<string, { nome: string; explicacao: string }> = {
  aguardando_analise: { nome: "Aguardando análise", explicacao: "O cadastro ainda aguarda análise. Reúne os textos \"Aguardando análise\" (inclusive após revisão ou atendimento de notificação) e \"Revisado, aguardando análise\"." },
  em_analise: { nome: "Em análise", explicacao: "O cadastro está em análise ou em processo de revisão de dados." },
  analisado_conforme: { nome: "Analisado, em conformidade", explicacao: "O cadastro foi analisado e consta em conformidade com a Lei nº 12.651/2012 (Código Florestal), com ou sem ativos ambientais, ou sem pendências." },
  analisado_pendencias: { nome: "Analisado, com pendências ou em regularização", explicacao: "O cadastro foi analisado e há pendências (retificação, documentos, notificação ou outras restrições) ou o imóvel aguarda ou está em regularização ambiental." },
  revisado_aguardando_aceite: { nome: "Revisado, aguardando aceite", explicacao: "Os dados foram revisados e aguardam aceite pelo proprietário/possuidor." },
  retificacao: { nome: "Em retificação", explicacao: "O cadastro está em retificação dinamizada." },
  cancelado: { nome: "Cancelado", explicacao: "O cadastro foi cancelado (decisão administrativa ou judicial, solicitação do proprietário/possuidor ou alteração na base de municípios)." },
  outro: { nome: "Outro", explicacao: "Texto de condição que o projeto ainda não classificou." },
};
