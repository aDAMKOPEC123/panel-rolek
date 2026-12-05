// Przegląd kont z branży: raz w tygodniu prowadząca wkleja rolki, które poszły u obserwowanych kont (link, hook,
// wyświetlenia, co widać, w dowolnej formie, jedna rolka na linię). Claude jednym wywołaniem (bez narzędzi) rozpisuje
// budowę każdej (hook, rehook, nagroda, CTA, długość), nazywa mechanizm, pisze naszą wersję i wyciąga wzorce tygodnia.
//   npm run przeglad-kont -- --dane '{"tekst":"@konto https://... „Przestań tak nakładać krem” 120 tys. ..."}'
//   npm run przeglad-kont -- --stan
// Rolki trafiają do banku hooków (03_BIBLIOTEKA/research/hooki.json, zrodlo "przeglad-kont"), wzorce i budowy do
// 03_BIBLIOTEKA/research/konta.json + konta.md. Scenarzystka i pomysły dostają wzorce (kontekstGabinetu, do 21 dni).
// Konta do obserwowania: config.trendy.konta (panel: ⚙ Opcje > „📈 Trendy tygodnia”). Przypomnienie co 7 dni na Starcie.
// Tylko tekst i linki: nie pobieramy i nie zapisujemy cudzych nagrań, cytat cudzego tekstu maks. 15 słów.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { RESEARCH, ROOT, wczytajConfig, osobaZConfigu, ok, info, blad, naZmianeFirmy } from "./lib.mjs";
import { claudeJson, ZASADY_TRESCI, OBIETNICE } from "./claude-json.mjs";
import { czytajBank, zapiszBank, krotko, krotnosc, TYPY_RESEARCH } from "./bank-hookow.mjs";

export const CO_ILE_DNI = 7;
export const WAZNOSC_DNI = 21;
export const MAKS_ROLEK = 12;
const DZIEN = 864e5;
const KATEGORIE = ["brwi", "rzesy", "twarz", "podologia", "gabinet", "inne"];

export let PLIK_KONT, PLIK_MD;
naZmianeFirmy(() => { PLIK_KONT = path.join(RESEARCH, "konta.json"); PLIK_MD = path.join(RESEARCH, "konta.md"); });

/** Lista kont z ustawień albo tekstu: „@a, @b” / linie / linki do profili -> ["@a", "@b"] (bez powtórzeń, maks. 10). */
export function kontaZTekstu(t) {
  const lista = (Array.isArray(t) ? t : String(t || "").split(/[\s,;]+/))
    .map((s) => String(s).trim().replace(/^https?:\/\/(www\.)?(instagram|tiktok)\.com\/@?/i, "").replace(/[/?#].*$/, "").replace(/^@/, ""))
    .filter((s) => /^[a-z0-9._]{1,30}$/i.test(s))
    .map((s) => `@${s.toLowerCase()}`);
  return [...new Set(lista)].slice(0, 10);
}

export function wczytajPrzeglad() {
  try { return JSON.parse(fs.readFileSync(PLIK_KONT, "utf8")); } catch { return null; }
}
export function wiekDni(w, teraz = Date.now()) {
  const t = Date.parse(w?.data || "");
  return Number.isFinite(t) ? (teraz - t) / DZIEN : Infinity;
}
/** Czy przypomnieć o przeglądzie: są konta w ustawieniach, a ostatni przegląd ma 7 dni albo go nie było. */
export const czyPrzypomniec = (cfg = {}, w = null, teraz = Date.now()) => kontaZTekstu(cfg.trendy?.konta).length > 0 && wiekDni(w, teraz) >= CO_ILE_DNI;

export const SCHEMAT = {
  type: "object", required: ["rolki", "wzorce"],
  properties: {
    rolki: {
      type: "array", maxItems: MAKS_ROLEK,
      items: {
        type: "object", required: ["konto", "hook", "typ", "format", "mechanizm", "budowa", "ocena", "kategoria", "nasza_wersja"],
        properties: {
          konto: { type: "string" }, link: { type: "string" },
          hook: { type: "string", description: "tekst na ekranie albo pierwsze zdanie, dosłownie z wklejki, maks. 15 słów" },
          wizual: { type: "string" }, wyswietlenia: { type: "string" }, srednia_konta: { type: "string" },
          typ: { type: "string", enum: TYPY_RESEARCH }, format: { type: "string" },
          mechanizm: { type: "string", description: "dlaczego zatrzymuje kciuk, 1-2 zdania" },
          budowa: {
            type: "object", required: ["hook", "srodek", "nagroda", "cta"],
            properties: {
              hook: { type: "string", description: "co dzieje się w 0-2 s" }, srodek: { type: "string", description: "rehook albo jak trzyma uwagę" },
              nagroda: { type: "string", description: "efekt, odpowiedź, puenta" }, cta: { type: "string", description: "wezwanie albo „brak”" },
              dlugosc_s: { type: "number" },
            },
          },
          ocena: { type: "integer", minimum: 1, maximum: 10 },
          kategoria: { type: "string", enum: KATEGORIE },
          nasza_wersja: { type: "object", required: ["tekst", "mowisz", "wizual"], properties: { tekst: { type: "string" }, mowisz: { type: "string" }, wizual: { type: "string" } } },
        },
      },
    },
    wzorce: { type: "array", maxItems: 5, items: { type: "string" }, description: "co powtarza się w rolkach, które poszły (hook, długość, montaż, CTA), 1 zdanie każdy" },
    pomijam: { type: "array", items: { type: "string" }, description: "linie, których nie dało się zrozumieć jako rolki" },
  },
};

export function promptPrzegladu(tekst, { konta = [], osoba = "prowadząca", formaty = "" } = {}) {
  return `Przeglądasz rolki IG/TikTok, które w tym tygodniu poszły u kont z branży beauty, obserwowanych przez gabinet (${osoba}: kosmetologia i podologia).${konta.length ? ` Obserwowane konta: ${konta.join(", ")}.` : ""}
Poniżej wklejka prowadzącej: jedna rolka na linię albo luźne notatki (konto, link, tekst z ekranu, pierwsze zdanie, co widać, wyświetlenia, zwykłe wyświetlenia konta). Rozdziel ją na rolki (maks. ${MAKS_ROLEK}).

WKLEJKA
${String(tekst).slice(0, 6000)}

DLA KAŻDEJ ROLKI
- przepisz konto, link (tylko jeśli jest w wklejce), hook (dosłownie, maks. 15 słów), wizual, wyswietlenia, srednia_konta; czego nie ma, zostaw puste, NIE zgaduj liczb ani linków,
- "typ" (${TYPY_RESEARCH.join(", ")}), "format" (najbliższy z: ${formaty || "dowolny opis"}),
- "mechanizm": dlaczego zatrzymuje kciuk, konkretnie,
- "budowa": co dzieje się w hooku, czym trzyma uwagę w środku (rehook), jaka jest nagroda, jakie CTA; dlugosc_s tylko gdy wynika z wklejki,
- "ocena" 1-10, "kategoria",
- "nasza_wersja": ten sam mechanizm, własna treść dla gabinetu (nie kopiuj słów): "tekst" (3-7 słów, jedno *słowo*), "mowisz" (maks. 10 słów, bez „cześć”, „dzisiaj”), "wizual" (co nagrać telefonem w 1. sekundzie).
WZORCE: 2-5 zdań o tym, co się powtarza w tych rolkach (rodzaj hooka, długość, tempo, napisy, CTA), żeby scenarzystka mogła to wykorzystać.
${ZASADY_TRESCI}`;
}

/** Wynik Claude -> wpisy banku (format research-hook) + przegląd do zapisu. Czyste, do testów. */
export function zWyniku(dane, { teraz = new Date(), koszt = 0, losuj = () => crypto.randomBytes(3).toString("hex") } = {}) {
  const data = teraz.toISOString().slice(0, 10);
  const tnij = (s, n) => String(s || "").replace(/\s*—\s*/g, ", ").trim().slice(0, n);
  const wpisy = (dane?.rolki || []).filter((r) => r && (r.hook || "").trim()).slice(0, MAKS_ROLEK).map((r) => {
    const nw = { tekst: tnij(r.nasza_wersja?.tekst, 120), mowisz: tnij(r.nasza_wersja?.mowisz, 160), wizual: tnij(r.nasza_wersja?.wizual, 200) };
    return {
      id: losuj(), data, zrodlo: "przeglad-kont",
      konto: kontaZTekstu([r.konto])[0] || tnij(r.konto, 40), link: /^https?:\/\//i.test(r.link || "") ? String(r.link).trim().slice(0, 300) : "",
      kategoria: KATEGORIE.includes(r.kategoria) ? r.kategoria : "inne",
      hook: krotko(r.hook), mowa: "", wizual: tnij(r.wizual, 200),
      typ: TYPY_RESEARCH.includes(r.typ) ? r.typ : "ciekawość", format: tnij(r.format, 80),
      dlugosc: r.budowa?.dlugosc_s ? `${Math.round(r.budowa.dlugosc_s)} s` : "",
      wyswietlenia: tnij(r.wyswietlenia, 30), srednia_konta: tnij(r.srednia_konta, 30), krotnosc: krotnosc(r.wyswietlenia, r.srednia_konta),
      mechanizm: tnij(r.mechanizm, 400), ocena: Math.min(10, Math.max(1, Math.round(Number(r.ocena) || 5))), nasza_wersja: nw,
      budowa: { hook: tnij(r.budowa?.hook, 200), srodek: tnij(r.budowa?.srodek, 200), nagroda: tnij(r.budowa?.nagroda, 200), cta: tnij(r.budowa?.cta, 120) },
      ...(OBIETNICE.test(`${nw.tekst} ${nw.mowisz}`) ? { uwaga: "Nasza wersja obiecuje efekt: przeredaguj przed użyciem." } : {}),
    };
  });
  const wzorce = (dane?.wzorce || []).map((w) => tnij(w, 300)).filter((w) => w && !OBIETNICE.test(w)).slice(0, 5);
  return { wpisy, przeglad: { data: teraz.toISOString(), ile: wpisy.length, wzorce, konta: [...new Set(wpisy.map((w) => w.konto).filter(Boolean))], id: wpisy.map((w) => w.id), koszt_usd: Math.round(koszt * 100) / 100 } };
}

export function doMarkdown(p, wpisy) {
  return `# Przegląd kont z branży (${String(p.data).slice(0, 10)})\n\nTylko tekst i linki, cytat maks. 15 słów. Bierzemy mechanizm, nie kopiujemy tekstów.\n\n## Wzorce tygodnia\n${p.wzorce.map((w) => `- ${w}`).join("\n") || "- brak"}\n\n## Rolki\n${wpisy.map((w) => `### ${w.konto || "?"}: „${w.hook}”${w.wyswietlenia ? ` (${w.wyswietlenia} wyśw.${w.krotnosc ? `, ${w.krotnosc}x średniej` : ""})` : ""}\n- budowa: hook: ${w.budowa.hook}; środek: ${w.budowa.srodek}; nagroda: ${w.budowa.nagroda}; CTA: ${w.budowa.cta}${w.dlugosc ? `; ${w.dlugosc}` : ""}\n- mechanizm: ${w.mechanizm}\n- u nas: „${w.nasza_wersja.tekst}” / „${w.nasza_wersja.mowisz}”${w.link ? `\n- ${w.link}` : ""}\n`).join("\n")}`;
}

/** Wzorce do promptu scenarzystki i pomysłów; puste, gdy brak albo za stare. */
export function kontaDoPromptu(teraz = Date.now()) {
  const p = wczytajPrzeglad();
  if (!p?.wzorce?.length || wiekDni(p, teraz) > WAZNOSC_DNI) return "";
  return `CO DZIAŁA U KONT Z BRANŻY (przegląd z ${String(p.data).slice(0, 10)}, rolek: ${p.ile}; bierz mechanizm, nie słowa):\n${p.wzorce.map((w) => `- ${w}`).join("\n")}\n`;
}

export async function przegladKont(tekst, { cfg = wczytajConfig(), generuj = claudeJson } = {}) {
  if (!String(tekst || "").trim()) throw new Error("Wklej rolki: konto, link, tekst z ekranu albo pierwsze zdanie, wyświetlenia.");
  const formaty = (() => { try { return fs.readFileSync(path.join(ROOT, ".claude", "skills", "rolki-beauty", "references", "formaty-rolek.md"), "utf8").match(/^#+\s*\d+\..*$/gm)?.map((s) => s.replace(/^#+\s*\d+\.\s*/, "")).join("; ") || ""; } catch { return ""; } })();
  const r = await generuj(promptPrzegladu(tekst, { konta: kontaZTekstu(cfg.trendy?.konta), osoba: osobaZConfigu(cfg).mian, formaty }), SCHEMAT, { rodzaj: "przeglad-kont" });
  const { wpisy, przeglad } = zWyniku(r.dane, { koszt: r.koszt || 0 });
  if (!wpisy.length) throw new Error("Claude nie rozpoznał żadnej rolki we wklejce. Jedna rolka na linię: konto, tekst hooka, wyświetlenia.");
  const B = czytajBank();
  B.hooki = [...wpisy, ...B.hooki];
  zapiszBank(B);
  fs.mkdirSync(path.dirname(PLIK_KONT), { recursive: true });
  fs.writeFileSync(PLIK_KONT, JSON.stringify({ ...przeglad, pomijam: (r.dane?.pomijam || []).slice(0, 10) }, null, 2) + "\n");
  fs.writeFileSync(PLIK_MD, doMarkdown(przeglad, wpisy));
  return { przeglad, wpisy };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const arg = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };
  if (args.includes("--stan")) {
    const p = wczytajPrzeglad();
    if (!p) info("Nie było jeszcze przeglądu kont."); else ok(`Przegląd z ${String(p.data).slice(0, 10)}: ${p.ile} rolek. Wzorce:\n  - ${p.wzorce.join("\n  - ")}`);
  } else {
    let d;
    try { d = JSON.parse(arg("dane") || "null"); } catch { blad("Zły JSON w --dane."); }
    info("Claude rozpisuje rolki z kont (ok. 30-90 s) ...");
    try {
      const { przeglad, wpisy } = await przegladKont(d?.tekst);
      ok(`Przegląd kont: ${wpisy.length} rolek w banku hooków (koszt ${String(przeglad.koszt_usd).replace(".", ",")} USD)`);
      for (const w of wpisy) console.log(`  • ${w.konto || "?"}: „${w.hook}” -> u nas „${w.nasza_wersja.tekst}”`);
      if (przeglad.wzorce.length) console.log(`Wzorce tygodnia:\n  - ${przeglad.wzorce.join("\n  - ")}`);
    } catch (e) { blad(`Przegląd kont się nie udał: ${e.message}`); }
  }
}
