// Código da UF é o começo do código IBGE do município (ex.: 41xxxxx = PR).
// Usado para gravar bairros em data/bairros/<UF>/<codigo-ibge>.json.
const CODIGO_UF = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP", "17": "TO",
  "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE", "29": "BA",
  "31": "MG", "32": "ES", "33": "RJ", "35": "SP",
  "41": "PR", "42": "SC", "43": "RS",
  "50": "MS", "51": "MT", "52": "GO", "53": "DF",
};
export function ufDoCodigo(id) {
  const uf = CODIGO_UF[String(id).slice(0, 2)];
  if (!uf) throw new Error("Código IBGE sem UF conhecida: " + id);
  return uf;
}
