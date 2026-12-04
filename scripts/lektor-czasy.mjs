// Lektor: czysta logika czasów (bez uruchamiania ffmpeg). Używa jej scripts/lektor.mjs.
import fs from "node:fs";
import path from "node:path";

const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Słowa po wycięciu odcinków: słowo, którego środek leży poza segmentami, wypada;
 * reszta dostaje czasy na osi ściętego audio (przesunięcie o sumę wyciętych odcinków przed nim).
 * `segmenty` = [[od, do], ...] rosnąco (jak z segmentyMowy).
 */
export function przeliczSlowa(slowa, segmenty) {
  const przed = []; // suma długości segmentów przed i-tym
  let suma = 0;
  for (const [a, b] of segmenty) { przed.push(suma); suma += b - a; }
  const wynik = [];
  for (const w of slowa) {
    const mid = (w.start + w.end) / 2;
    const i = segmenty.findIndex(([a, b]) => mid >= a && mid <= b);
    if (i < 0) continue;
    const [a, b] = segmenty[i];
    const t = (x) => r3(przed[i] + Math.min(Math.max(x, a), b) - a);
    wynik.push({ ...w, start: t(w.start), end: t(w.end) });
  }
  return wynik;
}

/**
 * Plik lektora projektu (ścieżka względem projektu, ukośniki /) albo null:
 * audio/lektor.* (najnowszy), potem rolka.voiceover.src, potem proxy/L1_* (pierwszy po nazwie).
 */
export function znajdzLektora(proj) {
  const lista = (d) => { try { return fs.readdirSync(path.join(proj, d)); } catch { return []; } };
  const audio = lista("audio")
    .filter((n) => /^lektor\.[a-z0-9]+$/i.test(n))
    .map((n) => ({ n, t: fs.statSync(path.join(proj, "audio", n)).mtimeMs }))
    .sort((x, y) => y.t - x.t)[0];
  if (audio) return `audio/${audio.n}`;
  try {
    const src = JSON.parse(fs.readFileSync(path.join(proj, "kompozycja", "rolka.json"), "utf8")).voiceover?.src;
    if (src && fs.existsSync(path.join(proj, src))) return String(src).split(path.sep).join("/");
  } catch {}
  const l1 = lista("proxy").filter((n) => /^L1_/i.test(n)).sort()[0];
  return l1 ? `proxy/${l1}` : null;
}

/**
 * Argumenty ffmpeg do sklejenia kawałków lektora (każdy z wyciszeniem `fade` s na brzegach).
 * Graf idzie wprost jako `-filter_complex <graf>` (działa w każdym ffmpeg; `-/filter_complex` wymaga 7+).
 * Wiersz poleceń Windows ma limit 32 767 znaków: graf dłuższy niż GRAF_MAX rzuca błąd z opisem.
 */
export const GRAF_MAX = 30000;
export function argumentyCiecia(we, segmenty, wy, { fade = 0.025 } = {}) {
  if (!segmenty?.length) throw new Error("Brak kawałków mowy do sklejenia.");
  const filtry = segmenty.map(([a, b], i) => {
    const d = b - a, f = r3(Math.min(fade, d / 2));
    return `[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS,afade=t=in:d=${f},afade=t=out:st=${r3(d - f)}:d=${f}[s${i}]`;
  });
  const graf = `${filtry.join(";")};${segmenty.map((_, i) => `[s${i}]`).join("")}concat=n=${segmenty.length}:v=0:a=1[o]`;
  if (graf.length > GRAF_MAX) {
    throw new Error(`Lektor ma za dużo kawałków mowy (${segmenty.length}) na jedno polecenie ffmpeg. Nagraj krótszego lektora albo podziel go na części (do ok. ${Math.floor(GRAF_MAX / 115)} kawałków).`);
  }
  return ["-i", we, "-filter_complex", graf, "-map", "[o]", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wy];
}

/** Zakres cięcia lektora: od 0,15 s przed pierwszym słowem do 0,3 s po ostatnim (bez ciszy na początku i końcu). */
export function zakresLektora(slowa, dl) {
  if (!slowa?.length) return { od: 0, do: r3(dl) };
  return {
    od: r3(Math.max(0, slowa[0].start - 0.15)),
    do: r3(Math.min(dl, slowa[slowa.length - 1].end + 0.3)),
  };
}
