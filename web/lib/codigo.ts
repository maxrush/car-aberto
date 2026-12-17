import { ErroApi } from "./http";

const REGEX = /^([A-Z]{2})-(\d{7})-([0-9A-F]{32})$/;

// O código do WFS (cod_imovel) e o do CSV (registro_car) são idênticos; normalizar só valida o formato e padroniza a caixa.
export function normalizar(cod: string): { cod: string; uf: string; ibge: number } {
  const c = decodeURIComponent(cod).trim().toUpperCase();
  const m = REGEX.exec(c);
  if (!m) throw new ErroApi(400, "Código fora do formato UF-IBGE(7)-32HEX.", "Exemplo: DF-5300108-0000AE7221F4458582BE077E36495213");
  return { cod: c, uf: m[1], ibge: Number(m[2]) };
}

export const UF_POR_IBGE: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE",
  "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP",
  "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT", "52": "GO", "53": "DF",
};
export const UFS = new Set(Object.values(UF_POR_IBGE));
