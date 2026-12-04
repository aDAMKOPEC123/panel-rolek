// Tematy z popytu i szybkie dźwignie zasięgu dla planu tygodnia (cel: każda rolka min. cele.wyswietlenia, domyślnie 10 tys.).
//  - źródło tematu każdego dnia planu (pytanie klientki, temat z popytem z researchu, seria ze zwycięzcy...),
//    ostrzeżenie, gdy żadna rolka tygodnia nie ma potwierdzonego popytu,
//  - seria ze zwycięzcy: rolki ponad medianę konta albo ponad cel wyświetleń -> 2-3 kontynuacje,
//  - słowa lokalne: zabieg + miasto (napis na ekranie, opis, pierwsze zdanie), bo Instagram coraz mocniej działa jak wyszukiwarka,
//  - test B jako rolka próbna (Trial Reels) i pierwsza godzina po publikacji (odpowiedzi na komentarze).
import fs from "node:fs";
import path from "node:path";
import { PROJEKTY, ARCHIWUM, wczytajConfig, czytajBrief } from "./lib.mjs";
import { policz as policzAlgorytm, liczba } from "./algorytm.mjs";
import { kalibruj, kalibracjaDlaClaude, celWyswietlen } from "./kalibracja.mjs";

export const ZRODLA_TEMATU = ["pytanie klientki", "temat z popytem (research)", "seria ze zwycięzcy", "wynik z Instagrama", "okazja lub pora roku", "grafik gabinetu", "pomysł"];
// źródła, które potwierdzają popyt (ktoś o to pyta albo to już zadziałało)
export const ZRODLA_Z_POPYTEM = ZRODLA_TEMATU.slice(0, 4);
export const PROG_ZWYCIEZCY = 30; // % ponad medianę konta (algorytm.mjs)

const czytaj = (p, d) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const czyRolkaWpis = (d) => (d?.typ_publikacji || "rolka") === "rolka";

export function miastoGabinetu(cfg = null) {
  try { const m = String((cfg || wczytajConfig()).gabinet?.miasto || "").trim(); return m && !/todo/i.test(m) ? m : ""; } catch { return ""; }
}

/** Rolki-zwycięzcy do serii: ponad PROG_ZWYCIEZCY% mediany konta albo ponad cel wyświetleń. Najlepsze 3. */
export function zwyciezcy({ cel = null, katalogi = null } = {}) {
  const C = cel || celWyswietlen();
  const out = new Map();
  try {
    for (const r of policzAlgorytm({ zapisz: false, katalogi: katalogi ? katalogi.map((k, i) => [i ? "archiwum" : "projekty", k]) : null }).rolki)
      if ((r.procent ?? -999) >= PROG_ZWYCIEZCY) out.set(r.nazwa, { nazwa: r.nazwa, tytul: r.tytul || r.nazwa, procent: r.procent, wyswietlenia: null });
  } catch {}
  for (const dir of katalogi || [PROJEKTY, ARCHIWUM]) {
    if (!fs.existsSync(dir)) continue;
    for (const n of fs.readdirSync(dir)) {
      if (n.startsWith("_")) continue;
      const w = czytaj(path.join(dir, n, "final", "wyniki.json"), null);
      const wys = w ? liczba(w.wyswietlenia) : null;
      if (wys == null) continue;
      if (wys >= C || out.has(n)) {
        let tytul = out.get(n)?.tytul || n;
        if (tytul === n) { try { tytul = czytajBrief(path.join(dir, n)).pola["temat"] || n; } catch {} }
        out.set(n, { ...(out.get(n) || { nazwa: n, procent: null }), tytul, wyswietlenia: wys });
      }
    }
  }
  return [...out.values()].sort((a, b) => (b.wyswietlenia ?? 0) - (a.wyswietlenia ?? 0) || (b.procent ?? 0) - (a.procent ?? 0)).slice(0, 3);
}

/** Sekcja promptu planu tygodnia: cel, kalibracja, seria ze zwycięzcy, źródło tematu, słowa lokalne. */
export function popytDoPromptu({ K = null, Z = null, miasto = null } = {}) {
  const cel = K?.cel || celWyswietlen();
  const kal = kalibracjaDlaClaude(K || kalibruj({ zapisz: false, cel }));
  const zw = Z || zwyciezcy({ cel });
  const m = miasto ?? miastoGabinetu();
  return `${kal}
${zw.length ? `SERIA ZE ZWYCIĘZCY (te rolki wyraźnie przebiły zwykły wynik konta; w tym tygodniu co najmniej jedna rolka ma być ich kontynuacją: część 2, odpowiedź na pytanie z komentarzy, ten sam hook na innym zabiegu albo drugi kąt tego samego tematu; "zrodlo_tematu": "seria ze zwycięzcy"):\n${zw.map((z) => `- „${z.tytul}”${z.wyswietlenia ? ` (${z.wyswietlenia.toLocaleString("pl-PL")} wyśw.)` : ""}${z.procent != null ? ` (+${z.procent}% od mediany)` : ""}`).join("\n")}\n` : ""}TEMATY Z POPYTEM: każdy wpis ma "zrodlo_tematu" (${ZRODLA_TEMATU.join(", ")}). Najpierw bierz tematy z potwierdzonym popytem: pytania klientek, hooki z banku oznaczone TEMAT Z POPYTEM, seria ze zwycięzcy, wnioski z wyników. „pomysł” najwyżej w jednej rolce na tydzień.
DLA ZASIĘGU: w "komu_wysle" napisz, komu widz wyśle tę rolkę (konkretna osoba, np. „koleżanka, która boi się henny”); rolka bez takiej osoby rzadko dobija do ${cel.toLocaleString("pl-PL")}. Daj widzowi powód do zapisania (lista, kroki, liczby) i zakończ tak, żeby chciało się obejrzeć jeszcze raz.
${m ? `SŁOWA LOKALNE: w "slowa_lokalne" wpisz frazę, której szuka klientka w okolicy: zabieg + miasto (np. „laminacja brwi ${m}”). Trafi do napisu na ekranie, opisu i pierwszego zdania.` : `SŁOWA LOKALNE: w "slowa_lokalne" wpisz frazę z zabiegiem, której szuka klientka (miasta gabinetu nie podano w ustawieniach).`}`;
}

/** Dopisuje miasto do słów lokalnych, gdy Claude go pominął. */
export function uzupelnijSlowaLokalne(d, miasto = miastoGabinetu()) {
  const s = String(d.slowa_lokalne || "").trim();
  if (!miasto || !s) return s;
  return s.toLowerCase().includes(miasto.toLowerCase()) ? s : `${s} ${miasto}`;
}

/** Ostrzeżenie dla planu: żadna rolka tygodnia nie ma tematu z potwierdzonym popytem. */
export function ostrzezeniePopytu(dni) {
  const rolki = (dni || []).filter((d) => czyRolkaWpis(d) && !d.termin && d.stan !== "pominieta");
  if (!rolki.length) return null;
  const zPopytem = rolki.filter((d) => ZRODLA_Z_POPYTEM.includes(d.zrodlo_tematu) || String(d.pytanie_klientki || "").trim());
  if (zPopytem.length) return null;
  return `Żadna rolka w tym tygodniu nie ma tematu z potwierdzonym popytem (pytanie klientki, temat z banku hooków, który przebił średnią konta, seria ze zwycięzcy). Zamień jeden temat: to najprostsza droga do ${celWyswietlen().toLocaleString("pl-PL")} wyświetleń.`;
}

/** Krótkie przypomnienia przy publikacji (kalendarz .ics, karta publikacji). */
export function wskazowkiPublikacji(d, miasto = miastoGabinetu()) {
  const out = [];
  if (d.slowa_lokalne) out.push(`Słowa lokalne: „${uzupelnijSlowaLokalne(d, miasto)}” w napisie na ekranie, w 1. zdaniu opisu i w pierwszym zdaniu mówionym.`);
  if (d.komu_wysle) out.push(`Komu widz to wyśle: ${d.komu_wysle}. Powiedz to wprost w CTA („wyślij to …”).`);
  if (czyRolkaWpis(d)) {
    out.push("Test B: drugi hook wrzuć jako rolkę próbną (Trial Reels, pokazuje się tylko nieobserwującym). Po 24-48 h zostaje ten z mniejszym % pominięć.");
    out.push("Pierwsza godzina: bądź przy telefonie, odpowiadaj na każdy komentarz pełnym zdaniem i przypnij najlepszy.");
  }
  return out;
}
