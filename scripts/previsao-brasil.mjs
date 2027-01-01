#!/usr/bin/env node
// Gera a previsão por estado para todos os municípios do Brasil.
// Fonte: Open-Meteo (https://open-meteo.com), sem chave de acesso.
// Uso: node scripts/previsao-brasil.mjs [UF ...]   (sem argumentos, gera todos os estados)
// Saída: data/previsao/<UF>.json com { v: 1, gerado, m: { <id IBGE>: { n, f, p, t } } }
//   n  chuva na última hora (mm)
//   f  chuva somada das próximas 24 h (mm)
//   p  maior chance de chuva nas próximas 24 h (%)
//   t  temperatura agora (°C)
// Não está ligado ao atualizar.yml: teste antes de integrar.

import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const API = "https://api.open-meteo.com/v1/forecast";
const LOTE = 100;          // pontos por chamada
const PAUSA_MS = 1500;     // pausa entre chamadas, para não sobrecarregar a API
const KX = 88, LON0 = -57.8, LAT0 = -22.4, PADU = 20; // mesma projeção do mapa

// Converte a coordenada do mapa de volta para latitude e longitude.
function paraLatLon(x, y) {
  return { lat: LAT0 - (y - PADU) / 100, lon: LON0 + (x - PADU) / KX };
}

async function carregarUF(uf) {
  const txt = await readFile(path.join(RAIZ, "data/brasil/uf", uf + ".json"), "utf8");
  return JSON.parse(txt); // [id, nome, x, y, contorno, uf]
}

async function consultar(pontos) {
  const url = API + "?" + new URLSearchParams({
    latitude: pontos.map((p) => p.lat.toFixed(4)).join(","),
    longitude: pontos.map((p) => p.lon.toFixed(4)).join(","),
    current: "precipitation,temperature_2m",
    hourly: "precipitation,precipitation_probability",
    forecast_days: "2",
    timezone: "auto",
  });
  // Repete em falhas de rede (timeout) e em limite de uso (429), com espera crescente.
  for (let tentativa = 1; tentativa <= 5; tentativa++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (r.ok) {
        const j = await r.json();
        return Array.isArray(j) ? j : [j];
      }
      if (r.status !== 429) throw new Error("Open-Meteo respondeu " + r.status);
    } catch (err) {
      if (tentativa === 5) throw err;
    }
    await new Promise((res) => setTimeout(res, 15000 * tentativa));
  }
  throw new Error("Open-Meteo: sem resposta após 5 tentativas");
}

function resumir(resp) {
  const cur = resp.current || {}, h = resp.hourly || {};
  const i = Math.max(0, (h.time || []).findIndex((t) => t >= (cur.time || "")));
  const soma = (arr, a, b) => (arr || []).slice(a, b).reduce((s, v) => s + (v || 0), 0);
  const prob = Math.max(0, ...((h.precipitation_probability || []).slice(i, i + 24)));
  return {
    n: round(cur.precipitation),
    f: round(soma(h.precipitation, i, i + 24)),
    p: Number.isFinite(prob) ? prob : null,
    t: round(cur.temperature_2m),
  };
}
const round = (v) => (typeof v === "number" ? Math.round(v * 10) / 10 : null);

async function gerarUF(uf) {
  const municipios = await carregarUF(uf);
  const m = {};
  for (let k = 0; k < municipios.length; k += LOTE) {
    const lote = municipios.slice(k, k + LOTE);
    const pontos = lote.map((mu) => paraLatLon(mu[2], mu[3]));
    const respostas = await consultar(pontos);
    lote.forEach((mu, idx) => { m[mu[0]] = resumir(respostas[idx] || {}); });
    await new Promise((res) => setTimeout(res, PAUSA_MS));
  }
  await mkdir(path.join(RAIZ, "data/previsao"), { recursive: true });
  const saida = { v: 1, gerado: new Date().toISOString(), m };
  await writeFile(path.join(RAIZ, "data/previsao", uf + ".json"), JSON.stringify(saida));
  console.log(uf + ": " + Object.keys(m).length + " municípios");
}

const UFS = ["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"];
const escolhidas = process.argv.slice(2).length ? process.argv.slice(2) : UFS;
for (const uf of escolhidas) await gerarUF(uf);
