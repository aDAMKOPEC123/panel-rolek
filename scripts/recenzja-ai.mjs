// Recenzentka AI jako funkcja: używają jej recenzent.mjs (CLI, zapis recenzja.json) i turniej-scenariuszy.mjs
// (ocena kandydatów bez zapisu). Osobna sesja `claude -p` przez claudeJson: bez narzędzi, poza folderem projektu,
// odpowiedź wymuszona schematem. Widzi tylko profil, hooki, scenariusz, twardą ocenę, kotwice hooków i dynamiki
// (03_BIBLIOTEKA/research/kotwice-*.json), wnioski z wyników i bank hooków.
import fs from "node:fs";
import path from "node:path";
import { ROOT, ARCHIWUM, osobaZConfigu } from "./lib.mjs";
import { claudeJson, ZASADY_TRESCI, OBIETNICE } from "./claude-json.mjs";
import { modelClaude } from "./modele-claude.mjs";
import { bankDoPromptu } from "./bank-hookow.mjs";
import { katalogDoPromptu } from "./katalog-funkcji.mjs";
import { uzyciaSzablonow } from "./uzycia-szablonow.mjs";
import { kontekstAI, promptKontekstuAI } from "./kontekst-ai.mjs";
import { ocenScenariusz, podpisScenariusza, wynikRecenzji, wynikLaczny, KRYTERIA_HOOKA, KRYTERIA_DYNAMIKI, ocenaDynamiki, slowa, WIEDZA_INSTAGRAMA } from "./ocena-scenariusza.mjs";
const OS = new Proxy({}, { get: (_, k) => osobaZConfigu()[k] });
const czytaj = (p, d = "") => { try { return fs.readFileSync(p, "utf8"); } catch { return d; } };
const kotwiceZ = (plik) => JSON.parse(czytaj(path.join(ROOT, "03_BIBLIOTEKA", "research", plik), '{"kotwice":[]}')).kotwice || [];

const KRYT_OPIS = () => ({
  zatrzymanie: "3 = statyczny kadr, powitanie albo logo; 6 = ciekawy temat, ale znany szablon; 9 = obraz i zdanie, które w 1 s łamią rytm przewijania",
  ciekawosc: "3 = z hooka wiadomo już wszystko; 6 = jest pytanie, ale odpowiedź przewidywalna; 9 = konkretna luka, którą widz chce zamknąć",
  konkret: "3 = ogólniki (skóra, piękno, pielęgnacja); 6 = nazwany zabieg albo problem; 9 = liczba, przedmiot, konkretna sytuacja",
  to_o_mnie: "3 = o gabinecie; 6 = o problemie ogólnie; 9 = widz rozpoznaje siebie albo znajomą",
  spojnosc: "3 = obraz nie pasuje do słów; 6 = pasuje, ale tekst powtarza mowę; 9 = obraz, tekst i głos wzmacniają jedną myśl bez dublowania",
  autentycznosc: "3 = ulotka albo tekst jak z AI; 6 = poprawnie, ale bezosobowo; 9 = brzmi jak " + OS.mian + " mówiąca do koleżanki",
});
const DYN_OPIS = {
  nowa_informacja: "3 = zapowiedzi, ogólniki i powtórki; 6 = większość fragmentów coś dodaje, ale są puste sekundy; 9 = każdy fragment odpowiada na jedno pytanie i otwiera następne",
  dowod: "3 = wszystko powiedziane do kamery; 6 = część pokazana, część na słowo; 9 = każde twierdzenie ma obraz, który je udowadnia (zbliżenie, przebitka, błąd odegrany)",
  narastanie: "3 = płasko albo najlepsze na początku; 6 = jest zwrot, ale stawka nie rośnie; 9 = w połowie zwrot podnosi stawkę, najważniejsze zostaje na koniec",
  nagroda: "3 = końcówka nie odpowiada na hook; 6 = jest efekt, ale nie zamyka pytania z hooka; 9 = końcówka wprost zamyka pętlę z hooka i daje jedno pasujące wezwanie",
};

/** Prompt recenzentki dla dokumentu P (pomysl.json / scenariusz.json). plik = ścieżka dokumentu (kontekst gabinetu). */
export function promptRecenzji(P, { plik } = {}) {
  const twarda = ocenScenariusz(P);
  const kotwice = kotwiceZ("kotwice-hookow.json"), kotwiceD = kotwiceZ("kotwice-dynamiki.json");
  const wnioski = czytaj(path.join(ARCHIWUM, "wnioski.md")).slice(0, 4000);
  const research = bankDoPromptu(5, (P.profil || {}).kategoria);
  const pr = P.profil || {};
  const sc = (P.scenariusz || []).slice().sort((a, b) => Number(a.od) - Number(b.od));
  const tabela = sc.map((w) => {
    const d = Number(w.do) - Number(w.od), n = slowa(w.mowisz).length;
    return `- ${w.od}-${w.do} s${w.rola ? ` [${w.rola}]` : ""}: OBRAZ: ${w.co_widac || "?"}${w.mowisz ? ` | MOWA (${n} słów, ${d > 0 ? (n / d).toFixed(1) : "?"} słowa/s): „${w.mowisz}”` : ""}${w.na_ekranie ? ` | NA EKRANIE: ${w.na_ekranie}` : ""}${w.bodziec ? ` | BODZIEC: ${w.bodziec}` : ""}`;
  }).join("\n");
  const KO = KRYT_OPIS();
  const katalog = plik ? path.dirname(plik) : undefined;
  const projekt = plik && !plik.endsWith("pomysl.json") ? katalog : undefined;
  return `Jesteś surową recenzentką rolek Instagram/TikTok (beauty: kosmetologia i podologia, gabinet ${OS.dop}). NIE jesteś autorką tego scenariusza i nie masz jej bronić. Twoje zadanie: przewidzieć, czy ta rolka zatrzyma kciuk i utrzyma widza, i wskazać najważniejsze poprawki. Liczy się hook (pierwsze 1-2 s) i dynamika.
${promptKontekstuAI(kontekstAI({ katalog, projekt, dokument: P }))}

PROFIL ROLKI
- pomysł: ${pr.pomysl || "?"}
- zabieg: ${pr.zabieg || "?"} · kategoria: ${pr.kategoria || "?"} · cel: ${pr.cel || "?"} · format: ${pr.format || "?"}
- odbiorca: ${pr.odbiorca || "?"} · emocja: ${pr.emocja || "?"} · kto mówi: ${pr.kto_mowi || "?"}

HOOKI (wybrany oznaczony ★)
${(P.hooki || []).map((h, i) => `${i}. ${h.wybrany ? "★ " : ""}[${h.typ || "?"}] NA EKRANIE: „${h.tekst}” | MÓWI: „${h.mowisz || ""}” | OBRAZ: ${h.wizual || "?"}${h.dzwiek ? ` | DŹWIĘK: ${h.dzwiek}` : ""}`).join("\n")}

SCENARIUSZ${sc.length ? ` (${Math.max(...sc.map((w) => Number(w.do) || 0))} s)` : ""}
${tabela || "(jeszcze nie ma, oceń tylko hooki, a dynamikę daj null)"}

PLAN UTRZYMANIA UWAGI: ${(P.utrzymanie || []).join(" / ") || "brak"}

TWARDA OCENA (liczona automatycznie, nie powtarzaj tych uwag, skup się na tym, czego nie da się policzyć): ${twarda.wynik}/100. Niezaliczone: ${twarda.testy.filter((t) => !t.ok && !t.pominiety).map((t) => t.tekst).join("; ") || "nic"}.

SKALA HOOKA (trzymaj się jej, nie bądź pobłażliwa: 7 to już dobry hook, 9-10 to wyjątkowy):
${KRYTERIA_HOOKA.map(([k, n]) => `- ${k} (${n}): ${KO[k]}`).join("\n")}

KOTWICE HOOKA (ocenione przykłady):
${kotwice.map((k) => `- [${k.poziom}] „${k.tekst}” / „${k.mowisz}” / obraz: ${k.wizual} → ${Object.entries(k.oceny).map(([a, b]) => `${a} ${b}`).join(", ")}. ${k.dlaczego}`).join("\n")}

SKALA DYNAMIKI (cała rolka po hooku; te same zasady surowości, nie dawaj z rozpędu 6):
${KRYTERIA_DYNAMIKI.map(([k, n]) => `- ${k} (${n}): ${DYN_OPIS[k]}`).join("\n")}

KOTWICE DYNAMIKI (ocenione przebiegi):
${kotwiceD.map((k) => `- [${k.poziom}] ${k.przebieg} → ${Object.entries(k.oceny).map(([a, b]) => `${a} ${b}`).join(", ")}. ${k.dlaczego}`).join("\n")}
SKALA ZAPISU (czy widz zapisze rolkę, żeby do niej wrócić; zapisy to drugi po wysłaniach sygnał „ta treść ma wartość”): 3 = nic do zapamiętania; 6 = jedna ogólna rada; 9 = konkret, do którego się wraca (lista kroków, „co zabrać na wizytę”, pielęgnacja dzień po dniu, liczby), a rolka mówi albo pokazuje, po co ją zapisać.
SKALA WYSYŁKI (czy widz wyśle tę rolkę jednej konkretnej osobie; Instagram wskazuje wysłania jako najważniejszy sygnał zasięgu poza obserwującymi): 3 = nie ma powodu, żeby komuś wysłać; 6 = przydatne ogólnie, ale nikt konkretny nie przychodzi do głowy; 9 = w trakcie oglądania widz myśli o konkretnej osobie (koleżanka, która boi się zabiegu; siostra, która robi ten błąd) i rolka daje jej wartość, ulgę albo śmiech.

${WIEDZA_INSTAGRAMA}
${wnioski ? `\nWNIOSKI Z WYNIKÓW ${OS.dop.toUpperCase()} (ważniejsze niż ogólne zasady):\n${wnioski}\n` : ""}${research ? `\nCO DZIAŁAŁO W CUDZYCH ROLKACH (research ${OS.dop}, mechanizmy; porównaj, czy ten hook ma podobną siłę):\n${research}\n` : ""}
JAK OCENIASZ
1. Najpierw "zarzuty": 3 najmocniejsze zarzuty do rolki, od najważniejszego (konkretnie, z sekundą albo cytatem).
2. "hook": oceny 1-10 wybranego hooka (★) w 6 kryteriach, każde z jednym zdaniem "dlaczego".
3. "hooki_ranking": wszystkie hooki (po indeksie) z oceną 1-10 i jednym zdaniem.
4. "widzki": trzy osoby oglądają rolkę po kolei:
   - Ola, 24 lata: zna trendy, przewija bardzo szybko, nie znosi nudy i „reklam”,
   - Bożena, 46 lat: konkretna, chce wiedzieć „ile to trwa, czy boli, czy dla mnie”,
   - Kasia, 33 lata: sceptyczna wobec zabiegów, boi się efektu sztuczności i naciągania${pr.odbiorca ? ` (dopasuj ją do odbiorcy z profilu: ${pr.odbiorca})` : ""}.
   Dla każdej: w której sekundzie przewija (liczba) albo null, jeśli ogląda do końca, i dlaczego (jedno zdanie, w jej głowie).
5. "przewidywanie": % widzów zostających po 3 s i % oglądających do końca (realistycznie dla małego konta beauty: zwykle 30-60% po 3 s i 10-35% do końca).
6. "dynamika": oceny 1-10 w 4 kryteriach dynamiki, każde z jednym zdaniem "dlaczego" (bez scenariusza: kryteria null), i najsłabszy moment (od, do, dlaczego).
7. "wysylka": ocena 1-10 według skali wysyłki, "komu" (do kogo widz wyśle, jedną frazą) i "dlaczego" (jedno zdanie). Bez scenariusza ocena null.
8. "zapis": ocena 1-10 według skali zapisu i "dlaczego" (jedno zdanie). Bez scenariusza ocena null.
9. "petla": czy koniec rolki naturalnie wraca do początku albo zachęca do obejrzenia jeszcze raz (true/false) i "jak" (jedno zdanie: jak to zrobić albo jak już jest zrobione).
10. "poprawki": maks. 3, najpierw hook, potem dynamika, wysyłka albo zapis (co da widzowi powód do wysłania lub zapisania). Każda: co zmienić, dlaczego i gotowy przykład tekstu albo obrazu. Jeśli poprawkę da się zrobić funkcją montażu panelu (lista niżej), nazwij ją w "co" i w "przyklad" napisz, co dokładnie nagrać (kadr, ruch, zapas sekund); to najtańsza droga do lepszego hooka i dynamiki.

FUNKCJE MONTAŻU PANELU (NAGRAJ = co trzeba mieć w nagraniu):
${katalogDoPromptu({ uzycia: uzyciaSzablonow({ bez: projekt ? path.basename(projekt) : null }) })}

ZASADY PROPOZYCJI: ${ZASADY_TRESCI}`;
}

const kryt = (lista, nullable = false) => Object.fromEntries(lista.map(([k]) => [k, { type: "object", properties: { ocena: { type: nullable ? ["integer", "null"] : "integer", minimum: 1, maximum: 10 }, dlaczego: { type: "string" } }, required: ["ocena", "dlaczego"] }]));
export const SCHEMAT_RECENZJI = {
  type: "object",
  properties: {
    zarzuty: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 3 },
    hook: { type: "object", properties: { kryteria: { type: "object", properties: kryt(KRYTERIA_HOOKA), required: KRYTERIA_HOOKA.map(([k]) => k) } }, required: ["kryteria"] },
    hooki_ranking: { type: "array", items: { type: "object", properties: { indeks: { type: "integer" }, ocena: { type: "integer", minimum: 1, maximum: 10 }, zdanie: { type: "string" } }, required: ["indeks", "ocena", "zdanie"] } },
    widzki: { type: "array", minItems: 3, maxItems: 3, items: { type: "object", properties: { kto: { type: "string" }, przewija_w_sekundzie: { type: ["number", "null"] }, dlaczego: { type: "string" } }, required: ["kto", "przewija_w_sekundzie", "dlaczego"] } },
    przewidywanie: { type: "object", properties: { zostaje_po_3s: { type: "integer", minimum: 0, maximum: 100 }, do_konca: { type: "integer", minimum: 0, maximum: 100 } }, required: ["zostaje_po_3s", "do_konca"] },
    dynamika: { type: "object", properties: { kryteria: { type: "object", properties: kryt(KRYTERIA_DYNAMIKI, true), required: KRYTERIA_DYNAMIKI.map(([k]) => k) }, najslabszy: { type: ["object", "null"], properties: { od: { type: "number" }, do: { type: "number" }, dlaczego: { type: "string" } } } }, required: ["kryteria"] },
    wysylka: { type: "object", properties: { ocena: { type: ["integer", "null"], minimum: 1, maximum: 10 }, komu: { type: "string" }, dlaczego: { type: "string" } }, required: ["ocena", "komu", "dlaczego"] },
    zapis: { type: "object", properties: { ocena: { type: ["integer", "null"], minimum: 1, maximum: 10 }, dlaczego: { type: "string" } }, required: ["ocena", "dlaczego"] },
    petla: { type: "object", properties: { jest: { type: "boolean" }, jak: { type: "string" } }, required: ["jest", "jak"] },
    poprawki: { type: "array", maxItems: 3, items: { type: "object", properties: { co: { type: "string" }, dlaczego: { type: "string" }, przyklad: { type: "string" } }, required: ["co", "dlaczego", "przyklad"] } },
  },
  required: ["zarzuty", "hook", "hooki_ranking", "widzki", "przewidywanie", "dynamika", "wysylka", "zapis", "petla", "poprawki"],
};

/** Recenzja dokumentu P. Zwraca obiekt do zapisu w recenzja.json (bez zapisu). Rzuca błąd, gdy Claude nie odpowie. */
export async function recenzuj(P, { plik, rodzaj = "recenzent" } = {}) {
  const t0 = Date.now();
  const twarda = ocenScenariusz(P);
  // model recenzentki zawsze z grupy „ocena” (także gdy woła ją turniej scenariuszy)
  const odp = await claudeJson(promptRecenzji(P, { plik }), SCHEMAT_RECENZJI, { rodzaj, model: modelClaude("recenzent") || undefined });
  const rec = odp.dane;
  // bez scenariusza kryteria dynamiki przychodzą jako null: wtedy cała dynamika null
  if (rec.dynamika) rec.dynamika.ocena = KRYTERIA_DYNAMIKI.some(([k]) => rec.dynamika.kryteria?.[k]?.ocena == null) ? null : ocenaDynamiki(rec.dynamika);
  // Filtr bezpieczeństwa: obietnice medyczne w propozycjach (recenzentka ma zakaz, ale sprawdzamy).
  for (const p of rec.poprawki || []) if (OBIETNICE.test(`${p.co} ${p.przyklad}`)) p.uwaga = "Propozycja zawiera obietnicę efektu: przeredaguj przed użyciem.";
  const wr = wynikRecenzji(rec);
  return {
    data: new Date().toISOString(),
    podpis: podpisScenariusza(P),
    twarda: twarda.wynik,
    recenzja: wr,
    laczna: wynikLaczny(twarda.wynik, wr?.wynik),
    koszt_usd: odp.koszt,
    czas_s: Math.round((Date.now() - t0) / 1000),
    ...rec,
  };
}
