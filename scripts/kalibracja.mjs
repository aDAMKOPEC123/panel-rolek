// Kalibracja oceny scenariusza: czy wysoka ocena (twarda, recenzentka, hook, wysyłka, zapis) naprawdę
// daje więcej wyświetleń na Instagramie. Łączy recenzja.json rolki (przewidywanie) z final/wyniki.json (rzeczywistość).
//   npm run kalibracja           -> przelicza, zapisuje 05_ARCHIWUM/kalibracja.json, wypisuje podsumowanie
//   import { kalibruj, kalibracjaDlaClaude } from "./kalibracja.mjs"   (panel, plan tygodnia)
//
// Metody pod małą liczbę rolek:
// - korelacja rang Spearmana (odporna na jedną wiralową rolkę) między każdą oceną a log(wyświetleń),
// - progi oceny łącznej: mediana wyświetleń i % rolek, które dobiły do celu (config cele.wyswietlenia, domyślnie 10 000),
// - błąd przewidywania recenzentki: przewidziany % zostających po 3 s minus rzeczywisty (100 - pominięcia),
// - sugerowane wagi: domyślne przesunięte w stronę dopasowanych o N/(N+10) (shrinkage), dopiero od 8 rolek.
//   Wagi są podpowiedzią (karta w panelu, prompt planu), nie zmieniają same wzoru oceny.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PROJEKTY, ARCHIWUM, wczytajConfig } from "./lib.mjs";
import { liczba } from "./algorytm.mjs";
import { wynikRecenzji, WAGI_RECENZJI } from "./ocena-scenariusza.mjs";

const czytaj = (p, d) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const r2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const mediana = (a) => { const s = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const MIN_DO_WAG = 8;
export const DOMYSLNE_WAGI = { twarda: 0.6, recenzja: 0.4, ...Object.fromEntries(Object.entries(WAGI_RECENZJI).map(([k, v]) => ["r_" + k, v])) };

export const PREDYKTORY = {
  laczna: "Ocena łączna",
  twarda: "Ocena twarda (zasady)",
  recenzja: "Recenzentka razem",
  hook: "Hook",
  dynamika: "Dynamika",
  wysylka: "Wysyłka",
  zapis: "Powód do zapisania",
  zostaje3s: "Przewidywane zostające po 3 s",
};

export function celWyswietlen(cfg = null) {
  try { const c = cfg || wczytajConfig(); const n = Number(c?.cele?.wyswietlenia); return n > 0 ? n : 10000; } catch { return 10000; }
}

// Rangi z remisami (średnia ranga).
function rangi(a) {
  const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]);
  const r = new Array(a.length);
  for (let i = 0; i < idx.length;) {
    let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
}
export function spearman(x, y) {
  const pary = x.map((v, i) => [v, y[i]]).filter(([a, b]) => a != null && b != null && isFinite(a) && isFinite(b));
  if (pary.length < 3) return null;
  const rx = rangi(pary.map((p) => p[0])), ry = rangi(pary.map((p) => p[1]));
  const n = pary.length, mx = rx.reduce((s, v) => s + v, 0) / n, my = ry.reduce((s, v) => s + v, 0) / n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) { num += (rx[i] - mx) * (ry[i] - my); dx += (rx[i] - mx) ** 2; dy += (ry[i] - my) ** 2; }
  return dx && dy ? num / Math.sqrt(dx * dy) : null;
}

// Jedna rolka: przewidywanie z recenzja.json + rzeczywistość z final/wyniki.json.
export function rolkaDoKalibracji(proj) {
  const w = czytaj(path.join(proj, "final", "wyniki.json"), null);
  const rec = czytaj(path.join(proj, "recenzja.json"), null);
  if (!w || !rec) return null;
  const wys = liczba(w.wyswietlenia) ?? liczba(w.zasieg);
  if (wys == null) return null;
  const wr = rec.recenzja && typeof rec.recenzja === "object" ? rec.recenzja : wynikRecenzji(rec);
  const zas = liczba(w.zasieg) ?? wys;
  const per = (v) => (v != null && zas ? (v / zas) * 1000 : null);
  const pom = liczba(w.pominiecia);
  const ocena = {
    laczna: rec.laczna ?? null,
    twarda: rec.twarda ?? null,
    recenzja: wr?.wynik ?? null,
    hook: wr?.hook ?? null,
    dynamika: wr?.dynamika ?? null,
    wysylka: Number(rec.wysylka?.ocena) > 0 ? Number(rec.wysylka.ocena) * 10 : null,
    zapis: Number(rec.zapis?.ocena) > 0 ? Number(rec.zapis.ocena) * 10 : null,
    zostaje3s: rec.przewidywanie?.zostaje_po_3s ?? null,
  };
  return {
    nazwa: path.basename(proj),
    wyswietlenia: wys,
    wyslania: per(liczba(w.wyslania)),
    zapisy: per(liczba(w.zapisy)),
    zostaje3s: pom != null ? Math.max(0, 100 - pom) : null,
    data: w.data_publikacji || null,
    ocena,
  };
}

function wszystkie(katalogi) {
  const out = [];
  for (const dir of katalogi || [PROJEKTY, ARCHIWUM]) {
    if (!fs.existsSync(dir)) continue;
    for (const n of fs.readdirSync(dir)) {
      if (n.startsWith("_")) continue;
      const p = path.join(dir, n);
      try { if (!fs.statSync(p).isDirectory()) continue; } catch { continue; }
      const r = rolkaDoKalibracji(p);
      if (r) out.push(r);
    }
  }
  return out;
}

const PROGI = [[0, 60, "poniżej 60"], [60, 75, "60-74"], [75, 85, "75-84"], [85, 101, "85+"]];

export function kalibruj({ katalogi = null, cel = null, zapisz = true } = {}) {
  const C = cel || celWyswietlen();
  const rolki = wszystkie(katalogi);
  const N = rolki.length;
  const logW = rolki.map((r) => Math.log10(Math.max(1, r.wyswietlenia)));
  const korelacje = Object.fromEntries(Object.keys(PREDYKTORY).map((k) => {
    const x = rolki.map((r) => r.ocena[k]);
    const n = x.filter((v) => v != null).length;
    return [k, { nazwa: PREDYKTORY[k], n, wyswietlenia: r2(spearman(x, logW)), wyslania: r2(spearman(x, rolki.map((r) => r.wyslania))), zapisy: r2(spearman(x, rolki.map((r) => r.zapisy))) }];
  }));
  const progi = PROGI.map(([od, doo, nazwa]) => {
    const g = rolki.filter((r) => r.ocena.laczna != null && r.ocena.laczna >= od && r.ocena.laczna < doo);
    return { nazwa, od, n: g.length, mediana: g.length ? Math.round(mediana(g.map((r) => r.wyswietlenia))) : null, trafione: g.length ? Math.round((g.filter((r) => r.wyswietlenia >= C).length / g.length) * 100) : null };
  });
  // najniższy próg, od którego co najmniej połowa rolek (min. 2) dobija do celu
  const progCelu = progi.find((p, i) => progi.slice(i).every((q) => !q.n || (q.n >= 2 && q.trafione >= 50)) && p.n >= 2)?.od ?? null;
  const bledy = rolki.filter((r) => r.ocena.zostaje3s != null && r.zostaje3s != null).map((r) => r.ocena.zostaje3s - r.zostaje3s);
  const blad3s = bledy.length ? { n: bledy.length, sredni: Math.round(bledy.reduce((s, v) => s + v, 0) / bledy.length), opis: "" } : null;
  if (blad3s) blad3s.opis = Math.abs(blad3s.sredni) < 5 ? "recenzentka trafia" : blad3s.sredni > 0 ? `recenzentka zawyża o ${blad3s.sredni} pkt` : `recenzentka zaniża o ${-blad3s.sredni} pkt`;

  // sugerowane wagi: dodatnie korelacje z log(wyświetleń), znormalizowane w parach, przesunięte o N/(N+10)
  const dopasuj = (klucze) => {
    const k = klucze.map((x) => Math.max(0, korelacje[x.replace(/^r_/, "")]?.wyswietlenia ?? 0));
    const s = k.reduce((a, b) => a + b, 0);
    return s > 0 ? Object.fromEntries(klucze.map((x, i) => [x, k[i] / s])) : null;
  };
  const alfa = N >= MIN_DO_WAG ? N / (N + 10) : 0;
  const scal = (klucze) => {
    const fit = dopasuj(klucze);
    return Object.fromEntries(klucze.map((x) => [x, r2(DOMYSLNE_WAGI[x] + (fit ? alfa * (fit[x] - DOMYSLNE_WAGI[x]) : 0))]));
  };
  const wagi = { ...scal(["twarda", "recenzja"]), ...scal(["r_hook", "r_dynamika", "r_wysylka"]) };

  const najlepszy = Object.entries(korelacje).filter(([k, v]) => k !== "laczna" && v.n >= 5 && v.wyswietlenia != null).sort((a, b) => b[1].wyswietlenia - a[1].wyswietlenia)[0];
  const wynik = {
    przeliczono: new Date().toISOString(), cel: C, rolek: N,
    trafione: N ? Math.round((rolki.filter((r) => r.wyswietlenia >= C).length / N) * 100) : null,
    medianaWyswietlen: N ? Math.round(mediana(rolki.map((r) => r.wyswietlenia))) : null,
    pewnosc: N >= 20 ? "wysoka" : N >= MIN_DO_WAG ? "średnia" : N >= 3 ? "niska" : "za mało danych (od 3 rolek z oceną i wynikami)",
    korelacje, progi, progCelu, blad3s,
    najlepszyPredyktor: najlepszy ? { klucz: najlepszy[0], nazwa: najlepszy[1].nazwa, r: najlepszy[1].wyswietlenia } : null,
    wagi, wagiDomyslne: DOMYSLNE_WAGI, wagiAktywne: alfa > 0,
    rolki: rolki.map((r) => ({ nazwa: r.nazwa, wyswietlenia: r.wyswietlenia, laczna: r.ocena.laczna, wysylka: r.ocena.wysylka, zapis: r.ocena.zapis, trafiona: r.wyswietlenia >= C })).sort((a, b) => b.wyswietlenia - a.wyswietlenia),
  };
  if (zapisz) { try { fs.mkdirSync(ARCHIWUM, { recursive: true }); fs.writeFileSync(path.join(ARCHIWUM, "kalibracja.json"), JSON.stringify(wynik, null, 1) + "\n", "utf8"); } catch {} }
  return wynik;
}

// Krótki tekst do promptu (plan tygodnia, dopracowanie): co naprawdę dało wyświetlenia u tego konta.
export function kalibracjaDlaClaude(K) {
  const cel = (K?.cel || 10000).toLocaleString("pl-PL");
  if (!K || K.rolek < 3) return `CEL: każda rolka ma dobić do ${cel} wyświetleń. Danych o tym, która ocena przekłada się na wyświetlenia, jeszcze nie ma (mniej niż 3 rolki z oceną i wynikami), więc stawiaj na hook, wysyłkę i powód do zapisania.`;
  const kor = Object.values(K.korelacje).filter((v) => v.n >= 3 && v.wyswietlenia != null).sort((a, b) => b.wyswietlenia - a.wyswietlenia);
  return `CEL: każda rolka ma dobić do ${cel} wyświetleń. Na razie dobija ${K.trafione}% rolek (mediana ${K.medianaWyswietlen?.toLocaleString("pl-PL")}, ${K.rolek} rolek, pewność ${K.pewnosc}).
Co u tego konta naprawdę idzie w parze z wyświetleniami (korelacja rang, 1 = idealnie, 0 = wcale): ${kor.map((v) => `${v.nazwa} ${v.wyswietlenia}`).join(", ")}.${K.progCelu != null ? ` Rolki z oceną łączną od ${K.progCelu} zwykle dobijają do celu: nie oddawaj scenariusza poniżej tego progu.` : ""}${K.blad3s ? ` Przewidywanie zostających po 3 s: ${K.blad3s.opis}.` : ""}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const K = kalibruj();
  console.log(`Cel: ${K.cel} wyświetleń. Rolek z oceną i wynikami: ${K.rolek} (pewność: ${K.pewnosc}), dobija do celu: ${K.trafione ?? "-"}%`);
  for (const v of Object.values(K.korelacje)) if (v.n) console.log(`  ${v.nazwa.padEnd(32)} n=${v.n}  wyświetlenia ${v.wyswietlenia ?? "-"}  wysłania ${v.wyslania ?? "-"}  zapisy ${v.zapisy ?? "-"}`);
  for (const p of K.progi) if (p.n) console.log(`  ocena ${p.nazwa}: ${p.n} rolek, mediana ${p.mediana}, do celu ${p.trafione}%`);
  if (K.blad3s) console.log(`  Zostający po 3 s: ${K.blad3s.opis} (${K.blad3s.n} rolek)`);
  console.log(`Wagi ${K.wagiAktywne ? "sugerowane" : "domyślne (od " + MIN_DO_WAG + " rolek sugerowane)"}:`, JSON.stringify(K.wagi));
  console.log("Zapisano 05_ARCHIWUM/kalibracja.json");
}
