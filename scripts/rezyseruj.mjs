import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { claudeJson, ZASADY_TRESCI } from "./claude-json.mjs";
import { zapiszJSONAtomowo } from "./lib.mjs";
import { kontekstAI, promptKontekstuAI } from "./kontekst-ai.mjs";
import { katalogDoPromptu } from "./katalog-funkcji.mjs";
import { uzyciaSzablonow } from "./uzycia-szablonow.mjs";
import { dopasujUjecia, miniaturyDlaRezyserii, zakonczMiniatury } from "./dopasuj-ujecia.mjs";
import {
  SCHEMAT_REZYSERII, WYTYCZNE_REZYSERII, brakSugestiiNagran, dlugoscSceny, normalizujRezyserie, polaczPropozycje, porzadkujRezyserie,
} from "./rezyseria-montazu.mjs";

export const zapiszDokumentRezyserii = zapiszJSONAtomowo;

const dokument = (plik) => JSON.parse(fs.readFileSync(plik, "utf8"));

export async function generujRezyserie(plik, wybor, generuj = claudeJson, { poprawka, podglad = false } = {}) {
  const P = dokument(plik);
  const katalog = path.dirname(plik), projekt = path.basename(plik) === "scenariusz.json" ? katalog : null;
  const sceny = P.scenariusz || [];
  const cele = sceny.map((scena, indeks) => ({ scena, indeks, wersja: porzadkujRezyserie([scena])[0] }))
    .filter(({ scena, indeks, wersja }) => dlugoscSceny(scena) > 0 && (
      wybor === "wszystko" || (wybor === "braki" && !scena.zablokowany && (!wersja.rezyseria?.zdarzenia.length || brakSugestiiNagran(wersja))) || wybor === indeks
    ));
  if (!cele.length) throw new Error(wybor === "braki" ? "Sceny mają już plan montażu." : "Brak sceny z prawidłowym czasem.");
  if (poprawka && (cele.length !== 1 || cele[0].scena.zablokowany)) throw new Error("Wybierz jedną odblokowaną scenę.");
  const kontekst = sceny.flatMap((scena, indeks) => scena ? [{ indeks, mowisz: scena.mowisz, co_widac: scena.co_widac, rola: scena.rola }] : []);
  const zadanie = cele.map(({ scena, indeks, wersja }) => {
    const { rezyseria, ...tresc } = scena;
    const zachowane = rezyseria?.zdarzenia?.filter((z) => z.stan === "zatwierdzony") || [];
    const tylkoSugestie = wybor === "braki" && !!wersja.rezyseria?.zdarzenia.length;
    const decyzje_nagraniowe = wersja.rezyseria?.zdarzenia.flatMap((z) => z.sugestia_nagrania?.stan && z.sugestia_nagrania.stan !== "propozycja" ? [z.sugestia_nagrania] : []);
    return { indeks, dlugosc: dlugoscSceny(scena), ...tresc, zachowane, decyzje_nagraniowe, tylko_sugestie_nagran: tylkoSugestie, poprzednie_propozycje: poprawka || tylkoSugestie ? rezyseria : undefined };
  });
  const schemat = {
    type: "object", additionalProperties: false, required: ["sceny"],
    properties: {
      sceny: {
        type: "array", minItems: cele.length, maxItems: cele.length,
        items: {
          type: "object", additionalProperties: false, required: ["indeks", "rezyseria"],
          properties: { indeks: { type: "integer", enum: cele.map((c) => c.indeks) }, rezyseria: SCHEMAT_REZYSERII },
        },
      },
    },
  };
  let dopasowanie, rolka, miniatury;
  if (projekt) {
    try { dopasowanie = dopasujUjecia(projekt, P); } catch {}
    try { rolka = dokument(path.join(projekt, "kompozycja", "rolka.json")); } catch {}
    if (dopasowanie?.sceny.some((s) => s.ujecia.length)) {
      try { miniatury = miniaturyDlaRezyserii(projekt, dopasowanie, cele.map((c) => c.indeks)); } catch {}
    }
  }
  const brief = kontekstAI({ projekt, katalog, dokument: P, rolka, dopasowanie, uwagi: poprawka ? [poprawka] : [] });
  const prompt = `Jesteś reżyserką i montażystką krótkiego wideo. Rozpisz wyłącznie plan montażu wybranych scen. Tekst mówiony, kolejność i długość scen są przyjęte jako wejście. Zachowanych zdarzeń nie powtarzaj w nowych propozycjach.
${WYTYCZNE_REZYSERII}
FUNKCJE MONTAŻU PANELU (z NAGRAJ = co trzeba nagrać, żeby funkcja zadziałała). Proponując zdarzenia i sugestie nagrań, korzystaj przede wszystkim z nich, bo panel zrobi je automatycznie; w sugestii_nagrania wpisz technikę o tym samym id, w "jak" przepisz wskazówkę NAGRAJ dopasowaną do sceny, a w "cel" napisz, co podniesie (hook, dynamika, nagroda, czytelność, jakość):
${katalogDoPromptu({ uzycia: uzyciaSzablonow({ bez: projekt ? path.basename(projekt) : null }) })}
${ZASADY_TRESCI}
Jeśli scena ma "tylko_sugestie_nagran", zaproponuj tylko potrzebne wskazówki do istniejących zdarzeń albo nowe zdarzenia, które faktycznie wymagają konkretnego nagrania. Gdy nic nie wnosi wartości, zwróć istniejące zdarzenie z null w polu sugestii. Uwzględnij już przyjęte i pominięte decyzje.
${promptKontekstuAI(brief)}
${poprawka ? `Przygotuj zmianę wyłącznie dla wskazanej uwagi. Zachowaj sens pozostałych propozycji z tej sceny i cały zaakceptowany montaż. Uwaga pochodzi z recenzji wyrenderowanej osi czasu, użytkownik wybrał odpowiadającą scenę. Oto treść uwagi: ${JSON.stringify(poprawka)}.` : ""}
${miniatury?.pliki.length ? `Użyj Read dla podanych miniatur. Przebitki proponuj w podanych zakresach, a jeśli widok nie pasuje, napisz co dograć. Powiązania: ${JSON.stringify(miniatury.pliki)}.` : ""}
Cały przebieg: ${JSON.stringify(kontekst)}.
Sceny do opracowania: ${JSON.stringify(zadanie)}.`;
  let dane;
  try {
    ({ dane } = await generuj(prompt, schemat, { timeout: 6 * 60 * 1000, obrazy: miniatury?.pliki.length ? miniatury.katalog : undefined }));
  } finally { if (miniatury) zakonczMiniatury(miniatury.katalog); }
  const odpowiedzi = dane?.sceny;
  if (!Array.isArray(odpowiedzi) || odpowiedzi.length !== cele.length) throw new Error("AI nie zwróciło planu wszystkich wybranych scen.");
  const plany = new Map(odpowiedzi.map((z) => [z.indeks, z.rezyseria]));
  const aktualny = dokument(plik);
  for (const { indeks, scena, wersja } of cele) {
    if (JSON.stringify(aktualny.scenariusz?.[indeks]) !== JSON.stringify(scena)) {
      throw new Error("Scena zmieniła się podczas generowania. Uruchom generowanie ponownie, aby zachować aktualne poprawki.");
    }
    const nowy = normalizujRezyserie(plany.get(indeks), scena, { ai: true, odzysk: true });
    if (!nowy.zdarzenia.length) throw new Error(`AI nie podało poprawnych zdarzeń dla sceny ${indeks + 1}. Spróbuj ponownie.`);
    const rezyseria = polaczPropozycje(wersja.rezyseria, nowy, scena, { tylkoSugestie: wybor === "braki" && !!wersja.rezyseria?.zdarzenia.length });
    if (podglad) return { indeks, wersja: JSON.stringify(wersja), przed: wersja.rezyseria, rezyseria };
    aktualny.scenariusz[indeks].rezyseria = rezyseria;
  }
  zapiszDokumentRezyserii(plik, aktualny);
  return cele.length;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const { wymagajLicencji } = await import("./licencja.mjs");
  wymagajLicencji();
  const [, , plik, zakres, tryb] = process.argv;
  try {
    if (!plik || !/^(braki|wszystko|\d+)$/.test(zakres || "") || !/^(pomysl|scenariusz)\.json$/.test(path.basename(plik))) {
      throw new Error("Podaj plik scenariusza i numer sceny albo zakres braki/wszystko.");
    }
    console.log("AI rozpisuje reżyserię wybranych scen…");
    const opcje = tryb === "--podglad-poprawki" ? { podglad: true, poprawka: JSON.parse(fs.readFileSync(0, "utf8")) } : {};
    const wynik = await generujRezyserie(plik, /^\d+$/.test(zakres) ? Number(zakres) : zakres, undefined, opcje);
    if (opcje.podglad) console.log("POPRAWKA " + JSON.stringify(wynik));
    else console.log(`Zapisano reżyserię dla ${wynik} scen.`);
  } catch (e) {
    console.error(`✗ BŁĄD: ${e.message}`);
    process.exitCode = 1;
  }
}
