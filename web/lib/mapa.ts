// Parâmetros do mapa (S3.6). Cores por condicao_norm; zoom a partir do qual cada UF mostra polígonos.
// Os zooms vêm da completude medida nos PMTiles (docs/medicoes.md): DF completo desde o 10, AC perde 11 de 63.374 no 10,
// SP só retém 99,7% no 10 e 99,999% no 11.
export const COR_CONDICAO: Record<string, string> = {
  aguardando_analise: "#8c98a4",
  em_analise: "#e3a21a",
  analisado_conforme: "#2e8b57",
  analisado_pendencias: "#d1603d",
  revisado_aguardando_aceite: "#4f86c6",
  retificacao: "#8e6bbf",
  cancelado: "#2b2b2b",
  outro: "#c4c4c4",
};

export const UFS_COM_POLIGONO: Record<string, { zoomMinimo: number; centro: [number, number]; zoomInicial: number; nome: string }> = {
  DF: { zoomMinimo: 10, centro: [-47.8, -15.78], zoomInicial: 9.5, nome: "Distrito Federal" },
  SP: { zoomMinimo: 11, centro: [-47.06, -22.9], zoomInicial: 10, nome: "São Paulo" },
  AC: { zoomMinimo: 10, centro: [-67.81, -9.97], zoomInicial: 9, nome: "Acre" },
};

export const BRASIL: { centro: [number, number]; zoom: number } = { centro: [-52, -14.5], zoom: 3.6 };
