// Mapa przedmiotów: SAM 3 raz ogląda każde nagranie rolki i zapisuje, co widać i kiedy (jak mapa twarzy, tylko dla rzeczy).
//   npm run mapa-przedmiotow -- <projekt> [--auto] [--force] [--klip proxy/x.mp4]
// Pojęcia = przedmioty z tej rolki (z mowy, napisów, scenariusza i briefu przez PRZEDMIOTY w katalog-funkcji.mjs) + stałe
// (twarz, dłoń, ekran telefonu, w podologii stopa). Celowo nie cała lista: SAM 3 pytany o wszystko naraz myli podobne
// rzeczy (wkładkę brał za pilnik z pewnością 96%), a pytany o to, o czym mowa, trafia.
// Klatki co 0,5 s na karcie graficznej / Apple Silicon, co 1,5 s (maks. 8 na nagranie) na procesorze.
// Wynik: kompozycja/przedmioty/<nagranie>.json (klatki z wykryciami) + kompozycja/przedmioty.json (podsumowanie: przedmiot
// od-do w każdym nagraniu). Cache: nagranie bez zmian = tylko brakujące pojęcia na tych samych klatkach.
// Wariant _kolor korzysta z mapy nagrania bazowego (ten sam obraz i czas).
// --auto (montuj, autopilot): pomija na procesorze, chyba że config.json -> sam.mapa: true; sam.mapa: false = zawsze pomija.
// Korzystają: obiekty-auto (bez ponownego SAM 3, gdy mapa zna przedmiot), karta reżyserska (sekcja „Co widać w nagraniach”).
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, ROZSZ_WIDEO, uruchom, znajdzProjekt, zapiszJSONAtomowo, ffprobe, pythonSam, stanSam, wczytajConfig } from "./lib.mjs";
import { PRZEDMIOTY, przedmiotZeSlowa } from "./katalog-funkcji.mjs";

const czytaj = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const r2 = (x) => Math.round(x * 100) / 100;
export const WERSJA_MAPY = 1;
export const PROG_WIDAC = 0.4; // od tej pewności przedmiot „widać” (jak w obiekty-auto)
// „human face”, nie „face”: samo „face” łapie tarczę zegarka (sprawdzone na rolce z wkładką, 80-83%).
const STALE = [["human face", "twarz"], ["hand", "dłoń"], ["phone screen", "ekran"]];
const STALE_PODOLOGIA = [["foot", "stopa"]];
const NAZWY = new Map([...PRZEDMIOTY.map(([, p, n]) => [p, n]), ...STALE, ...STALE_PODOLOGIA]);
export const nazwaPojecia = (p) => NAZWY.get(p) || ALIASY.find(([, q]) => q === p)?.[0] || p;
// Polskie nazwy spoza PRZEDMIOTY do ręcznego wskazania (kadr, zoom, operator): początek słowa -> pojęcie SAM 3.
const ALIASY = [["paznok", "fingernail"], ["brew", "eyebrow"], ["brwi", "eyebrow"], ["rzęs", "eyelashes"], ["rzes", "eyelashes"], ["usta", "lips"], ["warg", "lips"],
  ["oko", "eye"], ["oczy", "eye"], ["twarz", "human face"], ["dłoń", "hand"], ["dlon", "hand"], ["ręk", "hand"], ["rek", "hand"], ["stop", "foot"], ["pięt", "heel"], ["piet", "heel"],
  ["palec", "toe"], ["palc", "toe"], ["zegar", "watch"], ["ręcznik", "towel"], ["recznik", "towel"], ["maseczk", "face mask"], ["telefon", "phone"], ["ekran", "phone screen"],
  ["lamp", "lamp"], ["fotel", "chair"], ["urządzen", "device"], ["urzadzen", "device"], ["lakier", "nail polish bottle"]];

const bezpieczna = (src) => path.basename(src).replace(/\.[^.]+$/, "").replace(/[^\p{L}\d_-]+/gu, "_");
// Nagrania spoza proxy/ (np. raw/ przy kontroli po wgraniu) mają mapy w podfolderze kontrola/: ta sama nazwa pliku
// w raw/ i proxy/ to inny czas (wycięta cisza), więc nie mogą dzielić mapy; podsumowanie czyta tylko główny folder.
export const plikMapy = (proj, src) => path.join(proj, "kompozycja", "przedmioty", ...(String(src).split(path.sep).join("/").startsWith("proxy/") ? [] : ["kontrola"]), `${bezpieczna(src)}.json`);
const bazowy = (src) => src.replace(/_kolor(\.[^.]+)$/i, "$1");

/** Pojęcia dla rolki: [{pojecie, nazwa, zrodlo}] z mowy, scenariusza i briefu + stałe. */
export function slownikRolki(proj) {
  const teksty = [];
  const dodaj = (t) => { if (t) teksty.push(String(t)); };
  dodaj(JSON.stringify(czytaj(path.join(proj, "scenariusz.json")) || ""));
  try { dodaj(fs.readFileSync(path.join(proj, "brief.md"), "utf8")); } catch {}
  for (const w of czytaj(path.join(proj, "napisy", "transcript.json"), []) || []) dodaj(w?.text);
  const kat = path.join(proj, "napisy", "slowa");
  if (fs.existsSync(kat)) for (const f of fs.readdirSync(kat).filter((n) => n.endsWith(".json"))) for (const w of czytaj(path.join(kat, f), []) || []) dodaj(w?.text);
  for (const w of czytaj(path.join(proj, "kompozycja", ".zloz.json"))?.slowa || []) dodaj(w?.[0]);
  const z = new Map();
  for (const slowo of teksty.join(" ").split(/[^\p{L}]+/u)) {
    const p = przedmiotZeSlowa(slowo);
    if (p && !z.has(p.pojecie)) z.set(p.pojecie, { pojecie: p.pojecie, nazwa: p.nazwa, zrodlo: "rolka" });
  }
  const rolka = czytaj(path.join(proj, "kompozycja", "rolka.json"), {});
  const podologia = /podolog/i.test(`${rolka?.kategoria || ""} ${path.basename(proj)}`);
  for (const [p, n] of [...STALE, ...(podologia ? STALE_PODOLOGIA : [])]) if (!z.has(p)) z.set(p, { pojecie: p, nazwa: n, zrodlo: "stale" });
  return [...z.values()];
}

/** Nagrania do mapy: z montażu (ujęcia + przebitki), a bez montażu wszystkie proxy/ bez wariantów (_kolor). */
export function klipyRolki(proj) {
  const r = czytaj(path.join(proj, "kompozycja", "rolka.json"), {});
  const z = new Set();
  for (const u of r?.ujecia || []) {
    if (u?.src && ROZSZ_WIDEO.test(u.src)) z.add(u.src);
    for (const b of u?.przebitki || []) if (b?.src && ROZSZ_WIDEO.test(b.src)) z.add(b.src);
  }
  if (!z.size) {
    const kat = path.join(proj, "proxy");
    const pliki = fs.existsSync(kat) ? fs.readdirSync(kat).filter((n) => !n.startsWith(".") && ROZSZ_WIDEO.test(n)) : [];
    for (const n of pliki) if (!/_(kolor|stab|hd|slow)\.[^.]+$/i.test(n)) z.add(`proxy/${n}`);
  }
  return [...z].filter((s) => fs.existsSync(path.join(proj, s)));
}

/** Mapa nagrania (dokładna albo bazowego dla _kolor) albo null. */
export function wczytajMape(proj, src) {
  for (const s of [src, bazowy(src)]) {
    const m = czytaj(plikMapy(proj, s));
    if (m?.wersja === WERSJA_MAPY && m.klatki?.length && (!m.src || m.src === s)) return m;
  }
  return null;
}

/** Najlepsze wykrycie pojęcia w oknie czasu źródła [od, do], najbliżej tCel. null = mapa tego nie wie (inne pojęcie/okno),
 *  { brak: true } = mapa sprawdzała i nie widać, inaczej { x, y, box, c, pole, t, szer, wys }. */
export function wykrycieW(mapa, pojecie, od, doo, tCel = od) {
  if (!mapa?.pojecia?.includes(pojecie)) return null;
  const kl = mapa.klatki.filter((k) => k.t >= od - 0.05 && k.t <= doo + 0.05).sort((a, b) => Math.abs(a.t - tCel) - Math.abs(b.t - tCel));
  if (!kl.length) return null;
  let naj = null;
  for (const k of kl) {
    const w = k.w.filter((x) => x.p === pojecie).sort((a, b) => b.c - a.c)[0];
    if (w && w.c >= PROG_WIDAC) return { ...w, t: k.t, szer: mapa.szer, wys: mapa.wys };
    if (w && (!naj || w.c > naj.c)) naj = { ...w, t: k.t, szer: mapa.szer, wys: mapa.wys };
  }
  return naj || { brak: true, t: kl[0].t };
}

/** Nazwa po polsku albo pojęcie SAM 3 -> pojęcie ("wkładka" -> "insole", "stopa" -> "foot", "insole" -> "insole"). */
export function pojecieZNazwy(nazwa) {
  const n = String(nazwa || "").trim();
  if (!n) return null;
  if (NAZWY.has(n)) return n;
  const p = przedmiotZeSlowa(n);
  if (p) return p.pojecie;
  const low = n.toLowerCase();
  for (const [poj, naz] of NAZWY) if (naz === low || (low.length >= 4 && naz.startsWith(low.slice(0, 4)))) return poj;
  for (const [pocz, poj] of ALIASY) if (low.startsWith(pocz)) return poj;
  return /^[a-z][a-z ]+$/.test(low) ? low : null; // reszta: angielskie pojęcie dla SAM 3 (po polsku SAM 3 nie rozumie)
}

/** Widoczne wykrycia pojęcia w oknie czasu źródła: [{ t, cx, cy, w, h, c }] (środek i wymiar ramki, piksele 1080x1920). */
export function torPrzedmiotu(mapa, pojecie, od, doo, prog = PROG_WIDAC) {
  if (!mapa?.klatki) return [];
  const sk = 1080 / (mapa.szer || 1080);
  const out = [];
  for (const k of mapa.klatki) {
    if (k.t < od - 0.05 || k.t > doo + 0.05) continue;
    const w = k.w.filter((x) => x.p === pojecie && x.c >= prog).sort((a, b) => b.c - a.c)[0];
    if (!w) continue;
    const [x1, y1, x2, y2] = w.box.map((v) => v * sk);
    out.push({ t: k.t, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1, c: w.c });
  }
  return out;
}

/** Punkt przedmiotu: w chwili t (najbliższa widoczna klatka do 0,6 s) albo mediana z okna. null = nie widać. */
export function punktPrzedmiotu(mapa, pojecie, od, doo, t = null) {
  const tor = torPrzedmiotu(mapa, pojecie, od, doo);
  if (!tor.length) return null;
  if (t != null) {
    const k = [...tor].sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
    if (Math.abs(k.t - t) <= 0.6) return k;
  }
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
  return { t: null, cx: med(tor.map((k) => k.cx)), cy: med(tor.map((k) => k.cy)), w: med(tor.map((k) => k.w)), h: med(tor.map((k) => k.h)), c: Math.max(...tor.map((k) => k.c)) };
}

/** Skala, przy której przedmiot zajmuje ok. 55% kadru (w granicach min-max). */
export function skalaNaPrzedmiot(p, min = 1.15, max = 2.2) {
  if (!p?.w || !p?.h) return min;
  return Math.round(Math.min(max, Math.max(min, Math.min((0.55 * 1080) / p.w, (0.55 * 1920) / p.h))) * 100) / 100;
}

/** Mapa nagrania z danym pojęciem; brakujące liczy od razu (SAM 3, jak mapa twarzy w zloz). { mapa } albo { blad }. */
export function zapewnijMape(proj, src, pojecie, log = () => {}) {
  let m = wczytajMape(proj, src);
  if (m?.pojecia?.includes(pojecie)) return { mapa: m };
  try {
    const w = zbudujMape(proj, { klip: src, dodatkowe: [pojecie], log });
    if (w.pominieto) return { blad: w.powod };
    if (w.bledy?.length) return { blad: w.bledy[0] };
  } catch (e) { return { blad: e.message }; }
  m = wczytajMape(proj, src);
  return m?.pojecia?.includes(pojecie) ? { mapa: m } : { blad: "mapa nie powstała" };
}

/** Odcinki widoczności: [{pojecie, nazwa, od, do, max}] dla jednej mapy. */
export function odcinki(mapa, prog = PROG_WIDAC) {
  const out = [], krok = mapa.krok || 0.5;
  for (const p of (mapa.pojecia || []).filter((x) => NAZWY.has(x))) { // pojęcia spoza obecnej listy (np. stare „face”) pomijane
    let cur = null;
    for (const k of mapa.klatki) {
      const najl = k.w.filter((x) => x.p === p).sort((a, b) => b.c - a.c)[0];
      const c = najl?.c || 0;
      if (c >= prog) {
        if (cur && k.t - cur.do <= krok * 1.6) { cur.do = k.t; cur.max = Math.max(cur.max, c); }
        else { cur = { pojecie: p, nazwa: nazwaPojecia(p), od: k.t, do: k.t, max: c, pola: [] }; out.push(cur); }
        if (najl.pole != null) cur.pola.push(najl.pole);
      }
    }
  }
  // pole: mediana udziału ramki w kadrze (podpowiedzi: mały przedmiot = warto podjechać kamerą)
  const med = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return Math.round(b[Math.floor(b.length / 2)] * 10000) / 10000; };
  return out.map(({ pola, ...o }) => ({ ...o, od: r2(o.od), do: r2(o.do), max: r2(o.max), pole: med(pola) })).sort((a, b) => a.od - b.od || b.max - a.max);
}

/** Podsumowanie wszystkich map rolki (dla karty reżyserskiej i autopilota). */
export function podsumowanieMap(proj) {
  const kat = path.join(proj, "kompozycja", "przedmioty");
  if (!fs.existsSync(kat)) return null;
  const klipy = {};
  for (const f of fs.readdirSync(kat).filter((n) => n.endsWith(".json"))) {
    const m = czytaj(path.join(kat, f));
    if (m?.wersja === WERSJA_MAPY && m.src) klipy[m.src] = { krok: m.krok, dlugosc: m.dlugosc, odcinki: odcinki(m) };
  }
  return Object.keys(klipy).length ? klipy : null;
}

function czasyKlatek(dl, krok, maks) {
  const t = [];
  for (let x = Math.min(0.1, dl / 2); x < dl - 0.05; x += krok) t.push(r2(x));
  if (maks && t.length > maks) return Array.from({ length: maks }, (_, i) => t[Math.round((i * (t.length - 1)) / (maks - 1))]);
  return t.length ? t : [r2(dl / 2)];
}

/** Liczy brakujące mapy. Zwraca { pominieto?, powod?, klipy, nowe, czas_s, urzadzenie, slownik }. */
// tylko: słownik = same "dodatkowe" (kontrola jednego materiału); gestosc: { gpu: [krok, maks], cpu: [krok, maks] }.
export function zbudujMape(proj, { auto = false, force = false, klip = null, dodatkowe = [], tylko = false, gestosc = null, log = console.log } = {}) {
  const cfg = (() => { try { return wczytajConfig(); } catch { return {}; } })();
  const stan = stanSam();
  const urz = stan.test?.urzadzenie || "cpu";
  if (!stan.wagi_sam3) return { pominieto: true, powod: "brak wag SAM 3 (narzedzia/sam3/sam3.pt)" };
  if (!stan.test?.sam3) return { pominieto: true, powod: "SAM 3 nie ładuje się (npm run instaluj-sam)" };
  if (auto && cfg.sam?.mapa === false) return { pominieto: true, powod: "wyłączona w config.json (sam.mapa: false)" };
  if (auto && urz === "cpu" && cfg.sam?.mapa !== true) return { pominieto: true, powod: "liczy na procesorze (włącz: config.json -> sam.mapa: true albo npm run instaluj-sam z kartą graficzną)" };
  const naCpu = urz === "cpu";
  const [krok, maks] = (naCpu ? gestosc?.cpu : gestosc?.gpu) || (naCpu ? [1.5, 8] : [0.5, 0]);
  const slownik = tylko ? [] : slownikRolki(proj);
  for (const p of dodatkowe) if (p && !slownik.some((x) => x.pojecie === p)) slownik.push({ pojecie: p, nazwa: nazwaPojecia(p), zrodlo: "prosba" });
  // pojęcia policzone wcześniej dla tego nagrania (np. na prośbę z rolka.json) zostają w słowniku, żeby mapa nie była „nieaktualna”
  const listaKlipow = Array.isArray(klip) ? klip : klip ? [klip] : null;
  if (!tylko) for (const k of listaKlipow || []) for (const p of wczytajMape(proj, k)?.pojecia || []) if (NAZWY.has(p) && !slownik.some((x) => x.pojecie === p)) slownik.push({ pojecie: p, nazwa: nazwaPojecia(p), zrodlo: "mapa" });
  const pojecia = slownik.map((s) => s.pojecie);
  const klipy = listaKlipow || klipyRolki(proj);
  const zadania = [], plany = [];
  for (const src of klipy) {
    const abs = path.join(proj, src);
    const st = fs.statSync(abs, { throwIfNoEntry: false });
    if (!st) continue;
    // _kolor: wystarczy aktualna mapa nagrania bazowego
    const baza = bazowy(src);
    const doSprawdzenia = baza !== src && fs.existsSync(path.join(proj, baza)) ? [baza, src] : [src];
    let gotowa = false;
    for (const s of doSprawdzenia) {
      const m = czytaj(plikMapy(proj, s)), sst = fs.statSync(path.join(proj, s), { throwIfNoEntry: false });
      if (!force && m?.wersja === WERSJA_MAPY && sst && m.rozmiar === sst.size && Math.abs(m.mtime - sst.mtimeMs) < 2 && m.krok <= krok && pojecia.every((p) => m.pojecia.includes(p))) gotowa = true;
    }
    if (gotowa) continue;
    const stara = czytaj(plikMapy(proj, src));
    const aktualna = !force && stara?.wersja === WERSJA_MAPY && stara.rozmiar === st.size && Math.abs(stara.mtime - st.mtimeMs) < 2 && stara.krok <= krok;
    const dl = ffprobe(abs)?.duration || 0;
    if (!dl) continue;
    const brak = aktualna ? pojecia.filter((p) => !stara.pojecia.includes(p)) : pojecia;
    const czasy = aktualna ? stara.klatki.map((k) => k.t) : czasyKlatek(dl, krok, maks);
    plany.push({ src, st, dl, stara: aktualna ? stara : null, brak, czasy });
    zadania.push({ plik: abs, czasy, pojecia: brak });
  }
  if (!zadania.length) return { klipy: klipy.length, nowe: 0, urzadzenie: urz, slownik };
  const klatek = zadania.reduce((s, z) => s + z.czasy.length, 0);
  log(`Mapa przedmiotów: ${zadania.length} nagr., ${klatek} klatek, pojęcia: ${slownik.map((s) => s.nazwa).join(", ")} (${stan.test.opis})`);
  const S = pythonSam(), t0 = Date.now();
  const r = uruchom(S.py, ["-X", "utf8", path.join(ROOT, "scripts", "sam3_mapa.py")], { input: JSON.stringify({ zadania, prog: 0.3 }), cicho: true, env: S.env, timeout: 3 * 60 * 60 * 1000 });
  let wyn = null;
  try { wyn = JSON.parse(r.stdout.trim().split(/\r?\n/).pop()); } catch {}
  if (!Array.isArray(wyn)) throw new Error("SAM 3 (mapa) nie zadziałał: " + (r.stderr || r.stdout).trim().split("\n").slice(-2).join(" "));
  const bledy = [];
  fs.mkdirSync(path.join(proj, "kompozycja", "przedmioty", "kontrola"), { recursive: true });
  plany.forEach((pl, i) => {
    const w = wyn[i] || {};
    if (w.blad) { bledy.push(`${pl.src}: ${w.blad}`); return; }
    const kl = new Map((pl.stara?.klatki || []).map((k) => [k.t, { t: k.t, w: [...k.w] }]));
    for (const k of w.klatki || []) {
      const x = kl.get(k.t) || { t: k.t, w: [] };
      x.w = [...x.w.filter((d) => !pl.brak.includes(d.p)), ...k.w];
      kl.set(k.t, x);
    }
    zapiszJSONAtomowo(plikMapy(proj, pl.src), {
      wersja: WERSJA_MAPY, src: pl.src, rozmiar: pl.st.size, mtime: pl.st.mtimeMs, dlugosc: r2(pl.dl), krok,
      szer: w.szer || pl.stara?.szer || 1080, wys: w.wys || pl.stara?.wys || 1920,
      pojecia: [...new Set([...(pl.stara?.pojecia || []), ...pl.brak])], urzadzenie: urz, data: new Date().toISOString(),
      klatki: [...kl.values()].sort((a, b) => a.t - b.t),
    });
  });
  const czas_s = Math.round((Date.now() - t0) / 100) / 10;
  zapiszJSONAtomowo(path.join(proj, "kompozycja", "przedmioty.json"), { data: new Date().toISOString(), urzadzenie: urz, slownik, klipy: podsumowanieMap(proj) });
  return { klipy: klipy.length, nowe: plany.length - bledy.length, bledy, czas_s, urzadzenie: urz, slownik };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const flaga = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const klip = flaga("--klip");
  try {
    const proj = znajdzProjekt(args.find((a) => !a.startsWith("--")));
    const w = zbudujMape(proj, { auto: args.includes("--auto"), force: args.includes("--force"), klip });
    if (w.pominieto) console.log(`· Mapa przedmiotów pominięta: ${w.powod}`);
    else {
      console.log(w.nowe ? `✓ Mapa przedmiotów: ${w.nowe} nagr. w ${w.czas_s} s` : "· Mapa przedmiotów aktualna");
      for (const b of w.bledy || []) console.log(`! ${b}`);
      const P = podsumowanieMap(proj) || {};
      for (const [src, k] of Object.entries(P)) {
        const o = k.odcinki.filter((x) => !["twarz", "dłoń"].includes(x.nazwa) || x.max >= 0.6);
        console.log(`  ${src}: ${o.length ? o.map((x) => `${x.nazwa} ${x.od}-${x.do} s (${Math.round(x.max * 100)}%)`).join(", ") : "nic z listy"}`);
      }
      console.log("MAPA " + JSON.stringify({ nowe: w.nowe, czas_s: w.czas_s || 0, urzadzenie: w.urzadzenie }));
    }
  } catch (e) {
    console.error("✗ BŁĄD: " + e.message);
    process.exitCode = 1;
  }
}
