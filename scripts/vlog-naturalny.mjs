// Vlog naturalny: mowa i dźwięk z miejsca, przebitki dobrane do treści zdań (nie reklama, nie rytm muzyki).
//   npm run vlog-naturalny -- <projekt> [--rodzaj auto|dzien|lektor|opowiesc] [--dlugosc 45] [--bez-ai] [--bez-koloru] [--force]
// Przebieg (logika decyzji w czystych modułach: ciecie-mowy, jakosc-klipow, vlog-naturalny-plan, lektor-czasy):
// 1. Ochrona ręcznego montażu (bez --force odmawia), kopia kompozycja/rolka.przed-vlog.json.
// 2. normalizuj nowych plików z raw/ (bez --cisza), godzina nagrania i próbki co 0,25 s każdego klipu.
// 3. Lektor (audio/lektor.*, rolka.voiceover.src, proxy/L1_*): gdy audio/lektor_ciety.wav jest starszy, npm run lektor.
// 4. Mowa: głośność, potem transkrypcja do napisy/slowa/<klip>.json (cache), < 1,2 słowa/s albo błąd = ujęcie bez mowy.
//    Zdania Z1… po plikach w kolejności godzin, powtórzone podejścia wypadają. W rodzaju lektor zdania są z lektora.
// 5. Rodzaj (--rodzaj auto): lektor -> lektor, jedno długie gadane nagranie -> opowiesc, inaczej dzien.
// 6. Okna przebitek (do 3 z klipu, 1,2-4 s), twarz (≥ 4% kadru w ≥ 30% klatek), rytm (analiza_akcji.py) -> tempo.
// 7. Opis okien przez Claude z klatek (cache kompozycja/vlog-naturalny/okna.json), pomijany przy --bez-ai.
// 8. Plan od Claude (zasady naturalnego montażu), walidacja, jedna poprawka, inaczej plan bez AI.
// 9. rolka.json (format 12), potem stabilizacja maks. 3 poruszonych okien i kolor dnia (tylko ujęcia bez mowy).
// Raport: kompozycja/vlog-naturalny.json.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, blad, ok, info, uwaga, szary, znajdzProjekt, ffprobe, uruchom, wczytajRolke, zgodaNaWizerunek, osobaZConfigu, ROZSZ_WIDEO, ROZSZ_OBRAZ } from "./lib.mjs";
import { godzinaNagrania, probkiKlipu, medianyDnia, czyMowa, najlepszeOkna } from "./jakosc-klipow.mjs";
import { podzielNaZdania, usunPowtorzenia } from "./ciecie-mowy.mjs";
import { wykryjRodzaj, SCHEMAT_PLANU, planBezAI, walidujPlan, dlugoscPlanu, zlozRolke, PRZEBITKA_MIN, PRZEBITKA_MAX, NADMIAR, MAX_TEKSTOW } from "./vlog-naturalny-plan.mjs";
import { znajdzLektora } from "./lektor-czasy.mjs";
import { mapaTwarzy } from "./twarz-dane.mjs";
import { claudeJson } from "./claude-json.mjs";

const KROK = 0.25;
const SLOWA_NA_S = 1.2; // mowa potwierdzona transkrypcją
const TWARZ_KADR = 0.04, TWARZ_KLATKI = 0.3; // okno z twarzą: ≥ 4% kadru w ≥ 30% klatek
const RYTM_PROG = 0.55, RYTM_MIN_S = 2.5; // powtarzalny ruch (jak akcja.mjs)
const STAB_RUCH = 6, STAB_MAX = 3; // poruszone okno: ruch > 6 × mediana dnia; maks. 3 stabilizacje
const MAX_KLATEK = 60; // okien do opisania w jednym wywołaniu Claude
const JASNOSC_MIN = 45; // średnia jasność (0-255) poniżej: nagranie za ciemne (jak „za ciemny” w vlog.mjs)
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const pl = (x, n = 1) => String(Math.round(x * 10 ** n) / 10 ** n).replace(".", ",");
const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(Math.floor(min % 60)).padStart(2, "0")}`;
const czytajJ = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
const sr = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/**
 * Kandydaci na przebitki. W tym projekcie tylko okna nagrań rolki (`zrodlo: "rolka"`);
 * biblioteka i internet dopiszą tu swoje okna (`zrodlo: "biblioteka" | "internet"`) bez zmian w planie i walidacji.
 */
export function zrodlaPrzebitek(proj, { okna = [] } = {}) {
  return okna.map((o) => ({ ...o, zrodlo: "rolka" }));
}

// imię z ustawień (config.json -> gabinet.osoba) w przypadkach: OS.mian, OS.dop...; czytane przy każdym użyciu
const OS = new Proxy({}, { get: (_, k) => osobaZConfigu()[k] });

const OPIS_RODZAJU = {
  dzien: "dzień z telefonem: wypowiedzi do kamery z ciągu dnia, po kolei w czasie, a między nimi krótkie chwile dnia z dźwiękiem z miejsca",
  lektor: "lektor wieczorem: jedno nagranie komentarza gra w całości, pod nim ujęcia dnia dobrane do treści zdań",
  opowiesc: "opowieść: dłuższe nagranie „siedzę i opowiadam”, twarz na początku i w ważnych zdaniach, reszta to przebitki pasujące do treści",
};

function promptOkien(okna, kontekst) {
  return `Opisujesz krótkie fragmenty nagrań z telefonu do vloga gabinetu beauty ${OS.dop} (kosmetologia: brwi, rzęsy, twarz; podologia: stopy, paznokcie; plus zwykłe chwile dnia).
W bieżącym katalogu są obrazki <id>.jpg: każdy to jedna klatka ze środka fragmentu. Przeczytaj KAŻDY obrazek narzędziem Read i dopiero potem odpowiedz.

FRAGMENTY (id: plik, godzina, długość)
${okna.map((o) => `${o.id}: ${path.basename(o.src)}, ${o.godzina}, ${pl(o.do - o.od)} s${kontekst[o.src] ? `; całe nagranie wg wcześniejszego rozpoznania: ${kontekst[o.src]}` : ""}`).join("\n")}

DLA KAŻDEGO FRAGMENTU
- id: jak na liście
- opis: co widać, do 12 słów, konkretnie (miejsce, przedmioty, czynność), np. „kawa na blacie w recepcji, poranne światło”
- czynnosc: co się dzieje, 1-4 słowa (np. „parzenie kawy”, „frezowanie paznokcia”, „sprzątanie stanowiska”), „brak”, gdy nic się nie dzieje
- twarz_innej_osoby: true, gdy widać twarz osoby innej niż ${OS.mian} (klientka, ktoś w tle) tak, że da się ją rozpoznać; w razie wątpliwości true
Opisuj to, co widać. Bez ocen urody i bez diagnoz.`;
}

const SCHEMAT_OKIEN = {
  type: "object",
  properties: {
    okna: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, opis: { type: "string" }, czynnosc: { type: "string" }, twarz_innej_osoby: { type: "boolean" } },
        required: ["id", "opis", "czynnosc", "twarz_innej_osoby"],
      },
    },
  },
  required: ["okna"],
};

function promptPlanu({ rodzaj, cel, zdania, okna, zgoda }) {
  const twarzOk = zgoda === "tak";
  const zasadyRodzaju = {
    dzien: `- Kolejność bloków zgodna z godziną (zdania i chwile po kolei w czasie dnia).
- Pierwszy blok mowy z twarzą (twarz "cala" albo "poczatek"); chwile między wypowiedziami pokazują dzień.`,
    lektor: `- Głos lektora gra w całości: użyj WSZYSTKICH zdań w jednym bloku mowy, w kolejności, twarz "brak", pominiete_zdania puste.
- Przebitki mają pokryć cały lektor: kolejne przebitki pod kolejnymi zdaniami, każda pod zdaniem, do którego treści pasuje.
- Bez bloków chwila (pod lektorem nie ma przerw).`,
    opowiesc: `- Twarz w pierwszym zdaniu (pierwszy blok mowy: twarz "poczatek" albo "cala") i przy puencie; reszta zdań pod przebitkami pasującymi do treści.
- Chwile tylko wtedy, gdy naprawdę pasują jako oddech między częściami opowieści.`,
  }[rodzaj];
  return `Układasz plan vloga naturalnego z nagrań ${OS.dop} (gabinet beauty). Ma wyglądać jak vlog zmontowany przez nią samą: ludzki, mówiony, bez reklamy.
Rodzaj: ${rodzaj} (${OPIS_RODZAJU[rodzaj]}).
Cel długości: ${cel} s, najwyżej ${r2(cel * NADMIAR)} s. Długość = suma długości użytych zdań (dl) + czas chwil; przebitki i teksty nic nie dodają. Mowa ma pierwszeństwo: przy za długiej mowie wybierz całe zdania (resztę wpisz do pominiete_zdania), nie przyspieszaj.
Zgoda klientki na wizerunek: ${zgoda}.

ZDANIA (id | godzina | dl s | tekst), w kolejności nagrania
${zdania.length ? zdania.map((z) => `${z.id} | ${Number.isFinite(z.min) ? hhmm(z.min) : "-"} | ${pl(z.dl)} | ${z.tekst}`).join("\n") : "(brak nagrań z mową: film z samych chwil i najwyżej 3 krótkich tekstów)"}

PRZEBITKI (id | godzina | maks. długość na ekranie s | opis | czynność | twarz | tempo)
${okna.length ? okna.map((o) => `${o.id} | ${o.godzina} | ${pl(Math.min(PRZEBITKA_MAX, (o.do - o.od) / (o.tempo_propozycja > 1 ? o.tempo_propozycja : 1)))} | ${o.opis} | ${o.czynnosc || "-"} | ${o.twarz ? "TWARZ" : "-"} | ${o.tempo_propozycja > 1 ? `przyspieszone x${o.tempo_propozycja}` : "1"}`).join("\n") : "(brak)"}

ZASADY
- Zacznij od najciekawszego momentu (zdanie albo chwila), nie od powitania.
${zasadyRodzaju}
- Przebitka ma pasować do treści zdania, pod którym stoi (start_zdanie). Nie dawaj przebitki sprzecznej ze zdaniem (np. „pierwsza klientka” na tle wieczornego sprzątania).
- Każda przebitka najwyżej raz w całym planie. Czas przebitki i chwili ${pl(PRZEBITKA_MIN)}-${pl(PRZEBITKA_MAX)} s i nie dłuższy niż jej maks. długość.
- ${twarzOk ? "Przebitki oznaczone TWARZ wolno użyć (jest zgoda), ale z umiarem." : "Przebitek oznaczonych TWARZ NIE używaj (brak zgody na wizerunek)."}
- Przyspieszone przebitki jako chwila: dzwiek false. Zwykłe chwile: dzwiek true (słychać dźwięk z miejsca).
- Nie wymyślaj tekstu do napisów mowy (napisy idą z transkrypcji). Teksty na ekranie: najwyżej ${MAX_TEKSTOW}, krótkie (do 6 słów), mówione, np. godzina i kontekst („9:12, kawa nr 2”), bez haseł reklamowych.
- Bez obietnic medycznych i gwarancji efektu w tekstach.
- Koniec naturalny: ostatnie zdanie albo chwila, która dobrze się zapętla. Bez CTA, bez „obserwuj”, bez plansz.

FORMAT
- blok mowa: zdania (id po kolei), twarz "cala" | "poczatek" | "brak" ("brak" = przebitki pokrywają cały blok, "poczatek" = twarz przez pierwsze zdanie), przebitki [{id, start_zdanie: id zdania z tego bloku, czas}]
- blok chwila: przebitka (id), czas, dzwiek
- blok tekst: tekst, przy_bloku (indeks bloku w tablicy bloki, od 0)
- pominiete_zdania: id zdań, których nie użyłaś; uzasadnienie: 1-2 zdania po polsku.`;
}

// Okna rytmu (akcja.mjs): próbki ≥ 0,55 scalone, gdy przerwa ≤ 1 s; zakres ±1 s; zakresy bliżej niż 0,6 s scalone.
function zakresyRytmu(rytm, dl) {
  const runy = [];
  for (const [t, s] of rytm || []) {
    if (s < RYTM_PROG) continue;
    const l = runy.at(-1);
    if (l && t - l[1] <= 1.0) l[1] = t; else runy.push([t, t]);
  }
  const zakresy = [];
  for (const [t1, t2] of runy) {
    const a = Math.max(0, t1 - 1), b = Math.min(dl, t2 + 1), l = zakresy.at(-1);
    if (l && a - l[1] < 0.6) l[1] = Math.max(l[1], b); else zakresy.push([a, b]);
  }
  return zakresy;
}

async function main() {
  const args = process.argv.slice(2);
  const flaga = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d; };
  const rodzajArg = flaga("--rodzaj", "auto");
  const CEL = Math.min(90, Math.max(15, Number(flaga("--dlugosc", 45)) || 45));
  const bezAI = args.includes("--bez-ai"), bezKoloru = args.includes("--bez-koloru"), force = args.includes("--force");
  if (!["auto", "dzien", "lektor", "opowiesc"].includes(rodzajArg)) blad(`Nieznany rodzaj „${rodzajArg}”.`, "Dostępne: auto, dzien, lektor, opowiesc.");
  const proj = znajdzProjekt(args.find((a) => !a.startsWith("--")));
  const nazwaProj = path.basename(proj);
  const KOMP = path.join(proj, "kompozycja");
  const RJ = path.join(KOMP, "rolka.json");
  const decyzje = [], ostrzezenia = [];
  let koszt = 0; // z odpowiedzi claudeJson (total_cost_usd); ten sam koszt zapisuje się w _koszty-ai.jsonl

  // --- 1. ochrona ---
  const rolka = wczytajRolke(proj);
  if ((rolka.ujecia || []).filter((u) => u.src && fs.existsSync(path.join(proj, u.src))).length && !rolka.vlog && !force) {
    blad("Ta rolka ma już ręcznie ułożone ujęcia.", "Vlog naturalny je zastąpi. Uruchom z --force (kopia zostanie w kompozycja/rolka.przed-vlog.json).");
  }

  // --- 2. nagrania, proxy, godziny, próbki ---
  const RAW = path.join(proj, "raw");
  const raw = fs.existsSync(RAW) ? fs.readdirSync(RAW).filter((n) => ROZSZ_WIDEO.test(n) || ROZSZ_OBRAZ.test(n)).sort() : [];
  for (const n of raw.filter((x) => ROZSZ_OBRAZ.test(x))) decyzje.push({ plik: n, decyzja: "pominięty", powod: "zdjęcie (vlog naturalny bierze tylko nagrania wideo)" });
  let klipy = raw.filter((n) => ROZSZ_WIDEO.test(n)).map((n) => ({ n, base: path.parse(n).name }));
  const bezProxy = klipy.filter((k) => !fs.existsSync(path.join(proj, "proxy", k.base + ".mp4"))).map((k) => k.n);
  if (bezProxy.length) {
    info(`Przygotowuję ${bezProxy.length} nagrań (pion, 30 fps, czysty dźwięk)...`);
    fs.mkdirSync(path.join(proj, "proxy"), { recursive: true });
    const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "normalizuj.mjs"), proj, ...bezProxy], { pokaz: true, timeout: 60 * 60 * 1000 });
    if (r.code !== 0) blad("Nie udało się przygotować nagrań.", "Sprawdź log powyżej.");
  }

  // --- 3. lektor ---
  let lektorRel = rodzajArg === "auto" || rodzajArg === "lektor" ? znajdzLektora(proj) : null;
  if (rodzajArg === "lektor" && !lektorRel) blad("Nie ma nagrania lektora.", "Nagraj lektora w panelu albo wrzuć plik jako audio/lektor.webm (lub .m4a/.wav).");
  const CIETY = "audio/lektor_ciety.wav", NAPISY_LEKTORA = "napisy/lektor_ciety.json";
  if (lektorRel) {
    const juzPrzetworzony = /^audio\/lektor_(ciety|czysty)\.wav$/i.test(lektorRel);
    const swiezy = mtime(path.join(proj, CIETY)) > mtime(path.join(proj, lektorRel)) && fs.existsSync(path.join(proj, NAPISY_LEKTORA));
    if (!juzPrzetworzony && !swiezy) {
      info(`Lektor: ${lektorRel} -> czysty głos, transkrypcja, cięcie pauz...`);
      const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "lektor.mjs"), proj, lektorRel], { pokaz: true, timeout: 60 * 60 * 1000 });
      if (r.code !== 0) blad("Nie udało się przygotować lektora.", "Sprawdź log powyżej.");
    } else info(szary(`= ${CIETY} (już jest)`));
    if (!fs.existsSync(path.join(proj, CIETY)) || !fs.existsSync(path.join(proj, NAPISY_LEKTORA))) blad("Brak uciętego lektora.", `Uruchom: npm run lektor -- ${nazwaProj}`);
  }
  // nagranie lektora z materiału L1 (albo nagranie z mową użyte jako lektor) nie jest przebitką;
  // przy ponownym uruchomieniu lektorem jest już audio/lektor_ciety.wav, źródło pamięta poprzedni raport
  const PLIK_RAPORTU = path.join(KOMP, "vlog-naturalny.json");
  const lektorZrodlo = lektorRel && /^audio\/lektor_(ciety|czysty)\.wav$/i.test(lektorRel) ? czytajJ(PLIK_RAPORTU, {})?.lektor_zrodlo || null : lektorRel;
  const lektorBaza = lektorZrodlo?.startsWith("proxy/") ? path.parse(lektorZrodlo).name : null;
  if (lektorBaza) klipy = klipy.filter((k) => k.base !== lektorBaza);
  const trybLektora = !!lektorRel; // auto z lektorem albo --rodzaj lektor

  info(`Mierzę ${klipy.length} nagrań (ostrość, jasność, ruch, głośność)...`);
  for (const k of klipy) {
    k.src = `proxy/${k.base}.mp4`;
    const p = path.join(proj, k.src);
    if (!fs.existsSync(p)) { decyzje.push({ plik: k.n, decyzja: "odrzucony", powod: "brak proxy (normalizacja się nie udała)" }); k.odrzucony = true; continue; }
    Object.assign(k, godzinaNagrania(path.join(RAW, k.n)));
    k.dl = ffprobe(p).duration;
    k.probki = probkiKlipu(p, { krok: KROK });
    info(szary(`  ${k.n}: ${pl(k.dl)} s, ${hhmm(k.min)} (${k.zrodlo})`));
  }
  klipy = klipy.filter((k) => !k.odrzucony).sort((a, b) => (a.data || "").localeCompare(b.data || "") || a.min - b.min);
  const med = medianyDnia(klipy.flatMap((k) => k.probki));
  const zPliku = klipy.filter((k) => k.zrodlo === "plik");
  if (zPliku.length) ostrzezenia.push(`${zPliku.length} nagrań nie ma godziny w metadanych (wzięta data pliku): ${zPliku.map((k) => k.n).join(", ")}. Sprawdź kolejność.`);

  // --- 4. mowa ---
  const nagraniaMowy = [];
  let zdania = [], usuniete = [];
  for (const k of klipy) {
    if (k.dl < 0.8 || k.probki.length < 3) { decyzje.push({ plik: k.n, decyzja: "odrzucony", powod: "za krótki" }); k.odrzucony = true; continue; }
    if (trybLektora) continue; // w rodzaju lektor wszystkie nagrania to obraz dnia
    const { mowa, mowaS } = czyMowa(k.probki, KROK);
    k.mowaS = mowaS;
    if (!mowa) continue;
    const json = `napisy/slowa/${k.base}.json`, dst = path.join(proj, json);
    if (!(fs.existsSync(dst) && mtime(dst) > mtime(path.join(proj, k.src)))) {
      info(`Transkrypcja ${k.n}...`);
      const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "transkrybuj.mjs"), proj, k.src, "--do", json], { pokaz: true, timeout: 60 * 60 * 1000 });
      if (r.code !== 0) { fs.rmSync(dst, { force: true }); decyzje.push({ plik: k.n, decyzja: "bez mowy", powod: "transkrypcja się nie udała, nagranie idzie jako ujęcie bez mowy" }); continue; }
    } else info(szary(`= ${json} (już jest)`));
    let slowa = czytajJ(dst, []);
    if (!Array.isArray(slowa)) slowa = slowa?.words || [];
    const span = slowa.length ? slowa[slowa.length - 1].end - slowa[0].start : 0;
    const naS = span > 0 ? slowa.length / span : 0;
    if (slowa.length < 3 || naS < SLOWA_NA_S) {
      decyzje.push({ plik: k.n, decyzja: "bez mowy", powod: slowa.length ? `za mało słów (${pl(naS)} słowa/s)` : "pusta transkrypcja" });
      continue;
    }
    k.mowa = true; k.slowa = slowa;
    nagraniaMowy.push({ plik: k.src, dl: k.dl, mowaS });
  }
  // zdania: ciągła numeracja Z1… po plikach w kolejności godzin
  if (trybLektora) {
    let slowa = czytajJ(path.join(proj, NAPISY_LEKTORA), []);
    if (!Array.isArray(slowa)) slowa = slowa?.words || [];
    if (!slowa.length) blad("Transkrypcja uciętego lektora jest pusta.", `Sprawdź nagranie i uruchom: npm run lektor -- ${nazwaProj}`);
    // ucięty lektor gra w całości: zdanie zajmuje od-do na osi uciętego audio (nic więcej nie wycinamy)
    zdania = podzielNaZdania(slowa, { plik: CIETY }).map((z) => ({ ...z, segmenty: [[z.od, z.do]], dl: r3(z.do - z.od) }));
  } else {
    for (const k of klipy.filter((x) => x.mowa)) {
      const zd = podzielNaZdania(k.slowa, { plik: k.src, start: zdania.length + 1 }).map((z) => ({ ...z, min: r2(k.min + z.od / 60) }));
      decyzje.push({ plik: k.n, decyzja: "mowa", powod: `${zd.length} zdań, ${pl(k.slowa.length / Math.max(0.1, k.slowa[k.slowa.length - 1].end - k.slowa[0].start))} słowa/s` });
      zdania.push(...zd);
    }
    ({ zdania, usuniete } = usunPowtorzenia(zdania));
    for (const u of usuniete) info(szary(`  powtórzone podejście: ${u.id} (zostaje ${u.zamiast})`));
  }

  // --- 5. rodzaj ---
  const { rodzaj, powod: powodRodzaju } = rodzajArg === "auto"
    ? wykryjRodzaj({ lektor: lektorRel, nagraniaMowy })
    : { rodzaj: rodzajArg, powod: "wybrany ręcznie (--rodzaj)" };
  if (rodzaj === "opowiesc" && !zdania.length) blad("Rodzaj opowieść potrzebuje nagrania z mową.", "Nagraj dłuższą wypowiedź do kamery albo wybierz --rodzaj dzien.");
  info(`Rodzaj: ${rodzaj} (${powodRodzaju})`);

  // --- 6. okna przebitek ---
  const broll = klipy.filter((k) => !k.odrzucony && !k.mowa);
  let okna = [];
  for (const k of broll) {
    const w = najlepszeOkna(k.probki, med, { krok: KROK });
    if (!w.length) { decyzje.push({ plik: k.n, decyzja: "odrzucony", powod: "za krótki na przebitkę (< 1,2 s)" }); k.odrzucony = true; continue; }
    for (const x of w) {
      const pr = k.probki.filter((p) => p.t >= x.od - 1e-6 && p.t < x.do - 1e-6);
      okna.push({
        src: k.src, od: x.od, do: x.do, ocena: x.ocena, min: r2(k.min + x.od / 60), godzina: hhmm(k.min + x.od / 60),
        zrodlo_godziny: k.zrodlo, twarz: false, tempo_propozycja: 1, opis: `${k.base}, ${hhmm(k.min + x.od / 60)}`,
        ruch: r2(sr(pr.map((p) => p.ruch))), _k: k,
      });
    }
  }
  // twarz (mapa twarzy, cache kompozycja/twarz/)
  if (okna.length) {
    info("Szukam twarzy w ujęciach bez mowy...");
    const bledyTwarzy = [];
    for (const k of broll.filter((x) => !x.odrzucony)) {
      const d = mapaTwarzy(proj, k.src);
      if (d.blad) { bledyTwarzy.push(k.n); continue; }
      const W = d.w || 1080, H = d.h || 1920;
      for (const o of okna.filter((x) => x._k === k)) {
        const kl = (d.klatki || []).filter((f) => f.t >= o.od - 0.05 && f.t <= o.do + 0.05);
        const duze = kl.filter((f) => f.ok && f.box && ((f.box[2] - f.box[0]) * (f.box[3] - f.box[1])) / (W * H) >= TWARZ_KADR).length;
        if (kl.length && duze / kl.length >= TWARZ_KLATKI) o.twarz = true;
      }
    }
    if (bledyTwarzy.length) ostrzezenia.push(`Mapa twarzy nie zadziałała dla: ${bledyTwarzy.join(", ")}. Sprawdź ręcznie, czy w przebitkach nie widać twarzy klientek.`);
  }
  // rytm (analiza_akcji.py jak w akcja.mjs) -> propozycja przyspieszenia
  if (okna.length) {
    const zad = broll.filter((k) => !k.odrzucony).map((k, i) => ({ id: String(i), plik: path.join(proj, k.src), od: 0, do: k.dl, _k: k }));
    const tmp = path.join(os.tmpdir(), `vlogn_akcja_${process.pid}.json`);
    fs.writeFileSync(tmp, JSON.stringify(zad.map(({ _k, ...z }) => z)));
    info("Szukam powtarzalnego ruchu (długie czynności do przyspieszenia)...");
    const r = uruchom(process.platform === "win32" ? "python" : "python3", [path.join(ROOT, "scripts", "analiza_akcji.py"), tmp], { cicho: true, timeout: 30 * 60 * 1000 });
    fs.rmSync(tmp, { force: true });
    let A = null;
    try { if (r.code === 0) A = JSON.parse(r.stdout.trim().split("\n").pop()); } catch {}
    if (!A) ostrzezenia.push("Analiza ruchu się nie udała: bez propozycji przyspieszeń.");
    else for (const z of zad) {
      const zakresy = zakresyRytmu(A[z.id]?.rytm, z.do);
      for (const o of okna.filter((x) => x._k === z._k)) {
        const dlOkna = o.do - o.od;
        const trafiony = zakresy.find(([a, b]) => Math.min(b, o.do) - Math.max(a, o.od) >= Math.min(RYTM_MIN_S, dlOkna) - 1e-6 && b - a >= RYTM_MIN_S);
        if (trafiony) o.tempo_propozycja = trafiony[1] - trafiony[0] > 4 ? 3 : 2;
      }
    }
  }
  okna.sort((a, b) => a.min - b.min || a.od - b.od).forEach((o, i) => { o.id = `P${i + 1}`; });

  // --- 7. opisy okien (Claude, cache) ---
  const KAT_VN = path.join(KOMP, "vlog-naturalny");
  const PLIK_OKIEN = path.join(KAT_VN, "okna.json");
  const klucz = (o) => `${o.src}|${Math.round(mtime(path.join(proj, o.src)))}|${o.od}|${o.do}`;
  if (!bezAI && okna.length) {
    const cache = czytajJ(PLIK_OKIEN, {});
    const brak = okna.filter((o) => !cache[klucz(o)]).slice(0, MAX_KLATEK);
    if (okna.filter((o) => !cache[klucz(o)]).length > MAX_KLATEK) ostrzezenia.push(`Opisano pierwsze ${MAX_KLATEK} okien, reszta ma opis z nazwy pliku.`);
    if (brak.length) {
      const kontekst = {};
      for (const w of czytajJ(path.join(KOMP, "rozpoznanie.json"), {})?.pliki || []) {
        const base = path.parse(String(w.plik || "")).name;
        const opis = [w.czynnosc, w.opis].filter(Boolean).join(": ");
        if (base && opis) kontekst[`proxy/${base}.mp4`] = opis;
      }
      const kat = fs.mkdtempSync(path.join(os.tmpdir(), "vlogn_"));
      try {
        for (const o of brak) {
          uruchom("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", String(r3((o.od + o.do) / 2)), "-i", path.join(proj, o.src), "-frames:v", "1", "-vf", "scale=360:-2", path.join(kat, `${o.id}.jpg`)], { cicho: true });
        }
        const zKlatka = brak.filter((o) => fs.existsSync(path.join(kat, `${o.id}.jpg`)));
        if (zKlatka.length) {
          info(`Claude ogląda ${zKlatka.length} fragmentów nagrań...`);
          const odp = await claudeJson(promptOkien(zKlatka, kontekst), SCHEMAT_OKIEN, { obrazy: kat, timeout: 10 * 60 * 1000 });
          koszt += odp.koszt || 0;
          for (const w of odp.dane.okna || []) {
            const o = zKlatka.find((x) => x.id === w.id);
            if (o) cache[klucz(o)] = { opis: String(w.opis || "").trim(), czynnosc: String(w.czynnosc || "").trim(), twarz_innej_osoby: !!w.twarz_innej_osoby };
          }
          fs.mkdirSync(KAT_VN, { recursive: true });
          fs.writeFileSync(PLIK_OKIEN, JSON.stringify(cache, null, 1) + "\n", "utf8");
        }
      } catch (e) {
        ostrzezenia.push(`Opis okien przez Claude się nie udał (${String(e.message).slice(0, 160)}): opisy z nazwy pliku.`);
      } finally {
        fs.rmSync(kat, { recursive: true, force: true });
      }
    }
    for (const o of okna) {
      const c = cache[klucz(o)];
      if (!c) continue;
      if (c.opis) o.opis = c.opis;
      o.czynnosc = c.czynnosc;
      if (c.twarz_innej_osoby) { o.twarz = true; o.twarz_innej_osoby = true; }
    }
  }
  okna = zrodlaPrzebitek(proj, { okna });
  const zgoda = zgodaNaWizerunek(proj);
  const zTwarza = okna.filter((o) => o.twarz);
  if (zTwarza.length && zgoda !== "tak") ostrzezenia.push(`${zTwarza.length} okien z twarzą (${zTwarza.map((o) => o.id).join(", ")}) pominiętych: brak zgody na wizerunek.`);
  const oknaPlan = okna.map(({ _k, ...o }) => o);
  if (!zdania.length && !oknaPlan.length) blad("Nie ma z czego zmontować vloga.", "Wrzuć nagrania dnia do raw/ (albo nagraj lektora).");

  // --- 8. plan ---
  const kontekstPlanu = { rodzaj, zdania, okna: oknaPlan, cel: CEL, zgoda };
  let plan = null, poprawki = [], planZ = "bez-ai";
  if (!bezAI) {
    let prompt = promptPlanu(kontekstPlanu);
    for (let proba = 1; proba <= 2 && !plan; proba++) {
      try {
        info(proba === 1 ? "Claude układa plan vloga..." : "Claude poprawia plan...");
        const odp = await claudeJson(prompt, SCHEMAT_PLANU, { timeout: 8 * 60 * 1000 });
        koszt += odp.koszt || 0;
        const w = walidujPlan(odp.dane, kontekstPlanu);
        if (!w.bledy.length) { plan = w.plan; poprawki = w.poprawki; planZ = "claude"; break; }
        ostrzezenia.push(`Plan od Claude (próba ${proba}) miał błędy: ${w.bledy.join(" ")}`);
        prompt = `${promptPlanu(kontekstPlanu)}\n\nPOPRZEDNI PLAN MIAŁ BŁĘDY, popraw je:\n- ${w.bledy.join("\n- ")}`;
      } catch (e) {
        ostrzezenia.push(`Claude nie ułożył planu: ${String(e.message).slice(0, 200)}`);
        break;
      }
    }
    if (!plan) planZ = "bez-ai po błędzie";
  }
  if (!plan) {
    const w = walidujPlan(planBezAI({ rodzaj, zdania, okna: oknaPlan, cel: CEL }), kontekstPlanu);
    if (w.bledy.length) blad("Nie udało się ułożyć planu vloga.", w.bledy.join(" "));
    plan = w.plan; poprawki = w.poprawki;
  }

  // --- 9. rolka.json ---
  const nowa = zlozRolke({
    rolka, rodzaj, plan, zdania, okna: oknaPlan, cel: CEL,
    lektor: rodzaj === "lektor" ? { src: CIETY, napisy: NAPISY_LEKTORA } : null,
  });
  if (!nowa.ujecia.length) blad("Plan nie dał żadnych ujęć.", "Sprawdź raport w kompozycja/vlog-naturalny.json.");
  const kopia = path.join(KOMP, "rolka.przed-vlog.json");
  if (!(rolka.vlog?.naturalny && fs.existsSync(kopia))) fs.writeFileSync(kopia, JSON.stringify(rolka, null, 2) + "\n", "utf8");
  fs.writeFileSync(RJ, JSON.stringify(nowa, null, 2) + "\n", "utf8");
  ok(`kompozycja/rolka.json: ${nowa.ujecia.length} ujęć, ${nowa.sceny.length} tekstów (plan: ${planZ})`);

  // decyzje o przebitkach
  const uzyteOkna = new Set();
  for (const b of plan.bloki) { if (b.typ === "chwila") uzyteOkna.add(b.przebitka); for (const p of b.przebitki || []) uzyteOkna.add(p.id); }
  for (const k of broll.filter((x) => !x.odrzucony)) {
    const moje = oknaPlan.filter((o) => o.src === k.src);
    const uzyte = moje.filter((o) => uzyteOkna.has(o.id));
    if (uzyte.length) decyzje.push({ plik: k.n, decyzja: "wybrany", powod: uzyte.map((o) => `${o.id} ${o.godzina}${o.tempo_propozycja > 1 ? ` przyspieszone x${o.tempo_propozycja}` : ""}: ${o.opis}`).join("; ") });
    else decyzje.push({ plik: k.n, decyzja: "pominięty", powod: moje.every((o) => o.twarz) && zgoda !== "tak" ? "twarz bez zgody na wizerunek" : "nie trafił do planu" });
  }

  const stop = nowa.ujecia.reduce((a, u) => a + (u.stopklatka?.czas || 0), 0);
  if (stop > 1.5) ostrzezenia.push(`Za mało ujęć pod głos: ${pl(stop)} s stopklatek. Dograj kilka ujęć dnia albo nagraj krótszy lektor.`);
  const ciemnaMowa =klipy.filter((k) => k.mowa && sr(k.probki.map((p) => p.y)) < JASNOSC_MIN && nowa.ujecia.some((u) => u.src === k.src));
  if (ciemnaMowa.length) ostrzezenia.push(`Nagrania z mową prawie bez obrazu (za ciemne): ${ciemnaMowa.map((k) => k.n).join(", ")}. Twarz w tych miejscach będzie czarna: zasłoń je przebitkami albo nagraj jeszcze raz.`);

  // --- 10. stabilizacja i kolor (tylko ujęcia bez mowy, po zapisie rolka.json) ---
  const poruszone = oknaPlan.filter((o) => uzyteOkna.has(o.id) && o.ruch > STAB_RUCH * med.ruch).sort((a, b) => b.ruch - a.ruch);
  const doStab = [...new Set(poruszone.map((o) => o.src))];
  for (const src of doStab.slice(0, STAB_MAX)) {
    info(`Stabilizuję poruszone ujęcie ${src}...`);
    const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "stabilizuj.mjs"), proj, src, "--podmien"], { pokaz: true, timeout: 30 * 60 * 1000 });
    if (r.code === 0) decyzje.push({ plik: path.basename(src), decyzja: "stabilizacja", powod: "poruszone ujęcie w montażu" });
    else ostrzezenia.push(`Stabilizacja ${src} się nie udała.`);
  }
  if (doStab.length > STAB_MAX) ostrzezenia.push(`Poruszone, bez stabilizacji (limit ${STAB_MAX}): ${doStab.slice(STAB_MAX).join(", ")}.`);
  const mowaSrc = new Set(klipy.filter((k) => k.mowa).map((k) => k.src));
  if (bezKoloru) info(szary("Kolor dnia pominięty (--bez-koloru)."));
  else {
    const teraz = czytajJ(RJ, nowa);
    // wzór: pierwsze nagranie z mową w montażu, które da się zmierzyć (prawie czarne kolor.mjs odrzuca błędem)
    const wzor = klipy.filter((k) => k.mowa && sr(k.probki.map((p) => p.y)) >= JASNOSC_MIN).map((k) => k.src).find((s) => (teraz.ujecia || []).some((u) => u.src === s));
    const tylko = [...new Set((teraz.ujecia || []).flatMap((u) => [...(mowaSrc.has(u.src) ? [] : [u.src]), ...(u.przebitki || []).map((p) => p.src)]).filter(Boolean))];
    if (!wzor) info(szary("Kolor dnia pominięty: w montażu nie ma nagrania z mową (wzoru)."));
    else if (!tylko.length) info(szary("Kolor dnia pominięty: brak ujęć bez mowy."));
    else {
      info(`Wyrównuję kolor ujęć dnia do ${wzor}...`);
      const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "kolor.mjs"), proj, "--wzor", wzor, "--tylko", tylko.join(","), "--podmien"], { pokaz: true, timeout: 30 * 60 * 1000 });
      if (r.code !== 0) ostrzezenia.push("Wyrównanie koloru się nie udało (rolka bez korekty koloru).");
    }
  }

  // --- 11. raport ---
  const dlugosc = rodzaj === "lektor" ? r2(Math.max(0, ...zdania.map((z) => z.do))) : dlugoscPlanu(plan, { zdania });
  const raport = {
    utworzono: new Date().toISOString(), rodzaj, powod_rodzaju: powodRodzaju, cel: CEL, dlugosc,
    zdan: zdania.length, okien: oknaPlan.length, decyzje, usuniete_powtorzenia: usuniete, poprawki, ostrzezenia,
    plan_z: planZ, koszt_usd: bezAI ? 0 : r3(koszt), lektor_zrodlo: rodzaj === "lektor" ? lektorZrodlo : null,
    pominiete_zdania: plan.pominiete_zdania, uzasadnienie: plan.uzasadnienie,
    okna: oknaPlan.map((o) => ({ id: o.id, src: o.src, od: o.od, do: o.do, godzina: o.godzina, opis: o.opis, twarz: o.twarz, tempo_propozycja: o.tempo_propozycja, uzyte: uzyteOkna.has(o.id) })),
  };
  fs.writeFileSync(PLIK_RAPORTU, JSON.stringify(raport, null, 1) + "\n", "utf8");

  ok(`Vlog naturalny (${rodzaj}): ${pl(dlugosc)} s z celu ${CEL} s, ${zdania.length} zdań, ${uzyteOkna.size}/${oknaPlan.length} przebitek, plan: ${planZ}${bezAI ? "" : `, koszt ok. ${pl(koszt, 2)} USD`}`);
  if (usuniete.length) info(szary(`  powtórzone podejścia: ${usuniete.length}`));
  if (plan.pominiete_zdania.length) info(szary(`  pominięte zdania: ${plan.pominiete_zdania.join(", ")}`));
  for (const p of poprawki) info(szary(`  poprawka: ${p}`));
  for (const d of decyzje.filter((x) => !["wybrany", "mowa"].includes(x.decyzja))) info(szary(`  ${d.decyzja}: ${d.plik} (${d.powod})`));
  for (const o of ostrzezenia) uwaga(o);
  info(`Dalej: npm run zloz -- ${nazwaProj}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
