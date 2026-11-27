// Dziennik kosztów Claude: każda rozmowa z panelu (claudeZadanie w panel/server.mjs) i każda ocena (scripts/claude-json.mjs)
// dopisuje jedną linię do 01_PROJEKTY/_koszty-ai.jsonl (poza gitem). Koszt to total_cost_usd z Claude Code: przy logowaniu
// kontem Claude to równowartość cen API (zużycie limitu konta), przy kluczu API prawdziwy koszt.
// Wpis: { data, zrodlo: "rozmowa"|"ocena", rodzaj (autopilot|asystent|pomysl|recenzent|turniej-hookow…), projekt, pomysl,
//         koszt_usd, tury, czas_s, model, tokeny: { wejscie, zapis, odczyt, wyjscie } }.
// Bez zależności (claude-json.mjs celowo nie importuje lib.mjs). Podsumowanie: podsumowanieKosztow() (panel: ⚙ Opcje > 💰 Koszty AI).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PLIK_KOSZTOW = path.join(ROOT, "01_PROJEKTY", "_koszty-ai.jsonl");

/** Wpis z wyniku Claude Code (obiekt "result" z -p --output-format json/stream-json). Błędy zapisu nie przerywają pracy. */
export function zapiszKoszt(j, { zrodlo, rodzaj, projekt = null, pomysl = null } = {}) {
  if (!j || typeof j.total_cost_usd !== "number") return null;
  const u = j.usage || {};
  const w = {
    data: new Date().toISOString(), zrodlo, rodzaj: rodzaj || "inne", projekt: projekt || null, pomysl: pomysl || null,
    koszt_usd: Math.round(j.total_cost_usd * 10000) / 10000, tury: j.num_turns ?? null, czas_s: j.duration_ms ? Math.round(j.duration_ms / 1000) : null,
    model: Object.keys(j.modelUsage || {}).join(",") || null,
    tokeny: { wejscie: u.input_tokens || 0, zapis: u.cache_creation_input_tokens || 0, odczyt: u.cache_read_input_tokens || 0, wyjscie: u.output_tokens || 0 },
  };
  try { fs.mkdirSync(path.dirname(PLIK_KOSZTOW), { recursive: true }); fs.appendFileSync(PLIK_KOSZTOW, JSON.stringify(w) + "\n"); } catch {}
  return w;
}

export function wczytajKoszty() {
  try { return fs.readFileSync(PLIK_KOSZTOW, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); }
  catch { return []; }
}

/** { miesiac: "RRRR-MM", suma, wg_rodzaju: {rodzaj: {suma, ile}}, wg_rolki: [{projekt, suma, ile}], ostatnie: [...], razem_wszystko, od } */
export function podsumowanieKosztow(miesiac = new Date().toISOString().slice(0, 7)) {
  const W = wczytajKoszty();
  const M = W.filter((w) => String(w.data).startsWith(miesiac));
  const r2 = (x) => Math.round(x * 100) / 100;
  const grupuj = (klucz) => {
    const g = {};
    for (const w of M) { const k = w[klucz] || "—"; g[k] = g[k] || { suma: 0, ile: 0 }; g[k].suma += w.koszt_usd; g[k].ile++; }
    return Object.entries(g).map(([k, v]) => ({ [klucz]: k, suma: r2(v.suma), ile: v.ile, srednio: r2(v.suma / v.ile) })).sort((a, b) => b.suma - a.suma);
  };
  return {
    miesiac, suma: r2(M.reduce((s, w) => s + w.koszt_usd, 0)), ile: M.length,
    wg_rodzaju: grupuj("rodzaj"), wg_rolki: grupuj("projekt").filter((x) => x.projekt !== "—").slice(0, 15),
    ostatnie: W.slice(-20).reverse(), razem_wszystko: r2(W.reduce((s, w) => s + w.koszt_usd, 0)), od: W[0]?.data || null,
  };
}
