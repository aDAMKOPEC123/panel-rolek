// Look marki: tabela kolorów (LUT 3D .cube) liczona w kodzie i nakładana przez ffmpeg lut3d przy normalizacji.
// Look = krzywa jasności + nasycenie (zawsze ≤ 1) + balans + lekkie zabarwienie cieni i świateł (np. kolorami marki).
// Barwy skóry (obszar odcieni skóry w YCbCr) są chronione: dostają jasność jak reszta kadru, ale odcień i nasycenie
// zostają z nagrania (config.obraz.ochrona_skory 0-1, domyślnie 0,85). Nasycenie nie rośnie: chroma wyniku jest
// przycinana do chromy wejścia, tylko prawie szare miejsca mogą dostać lekki ton looku (TON_MAX). Bez zależności od Node w funkcjach liczących (testy, podgląd w panelu).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const OCHRONA_DOMYSLNA = 0.85;
export const TON_MAX = 0.04; // chroma tonu, jaki look może dać prawie szarym miejscom (ściana, ręcznik)

// Looki: krzywa [[we, wy]] (0-1, rosnąca), nasycenie ≤ 1, balans [r, g, b] (wzmocnienia), tony { cienie, swiatla, sila }.
export const LOOKI = {
  "jasny-premium": { nazwa: "Jasny premium", opis: "podbite światła, podniesiona czerń, mniej koloru, lekko ciepło (dotychczasowy look)",
    krzywa: [[0, 0.045], [0.25, 0.29], [0.6, 0.65], [1, 0.98]], nasycenie: 0.93, balans: [1.015, 1, 0.985] },
  "cieply-naturalny": { nazwa: "Ciepły naturalny", opis: "przytulnie, jak światło z okna po południu",
    krzywa: [[0, 0.03], [0.5, 0.52], [1, 0.99]], nasycenie: 0.97, balans: [1.03, 1, 0.96] },
  "chlodny-czysty": { nazwa: "Chłodny czysty", opis: "sterylnie i świeżo: gabinet medyczny, stomatologia, podologia",
    krzywa: [[0, 0.03], [0.5, 0.51], [1, 1]], nasycenie: 0.95, balans: [0.98, 1, 1.03] },
  "z-marki": { nazwa: "Z kolorów marki", opis: "cienie lekko w kolorze tekstu marki, światła w kolorze akcentu",
    krzywa: [[0, 0.035], [0.5, 0.52], [1, 0.985]], nasycenie: 0.95, balans: [1, 1, 1], tony: { z_marki: true, sila: 0.07 } },
  neutralny: { nazwa: "Neutralny", opis: "bez zmiany kolorów, tylko delikatnie jaśniejsze cienie",
    krzywa: [[0, 0.02], [0.5, 0.505], [1, 1]], nasycenie: 1, balans: [1, 1, 1] },
};

const zakres = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const hex = (h) => { const m = String(h || "").trim().match(/^#?([0-9a-f]{6})$/i); if (!m) return null; const n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

// BT.709, pełny zakres: Y 0-1, Cb/Cr -0,5..0,5
export function doYCbCr([r, g, b]) {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [y, (b - y) / 1.8556, (r - y) / 1.5748];
}
export function zYCbCr([y, cb, cr]) {
  const r = y + 1.5748 * cr, b = y + 1.8556 * cb;
  return [r, (y - 0.2126 * r - 0.0722 * b) / 0.7152, b];
}

/** Krzywa monotoniczna (PCHIP) przez punkty [[x, y]]. */
export function krzywa(pkt) {
  const p = [...pkt].sort((a, b) => a[0] - b[0]);
  const n = p.length, h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h.push(p[i + 1][0] - p[i][0]); d.push((p[i + 1][1] - p[i][1]) / h[i]); }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
  }
  return (x) => {
    if (x <= p[0][0]) return p[0][1] + m[0] * (x - p[0][0]);
    if (x >= p[n - 1][0]) return p[n - 1][1] + m[n - 1] * (x - p[n - 1][0]);
    let i = 0; while (x > p[i + 1][0]) i++;
    const t = (x - p[i][0]) / h[i], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h[i] * m[i + 1];
  };
}

/**
 * Waga skóry 0-1 dla koloru RGB (0-1): odcień w płaszczyźnie CbCr w obszarze skóry (od jasnej różowej do ciemnej
 * oliwkowej), chroma nie szara i nie krzykliwa, jasność bez czerni i bieli. Miękkie brzegi, żeby nie było progów w LUT.
 */
export function wagaSkory(rgb) {
  const [y, cb, cr] = doYCbCr(rgb);
  const c = Math.hypot(cb, cr);
  const kat = (Math.atan2(cr, cb) * 180) / Math.PI; // skóra: Cb < 0, Cr > 0, czyli ok. 108-142° (beżowe ściany i płytki leżą dalej, ok. 150°)
  const okno = (x, a, b, miekko) => (x < a - miekko || x > b + miekko ? 0 : x < a ? (x - a + miekko) / miekko : x > b ? (b + miekko - x) / miekko : 1);
  return okno(kat, 108, 142, 10) * okno(c, 0.05, 0.2, 0.02) * okno(y, 0.12, 0.95, 0.06);
}

/** Look z ustawieniami dla danej marki (z-marki bierze kolory z config.kolory). */
export function lookDla(id, cfg = {}) {
  const l = LOOKI[id];
  if (!l) return null;
  if (!l.tony?.z_marki) return l;
  const k = cfg.kolory || {};
  const cienie = hex(k.tekst) || hex(k.granat) || [0.17, 0.14, 0.13];
  const swiatla = hex(k.akcent) || hex(k.nude) || [0.69, 0.48, 0.43];
  return { ...l, tony: { cienie, swiatla, sila: l.tony.sila } };
}

/** Kolor po looku (bez ochrony skóry). */
function bezOchrony(rgb, look, kr) {
  let [r, g, b] = rgb.map((v, i) => v * (look.balans?.[i] ?? 1));
  let [y, cb, cr] = doYCbCr([r, g, b]);
  const y2 = zakres(kr(y));
  const s = Math.min(1, look.nasycenie ?? 1);
  cb *= s; cr *= s;
  if (look.tony?.cienie) {
    // zabarwienie: sama chroma koloru marki, waga cieni (1 - y) i świateł (y), łagodnie
    const [, cbC, crC] = doYCbCr(look.tony.cienie), [, cbS, crS] = doYCbCr(look.tony.swiatla);
    const wc = (1 - y2) ** 2 * look.tony.sila, ws = y2 ** 2 * look.tony.sila;
    cb += wc * cbC + ws * cbS; cr += wc * crC + ws * crS;
  }
  return [y2, cb, cr];
}

/** Kolor wyjściowy looku z ochroną skóry i strażnikiem nasycenia. rgb 0-1 -> rgb 0-1. */
export function kolorLooku(rgb, look, { ochrona = OCHRONA_DOMYSLNA, kr = krzywa(look.krzywa) } = {}) {
  const [, cb0, cr0] = doYCbCr(rgb);
  let [y, cb, cr] = bezOchrony(rgb, look, kr);
  const w = zakres(ochrona) * wagaSkory(rgb);
  if (w > 0) {
    // skóra: jasność z looku, odcień i nasycenie z nagrania
    cb = cb * (1 - w) + cb0 * w; cr = cr * (1 - w) + cr0 * w;
  }
  const c0 = Math.hypot(cb0, cr0), c = Math.hypot(cb, cr);
  // nasycenie nie rośnie: kolorowe piksele najwyżej z chromą z nagrania; prawie szare mogą dostać lekki ton looku
  // (ocieplenie, kolor marki), ale razem nie więcej niż chroma TON_MAX
  const limit = Math.max(c0, Math.min(c0 + TON_MAX, TON_MAX));
  if (c > limit && c > 0) { const k = limit / c; cb *= k; cr *= k; }
  return zYCbCr([y, cb, cr]).map((v) => zakres(v));
}

/** Plik .cube (rozmiar n, R zmienia się najszybciej). */
export function lutCube(look, { n = 33, ochrona = OCHRONA_DOMYSLNA, tytul = "look" } = {}) {
  const kr = krzywa(look.krzywa), w = [`TITLE "${tytul}"`, `LUT_3D_SIZE ${n}`, "DOMAIN_MIN 0 0 0", "DOMAIN_MAX 1 1 1"];
  for (let bi = 0; bi < n; bi++) for (let gi = 0; gi < n; gi++) for (let ri = 0; ri < n; ri++) {
    w.push(kolorLooku([ri / (n - 1), gi / (n - 1), bi / (n - 1)], look, { ochrona, kr }).map((v) => v.toFixed(6)).join(" "));
  }
  return w.join("\n") + "\n";
}

/**
 * Plik LUT dla looku i marki w panel/.cache/looki/ (ścieżka względna od katalogu głównego, bez dwukropka z dysku,
 * bo ffmpeg w filtrze go nie lubi). Zwraca { plik, id, ochrona } albo null dla nieznanego looku.
 */
export function plikLooku(id, cfg = {}, { root, ochrona } = {}) {
  const look = lookDla(id, cfg);
  if (!look) return null;
  const o = zakres(ochrona ?? Number(cfg.obraz?.ochrona_skory ?? OCHRONA_DOMYSLNA));
  const skrot = crypto.createHash("sha1").update(JSON.stringify([look, o, TON_MAX, 3])).digest("hex").slice(0, 12);
  const rel = `panel/.cache/looki/${id}-${skrot}.cube`;
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, lutCube(look, { ochrona: o, tytul: `${id} ochrona ${o}` }));
  }
  return { plik: rel, id, ochrona: o };
}

/** Filtr ffmpeg dla looku (null = bez looku). */
export const filtrLooku = (lut) => (lut ? `lut3d=file=${lut.plik}:interp=tetrahedral` : null);
