// Gesty sterują montażem (scripts/gesty.py: MediaPipe Hands + dźwięk pstryknięcia):
//   machnięcie dłonią w ostatnich 0,8 s ujęcia -> przejście whip w kierunku ruchu ręki,
//   pstryknięcie w ostatnich 0,7 s ujęcia (poza słowem) -> przejście błysk (flash),
//   wskazanie palcem >= 0,5 s -> etykieta jedzie za czubkiem palca: nazwa przedmiotu z mowy (±1,2 s) albo krótki tekst sceny,
//   a gdy nic nie pasuje, kółko w miejscu wskazania.
//   npm run gesty-auto -- <projekt> [--zapisz]
// Cache wykrytych gestów: kompozycja/gesty/<klip>.json. Raport: kompozycja/gesty-auto.json. Z --zapisz: rolka.json
// (wpisy z "auto": "gesty" / przejscie_ai.zrodlo "gesty-auto", kolejne uruchomienie je podmienia), kopia rolka.przed-gesty-auto.json.
// Ręcznie wybranych przejść (przejscie_recznie) nie rusza. Maks. 2 przejścia i 2 wskazania na rolkę.
import fs from "node:fs";
import path from "node:path";
import { ROOT, IS_WIN, info, ok, uwaga, blad, znajdzProjekt, uruchom, zapiszJSONAtomowo } from "./lib.mjs";
import { przedmiotZeSlowa } from "./katalog-funkcji.mjs";

const args = process.argv.slice(2);
const zapisz = args.includes("--zapisz");
// --ujecie N (1-based): tylko gesty z tego ujęcia, sprzątanie automatycznych wpisów tylko w nim, raport bez zmian (podpowiedzi panelu).
const iU = args.indexOf("--ujecie");
const FILTR = iU >= 0 ? Number(args.splice(iU, 2)[1]) - 1 : null;
if (FILTR != null && !(Number.isInteger(FILTR) && FILTR >= 0)) blad("--ujecie to numer ujęcia od 1.", "np. --ujecie 3");
const proj = znajdzProjekt(args.find((a) => !a.startsWith("--")));
const czytaj = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const mtime = (p) => fs.statSync(p, { throwIfNoEntry: false })?.mtimeMs || 0;
const r2 = (x) => Math.round(x * 100) / 100;
const KOMP = path.join(proj, "kompozycja"), RJ = path.join(KOMP, "rolka.json"), ZJ = path.join(KOMP, ".zloz.json");
if (!fs.existsSync(path.join(ROOT, "narzedzia", "mediapipe", "hand_landmarker.task"))) blad("Brak modelu dłoni narzedzia/mediapipe/hand_landmarker.task.", "Pobierz go z storage.googleapis.com/mediapipe-models (hand_landmarker, float16).");
const rolka = czytaj(RJ);
if (!rolka?.ujecia?.length) blad("Rolka nie ma ujęć.", "Najpierw ułóż montaż (rolka.json).");
let Z = czytaj(ZJ);
if (!Z?.ujecia || mtime(RJ) > mtime(ZJ)) {
  info("Składam rolkę, żeby znać czasy ujęć…");
  const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "zloz.mjs"), proj], { cicho: true, timeout: 20 * 60 * 1000 });
  if (r.code !== 0) blad("Złożenie rolki się nie udało.", (r.stderr || r.stdout).trim().split("\n").slice(-2).join(" "));
  Z = czytaj(ZJ);
}
const slowa = Array.isArray(Z.slowa) ? Z.slowa : [];
const P = czytaj(path.join(proj, "scenariusz.json"));
const scenaW = (t) => (P?.scenariusz || []).find((s) => s && t >= Number(s.od) && t < Number(s.do));

// gesty każdego użytego klipu (cache)
const klipy = [...new Set(Z.ujecia.filter((u) => u.typ === "wideo" && u.src).map((u) => u.src))];
const gestyKlipu = new Map();
fs.mkdirSync(path.join(KOMP, "gesty"), { recursive: true });
for (const src of klipy) {
  const cache = path.join(KOMP, "gesty", path.basename(src).replace(/\.[^.]+$/, "") + ".json");
  if (mtime(cache) < mtime(path.join(proj, src))) {
    info(`Szukam gestów: ${path.basename(src)}…`);
    const r = uruchom(IS_WIN ? "python" : "python3", ["-X", "utf8", path.join(ROOT, "scripts", "gesty.py"), path.join(proj, src), cache], { cicho: true, timeout: 30 * 60 * 1000 });
    if (r.code !== 0) { uwaga(`  ${path.basename(src)}: analiza gestów się nie udała.`); continue; }
  }
  gestyKlipu.set(src, czytaj(cache)?.gesty || []);
}

// czas klipu -> czas rolki dla danego (wewnętrznego) ujęcia
const wRolce = (u, tk) => u.start + (tk - u.od) / (u.tempo || 1);
const ostatni = new Map(), pierwszy = new Map();
for (const u of Z.ujecia) { ostatni.set(u.rolka, u); if (!pierwszy.has(u.rolka)) pierwszy.set(u.rolka, u); }
const wSlowie = (t) => slowa.some(([, a, b]) => t >= a - 0.05 && t <= b + 0.05);
const propozycje = [];
for (const [ri, u] of ostatni) {
  if (ri >= rolka.ujecia.length - 1 || u.typ !== "wideo" || u.krzywa) continue;
  const ru = rolka.ujecia[ri];
  if (ru.przejscie_recznie && ru.przejscie_ai?.zrodlo !== "gesty-auto") continue;
  const koniec = u.start + u.dur;
  for (const g of gestyKlipu.get(u.src) || []) {
    const t = wRolce(u, g.t1);
    if (g.typ === "machniecie" && t <= koniec + 0.05 && t >= koniec - 0.8) propozycje.push({ typ: "whip", ri, t: r2(t), kierunek: g.kierunek, powod: `machnięcie dłonią w ${g.kierunek}` });
    if (g.typ === "pstryk" && t <= koniec + 0.05 && t >= koniec - 0.7 && !wSlowie(t)) propozycje.push({ typ: "flash", ri, t: r2(t), powod: "pstryknięcie palcami" });
  }
}
for (const [ri, u] of pierwszy) {
  if (u.typ !== "wideo" || u.krzywa) continue;
  for (const g of gestyKlipu.get(u.src) || []) {
    if (g.typ !== "wskazanie") continue;
    const pk = (g.punkty || []).filter((p) => p.t >= u.od - 0.02 && p.t <= u.od + u.dur * (u.tempo || 1) + 0.02);
    if (pk.length < 4) continue;
    const t0 = wRolce(u, pk[0].t);
    const slowo = slowa.find(([w, a]) => Math.abs(a - t0) <= 1.2 && przedmiotZeSlowa(w));
    const naEkr = String(scenaW(t0)?.na_ekranie || "").replace(/[*|]/g, "").trim();
    const tekst = slowo ? przedmiotZeSlowa(slowo[0]).nazwa : naEkr && naEkr.split(/\s+/).length <= 3 ? naEkr : "";
    propozycje.push({ typ: "wskazanie", ri, t: r2(t0), punkty: pk, tekst, powod: `wskazanie palcem ${r2(pk.at(-1).t - pk[0].t)} s` });
  }
}
// limity: 2 przejścia (najpierw machnięcia), 2 wskazania; jedno przejście na ujęcie
const przejscia = [], wsk = [];
if (FILTR != null) propozycje.splice(0, propozycje.length, ...propozycje.filter((p) => p.ri === FILTR));
for (const p of propozycje.filter((x) => x.typ !== "wskazanie").sort((a, b) => (a.typ === "whip" ? 0 : 1) - (b.typ === "whip" ? 0 : 1))) if (przejscia.length < 2 && !przejscia.some((x) => x.ri === p.ri)) przejscia.push(p);
for (const p of propozycje.filter((x) => x.typ === "wskazanie")) if (wsk.length < 2 && !wsk.some((x) => Math.abs(x.t - p.t) < 2)) wsk.push(p);

const raport = { data: new Date().toISOString(), zapisane: false, klipy: klipy.length, gesty: [...gestyKlipu.values()].reduce((s, g) => s + g.length, 0),
  przejscia: przejscia.map(({ typ, ri, t, kierunek, powod }) => ({ typ, ujecie: ri + 1, t, kierunek, powod })), wskazania: wsk.map(({ ri, t, tekst, powod }) => ({ ujecie: ri + 1, t, tekst, powod })) };
for (const p of raport.przejscia) ok(`ujęcie ${p.ujecie}, ${p.t.toFixed(1)} s: ${p.powod} -> przejście ${p.typ === "whip" ? `whip (${p.kierunek})` : "błysk"}`);
for (const p of raport.wskazania) ok(`ujęcie ${p.ujecie}, ${p.t.toFixed(1)} s: ${p.powod} -> ${p.tekst ? `etykieta „${p.tekst}”` : "kółko"} jedzie za palcem`);
if (!przejscia.length && !wsk.length) info(`Nie znalazłam gestów do użycia (${raport.gesty} gestów w ${klipy.length} klipach, żaden nie wypadł na końcu ujęcia ani nie był wskazaniem).`);

if (FILTR != null && !przejscia.length && !wsk.length) info(`· Brak propozycji dla ujęcia ${FILTR + 1}`);
else if (zapisz) {
  fs.copyFileSync(RJ, path.join(KOMP, "rolka.przed-gesty-auto.json"));
  const R = czytaj(RJ);
  for (const u of FILTR == null ? R.ujecia : [R.ujecia[FILTR]].filter(Boolean)) {
    if (u.przejscie_ai?.zrodlo === "gesty-auto") { u.przejscie_po = u.przejscie_ai.poprzednie || "ciecie"; delete u.przejscie_kierunek; delete u.przejscie_ai; delete u.przejscie_recznie; }
    if (u.sledzenie?.some((s) => s.auto === "gesty")) { u.sledzenie = u.sledzenie.filter((s) => s.auto !== "gesty"); if (!u.sledzenie.length) delete u.sledzenie; }
  }
  for (const p of przejscia) {
    const u = R.ujecia[p.ri];
    u.przejscie_ai = { zrodlo: "gesty-auto", poprzednie: u.przejscie_po || "ciecie", powod: p.powod };
    u.przejscie_po = p.typ;
    if (p.kierunek) u.przejscie_kierunek = p.kierunek;
  }
  fs.mkdirSync(path.join(KOMP, "sledzenie"), { recursive: true });
  for (const [n, p] of wsk.entries()) {
    const src = R.ujecia[p.ri].src, plik = `kompozycja/sledzenie/gest_${n + 1}.json`;
    fs.writeFileSync(path.join(proj, plik), JSON.stringify({ src, od: p.punkty[0].t, do: p.punkty.at(-1).t, punkty: p.punkty.map((x) => ({ ...x, pewnosc: 1 })), gest: "wskazanie" }));
    R.ujecia[p.ri].sledzenie = [...(R.ujecia[p.ri].sledzenie || []), { plik, element: p.tekst ? "etykieta" : "kolko", tekst: p.tekst, auto: "gesty" }];
  }
  zapiszJSONAtomowo(RJ, R);
  raport.zapisane = true;
  ok(`Zapisane: przejścia ${przejscia.length}, wskazania ${wsk.length}. Kopia: kompozycja/rolka.przed-gesty-auto.json.`);
}
if (FILTR == null) zapiszJSONAtomowo(path.join(KOMP, "gesty-auto.json"), raport);
