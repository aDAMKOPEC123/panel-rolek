// Planowanie dzień po dniu: tydzień, 2, 3 tygodnie albo miesiąc, ale Claude układa JEDNĄ publikację naraz.
// Następną układa dopiero po akceptacji poprzedniej, z sugestią prowadzącej i wiedzą, co już jest w planie
// (wpisy tygodnia, sąsiednie tygodnie ±3, zaakceptowane i odrzucone w tej sesji). Każdy tydzień ma typ (typy-tygodnia.mjs).
//   node scripts/plan-krokowy.mjs --start --od RRRR-MM-DD --tygodni 1-5 --publikacje pn:rolka:dowolny,sr:rolka:edukacyjny
//        --typy sprzedazowy,edukacyjny [--uwagi "..."] [--scenariusze] [--dalej]
//        zamiast --od/--tygodni: --tygodnie RRRR-MM-DD,RRRR-MM-DD (konkretne tygodnie z kalendarza, maks. 5)
//   node scripts/plan-krokowy.mjs --dalej [--sugestia "..."]          następna propozycja
//   node scripts/plan-krokowy.mjs --akceptuj [--sugestia "..."] [--dalej]
//   node scripts/plan-krokowy.mjs --inny [--uwaga "co zmienić"]       inna propozycja na ten sam dzień
//   node scripts/plan-krokowy.mjs --pomin [--dalej]                    bez publikacji tego dnia
//   node scripts/plan-krokowy.mjs --zakoncz | --stan
// Sesja: 01_PROJEKTY/_plan/_krokowy.json. Wpis w planie tygodnia z propozycją ma "akceptacja": "czeka", po akceptacji "ok".
// Koszt: jedna propozycja to jedno krótkie wywołanie Claude (model grupy „scenariusze”), bez scenariusza; scenariusz
// (z dopracowaniem) tylko dla zaakceptowanych, gdy sesja ma „scenariusze”.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { blad, ok, info, uwaga, naZmianeFirmy } from "./lib.mjs";
import { iso, data, plus } from "./kontekst-rolek.mjs";
import { PLAN_DIR, plikPlanu, poniedzialek, ulozPlan, scenariuszeDlaPlanu } from "./plan-tygodnia.mjs";
import { DNI_PUBLIKACJI, TYPY_PUBLIKACJI, CELE_PUBLIKACJI, rozkladPublikacji } from "./publikacje.mjs";
import { TYPY_TYGODNIA, TYP_DOMYSLNY, typTygodnia } from "./typy-tygodnia.mjs";

export let PLIK_SESJI;
naZmianeFirmy(() => { PLIK_SESJI = path.join(PLAN_DIR, "_krokowy.json"); });
const czytajJ = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const pisz = (p, o) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o, null, 2) + "\n"); };
export const czytajSesje = () => czytajJ(PLIK_SESJI);
const zapiszSesje = (s) => pisz(PLIK_SESJI, s);
const dzisIso = () => iso(new Date());
const nazwaDnia = (d) => data(d).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });

/** Kolejka dat w zakresie: dzień publikacji z rozkładu, bez dni minionych i bez dni, które w planie już mają ten format. */
export function zbudujKolejke({ tygodnie, publikacje, dzis = dzisIso(), plany = (od) => czytajJ(plikPlanu(od)) }) {
  const uklad = rozkladPublikacji(publikacje);
  const kolejka = [];
  for (const t of tygodnie) {
    const plan = plany(t.od);
    for (const p of uklad) {
      const dzien = iso(plus(data(t.od), DNI_PUBLIKACJI.indexOf(p.dzien)));
      if (dzien < dzis) continue;
      const jest = (plan?.dni || []).some((d) => d.data === dzien && (d.typ_publikacji || "rolka") === p.typ_publikacji && d.stan !== "pominieta" && !d.termin);
      if (jest) continue;
      kolejka.push({ data: dzien, od: t.od, dzien: p.dzien, typ_publikacji: p.typ_publikacji, cel_publikacji: p.cel_publikacji, stan: "czeka_na_plan", wpis: null, odrzucone: [] });
    }
  }
  return kolejka;
}

// lista: konkretne tygodnie (np. z kalendarza, mogą mieć przerwy); bez niej od + tygodni kolejnych.
export function nowaSesja({ od, tygodni = 1, lista = null, publikacje, typy = [], uwagi = "", scenariusze = false, dzis = dzisIso(), plany }) {
  const pon = iso(poniedzialek(data(od || lista?.[0])));
  const daty = lista?.length ? [...new Set(lista.map((x) => iso(poniedzialek(data(x)))))].sort().slice(0, 5) : Array.from({ length: Math.max(1, Math.min(5, Number(tygodni) || 1)) }, (_, i) => iso(plus(data(pon), 7 * i)));
  const tygodnie = daty.map((t, i) => ({ od: t, typ: TYPY_TYGODNIA[typy[i]] ? typy[i] : TYPY_TYGODNIA[typy[0]] ? typy[0] : TYP_DOMYSLNY }));
  const kolejka = zbudujKolejke({ tygodnie, publikacje, dzis, plany });
  return { id: crypto.randomBytes(4).toString("hex"), utworzono: new Date().toISOString(), stan: kolejka.length ? "trwa" : "zakonczony", tygodnie, publikacje, uwagi, scenariusze: !!scenariusze, kolejka, sugestia: "", historia: [] };
}

export const biezaca = (s) => s?.kolejka.find((k) => k.stan === "propozycja") || null;
export const nastepnaWKolejce = (s) => s?.kolejka.find((k) => k.stan === "czeka_na_plan") || null;
export const postep = (s) => ({ razem: s.kolejka.length, gotowe: s.kolejka.filter((k) => ["zaakceptowana", "pominieta"].includes(k.stan)).length, zaakceptowane: s.kolejka.filter((k) => k.stan === "zaakceptowana").length });

/** Kontekst sesji do promptu planu: która to publikacja, co już zaakceptowane, co odrzucone i sugestia. */
export function kontekstSesji(s, item, { odrzucenie = null } = {}) {
  const tyg = s.tygodnie.find((t) => t.od === item.od);
  const wTygodniu = s.kolejka.filter((k) => k.od === item.od);
  const nr = wTygodniu.indexOf(item) + 1;
  const plan = (k) => (czytajJ(plikPlanu(k.od))?.dni || []).find((d) => d.id === k.wpis);
  const zaakc = s.kolejka.filter((k) => k.stan === "zaakceptowana").map((k) => ({ k, d: plan(k) })).filter((x) => x.d)
    .map(({ k, d }) => `- ${k.data} (${TYPY_PUBLIKACJI[k.typ_publikacji]?.nazwa}): ${d.tytul} · format ${d.format || "?"} · ${d.kategoria || "?"} · hook „${d.hook_tekst || ""}”`);
  const odrz = s.kolejka.flatMap((k) => k.odrzucone.map((o) => `- ${o.tytul}${o.powod ? ` (powód: ${o.powod})` : ""}`));
  return `PLANOWANIE DZIEŃ PO DNIU: układasz JEDNĄ publikację: ${nr}. z ${wTygodniu.length} w tygodniu od ${item.od} (typ tygodnia: ${typTygodnia(tyg?.typ).nazwa}). Prowadząca akceptuje każdą osobno, więc ta ma pasować do łuku tygodnia i różnić się od zaakceptowanych formatem i kątem.
${zaakc.length ? `JUŻ ZAAKCEPTOWANE W TYM PLANOWANIU (nie powtarzaj tematu, formatu ani hooka):\n${zaakc.join("\n")}\n` : ""}${odrz.length ? `ODRZUCONE PROPOZYCJE (nie proponuj podobnych):\n${odrz.join("\n")}\n` : ""}${odrzucenie ? `PROWADZĄCA ODRZUCIŁA PROPOZYCJĘ „${odrzucenie.tytul}” NA TEN DZIEŃ${odrzucenie.powod ? `, bo: ${odrzucenie.powod}` : ""}. Daj wyraźnie inny pomysł.\n` : ""}${s.sugestia ? `SUGESTIA PROWADZĄCEJ DO TEJ PUBLIKACJI (najważniejsza, ważniejsza niż typ tygodnia): ${s.sugestia}\n` : ""}`;
}

// ---------- operacje na wpisach planu ----------
function zmienWpis(od, id, fn) {
  const p = plikPlanu(od), plan = czytajJ(p);
  if (!plan) return null;
  const i = plan.dni.findIndex((d) => d.id === id);
  if (i < 0) return null;
  const wynik = fn(plan.dni[i], plan, i);
  pisz(p, plan);
  return wynik;
}
const wpisSesji = (item) => (czytajJ(plikPlanu(item.od))?.dni || []).find((d) => d.id === item.wpis) || null;

/** Następna propozycja (jedno wywołanie Claude). Rzuca błąd, gdy poprzednia czeka na akceptację. */
export async function zaplanujNastepny(s, { sugestia, ulozPlanFn = ulozPlan } = {}) {
  if (biezaca(s)) throw new Error("Najpierw zaakceptuj, zmień albo pomiń obecną propozycję.");
  if (sugestia != null && String(sugestia).trim()) s.sugestia = String(sugestia).trim();
  const item = nastepnaWKolejce(s);
  if (!item) { s.stan = "zakonczony"; zapiszSesje(s); return null; }
  const tyg = s.tygodnie.find((t) => t.od === item.od);
  const { plan, koszt } = await ulozPlanFn({ od: item.od, publikacje: [{ dzien: item.dzien, typ_publikacji: item.typ_publikacji, cel_publikacji: item.cel_publikacji }], uwagi: s.uwagi, dodaj: true, typ: tyg?.typ, krokowy: kontekstSesji(s, item), extra: { akceptacja: "czeka", sesja_planowania: s.id } });
  const wpis = plan.dni.find((d) => d.data === item.data && d.akceptacja === "czeka" && d.sesja_planowania === s.id);
  if (!wpis) throw new Error("Claude nie dodał propozycji na ten dzień.");
  item.wpis = wpis.id; item.stan = "propozycja"; item.koszt = +(((item.koszt || 0) + (koszt || 0)).toFixed(3));
  zapiszSesje(s);
  return { item, wpis, koszt };
}

/** Akceptacja obecnej propozycji; sugestia trafia do następnej. Zwraca zaakceptowany wpis. */
export function akceptuj(s, { sugestia = "" } = {}) {
  const item = biezaca(s);
  if (!item) throw new Error("Nie ma propozycji do akceptacji.");
  const wpis = zmienWpis(item.od, item.wpis, (d) => { d.akceptacja = "ok"; return d; });
  item.stan = "zaakceptowana";
  s.historia.push({ data: item.data, tytul: wpis?.tytul || "", decyzja: "ok", czas: new Date().toISOString() });
  s.sugestia = String(sugestia || "").trim();
  if (!nastepnaWKolejce(s)) s.stan = "zakonczony";
  zapiszSesje(s);
  return wpis;
}

/** Inna propozycja na ten sam dzień: zapamiętuje odrzuconą (z powodem) i podmienia wpis (to samo id). */
export async function inna(s, { powod = "", ulozPlanFn = ulozPlan } = {}) {
  const item = biezaca(s);
  if (!item) throw new Error("Nie ma propozycji do zmiany.");
  const stary = wpisSesji(item);
  const odrzucenie = { tytul: stary?.tytul || "", powod: String(powod || "").trim() };
  const tyg = s.tygodnie.find((t) => t.od === item.od);
  const krokowy = kontekstSesji(s, item, { odrzucenie });
  item.odrzucone.push(odrzucenie);
  s.historia.push({ data: item.data, tytul: odrzucenie.tytul, decyzja: "inny", uwaga: odrzucenie.powod, czas: new Date().toISOString() });
  zapiszSesje(s);
  const { koszt } = await ulozPlanFn({ od: item.od, uwagi: s.uwagi, zamien: item.data, wpis: item.wpis, typ: tyg?.typ, krokowy, extra: { akceptacja: "czeka", sesja_planowania: s.id } });
  item.koszt = +(((item.koszt || 0) + (koszt || 0)).toFixed(3));
  zapiszSesje(s);
  return wpisSesji(item);
}

/** Bez publikacji tego dnia: obecna propozycja (albo następny dzień w kolejce) wypada z planu. */
export function pomin(s) {
  const item = biezaca(s) || nastepnaWKolejce(s);
  if (!item) throw new Error("Nie ma czego pominąć.");
  if (item.wpis) {
    const p = plikPlanu(item.od), plan = czytajJ(p);
    if (plan) { plan.dni = plan.dni.filter((d) => d.id !== item.wpis); pisz(p, plan); }
  }
  item.stan = "pominieta"; item.wpis = null;
  s.historia.push({ data: item.data, decyzja: "pominiety", czas: new Date().toISOString() });
  if (!biezaca(s) && !nastepnaWKolejce(s)) s.stan = "zakonczony";
  zapiszSesje(s);
  return item;
}

/** Koniec planowania: propozycja, która czeka, zostaje w planie jako zwykły wpis. */
export function zakoncz(s) {
  const item = biezaca(s);
  if (item) zmienWpis(item.od, item.wpis, (d) => { delete d.akceptacja; return d; });
  s.stan = "zakonczony";
  zapiszSesje(s);
}

/** Stan dla panelu: sesja, postęp, obecna propozycja (pełny wpis), następny dzień i lista typów tygodnia. */
export function stanDlaPanelu() {
  const s = czytajSesje();
  const typy = Object.entries(TYPY_TYGODNIA).map(([id, t]) => ({ id, nazwa: t.nazwa, ikona: t.ikona, opis: t.opis }));
  if (!s) return { sesja: null, typy };
  const b = biezaca(s), n = nastepnaWKolejce(s);
  return { sesja: { ...s, postep: postep(s) }, propozycja: b ? { ...b, wpis: wpisSesji(b) } : null, nastepny: n, typy };
}

// ---------- CLI ----------
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const opt = (n) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : null; };
  const pokaz = (item, wpis) => {
    ok(`Propozycja na ${nazwaDnia(item.data)} (${TYPY_PUBLIKACJI[item.typ_publikacji]?.nazwa}${item.cel_publikacji !== "dowolny" ? `, ${CELE_PUBLIKACJI[item.cel_publikacji]}` : ""}): ${wpis?.tytul}`);
    if (wpis?.hook_tekst) info(`  Hook: „${wpis.hook_tekst.replace(/\*/g, "")}”${wpis.hook_mowa ? ` / „${wpis.hook_mowa}”` : ""}`);
    if (wpis?.dlaczego_teraz) info(`  Dlaczego teraz: ${wpis.dlaczego_teraz}`);
    info("Plan zapisany: propozycja czeka na akceptację w panelu.");
  };
  try {
    let s = czytajSesje();
    if (a.includes("--start")) {
      if (s?.stan === "trwa" && !a.includes("--nadpisz")) {
        // poprzednia sesja: propozycja, która czeka, zostaje zwykłym wpisem
        zakoncz(s);
        info("Poprzednie planowanie zakończone, zaczynam nowe.");
      }
      const publikacje = (opt("publikacje") || "pn:rolka:dowolny,sr:rolka:dowolny,pt:rolka:dowolny").split(",").map((u) => { const [dzien, typ_publikacji, cel_publikacji = "dowolny"] = u.trim().split(":"); return { dzien, typ_publikacji, cel_publikacji }; });
      s = nowaSesja({ od: opt("od") || iso(poniedzialek(new Date())), tygodni: Number(opt("tygodni") || 1), lista: opt("tygodnie") ? opt("tygodnie").split(",").map((x) => x.trim()).filter((x) => /^d{4}-d{2}-d{2}$/.test(x)) : null, publikacje, typy: (opt("typy") || "").split(",").filter(Boolean), uwagi: opt("uwagi") || "", scenariusze: a.includes("--scenariusze") });
      zapiszSesje(s);
      ok(`Planowanie dzień po dniu: ${s.kolejka.length} ${s.kolejka.length === 1 ? "publikacja" : "publikacji"} w ${s.tygodnie.length} ${s.tygodnie.length === 1 ? "tygodniu" : "tygodniach"} (${s.tygodnie.map((t) => `${t.od}: ${typTygodnia(t.typ).nazwa}`).join(", ")}).`);
      if (!s.kolejka.length) { ok("Wszystkie te dni mają już publikacje albo minęły."); process.exit(0); }
    }
    if (!s) blad("Nie ma planowania dzień po dniu.", "Zacznij: --start --od RRRR-MM-DD --tygodni 2");
    if (a.includes("--stan")) { console.log(JSON.stringify(stanDlaPanelu(), null, 2)); process.exit(0); }
    if (a.includes("--zakoncz")) { zakoncz(s); ok("Planowanie zakończone."); process.exit(0); }
    if (a.includes("--akceptuj")) {
      const item = biezaca(s), w = akceptuj(s, { sugestia: opt("sugestia") || "" });
      ok(`Zaakceptowane: ${w?.tytul || item?.data}. Plan zapisany.`);
      if (s.scenariusze && item?.typ_publikacji === "rolka") {
        info("Piszę scenariusz zaakceptowanej rolki i dopracowuję go do 90/100 (kilka minut)…");
        const r = await scenariuszeDlaPlanu(item.od, [item.data]);
        ok(`Scenariusz gotowy, ocena: ${(r.oceny || []).join(", ")}`);
      }
    }
    if (a.includes("--pomin")) { const item = pomin(s); ok(`Bez publikacji: ${nazwaDnia(item.data)}. Plan zapisany.`); }
    if (a.includes("--inny")) {
      info("Szukam innego pomysłu na ten dzień…");
      const w = await inna(s, { powod: opt("uwaga") || "" });
      pokaz(biezaca(s), w);
    }
    if (a.includes("--dalej")) {
      if (s.stan !== "trwa") { ok(`Planowanie skończone: ${postep(s).zaakceptowane} zaakceptowanych publikacji.`); process.exit(0); }
      const n = nastepnaWKolejce(s);
      info(`Układam propozycję na ${nazwaDnia(n.data)} (${postep(s).gotowe + 1}/${s.kolejka.length})…`);
      const r = await zaplanujNastepny(s, { sugestia: opt("sugestia") });
      if (!r) ok("Planowanie skończone.");
      else pokaz(r.item, r.wpis);
    }
  } catch (e) { blad(`Nie udało się: ${e.message}`, "Sprawdź, czy Claude Code jest zalogowany (claude w terminalu)."); }
}
