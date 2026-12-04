// Pętla „✦ Dopracuj do maksimum” (plan: docs/PLAN_scenariusz_hook.md, etap 4).
//   npm run dopracuj -- <id pomysłu z 01_PROJEKTY/_pomysly | projekt> [--rundy 3] [--cel 90] [--prog-rec 75] [--bez-turnieju]
// Turniej scenariuszy (turniej-scenariuszy.mjs): gdy start jest słaby (< 80) albo poprawki utknęły poniżej celu,
// autorka pisze 3 pełne wersje z innym kątem, recenzentka je ocenia i najlepsza zastępuje obecną, jeśli ją bije;
// potem jeszcze maks. 2 rundy poprawek. Tylko raz na uruchomienie, nigdy przy zablokowanych fragmentach i nagranych plikach.
// --prog-rec N: tryb planu (plan-tygodnia.mjs): cel = sama ocena recenzentki >= N, jej poprawki idą przed twardymi.
// Runda: ocena (twarda + recenzentka) -> maks. 3 poprawki (najpierw hook, potem dynamika) -> autorka (osobna sesja
// Claude) poprawia tylko te miejsca -> ponowna ocena. Wersja zostaje tylko, gdy wynik łączny wzrósł; inaczej wraca
// poprzednia. Stop: wynik >= cel i hook bez niezaliczonych testów, przyrost < 3 pkt albo limit rund.
// Zabezpieczenia: fragmenty "zablokowany": true i hooki "zablokowany" wracają do oryginału, propozycja z obietnicą
// efektu jest odrzucana, każda poprzednia wersja trafia do historia.json (cofanie w panelu), a gdy w trakcie ktoś
// zmienił plik (rozmowa w panelu), pętla przerywa bez nadpisywania.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { ROOT, PROJEKTY, ARCHIWUM, blad, ok, info, uwaga, znajdzProjekt, osobaZConfigu } from "./lib.mjs";
import { claudeJson, ZASADY_TRESCI, OBIETNICE } from "./claude-json.mjs";
import { ocenScenariusz, podpisScenariusza, wynikLaczny, PROGI, ZASADY_SCENARIUSZA, WIEDZA_INSTAGRAMA } from "./ocena-scenariusza.mjs";
import { zarzutyDoPromptu } from "./zarzuty-recenzentki.mjs";
import { turniejScenariuszy, moznaPrzepisac } from "./turniej-scenariuszy.mjs";
import { WYTYCZNE_REZYSERII, polaczPropozycje, porzadkujRezyserie } from "./rezyseria-montazu.mjs";
import { kontekstAI, promptKontekstuAI } from "./kontekst-ai.mjs";
// imię z ustawień (config.json -> gabinet.osoba) w przypadkach: OS.mian, OS.dop, OS.cel, OS.bier; czytane przy każdym użyciu
const OS = new Proxy({}, { get: (_, k) => osobaZConfigu()[k] });

const args = process.argv.slice(2);
const cel = args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a));
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? Number(args[i + 1]) : d; };
const RUNDY = Math.max(1, Math.min(5, opt("rundy", 3))), CEL = opt("cel", 90), PROG_REC = opt("prog-rec", null), TURNIEJ = !args.includes("--bez-turnieju");
const wynikRec = (o) => o.rec?.recenzja?.wynik ?? null;
const celOsiagniety = (o) => (PROG_REC != null ? (wynikRec(o) ?? 0) >= PROG_REC : o.laczna >= CEL && hookOk(o));
if (!cel) blad("Podaj id pomysłu albo projekt.", "npm run dopracuj -- 2026-11-16_142420");
const pom = path.join(PROJEKTY, "_pomysly", cel, "pomysl.json");
const plik = fs.existsSync(pom) ? pom : path.join(znajdzProjekt(cel), "scenariusz.json");
if (!fs.existsSync(plik)) blad(`Nie ma scenariusza: ${path.relative(ROOT, plik)}`);
const KAT = path.dirname(plik);
const REC = path.join(KAT, "recenzja.json"), HIST = path.join(KAT, "historia.json");
const czytajJ = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const pisz = (p, o) => fs.writeFileSync(p, JSON.stringify(o, null, 2));
const POLA = ["hooki", "utrzymanie", "scenariusz", "materialy"];
const wersja = (P) => Object.fromEntries(POLA.map((k) => [k, P[k]]));

let P = czytajJ(plik);
if (!(P?.hooki || []).length || !(P?.scenariusz || []).length) blad("Pętla potrzebuje hooków i scenariusza.", "Najpierw dokończ scenariusz w rozmowie.");
const t0 = Date.now();
let koszt = 0;

function recenzja() {
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "recenzent.mjs"), plik.endsWith("pomysl.json") ? cel : cel], { encoding: "utf8", cwd: ROOT, timeout: 8 * 60 * 1000 });
  if (r.status !== 0) throw new Error((r.stdout + r.stderr).slice(-500));
  const rec = czytajJ(REC);
  koszt += rec?.koszt_usd || 0;
  return rec;
}
function ocena(P, rec) {
  const tw = ocenScenariusz(P);
  const aktualna = rec && rec.podpis === podpisScenariusza(P);
  return { twarda: tw, rec: aktualna ? rec : null, laczna: wynikLaczny(tw.wynik, aktualna ? rec.recenzja?.wynik : null) };
}
const hookOk = (o) => o.twarda.testy.filter((t) => t.grupa === "hook" && !t.pominiety).every((t) => t.ok);

// ---------- start: ocena wyjściowa ----------
let rec = czytajJ(REC);
if (!rec || rec.podpis !== podpisScenariusza(P)) { info("Ocena wyjściowa: recenzentka czyta scenariusz ..."); rec = recenzja(); }
let teraz = ocena(P, rec);
info(`Start: twarda ${teraz.twarda.wynik}, recenzentka ${teraz.rec?.recenzja?.wynik ?? "?"}, łącznie ${teraz.laczna}/100 (${PROG_REC != null ? `próg recenzentki ${PROG_REC}` : `cel ${CEL}`}).`);
const historia = czytajJ(HIST, { wersje: [] });
const raport = [];

let nrRundy = 0, przerwane = false, turniejZrobiony = false, turniejHZrobiony = false;
// wymuszone: lista poleceń zamiast wyliczonych poprawek w pierwszej rundzie (turniej hooków), zrodlo: opis do historii
async function petla(ile, wymuszone = null, zrodlo = "dopracuj") {
for (let k = 1; k <= ile && !przerwane; k++) {
  const runda = ++nrRundy;
  if (celOsiagniety(teraz)) { ok(PROG_REC != null ? `Recenzentka: ${wynikRec(teraz)}/100 (próg ${PROG_REC}), poprawki niepotrzebne.` : `Cel osiągnięty (${teraz.laczna}/100), koniec.`); break; }
  // ---------- maks. 3 poprawki: hook z twardej, recenzentka, reszta twardej ----------
  const kol = ["hook", "tresc", "dynamika", "czytelnosc", "struktura"];
  const twarde = teraz.twarda.testy.filter((t) => !t.ok && !t.pominiety && t.naprawa).sort((a, b) => kol.indexOf(a.grupa) - kol.indexOf(b.grupa) || (b.waga - b.pkt) - (a.waga - a.pkt));
  const odRec = (teraz.rec?.poprawki || []).filter((p) => !p.uwaga).map((p) => `[recenzentka] ${p.co} Dlaczego: ${p.dlaczego} Przykład (dopasuj, nie kopiuj na siłę): ${p.przyklad}`);
  const hookTw = twarde.filter((t) => t.grupa === "hook" || t.grupa === "tresc").map((t) => `[twarda: ${t.tekst}] ${t.naprawa}`);
  const resztaTw = twarde.filter((t) => t.grupa !== "hook" && t.grupa !== "tresc").map((t) => `[twarda: ${t.tekst}] ${t.naprawa}`);
  // maks. 4: dwie z twardej (hook i treść), dwie od recenzentki, potem reszta (w trybie planu recenzentka pierwsza)
  const poprawki = k === 1 && wymuszone ? wymuszone : (PROG_REC != null ? [...odRec, ...hookTw, ...resztaTw] : [...hookTw.slice(0, 2), ...odRec.slice(0, 2), ...hookTw.slice(2), ...odRec.slice(2), ...resztaTw]).slice(0, 4);
  if (!poprawki.length) { ok("Nie ma już czego poprawiać."); break; }
  info(`Runda ${runda}: ${poprawki.length} poprawki`);
  poprawki.forEach((p, i) => console.log(`  ${i + 1}. ${p.slice(0, 160)}`));

  // ---------- autorka ----------
  const prompt = `Jesteś scenarzystką rolek IG/TikTok gabinetu beauty ${OS.dop}. Poprawiasz istniejący scenariusz. Wprowadź DOKŁADNIE te poprawki i nic więcej:
${poprawki.map((p, i) => `${i + 1}. ${p}`).join("\n")}
${promptKontekstuAI(kontekstAI({ katalog: KAT, projekt: plik === pom ? undefined : KAT, dokument: P }))}

ZASADY
- Zmieniaj tylko miejsca potrzebne do tych poprawek. Resztę przepisz bez zmian (te same teksty, czasy, materiały).
- Elementy z "zablokowany": true zostawiasz słowo w słowo.
- Zachowaj decyzje nagraniowe z zaakceptowanych zdarzeń oraz przypisane do nich identyfikatory materiałów, także "wskazowki_nagrania" i "do_efektu".
- Gdy zmieniasz to, co ${OS.mian} mówi, popraw "teleprompter" w materiale, który to nagrywa (kwestie słowo w słowo jak "mowisz"). Nowy materiał tylko, gdy bez niego się nie da (id M kolejne, "nazwa_pliku" jak inne).
- ${ZASADY_SCENARIUSZA}
- ${WIEDZA_INSTAGRAMA}
- Progi oceny: tekst hooka 3-7 słów z jednym *akcentem*, zdanie hooka maks. 10 słów, pierwszy wiersz (hook) do ${PROGI.hookCiecie} s, fragment maks. ${PROGI.zmianaObrazu} s albo z "bodziec", mowa ${PROGI.tempoMowy.join("-")} słowa na sekundę fragmentu (licz!), przy mowie na ekranie maks. ${PROGI.tekstPrzyMowie} słowa, "rola": "rehook" w 35-65% długości, "rola": "nagroda" w ostatnich 30%, jedno CTA na końcu.
- ${ZASADY_TRESCI}
- W "zmiany" wypisz krótko, co zmieniłaś (jedno zdanie na zmianę).
${zarzutyDoPromptu(6)}
${WYTYCZNE_REZYSERII}

PROFIL (nie zmieniaj): ${JSON.stringify(P.profil)}

OBECNA WERSJA:
${JSON.stringify(wersja(P), null, 1)}`;
  const obj = { type: "object", additionalProperties: true };
  const schemat = { type: "object", properties: { hooki: { type: "array", items: obj, minItems: 1 }, utrzymanie: { type: "array", items: { type: "string" } }, scenariusz: { type: "array", items: obj, minItems: 1 }, materialy: { type: "array", items: obj }, zmiany: { type: "array", items: { type: "string" } } }, required: ["hooki", "utrzymanie", "scenariusz", "materialy", "zmiany"] };
  let nowa;
  try { const o = await claudeJson(prompt, schemat, { timeout: 8 * 60 * 1000, effort: "high", rodzaj: "dopracuj" }); nowa = o.dane; koszt += o.koszt; } catch (e) { uwaga(`Autorka nie odpowiedziała: ${e.message}`); break; }

  zabezpiecz(nowa);
  // ---------- twarde testy, które nowa wersja zepsuła, naprawiamy przed recenzentką (inaczej zysk u niej przepada) ----------
  {
    const twN = ocenScenariusz({ ...P, ...Object.fromEntries(POLA.map((k) => [k, nowa[k]])) });
    const zepsute = twN.testy.filter((t) => !t.pominiety && t.naprawa && t.pkt < (teraz.twarda.testy.find((x) => x.id === t.id)?.pkt ?? t.waga) - 0.05);
    if (zepsute.length) {
      info(`  Naprawiam przed recenzją ${zepsute.length} ${zepsute.length === 1 ? "twardy test" : "twarde testy"}: ${zepsute.map((t) => t.tekst).join("; ")}`);
      const pr2 = `Jesteś scenarzystką rolek. W tej wersji scenariusza popraw TYLKO te niezaliczone testy, nie zmieniając hooka (tekst, mowa, obraz) ani sensu reszty:
${zepsute.map((t, i) => `${i + 1}. ${t.naprawa}`).join("\n")}
- ${ZASADY_SCENARIUSZA}
- Gdy zmieniasz mowę, popraw teleprompter. W "zmiany" jedno zdanie na zmianę.

WERSJA:
${JSON.stringify(Object.fromEntries(POLA.map((k) => [k, nowa[k]])), null, 1)}`;
      try {
        const o2 = await claudeJson(pr2, schemat, { timeout: 6 * 60 * 1000, effort: "high", rodzaj: "dopracuj" }); koszt += o2.koszt;
        const n2 = zabezpiecz({ ...o2.dane, zmiany: [...(nowa.zmiany || []), ...(o2.dane.zmiany || [])] });
        const twN2 = ocenScenariusz({ ...P, ...Object.fromEntries(POLA.map((k) => [k, n2[k]])) });
        if (twN2.wynik > twN.wynik) nowa = n2;
      } catch (e) { uwaga(`Naprawa twardych testów się nie udała: ${e.message}`); }
    }
  }
  const tekst = JSON.stringify({ h: nowa.hooki, s: nowa.scenariusz.map((w) => [w.mowisz, w.na_ekranie]), m: nowa.materialy.map((m) => m.teleprompter) });
  if (OBIETNICE.test(tekst)) { uwaga("Nowa wersja zawiera obietnicę efektu, odrzucam rundę."); raport.push({ runda, odrzucona: "obietnica efektu" }); continue; }

  // ---------- zapis kandydata i ocena ----------
  const naDysku = czytajJ(plik);
  if (JSON.stringify(wersja(naDysku)) !== JSON.stringify(wersja(P))) { uwaga("Scenariusz zmienił się w trakcie (rozmowa w panelu). Przerywam bez nadpisywania."); przerwane = true; break; }
  const stary = P, staraRec = czytajJ(REC);
  const kandydat = { ...P, ...Object.fromEntries(POLA.map((k) => [k, nowa[k]])) };
  pisz(plik, kandydat);
  let recN;
  try { recN = recenzja(); } catch (e) { pisz(plik, stary); if (staraRec) pisz(REC, staraRec); uwaga(`Recenzja nowej wersji się nie udała, wracam: ${e.message}`); break; }
  const po = ocena(kandydat, recN);
  const przyrost = po.laczna - teraz.laczna;
  info(`Runda ${runda}: łącznie ${teraz.laczna} -> ${po.laczna} (twarda ${teraz.twarda.wynik} -> ${po.twarda.wynik}, recenzentka ${teraz.rec?.recenzja?.wynik ?? "?"} -> ${po.rec?.recenzja?.wynik ?? "?"})`);
  nowa.zmiany.forEach((z) => console.log(`   • ${z}`));
  if (przyrost <= 0) {
    pisz(plik, stary); if (staraRec) pisz(REC, staraRec);
    uwaga("Nowa wersja nie jest lepsza, zostaje poprzednia.");
    raport.push({ runda, odrzucona: "bez poprawy", przed: teraz.laczna, po: po.laczna, zmiany: nowa.zmiany });
    break;
  }
  historia.wersje.push({ data: new Date().toISOString(), zrodlo: `${zrodlo}, runda ${runda}`, wynik: teraz.laczna, twarda: teraz.twarda.wynik, nastepna: po.laczna, zmiany: nowa.zmiany, poprawki, wersja: wersja(stary) });
  pisz(HIST, historia);
  raport.push({ runda, przed: teraz.laczna, po: po.laczna, zmiany: nowa.zmiany });
  P = kandydat; teraz = po;
  if (przyrost < 3) { ok(`Przyrost tylko ${przyrost} pkt, dalej nie warto.`); break; }
}
}

// Zabezpieczenia wersji od autorki: zablokowane fragmenty i hooki wracają, reżyseria niezmienionych scen zostaje,
// materiały z nagraniami i decyzjami nagraniowymi zostają.
function zabezpiecz(nowa) {
  nowa.scenariusz = porzadkujRezyserie(nowa.scenariusz, { ai: true, uzupelnij: true });
  (P.scenariusz || []).forEach((w) => {
    if (!w.zablokowany) return;
    const k = nowa.scenariusz.findIndex((x) => Number(x.od) === Number(w.od) || x.co_widac === w.co_widac);
    if (k >= 0) nowa.scenariusz[k] = w; else nowa.scenariusz.push(w);
  });
  (P.hooki || []).forEach((h, i) => { if (h.zablokowany) nowa.hooki[i] = h; });
  nowa.scenariusz.sort((a, b) => Number(a.od) - Number(b.od));
  // Runda oceny nie zastępuje zapisanych planów niezmienionych scen.
  for (const w of nowa.scenariusz) {
    const poprzednia = P.scenariusz.find((s) => s.od === w.od && s.do === w.do && s.mowisz === w.mowisz && s.co_widac === w.co_widac && s.na_ekranie === w.na_ekranie);
    if (poprzednia?.rezyseria) { w.rezyseria = poprzednia.rezyseria; continue; }
    const poprzedniPlan = P.scenariusz.find((s) => s.od === w.od && s.do === w.do)?.rezyseria;
    if (w.rezyseria && poprzedniPlan?.zdarzenia?.some((z) => ["przyjeta", "pominieta"].includes(z.sugestia_nagrania?.stan))) {
      w.rezyseria = polaczPropozycje(poprzedniPlan, w.rezyseria, w);
    }
  }
  for (const m of P.materialy || []) {
    if (!m.do_efektu && !m.wskazowki_nagrania?.length) continue;
    const i = nowa.materialy.findIndex((x) => x.id === m.id);
    if (i < 0) nowa.materialy.push(m);
    else if (m.do_efektu) nowa.materialy[i] = m;
    else nowa.materialy[i] = { ...nowa.materialy[i], wskazowki_nagrania: m.wskazowki_nagrania, ...(m.pliki ? { pliki: m.pliki } : {}), ...(!nowa.materialy[i].pod_funkcje && m.pod_funkcje ? { pod_funkcje: m.pod_funkcje } : {}) };
  }
  if (!nowa.hooki.some((h) => h.wybrany)) nowa.hooki[0].wybrany = true;
  return nowa;
}

// ---------- turniej hooków: hook to 60% oceny recenzentki, więc przy słabym hooku 12 nowych kontra obecne ----------
async function turniejHookow() {
  if (!TURNIEJ || turniejHZrobiony || przerwane || celOsiagniety(teraz)) return false;
  const hookRec = teraz.rec?.recenzja?.hook;
  if (hookRec != null && hookRec >= 80) return false;
  if ((P.hooki || []).some((h) => h.zablokowany)) { info("Turniej hooków pominięty: hook jest zablokowany."); turniejHZrobiony = true; return false; }
  turniejHZrobiony = true;
  info(`Turniej hooków (hook u recenzentki ${hookRec ?? "?"}/100): 12 nowych kontra obecne, dwie sędziny ...`);
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "turniej-hookow.mjs"), cel], { encoding: "utf8", cwd: ROOT, timeout: 10 * 60 * 1000 });
  if (r.status !== 0) { uwaga(`Turniej hooków się nie udał: ${(r.stdout + r.stderr).slice(-300)}`); return false; }
  const T = czytajJ(path.join(KAT, "turniej.json"));
  koszt += T?.koszt_usd || 0;
  const h = (T?.zwyciezcy || []).map((id) => T.ranking.find((x) => x.id === id)).filter(Boolean);
  if (!h.length || h[0].zrodlo === "obecny") { info("Turniej hooków: obecny hook wygrał, zostaje."); return false; }
  const nowe = h.map((x, i) => ({ tekst: x.tekst, mowisz: x.mowisz, wizual: x.wizual, dzwiek: x.dzwiek, typ: x.typ, wybrany: i === 0, ...(i === 0 && h[1] ? { wariant_b: h[1].mowisz } : {}) }));
  const polecenie = `[turniej hooków] Zastąp pole "hooki" dokładnie tymi hookami (bez zmian w tekstach): ${JSON.stringify(nowe)}. Dopasuj pierwszy wiersz scenariusza (hook: co_widac, mowisz, na_ekranie, maks. ${PROGI.hookCiecie} s) i teleprompter materiału z hookiem; do teleprompteru dodaj kwestię z "wariant_b" (kiedy: "Hook, wariant B do testu"). Jeśli nowy hook otwiera inne pytanie niż stary, dopasuj nagrodę na końcu, żeby zamykała tę pętlę, i moment do wysłania.`;
  const przed = raport.length;
  await petla(1, [polecenie], "turniej hooków");
  return raport.slice(przed).some((x) => !x.odrzucona);
}

// ---------- turniej scenariuszy: nowy kąt, gdy poprawki nie wystarczają ----------
async function turniej() {
  if (!TURNIEJ || turniejZrobiony || przerwane || celOsiagniety(teraz)) return false;
  if (!moznaPrzepisac(P)) { info("Turniej scenariuszy pominięty: są zablokowane fragmenty albo nagrane materiały."); turniejZrobiony = true; return false; }
  turniejZrobiony = true;
  let w;
  try { w = await turniejScenariuszy({ plik, P, warianty: 3 }); } catch (e) { uwaga(`Turniej scenariuszy się nie udał: ${e.message}`); return false; }
  koszt += w.koszt;
  if (!w.najlepszy || w.najlepszy.laczna <= teraz.laczna) {
    info(`Turniej: ${w.najlepszy ? `najlepsza nowa wersja (${w.najlepszy.kat}) ma ${w.najlepszy.laczna}` : "żadna wersja nie przeszła"}, obecna ${teraz.laczna} zostaje.`);
    raport.push({ runda: "turniej", odrzucona: "bez poprawy", przed: teraz.laczna, po: w.najlepszy?.laczna ?? null });
    return false;
  }
  const naDysku = czytajJ(plik);
  if (JSON.stringify(wersja(naDysku)) !== JSON.stringify(wersja(P))) { uwaga("Scenariusz zmienił się w trakcie (rozmowa w panelu). Przerywam bez nadpisywania."); przerwane = true; return false; }
  const zmiany = [`Nowy kąt rolki (${w.najlepszy.kat}): ${w.najlepszy.dlaczego}`];
  historia.wersje.push({ data: new Date().toISOString(), zrodlo: `turniej scenariuszy: ${w.najlepszy.kat}`, wynik: teraz.laczna, twarda: teraz.twarda.wynik, nastepna: w.najlepszy.laczna, zmiany, wersja: wersja(P) });
  pisz(HIST, historia);
  pisz(plik, w.najlepszy.P);
  pisz(REC, w.najlepszy.rec);
  ok(`Turniej: nowy kąt „${w.najlepszy.kat}” wygrywa, łącznie ${teraz.laczna} -> ${w.najlepszy.laczna}.`);
  raport.push({ runda: "turniej", przed: teraz.laczna, po: w.najlepszy.laczna, zmiany });
  P = w.najlepszy.P; teraz = ocena(P, w.najlepszy.rec);
  return true;
}

// ---------- przebieg: słaby start = najpierw nowy kąt; potem poprawki; utknęło poniżej celu = turniej i 2 rundy ----------
// Do 90 pkt: słaby start (< 80) = najpierw najlepszy z 4 kątów; słaby hook (< 80 u recenzentki) = turniej hooków;
// potem rundy poprawek; wciąż poniżej celu = turniej kątów (jeśli jeszcze nie było) i turniej hooków, po każdym 2 rundy.
if (teraz.laczna < 80) await turniej();
await turniejHookow();
await petla(RUNDY);
if (await turniej()) await petla(2);
if (await turniejHookow()) await petla(2);

ok(`Koniec: łącznie ${teraz.laczna}/100 (twarda ${teraz.twarda.wynik}, recenzentka ${teraz.rec?.recenzja?.wynik ?? "?"}) · ${Math.round((Date.now() - t0) / 1000)} s · ok. ${String(Math.round(koszt * 100) / 100).replace(".", ",")} USD`);
const zostalo = teraz.twarda.testy.filter((t) => !t.ok && !t.pominiety);
if (zostalo.length) info(`Zostało w twardej ocenie: ${zostalo.map((t) => t.tekst).join("; ")}`);
if (raport.some((r) => !r.odrzucona)) info(`Poprzednie wersje: ${path.relative(ROOT, HIST)} (w panelu „Cofnij”).`);

// wynik dla plan-tygodnia.mjs (ostatnia linia wyjścia)
console.log("WYNIK_DOPRACUJ " + JSON.stringify({ laczna: teraz.laczna, twarda: teraz.twarda.wynik, recenzentka: wynikRec(teraz), rundy: raport.filter((r) => !r.odrzucona).length, turniej: raport.some((r) => r.runda === "turniej" && !r.odrzucona), turniej_hookow: historia.wersje.some((v) => String(v.zrodlo).startsWith("turniej hooków") && v.data >= new Date(t0).toISOString()), koszt: Math.round(koszt * 1000) / 1000 }));
