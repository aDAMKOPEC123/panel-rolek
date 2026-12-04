// Turniej całych scenariuszy: gdy poprawki utykają (zwykle 82-87 pkt), problemem jest kąt, a nie szczegóły.
//   npm run turniej-scenariuszy -- <id pomysłu | projekt> [--warianty 3] [--zapisz]
// Autorka pisze równolegle N pełnych wersji (hooki, utrzymanie, scenariusz, materiały) tego samego pomysłu, każdą
// z innego kąta. Odsiew: obietnica efektu, twarda ocena < 70. Ocalałe ocenia recenzentka (recenzja-ai.mjs,
// równolegle), wygrywa najwyższy wynik łączny. Zapis (--zapisz albo z dopracuj.mjs) tylko, gdy zwycięzca bije
// obecną wersję; obecna trafia do historia.json (cofanie w panelu). Ok. 2-4 min i 0,8-1,2 USD przy 3 wariantach.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, PROJEKTY, ARCHIWUM, blad, ok, info, uwaga, znajdzProjekt, osobaZConfigu } from "./lib.mjs";
import { claudeJson, ZASADY_TRESCI, OBIETNICE } from "./claude-json.mjs";
import { ocenScenariusz, wynikLaczny, PROGI, ZASADY_SCENARIUSZA, WIEDZA_INSTAGRAMA } from "./ocena-scenariusza.mjs";
import { recenzuj } from "./recenzja-ai.mjs";
import { zarzutyDoPromptu } from "./zarzuty-recenzentki.mjs";
import { porzadkujRezyserie } from "./rezyseria-montazu.mjs";
import { kontekstAI, promptKontekstuAI } from "./kontekst-ai.mjs";
const OS = new Proxy({}, { get: (_, k) => osobaZConfigu()[k] });

export const KATY = [
  ["historia", "Historia jednej klientki: konkretna osoba i sytuacja („myślała, że…”, „napisała mi…”), w której widz rozpoznaje siebie; pętla „co się okazało” zamknięta efektem na końcu."],
  ["werdykt", "Werdykt od pierwszej sekundy: odpowiedź na najczęstsze pytanie albo obawę wobec zabiegu w hooku, potem dowody obrazem (zbliżenia, przebitki) i jeden zwrot, który podnosi stawkę."],
  ["proces", "Proces z liczbą: licznik czasu albo kroków w rogu, krok po kroku w zbliżeniach, hook z konkretną liczbą z profilu (minuty, cena) i pytaniem do widza (np. „zgadnij, co bolało”)."],
  ["odwrotnie", "Odwrotna teza: to, co widz robi na co dzień (przedmiot, nawyk), szkodzi albo nie działa; błąd odegrany w kadrze, potem jak robi to ${OS} i efekt."],
  ["zajawka", "Efekt najpierw: 1 s zajawki efektu końcowego z pytaniem „jak do tego doszło?”, potem szybka droga do efektu i pełne przed/po na końcu („efekt indywidualny”)."],
  ["odpowiedz", "Odpowiedź na wiadomość albo komentarz klientki: na ekranie pytanie (jak powiadomienie), ${OS} odpowiada pokazując, nie opowiadając."],
];
const KAT_OPIS = (k) => k[1].replaceAll("${OS}", OS.mian || "prowadząca");

/** Wybór kątów: najpierw te, których obecny hook nie używa (słowa typu hooka), w stałej kolejności. */
export function wybierzKaty(P, n = 3) {
  const typ = String((P.hooki || []).find((h) => h.wybrany)?.typ || "").toLowerCase();
  const pasuje = { historia: /pov|histor/, werdykt: /mit|pytanie/, proces: /liczba/, odwrotnie: /kontrowers/, zajawka: /efekt/, odpowiedz: /pytanie/ };
  const reszta = KATY.filter(([id]) => !pasuje[id]?.test(typ));
  return [...reszta, ...KATY.filter((k) => !reszta.includes(k))].slice(0, n);
}

function promptWariantu(P, kat, plik) {
  const kat_ = path.dirname(plik);
  return `Jesteś scenarzystką rolek IG/TikTok gabinetu beauty ${OS.dop}. Piszesz OD NOWA pełną wersję rolki na ten sam pomysł i dla tego samego profilu, ale z zupełnie innym kątem niż obecna wersja (obecna dostała za słabą ocenę niezależnej recenzentki).
KĄT TEJ WERSJI: ${KAT_OPIS(kat)}
${promptKontekstuAI(kontekstAI({ katalog: kat_, projekt: plik.endsWith("pomysl.json") ? undefined : kat_, dokument: P }))}

PROFIL (nie zmieniaj, trzymaj się celu, zabiegu i odbiorcy): ${JSON.stringify(P.profil)}

OBECNA WERSJA (nie kopiuj kąta, możesz wziąć dobre materiały, które łatwo nagrać):
hook: ${JSON.stringify((P.hooki || []).find((h) => h.wybrany) || P.hooki?.[0] || {})}
scenariusz: ${(P.scenariusz || []).map((w) => `${w.od}-${w.do} s: ${w.mowisz || w.co_widac || ""}`).join(" | ")}

${zarzutyDoPromptu(8)}

ZASADY
- ${ZASADY_SCENARIUSZA}
- ${WIEDZA_INSTAGRAMA}
- Progi oceny: tekst hooka 3-7 słów z jednym *akcentem*, zdanie hooka maks. 10 słów bez „cześć/dzisiaj/pokażę ci”, w "wizual" hooka ruch, efekt albo zbliżenie, pierwszy wiersz (hook) do ${PROGI.hookCiecie} s, fragment maks. ${PROGI.zmianaObrazu} s albo z "bodziec", mowa ${PROGI.tempoMowy.join("-")} słowa na sekundę fragmentu (licz!), przy mowie na ekranie maks. ${PROGI.tekstPrzyMowie} słowa, "rola" każdego fragmentu (hook|kontekst|wartosc|rehook|nagroda|cta), "rehook" w 35-65% długości, "nagroda" w ostatnich 30% zamyka pętlę z hooka, jedno CTA na końcu, jeden moment do wysłania w "utrzymanie".
- Format jak w obecnym pliku: "hooki" (3, różne typy, jeden "wybrany": true, pola tekst, mowisz, wizual, dzwiek, wariant_b, typ), "utrzymanie" (lista zdań), "scenariusz" (od, do, co_widac, mowisz, na_ekranie, bodziec, rola, material, opcjonalnie przebitka), "materialy" (id M1…, nazwa_pliku, opis, jak, teleprompter: kwestie słowo w słowo jak "mowisz", pod_funkcje).
- Wszystko łatwe do nagrania telefonem w gabinecie przez ${OS.bier}.
- ${ZASADY_TRESCI}
- W "dlaczego" jedno zdanie: czemu ten kąt zatrzyma kciuk lepiej niż obecna wersja.`;
}

const obj = { type: "object", additionalProperties: true };
const SCHEMAT = { type: "object", properties: { hooki: { type: "array", items: obj, minItems: 1 }, utrzymanie: { type: "array", items: { type: "string" } }, scenariusz: { type: "array", items: obj, minItems: 3 }, materialy: { type: "array", items: obj }, dlaczego: { type: "string" } }, required: ["hooki", "utrzymanie", "scenariusz", "materialy", "dlaczego"] };

/** Czy turniej może przepisać całość: bez zablokowanych elementów i bez już nagranych plików przy materiałach. */
export function moznaPrzepisac(P) {
  if ((P.scenariusz || []).some((w) => w.zablokowany) || (P.hooki || []).some((h) => h.zablokowany)) return false;
  return !(P.materialy || []).some((m) => (Array.isArray(m.pliki) && m.pliki.length) || m.do_efektu);
}

/** Turniej. Zwraca { najlepszy: {P, rec, laczna, kat, dlaczego} | null, kandydaci: [...], koszt }. Nic nie zapisuje. */
export async function turniejScenariuszy({ plik, P, warianty = 3, log = info }) {
  const katy = wybierzKaty(P, warianty);
  log(`Turniej scenariuszy: ${katy.length} nowe wersje (${katy.map(([id]) => id).join(", ")}), piszą się równolegle ...`);
  let koszt = 0;
  const napisane = await Promise.all(katy.map(async (kat) => {
    try {
      const o = await claudeJson(promptWariantu(P, kat, plik), SCHEMAT, { timeout: 12 * 60 * 1000, effort: "high", rodzaj: "turniej-scenariuszy" });
      koszt += o.koszt;
      const n = o.dane;
      n.scenariusz = porzadkujRezyserie(n.scenariusz, { ai: true, uzupelnij: true }).sort((a, b) => Number(a.od) - Number(b.od));
      if (!n.hooki.some((h) => h.wybrany)) n.hooki[0].wybrany = true;
      const kandydat = { ...P, hooki: n.hooki, utrzymanie: n.utrzymanie, scenariusz: n.scenariusz, materialy: n.materialy };
      return { kat: kat[0], dlaczego: n.dlaczego, P: kandydat };
    } catch (e) { return { kat: kat[0], blad: e.message }; }
  }));
  const kandydaci = [];
  for (const k of napisane) {
    if (k.blad) { kandydaci.push({ kat: k.kat, odpada: `autorka nie odpowiedziała: ${k.blad.slice(0, 120)}` }); continue; }
    const tekst = JSON.stringify({ h: k.P.hooki, s: k.P.scenariusz.map((w) => [w.mowisz, w.na_ekranie]), m: k.P.materialy.map((m) => m.teleprompter) });
    if (OBIETNICE.test(tekst)) { kandydaci.push({ kat: k.kat, odpada: "obietnica efektu" }); continue; }
    const tw = ocenScenariusz(k.P);
    if (tw.wynik < 70) { kandydaci.push({ kat: k.kat, twarda: tw.wynik, odpada: "twarda ocena poniżej 70" }); continue; }
    kandydaci.push({ ...k, twarda: tw.wynik });
  }
  const doOceny = kandydaci.filter((k) => !k.odpada);
  log(`Recenzentka ocenia ${doOceny.length} ${doOceny.length === 1 ? "wersję" : "wersje"} ...`);
  await Promise.all(doOceny.map(async (k) => {
    try { k.rec = await recenzuj(k.P, { plik, rodzaj: "turniej-scenariuszy" }); koszt += k.rec.koszt_usd || 0; k.laczna = wynikLaczny(k.twarda, k.rec.recenzja?.wynik); }
    catch (e) { k.odpada = `recenzja się nie udała: ${e.message.slice(0, 120)}`; }
  }));
  for (const k of kandydaci) log(`  ${k.kat.padEnd(10)} ${k.odpada ? `odpada (${k.odpada})` : `łącznie ${k.laczna} (twarda ${k.twarda}, recenzentka ${k.rec.recenzja?.wynik})`}`);
  const najlepszy = kandydaci.filter((k) => !k.odpada).sort((a, b) => b.laczna - a.laczna)[0] || null;
  return { najlepszy, kandydaci: kandydaci.map(({ P: _p, rec, ...r }) => ({ ...r, recenzentka: rec?.recenzja?.wynik })), koszt };
}

// ---------- CLI ----------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const cel = args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a));
  const i = args.indexOf("--warianty"), N = i >= 0 ? Math.max(2, Math.min(5, Number(args[i + 1]) || 3)) : 3;
  if (!cel) blad("Podaj id pomysłu albo projekt.", "npm run turniej-scenariuszy -- 2026-11-16_142420 --zapisz");
  const pom = path.join(PROJEKTY, "_pomysly", cel, "pomysl.json");
  const plik = fs.existsSync(pom) ? pom : path.join(znajdzProjekt(cel), "scenariusz.json");
  if (!fs.existsSync(plik)) blad(`Nie ma scenariusza: ${path.relative(ROOT, plik)}`);
  const P = JSON.parse(fs.readFileSync(plik, "utf8"));
  if (!(P.scenariusz || []).length) blad("Turniej potrzebuje scenariusza.");
  if (!moznaPrzepisac(P)) blad("Ten scenariusz ma zablokowane fragmenty albo nagrane materiały: turniej przepisałby całość.", "Użyj npm run dopracuj (poprawia tylko wskazane miejsca).");
  const REC = path.join(path.dirname(plik), "recenzja.json");
  let obecna = null; try { obecna = JSON.parse(fs.readFileSync(REC, "utf8")); } catch {}
  const t0 = Date.now();
  const w = await turniejScenariuszy({ plik, P, warianty: N });
  const teraz = obecna?.laczna ?? ocenScenariusz(P).wynik;
  if (!w.najlepszy) uwaga("Żadna wersja nie przeszła.");
  else if (w.najlepszy.laczna <= teraz) info(`Najlepsza nowa wersja (${w.najlepszy.kat}, ${w.najlepszy.laczna}) nie bije obecnej (${teraz}).`);
  else if (args.includes("--zapisz")) {
    const HIST = path.join(path.dirname(plik), "historia.json");
    let hist = { wersje: [] }; try { hist = JSON.parse(fs.readFileSync(HIST, "utf8")); } catch {}
    hist.wersje.push({ data: new Date().toISOString(), zrodlo: `turniej scenariuszy: ${w.najlepszy.kat}`, wynik: teraz, nastepna: w.najlepszy.laczna, zmiany: [`Nowy kąt: ${w.najlepszy.dlaczego}`], wersja: { hooki: P.hooki, utrzymanie: P.utrzymanie, scenariusz: P.scenariusz, materialy: P.materialy } });
    fs.writeFileSync(HIST, JSON.stringify(hist, null, 2));
    fs.writeFileSync(plik, JSON.stringify(w.najlepszy.P, null, 2));
    fs.writeFileSync(REC, JSON.stringify(w.najlepszy.rec, null, 2));
    ok(`Zapisano zwycięzcę (${w.najlepszy.kat}): ${teraz} -> ${w.najlepszy.laczna}.`);
  } else ok(`Zwycięzca: ${w.najlepszy.kat}, ${teraz} -> ${w.najlepszy.laczna}. Dodaj --zapisz, żeby podmienić scenariusz.`);
  info(`${Math.round((Date.now() - t0) / 1000)} s · ok. ${String(Math.round(w.koszt * 100) / 100).replace(".", ",")} USD`);
}
