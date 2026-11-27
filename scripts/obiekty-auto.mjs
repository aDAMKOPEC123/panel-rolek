// Automatyczne wyróżnianie przedmiotów (SAM 3 + SAM 2): efekt pojawia się dokładnie wtedy, gdy prowadząca MÓWI
// o przedmiocie, który akurat WIDAĆ w kadrze („…potem wkładka idzie do nagrzania” -> wkładka świeci od tego słowa).
//   npm run obiekty-auto -- <projekt> [--zapisz] [--maks 2] [--wymus]
// 1. Słowa z czasem w rolce (kompozycja/.zloz.json -> slowa) + oś ujęć (.zloz.json -> ujecia).
// 2. Słowo z PRZEDMIOTY (scripts/katalog-funkcji.mjs: wkładka, pęseta, krem, pędzel…) -> które ujęcie jest wtedy na ekranie.
//    Pomija: przebitki (efekt siedzi na ujęciu), dalsze kawałki mikrocięć, ujęcia z krzywą prędkości, za mało czasu (< 0,8 s).
// 3. Ranking: pierwsza wzmianka o przedmiocie, materiał z pod_funkcje "obiekt", rola sceny wartość/nagroda.
// 4. SAM 3 sprawdza na klatce, czy przedmiot naprawdę jest w kadrze (pewność >= 0,4, ramka 0,2-35% kadru). Najpierw z mapy
//    przedmiotów (kompozycja/przedmioty/, npm run mapa-przedmiotow): klatka mapy w oknie efektu; SAM 3 od nowa tylko, gdy mapa
//    nie zna tego przedmiotu albo nagrania.
// 5. Efekt dobrany do chwili: hook = obrys, nagroda = aureola za przedmiotem, CTA = iskry, słowo z określeniem = obrys + etykieta,
//    scena z na_ekranie i pod_funkcje napis_na_powierzchni = napis położony na przedmiocie, reszta obrys/reflektor na zmianę.
//    Gdy efekt kończy się do 1,6 s przed końcem ujęcia, a przedmiot jest w kadrze do końca: przejście przez kształt przedmiotu (maks. 1).
//    Maks. 2 efekty na rolkę, odstęp >= 3 s (ten sam przedmiot >= 6 s), jeden na ujęcie. Poświaty automat nie używa.
// Bez --zapisz tylko raport kompozycja/obiekty-auto.json. Z --zapisz: wycięcie (npm run obiekt, SAM 2) i "obiekty" w rolka.json
// (z "auto": true; ponowne uruchomienie podmienia tylko automatyczne), kopia rolka.przed-obiekty-auto.json.
// Montaż naturalny i plan montażu z decyzją „pomiń” dla obiektów = nic nie robi (chyba że --wymus).
import fs from "node:fs";
import path from "node:path";
import { ROOT, IS_WIN, info, ok, uwaga, blad, znajdzProjekt, uruchom, zapiszJSONAtomowo, pythonSam } from "./lib.mjs";
import { przedmiotZeSlowa } from "./katalog-funkcji.mjs";
import { wczytajMape, wykrycieW } from "./mapa-przedmiotow.mjs";

const args = process.argv.slice(2);
const flaga = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d; };
const MAKS = Math.max(1, Math.min(4, Number(flaga("--maks", 2)) || 2));
// --ujecie N (1-based): tylko kandydaci z tego ujęcia, przy --zapisz sprzątane są tylko automatyczne wpisy tego ujęcia,
// raport kompozycja/obiekty-auto.json zostaje nienaruszony (podpowiedzi panelu dla innych ujęć nie znikają).
const UJ_ARG = flaga("--ujecie", null);
const FILTR = UJ_ARG == null ? null : Number(UJ_ARG) - 1;
if (FILTR != null && !(Number.isInteger(FILTR) && FILTR >= 0)) blad("--ujecie to numer ujęcia od 1.", "np. --ujecie 3");
const zapisz = args.includes("--zapisz"), wymus = args.includes("--wymus");
const proj = znajdzProjekt(args.find((a) => !a.startsWith("--")));
const czytaj = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const r2 = (x) => Math.round(x * 100) / 100;
const KOMP = path.join(proj, "kompozycja"), RJ = path.join(KOMP, "rolka.json"), ZJ = path.join(KOMP, ".zloz.json");
const mtime = (p) => fs.statSync(p, { throwIfNoEntry: false })?.mtimeMs || 0;

const rolka = czytaj(RJ);
if (!rolka?.ujecia?.length) blad("Rolka nie ma ujęć.", "Najpierw ułóż montaż (rolka.json).");
const plan = czytaj(path.join(KOMP, "plan-montazu.json"));
const pominiete = plan?.narzedzia?.some((n) => n.id === "obiekt" && n.decyzja === "pomin");
if (!wymus && (rolka.montaz === "naturalny" || pominiete)) {
  info(rolka.montaz === "naturalny" ? "Montaż naturalny: bez wyróżniania przedmiotów (--wymus, żeby mimo to dodać)." : "Plan montażu: obiekty pominięte (--wymus, żeby mimo to dodać).");
  zapiszJSONAtomowo(path.join(KOMP, "obiekty-auto.json"), { data: new Date().toISOString(), pominiete: true, kandydaci: [], wybrane: [] });
  process.exit(0);
}

// Automatyczne obiekty z poprzedniego uruchomienia nie blokują ujęć (zostaną podmienione).
const reczne = (u) => (u.obiekty || []).some((o) => !o.auto);
// .zloz.json musi mieć oś ujęć i być nowszy niż rolka.json: inaczej składamy.
let Z = czytaj(ZJ);
if (!Z?.ujecia || mtime(RJ) > mtime(ZJ)) {
  info("Składam rolkę, żeby znać czasy słów i ujęć…");
  const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "zloz.mjs"), proj], { cicho: true, timeout: 20 * 60 * 1000 });
  if (r.code !== 0) blad("Złożenie rolki się nie udało.", (r.stderr || r.stdout).trim().split("\n").slice(-2).join(" "));
  Z = czytaj(ZJ);
}
const slowa = Array.isArray(Z?.slowa) ? Z.slowa : [];
if (!slowa.length) { uwaga("Rolka nie ma słów z czasem (brak mowy albo napisów). Nie ma do czego dopasować efektu."); process.exit(0); }

const P = czytaj(path.join(proj, "scenariusz.json"));
const sceny = Array.isArray(P?.scenariusz) ? P.scenariusz : [];
const matFun = new Map((P?.materialy || []).map((m) => [String(m.id).toUpperCase(), m.pod_funkcje || []]));
const matPod = new Map([...matFun].map(([id, f]) => [id, f.includes("obiekt")]));
const rolaW = (t) => sceny.find((s) => s && t >= Number(s.od) && t < Number(s.do))?.rola || "";
const pierwszySegment = new Map();
for (const u of Z.ujecia) if (!pierwszySegment.has(u.rolka)) pierwszySegment.set(u.rolka, u.i);

const kandydaci = [], widziane = new Set();
for (const [slowo, t0] of slowa) {
  const p = przedmiotZeSlowa(slowo);
  if (!p) continue;
  const k = { slowo, t: r2(t0), przedmiot: p.nazwa, pojecie: p.pojecie };
  kandydaci.push(k);
  if ((Z.ujecia || []).some((u) => u.przebitki?.some((b) => t0 >= b.start && t0 < b.start + b.czas))) { k.powod = "na ekranie przebitka"; continue; }
  // Ujęcie na ekranie w chwili słowa albo tuż po nim (do 0,5 s: przenikanie, cięcie zaraz po słowie). Wygrywa to,
  // które zostaje dłużej na ekranie: przy przenikaniu wchodzące, przy słowie na końcu ujęcia następne.
  const zostaje = (x) => x.start + x.dur - Math.max(x.start, t0 - 0.15);
  const u = Z.ujecia.filter((x) => x.start <= t0 + 0.5 && t0 < x.start + x.dur && x.typ === "wideo").sort((a, b) => zostaje(b) - zostaje(a))[0];
  if (!u) { k.powod = "na ekranie nie ma nagrania wideo"; continue; }
  k.ujecie = u.rolka + 1;
  if (FILTR != null && u.rolka !== FILTR) { k.powod = `inne ujęcie (--ujecie ${FILTR + 1})`; continue; }
  if (u.krzywa) { k.powod = "ujęcie z krzywą prędkości"; continue; }
  if (pierwszySegment.get(u.rolka) !== u.i) { k.powod = "dalszy kawałek mikrocięcia"; continue; }
  if (reczne(rolka.ujecia[u.rolka] || {})) { k.powod = "ujęcie ma już ręcznie dodany obiekt"; continue; }
  const tEf = Math.max(u.start, t0 - 0.15), dl = Math.min(1.8, u.start + u.dur - tEf);
  if (dl < 0.8) { k.powod = `za mało czasu do końca ujęcia (${r2(dl)} s)`; continue; }
  const pref = String(u.src || "").split("/").pop().match(/^(M\d+)[_.]/i)?.[1]?.toUpperCase();
  const rola = rolaW(t0);
  k.wynik = 1 + (widziane.has(p.nazwa) ? 0 : 1) + (pref && matPod.get(pref) ? 1 : 0) + (["wartosc", "nagroda"].includes(rola) ? 0.5 : 0);
  widziane.add(p.nazwa);
  Object.assign(k, { rola, src: u.src, tEf: r2(tEf), dl: r2(dl), ts: r2(u.od + (tEf - u.start) * u.tempo), tempo: u.tempo, uStart: u.start, uDur: u.dur, uOd: u.od, rIdx: u.rolka, pref,
    efekt: "reflektor", sila: ["nagroda", "cta"].includes(rola) ? 0.45 : 0.62 });
}

// Do sprawdzenia SAM 3: najlepsze, jeden na przedmiot i ujęcie, odstęp >= 3 s, maks. 2 x MAKS (SAM 3 na CPU to ok. 1 min na klatkę).
const doSprawdzenia = [];
for (const k of kandydaci.filter((x) => x.wynik).sort((a, b) => b.wynik - a.wynik || a.t - b.t)) {
  // jedno ujęcie = jeden efekt; efekty co najmniej 3 s od siebie, ten sam przedmiot co najmniej 6 s
  if (doSprawdzenia.some((x) => x.rIdx === k.rIdx || Math.abs(x.tEf - k.tEf) < (x.przedmiot === k.przedmiot ? 6 : 3))) { k.powod ??= "za blisko innego efektu (albo to samo ujęcie)"; continue; }
  if (doSprawdzenia.length >= Math.min(4, MAKS * 2)) { k.powod ??= "limit sprawdzeń"; continue; }
  doSprawdzenia.push(k);
}
// Ocena wykrycia (z mapy albo z SAM 3): te same progi.
const ocen = (k, w) => {
  if (w.blad) { k.powod = w.blad.startsWith("Brak wag") ? "brak wag SAM 3" : "SAM 3 nie widzi przedmiotu w kadrze"; return; }
  if (w.pewnosc < 0.4) k.powod = `SAM 3 niepewny (${Math.round(w.pewnosc * 100)}%)`;
  else if (w.pole < 0.002 || w.pole > 0.35) k.powod = w.pole > 0.35 ? "przedmiot zajmuje prawie cały kadr" : "przedmiot za mały w kadrze";
  else k.ok = true;
};
const zMapy = [];
for (const k of doSprawdzenia) {
  const d = wykrycieW(wczytajMape(proj, k.src), k.pojecie, k.ts, k.ts + Math.min(k.dl, 1.2) * k.tempo, k.ts + 0.3 * k.tempo);
  if (!d) continue;
  zMapy.push(k);
  if (d.brak) { k.sam3 = { blad: "mapa", tKlatki: d.t, zrodlo: "mapa" }; k.powod = "SAM 3 nie widzi przedmiotu w kadrze (mapa przedmiotów)"; continue; }
  k.sam3 = { x: d.x, y: d.y, box: d.box, pewnosc: d.c, pole: d.pole, szer: d.szer, tKlatki: d.t, zrodlo: "mapa" };
  ocen(k, k.sam3);
}
if (zMapy.length) info(`Mapa przedmiotów zna ${zMapy.length} z ${doSprawdzenia.length} ${doSprawdzenia.length === 1 ? "momentu" : "momentów"}: bez ponownego SAM 3.`);
const doSam3 = doSprawdzenia.filter((k) => !zMapy.includes(k));
if (doSam3.length) {
  info(`SAM 3 sprawdza ${doSam3.length} ${doSam3.length === 1 ? "moment" : "momenty"} (na procesorze ok. 1 min każdy, na karcie graficznej kilka sekund)…`);
  const zap = doSam3.map((k) => ({ plik: path.join(proj, k.src), t: r2(k.ts + 0.3 * k.tempo), pojecie: k.pojecie }));
  const S = pythonSam(); // karta NVIDIA / Apple Silicon / procesor (npm run instaluj-sam)
  const r = uruchom(S.py, ["-X", "utf8", path.join(ROOT, "scripts", "sam3_wskaz.py"), "--wiele"], { input: JSON.stringify(zap), cicho: true, env: S.env, timeout: 60 * 60 * 1000 });
  const urz = (r.stderr.match(/SAM3 urządzenie: (.+)/) || [])[1], razem = (r.stderr.match(/SAM3 razem ([\d.]+) s/) || [])[1];
  if (urz) info(`SAM 3 liczył na: ${urz.trim()}${razem ? `, ${razem} s` : ""}`);
  let wyn = null;
  try { wyn = JSON.parse(r.stdout.trim().split(/\r?\n/).pop()); } catch {}
  if (!Array.isArray(wyn)) blad("SAM 3 nie zadziałał.", (r.stderr || r.stdout).trim().split("\n").slice(-2).join(" "));
  doSam3.forEach((k, i) => {
    const w = wyn[i] || {};
    k.sam3 = w.blad ? { blad: w.blad } : { x: w.x, y: w.y, box: w.box, pewnosc: w.pewnosc, pole: w.pole, szer: w.szer, tKlatki: zap[i].t };
    ocen(k, k.sam3);
  });
}
const wybrane = doSprawdzenia.filter((k) => k.ok).slice(0, MAKS);
for (const k of kandydaci) if (k.ok && !wybrane.includes(k)) k.powod = "limit efektów na rolkę";

// Dobór efektu do chwili (bez dwóch takich samych pod rząd):
//   scena z "na_ekranie" i materiał z pod_funkcje "napis_na_powierzchni" -> napis położony na przedmiocie (plaszczyzna.py),
//   hook -> obrys (przyciąga wzrok), nagroda -> aureola za przedmiotem, CTA -> iskry,
//   słowo z określeniem („wkładka formowana”) -> obrys + etykieta jadąca z przedmiotem, reszta: obrys / reflektor na zmianę.
const OKRESLENIE = /(ny|na|ne|ni|wy|wa|we|owy|owa|owe|ski|ska|skie|cki|cka|ący|ąca|ące|ty|ta|te)$/i;
const czysc = (t) => String(t || "").replace(/[*|]/g, " ").replace(/\s+/g, " ").trim();
const scenaW = (t) => sceny.find((x) => x && t >= Number(x.od) && t < Number(x.do));
let poprz = null;
for (const k of wybrane) {
  const ix = slowa.findIndex((w) => w[0] === k.slowo && Math.abs(w[1] - k.t) < 0.02);
  const nast = String(slowa[ix + 1]?.[0] || "").replace(/[^\p{L}]/gu, "");
  const fraza = nast.length > 3 && OKRESLENIE.test(nast) && !przedmiotZeSlowa(nast) ? `${k.przedmiot} ${nast.toLowerCase()}` : null;
  const sc = scenaW(k.t), napis = czysc(sc?.na_ekranie);
  const chceNapis = napis && napis.split(" ").length <= 4 && (matFun.get(k.pref) || []).includes("napis_na_powierzchni");
  if (chceNapis) Object.assign(k, { efekt: "napis_na", napis: sc.na_ekranie });
  else if (k.rola === "hook") k.efekt = "obrys";
  else if (k.rola === "nagroda") k.efekt = "aureola";
  else if (k.rola === "cta") k.efekt = "iskry";
  else if (fraza) Object.assign(k, { efekt: "obrys", etykieta: fraza });
  else k.efekt = poprz === "obrys" ? "reflektor" : "obrys";
  if (k.efekt === poprz && !k.etykieta && k.efekt !== "napis_na") k.efekt = k.efekt === "obrys" ? "reflektor" : "obrys";
  poprz = k.efekt;
}
const NAZWY = { obrys: "obrys", reflektor: "reflektor", aureola: "aureola za przedmiotem", iskry: "iskry", napis_na: "napis na przedmiocie" };

const raport = {
  data: new Date().toISOString(), zapisane: false,
  kandydaci: kandydaci.map(({ slowo, t, przedmiot, ujecie, wynik, powod, efekt, sam3 }) => ({ slowo, t, przedmiot, ujecie, wynik, powod: powod || null, efekt, sam3 })),
  wybrane: wybrane.map((k) => ({ slowo: k.slowo, t: k.tEf, czas: k.dl, przedmiot: k.przedmiot, ujecie: k.rIdx + 1, efekt: k.efekt, etykieta: k.etykieta || null, napis: k.napis || null, pewnosc: k.sam3.pewnosc })),
};
if (!kandydaci.length) info("W mowie nie pada nazwa żadnego przedmiotu z listy (wkładka, pęseta, krem…).");
for (const w of raport.wybrane) ok(`${w.t.toFixed(1)} s „${w.slowo}”: ${NAZWY[w.efekt]}${w.etykieta ? ` + etykieta „${w.etykieta}”` : ""}${w.napis ? ` „${czysc(w.napis)}”` : ""}, przedmiot: ${w.przedmiot} (ujęcie ${w.ujecie}, SAM 3 ${Math.round(w.pewnosc * 100)}%)`);
for (const k of raport.kandydaci.filter((x) => x.powod)) info(`  pominięte ${k.t.toFixed(1)} s „${k.slowo}”: ${k.powod}`);

// Automatyczne wpisy z poprzedniego uruchomienia znikają (ręczne zostają), przejście wraca do poprzedniego.
function sprzatnij(R) {
  for (const u of FILTR == null ? R.ujecia : [R.ujecia[FILTR]].filter(Boolean)) {
    if (u.obiekty?.some((o) => o.auto)) { u.obiekty = u.obiekty.filter((o) => !o.auto); if (!u.obiekty.length) delete u.obiekty; }
    if (u.sledzenie?.some((x) => x.auto === "obiekty")) { u.sledzenie = u.sledzenie.filter((x) => x.auto !== "obiekty"); if (!u.sledzenie.length) delete u.sledzenie; }
    if (u.napisy_na?.some((x) => x.auto)) { u.napisy_na = u.napisy_na.filter((x) => !x.auto); if (!u.napisy_na.length) delete u.napisy_na; }
    if (u.przejscie_ai?.zrodlo === "obiekty-auto") { u.przejscie_po = u.przejscie_ai.poprzednie || "ciecie"; delete u.przejscie_obiekt; delete u.przejscie_ai; }
  }
  if (FILTR == null && Array.isArray(R.sceny_ukryte_auto)) { R.sceny = [...(R.sceny || []), ...R.sceny_ukryte_auto]; delete R.sceny_ukryte_auto; }
}
const pyt = IS_WIN ? "python" : "python3";
const SAFE = { gora: 220, dol: 420, prawo: 140 };

if (FILTR != null && !wybrane.length) info(`· Brak propozycji dla ujęcia ${FILTR + 1}`);
else if (zapisz) {
  fs.copyFileSync(RJ, path.join(KOMP, "rolka.przed-obiekty-auto.json"));
  const R = czytaj(RJ);
  sprzatnij(R);
  let przejscieDodane = false;
  for (const [n, k] of wybrane.entries()) {
    const id = `auto_${k.pojecie.replace(/\W+/g, "_")}_${n + 1}`;
    const sk = 1080 / (k.sam3.szer || 1080);
    const u = R.ujecia[k.rIdx];
    // napis na przedmiocie: śledzenie płaszczyzny wokół ramki z SAM 3, tylko w bezpiecznej strefie i przy pewnym śledzeniu
    if (k.efekt === "napis_na") {
      const [x1, y1, x2, y2] = (k.sam3.box || [0, 0, 0, 0]).map((v) => v * sk);
      const w = Math.round(Math.min(860, Math.max(380, (x2 - x1) * 0.95))), h = Math.round(w * 0.3), cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
      const bezpieczny = cy - h / 2 > SAFE.gora + 20 && cy + h / 2 < 1920 - SAFE.dol - 20 && cx + w / 2 < 1080 - SAFE.prawo + 60 && cx - w / 2 > -60;
      const plik = `kompozycja/plaszczyzny/${id}.json`;
      fs.mkdirSync(path.join(proj, "kompozycja", "plaszczyzny"), { recursive: true });
      const r = bezpieczny ? uruchom(pyt, ["-X", "utf8", path.join(ROOT, "scripts", "plaszczyzna.py"), path.join(proj, k.src), path.join(proj, plik), "--x", String(Math.round(cx)), "--y", String(Math.round(cy)),
        "--t", String(k.sam3.tKlatki), "--od", String(r2(Math.max(0, k.ts - 0.1))), "--do", String(r2(k.ts + k.dl * k.tempo + 0.2)), "--w", String(w), "--h", String(h)], { cicho: true, timeout: 10 * 60 * 1000 }) : null;
      let wyn = null;
      try { wyn = r && JSON.parse(r.stdout.trim().split(/\r?\n/).pop()); } catch {}
      if (wyn?.ok && wyn.pewnosc >= 0.7) {
        u.napisy_na = [...(u.napisy_na || []), { plik, tekst: k.napis, start: r2(k.tEf - k.uStart), czas: k.dl, auto: true }];
        // ten sam tekst jako plansza w tym czasie byłby dublem: plansza idzie do sceny_ukryte_auto (wraca przy kolejnym uruchomieniu)
        const ukryj = (R.sceny || []).filter((x) => czysc(x.dane?.tekst).toLowerCase() === czysc(k.napis).toLowerCase() && Math.abs(Number(x.start) - k.tEf) < 2.5);
        if (ukryj.length) { R.sceny = R.sceny.filter((x) => !ukryj.includes(x)); R.sceny_ukryte_auto = [...(R.sceny_ukryte_auto || []), ...ukryj]; }
        k.zapisany = true;
        continue;
      }
      info(`  napis na przedmiocie niemożliwy (${!bezpieczny ? "poza bezpieczną strefą IG" : "powierzchnia źle się śledzi"}), daję obrys.`);
      k.efekt = "obrys";
    }
    // przejście przez kształt przedmiotu: efekt kończy się blisko końca ujęcia, jest następne ujęcie, przejście nie było ręczne
    const koniecUj = k.uStart + k.uDur, doKonca = koniecUj - (k.tEf + k.dl);
    const naPrzejscie = !przejscieDodane && doKonca <= 1.6 && k.rIdx < R.ujecia.length - 1 && !u.przejscie_recznie && !(u.segmenty?.length > 1) && k.rola !== "cta";
    const tDo = naPrzejscie ? r2(k.uOd + k.uDur * k.tempo + 0.05) : r2(k.ts + k.dl * k.tempo + 0.2);
    info(`Wycinam ${k.przedmiot} (SAM 2, ${r2((tDo - k.ts) / k.tempo)} s)…`);
    const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "obiekt.mjs"), proj, k.src, "--x", String(Math.round(k.sam3.x * sk)), "--y", String(Math.round(k.sam3.y * sk)),
      "--t", String(k.sam3.tKlatki), "--od", String(r2(Math.max(0, k.ts - 0.1))), "--do", String(tDo), "--id", id], { cicho: true, timeout: 60 * 60 * 1000 });
    if (r.code !== 0) { uwaga(`  ${k.przedmiot}: wycięcie się nie udało (${(r.stderr || r.stdout).trim().split("\n").pop()}).`); continue; }
    u.obiekty = [...(u.obiekty || []), { id, efekt: k.efekt, ...(k.efekt === "reflektor" ? { sila: ["nagroda", "cta"].includes(k.rola) ? 0.45 : 0.62 } : {}), start: r2(k.tEf - k.uStart), czas: k.dl, auto: true, slowo: k.slowo }];
    if (k.etykieta) u.sledzenie = [...(u.sledzenie || []), { obiekt: id, element: "etykieta", tekst: k.etykieta, auto: "obiekty" }];
    if (naPrzejscie) {
      const d = czytaj(path.join(KOMP, "obiekty", `${id}.json`));
      const tKon = k.uOd + k.uDur * k.tempo;
      if (d?.kontury?.some((x) => x.p && Math.abs(x.t - tKon) <= 0.35)) {
        u.przejscie_ai = { zrodlo: "obiekty-auto", poprzednie: u.przejscie_po || "ciecie", powod: `przedmiot (${k.przedmiot}) jest w kadrze do końca ujęcia` };
        u.przejscie_po = "przez_przedmiot"; u.przejscie_obiekt = id;
        przejscieDodane = k.przejscie = true;
      }
    }
    k.zapisany = true;
  }
  zapiszJSONAtomowo(RJ, R);
  raport.zapisane = true;
  raport.wybrane = wybrane.filter((k) => k.zapisany).map((k) => ({ slowo: k.slowo, t: k.tEf, czas: k.dl, przedmiot: k.przedmiot, ujecie: k.rIdx + 1, efekt: k.efekt, etykieta: k.etykieta || null, napis: k.napis || null, przejscie: !!k.przejscie, pewnosc: k.sam3.pewnosc }));
  ok(`Dodane do rolka.json: ${raport.wybrane.length}${raport.wybrane.some((w) => w.przejscie) ? " + przejście przez kształt przedmiotu" : ""}. Kopia: kompozycja/rolka.przed-obiekty-auto.json. Złóż rolkę (zloz), żeby zobaczyć efekt.`);
} else if (wybrane.length) info("To propozycje. Dodaj je: npm run obiekty-auto -- <projekt> --zapisz");
if (FILTR == null) zapiszJSONAtomowo(path.join(KOMP, "obiekty-auto.json"), raport);
