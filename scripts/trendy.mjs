// Trendy tygodnia: raz na 7 dni Claude z wyszukiwarką przegląda, co działa w rolkach beauty i podologii
// (formaty, hooki, montaż, dźwięk, nowe funkcje Instagrama i TikToka) i przekłada to na pomysły dla gabinetu.
//   npm run trendy [-- --force]
// Wynik: 03_BIBLIOTEKA/research/trendy.json + trendy.md wybranego gabinetu. Koszt w Kosztach AI (rodzaj "trendy").
// Panel: sam przy starcie, gdy ostatni przegląd ma ponad 7 dni (config.trendy.auto, domyślnie tak), karta
// „📈 Trendy tygodnia” na Starcie z „Odśwież teraz”. Scenarzystka i gotowe pomysły dostają świeże trendy w kontekście
// (kontekstGabinetu w scripts/kontekst-rolek.mjs), ale najwyżej 21 dni stare.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { RESEARCH, wczytajConfig, ok, info, blad, naZmianeFirmy } from "./lib.mjs";
import { claudeJson, ZASADY_TRESCI, OBIETNICE } from "./claude-json.mjs";

export const CO_ILE_DNI = 7;
export const WAZNOSC_DNI = 21; // starsze trendy nie idą do promptów
export const KATEGORIE = ["format", "hook", "montaz", "dzwiek", "instagram", "temat"];
const DZIEN = 864e5;

export let PLIK_TRENDOW, PLIK_MD;
naZmianeFirmy(() => { PLIK_TRENDOW = path.join(RESEARCH, "trendy.json"); PLIK_MD = path.join(RESEARCH, "trendy.md"); });

export const SCHEMAT = {
  type: "object", required: ["podsumowanie", "trendy"],
  properties: {
    podsumowanie: { type: "string", description: "2-3 zdania: co w tym tygodniu najbardziej się zmienia" },
    trendy: {
      type: "array", minItems: 3, maxItems: 8,
      items: {
        type: "object", required: ["nazwa", "kategoria", "opis", "jak_u_nas"],
        properties: {
          nazwa: { type: "string", description: "krótka nazwa trendu, maks. 6 słów" },
          kategoria: { type: "string", enum: KATEGORIE },
          opis: { type: "string", description: "na czym polega i dlaczego działa, 1-2 zdania" },
          jak_u_nas: { type: "string", description: "konkretny pomysł rolki dla tego gabinetu, 1-2 zdania, do nagrania telefonem" },
          zrodlo: { type: "string", description: "adres strony, z której to wiesz (artykuł, blog, ogłoszenie platformy)" },
        },
      },
    },
  },
};

/** Zapisany przegląd albo null. */
export function wczytajTrendy() {
  try { return JSON.parse(fs.readFileSync(PLIK_TRENDOW, "utf8")); } catch { return null; }
}

/** Wiek przeglądu w dniach (Infinity, gdy go nie ma). */
export function wiekDni(w, teraz = Date.now()) {
  const t = Date.parse(w?.data || "");
  return Number.isFinite(t) ? (teraz - t) / DZIEN : Infinity;
}

/** Czy panel ma sam zrobić przegląd: włączony w ustawieniach i ostatni starszy niż 7 dni. */
export function czyPora(cfg = {}, w = null, teraz = Date.now()) {
  if (cfg.trendy?.auto === false) return false;
  return wiekDni(w, teraz) >= CO_ILE_DNI;
}

/** Odrzuca trendy z obietnicami medycznymi i długimi myślnikami, przycina długość. */
export function oczyscTrendy(dane) {
  const tnij = (s, n) => String(s || "").replace(/\s*—\s*/g, ", ").trim().slice(0, n);
  const trendy = (dane?.trendy || [])
    .map((t) => ({ nazwa: tnij(t.nazwa, 80), kategoria: KATEGORIE.includes(t.kategoria) ? t.kategoria : "temat", opis: tnij(t.opis, 400), jak_u_nas: tnij(t.jak_u_nas, 400), zrodlo: /^https?:\/\//i.test(t.zrodlo || "") ? String(t.zrodlo).slice(0, 300) : "" }))
    .filter((t) => t.nazwa && t.opis && !OBIETNICE.test(`${t.opis} ${t.jak_u_nas}`));
  return { podsumowanie: tnij(dane?.podsumowanie, 600), trendy };
}

const NAZWY_KAT = { format: "Format", hook: "Hook", montaz: "Montaż", dzwiek: "Dźwięk", instagram: "Instagram / TikTok", temat: "Temat" };

export function doMarkdown(w) {
  return `# Trendy tygodnia (${String(w.data).slice(0, 10)})\n\n${w.podsumowanie}\n\n${w.trendy.map((t) => `## ${t.nazwa} (${NAZWY_KAT[t.kategoria] || t.kategoria})\n${t.opis}\n\n**U nas:** ${t.jak_u_nas}${t.zrodlo ? `\n\nŹródło: ${t.zrodlo}` : ""}\n`).join("\n")}`;
}

/** Krótki tekst do promptu scenarzystki i pomysłów; pusty, gdy brak albo za stare. */
export function trendyDoPromptu(n = 5, teraz = Date.now()) {
  const w = wczytajTrendy();
  if (!w?.trendy?.length || wiekDni(w, teraz) > WAZNOSC_DNI) return "";
  return `TRENDY TYGODNIA (z ${String(w.data).slice(0, 10)}; bierz, gdy pasują do tematu, nie na siłę):\n${w.trendy.slice(0, n).map((t) => `- ${t.nazwa}: ${t.opis} U nas: ${t.jak_u_nas}`).join("\n")}\n`;
}

export function promptTrendow(cfg = {}, teraz = new Date()) {
  const g = cfg.gabinet || {};
  const usl = (g.uslugi || []).join(", ") || "kosmetologia (brwi, rzęsy, twarz) i podologia (pedicure, stopy, paznokcie)";
  const miesiac = teraz.toLocaleDateString("pl-PL", { month: "long", year: "numeric" });
  return `Zrób przegląd trendów w krótkich rolkach (Instagram Reels, TikTok) dla gabinetów beauty: ${usl}. Jest ${miesiac}.
Użyj wyszukiwarki (WebSearch, WebFetch): szukaj z ostatnich 2-4 tygodni, po polsku i po angielsku (np. „Instagram Reels trends ${teraz.getFullYear()}”, „beauty salon reels trends”, „nowe funkcje Instagram”, „TikTok trends beauty”, „podology content”). Maks. 6 wyszukiwań.
Zbierz 5-8 trendów: formaty rolek, mechanizmy hooków, styl montażu (cięcia, napisy, tempo, przejścia), dźwięk, nowe funkcje i zmiany algorytmu Instagrama/TikToka, tematy, o które ludzie pytają. Pomijaj ogólniki („bądź autentyczna”) i trendy, których nie da się nagrać telefonem w małym gabinecie.
Dla każdego: na czym polega, dlaczego działa i konkretny pomysł rolki dla tego gabinetu. Podaj źródło (adres strony).
Nazwy muzyki i dźwięków tylko jako styl (np. „spokojny lo-fi”), bez wskazywania konkretnych utworów do użycia: muzyka musi mieć licencję albo jest dodawana w aplikacji.
${ZASADY_TRESCI}`;
}

/** Przegląd: Claude z wyszukiwarką, zapis json + md. Zwraca zapisany obiekt. */
export async function przegladTrendow({ cfg = wczytajConfig(), timeout = 10 * 60 * 1000 } = {}) {
  const r = await claudeJson(promptTrendow(cfg), SCHEMAT, {
    rodzaj: "trendy", narzedzia: ["WebSearch", "WebFetch"], budzet: cfg.trendy?.budzet_usd ?? 0.8, timeout,
    system: "Jesteś researcherką trendów w krótkich rolkach Instagram/TikTok dla gabinetów beauty. Szukasz w internecie i odpowiadasz wyłącznie w wymaganym formacie JSON, po polsku.",
  });
  const w = { data: new Date().toISOString(), ...oczyscTrendy(r.dane), koszt_usd: Math.round((r.koszt || 0) * 100) / 100 };
  if (!w.trendy.length) throw new Error("Claude nie znalazł trendów, które pasują do gabinetu.");
  fs.mkdirSync(path.dirname(PLIK_TRENDOW), { recursive: true });
  fs.writeFileSync(PLIK_TRENDOW, JSON.stringify(w, null, 2) + "\n");
  fs.writeFileSync(PLIK_MD, doMarkdown(w));
  return w;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const force = process.argv.includes("--force");
  const w0 = wczytajTrendy();
  if (!force && !czyPora({}, w0)) {
    ok(`Przegląd z ${String(w0.data).slice(0, 10)} jest aktualny (co ${CO_ILE_DNI} dni). Nowy: --force`);
  } else {
    info("Claude przegląda trendy w rolkach beauty (wyszukiwarka, 2-5 minut)...");
    try {
      const w = await przegladTrendow();
      ok(`Trendy tygodnia: ${w.trendy.length} (koszt ${w.koszt_usd} USD) -> ${path.relative(process.cwd(), PLIK_MD)}`);
      for (const t of w.trendy) console.log(`  • ${t.nazwa}: ${t.jak_u_nas}`);
    } catch (e) { blad(`Przegląd trendów się nie udał: ${e.message}`); }
  }
}
