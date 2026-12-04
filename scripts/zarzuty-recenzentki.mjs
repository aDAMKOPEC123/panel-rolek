// Najczęstsze zarzuty recenzentki AI zebrane ze wszystkich recenzja.json (pomysły, projekty, archiwum).
//   node scripts/zarzuty-recenzentki.mjs        (odświeża plik i wypisuje go; samo robi to recenzent.mjs po każdej recenzji)
// Zapis: 03_BIBLIOTEKA/research/zarzuty-recenzentki.md. Czyta go scenarzystka (promptPomyslu w panelu), a autorka
// poprawek (dopracuj.mjs) i turniej scenariuszy dostają skrót z zarzutyDoPromptu(). Kategorie to te same błędy, które
// sprawdza grupa „Treść” w ocena-scenariusza.mjs, plus to, czego nie da się policzyć (spójność, pętla, sezon).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, PROJEKTY, ARCHIWUM, RESEARCH, RESEARCH_WSPOLNY, naZmianeFirmy } from "./lib.mjs";
import { KRYTERIA_HOOKA, KRYTERIA_DYNAMIKI } from "./ocena-scenariusza.mjs";

export let PLIK_ZARZUTOW;
naZmianeFirmy(() => { PLIK_ZARZUTOW = path.join(RESEARCH, "zarzuty-recenzentki.md"); });
export const KATEGORIE = [
  ["dubel", "Napis powtarza mowę", /powtarza (mow|zdani|tekst|to samo)|napis powtarza|słowo w słowo|prawie słowo|dubl/i, "Napis hooka mówi o tym samym innymi słowami: mowa pyta, napis daje liczbę, przedmiot albo stawkę."],
  ["niespojnosc", "Obraz, tekst i głos ciągną w różne strony", /trzy różne|w różne strony|nie pasuje do|niespójn|gag bez znaczenia|nie jest związany|niezwiązan|przeładowan/i, "W 1. sekundzie jedna myśl: obraz ją pokazuje, tekst nazywa, głos zadaje pytanie. Jeden gag, który coś znaczy."],
  ["zapowiedz", "Zapowiedź albo wypełniacz zaraz po hooku", /zapowied|wypełniacz|ozdobnik|martw[eya]|pust[eya] sekund|ogólnik|tempo spada|zamiast od razu/i, "Do 4,5 s pierwsza konkretna wartość albo werdykt. Zero „słyszę to często”, „dzisiaj pokażę”."],
  ["na_slowo", "Mówi zamiast pokazywać", /na słowo|palcami|prawie nie widać|nie widać|nie ma obrazu|gadające ujęcie|tylko pokazuje|sama Wiktoria|do kamery z/i, "Każde twierdzenie ma obraz-dowód: zbliżenie, przebitka, błąd odegrany w kadrze, produkt w ręku."],
  ["ulotka", "Brzmi jak ulotka gabinetu", /ulotk|o gabinecie|katalog|cennik|instrukcj[aę] obsługi|reklam[aęy] gabinetu|nic nie mówią|nazw[ay] sprzętu|mówienie o gabinecie/i, "Mów o widzu i jego sytuacji. Nazwy sprzętu zamień na to, co klientka poczuje albo zobaczy."],
  ["pytania", "Brak odpowiedzi na pytania klientki", /czy boli|ile (to )?trwa|czy to dla|dla mnie|nie odpowiada na pytani|nie dostaje odpowiedzi|decydują o (zakupie|zapisie)|o odczuciu|komfort/i, "Odpowiedz krótko na 2 pytania: czy boli, ile trwa, dla kogo, jak wygląda po, ile kosztuje (liczby z profilu gabinetu)."],
  ["placeholder", "Placeholder zamiast konkretu", /placeholder|\[wpisz|nie ma podanej wartości|\[kwota|\[cena/i, "Prawdziwy czas i cena z profilu gabinetu albo zdanie bez liczby. Nigdy [wpisz…]."],
  ["ograny", "Ograny szablon hooka", /ograny|znany szablon|szablon „|z setek rolek|dobrze znan|bardzo ograny|setki rolek/i, "„3 błędy” i „mit czy fakt” tylko z zaskoczeniem: konkretna sytuacja widza, kontrast w obrazie, odwrotna teza."],
  ["powtorki", "Powtórki bez nowej informacji", /powtórk|te same|takie same|powtarza hook|bez nowej informacji|nic, czego widz już nie|to samo co/i, "Każdy fragment dodaje nową informację i nowy kadr. Gdy nie ma czego dodać, skróć rolkę."],
  ["cta", "Wezwanie w dwie strony albo ogólne", /cta|wezwani|w dwie strony|żadne z tych działań/i, "Jedno wezwanie pasujące do treści (np. „wyślij tej, która…”), bez „lub” i „albo”."],
  ["petla", "Końcówka nie zamyka pętli z hooka", /nie zamyka|pętl|nie odpowiada na hook|bez nagrody|przepada|nie ciągnie widza do końca|nie wybrzmi/i, "Ostatnie 30% wprost odpowiada na pytanie z hooka (efekt, werdykt), zapowiedziane na początku."],
  ["to_o_mnie", "Widz nie rozpoznaje siebie", /nie widzi siebie|nie rozpoznaje|nikogo konkretnego|nie o widzu|jej sytuacji|swojego problemu|po co ktoś/i, "Pokaż konkretną sytuację widza (przedmiot, miejsce, moment dnia) i powód, dla którego to jej problem."],
  ["sezon", "Pominięty kontekst z profilu (sezon, okazja)", /kontekst przedświąteczny|kontekst z profilu|sezon|przed świętami|nie pojawia się ani razu/i, "Wpleć okazję z profilu (święta, sezon, promocja) w hook albo nagrodę, nie tylko w opis."],
  ["start", "Opóźniony start (intro, czołówka, za późny zwrot)", /intro|czołówk|opóźnia|za późno|dopiero w \d|pasy kinowe/i, "Treść od pierwszej klatki, zwrot (rehook) najpóźniej w połowie rolki."],
  ["obietnica", "Obietnica efektu", /(?<!bez |żadnych )obietnic/i, "Bez obietnic: opisuj odczucie i przebieg, przy efekcie „efekt indywidualny”."],
];

function znajdzRecenzje() {
  const out = [];
  const szukaj = (d, gl = 0) => {
    if (gl > 3 || !fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) { if (!/^(raw|proxy|wyciete|render|final|kompozycja|audio|node_modules)$/.test(e.name)) szukaj(path.join(d, e.name), gl + 1); }
      else if (e.name === "recenzja.json") out.push(path.join(d, e.name));
    }
  };
  szukaj(PROJEKTY); szukaj(ARCHIWUM);
  return out;
}

/** Zbiera statystyki: kategorie z liczbą recenzji i przykładem, średnie kryteriów hooka i dynamiki. */
export function zbierzZarzuty() {
  const recenzje = [];
  for (const p of znajdzRecenzje()) { try { const r = JSON.parse(fs.readFileSync(p, "utf8")); if (r?.zarzuty) recenzje.push(r); } catch {} }
  recenzje.sort((a, b) => String(b.data).localeCompare(String(a.data)));
  const kat = KATEGORIE.map(([id, nazwa, re, rada]) => {
    const traf = recenzje.map((r) => (r.zarzuty || []).find((z) => re.test(z))).filter(Boolean);
    const zdanie = traf[0] ? (traf[0].split(/(?<=[.!?])\s+/).find((s) => re.test(s)) || traf[0]).slice(0, 220) : "";
    return { id, nazwa, rada, ile: traf.length, przyklad: zdanie };
  }).filter((k) => k.ile).sort((a, b) => b.ile - a.ile);
  const srednia = (lista, pole) => lista.map(([k, n]) => {
    const v = recenzje.map((r) => Number(pole(r)?.[k]?.ocena)).filter((x) => x > 0);
    return { k, n, sr: v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null, ile: v.length };
  }).filter((x) => x.sr != null).sort((a, b) => a.sr - b.sr);
  return {
    recenzji: recenzje.length,
    kategorie: kat,
    hook: srednia(KRYTERIA_HOOKA, (r) => r.hook?.kryteria),
    dynamika: srednia(KRYTERIA_DYNAMIKI, (r) => r.dynamika?.kryteria),
    laczna: recenzje.length ? Math.round(recenzje.reduce((s, r) => s + (Number(r.laczna) || 0), 0) / recenzje.length) : null,
  };
}

/** Krótki tekst do promptu (scenarzystka, autorka poprawek, turniej scenariuszy). maks = liczba kategorii. */
export function zarzutyDoPromptu(maks = 8, z = zbierzZarzuty()) {
  if (!z.recenzji) return "";
  return `NAJCZĘSTSZE ZARZUTY RECENZENTKI (z ${z.recenzji} recenzji, średnio łącznie ${z.laczna}/100; nie powtarzaj tych błędów):
${z.kategorie.slice(0, maks).map((k, i) => `${i + 1}. ${k.nazwa} (${k.ile}×): ${k.rada}${k.przyklad ? ` Np. zarzut: „${k.przyklad}”` : ""}`).join("\n")}
${z.hook.length ? `Najsłabsze kryteria hooka: ${z.hook.slice(0, 3).map((x) => `${x.n} ${String(x.sr).replace(".", ",")}/10`).join(", ")}.` : ""}${z.dynamika.length ? ` Najsłabsze w dynamice: ${z.dynamika.slice(0, 2).map((x) => `${x.n} ${String(x.sr).replace(".", ",")}/10`).join(", ")}.` : ""}`;
}

/** Zapisuje 03_BIBLIOTEKA/research/zarzuty-recenzentki.md (z kotwicami „mocny” jako wzorem). */
export function zapiszZarzuty() {
  const z = zbierzZarzuty();
  const kotw = (plik) => { try { return JSON.parse(fs.readFileSync(path.join(RESEARCH_WSPOLNY, plik), "utf8")).kotwice || []; } catch { return []; } };
  const mocneH = kotw("kotwice-hookow.json").filter((k) => /mocn|dobr/i.test(k.poziom)).slice(0, 3);
  const mocneD = kotw("kotwice-dynamiki.json").filter((k) => /mocn/i.test(k.poziom)).slice(0, 1);
  const md = `# Zarzuty recenzentki AI
Plik generowany automatycznie (scripts/zarzuty-recenzentki.mjs, po każdej recenzji). Nie edytuj ręcznie.
Czyta go scenarzystka przed pisaniem scenariusza.

${zarzutyDoPromptu(20, z) || "Brak recenzji."}

## Wzór: tak oceniła mocne hooki
${mocneH.map((k) => `- „${k.tekst}” / „${k.mowisz}” / obraz: ${k.wizual}. ${k.dlaczego}`).join("\n") || "- (brak kotwic)"}

## Wzór: mocny przebieg rolki (dynamika 8-9/10)
${mocneD.map((k) => `- ${k.przebieg}\n  ${k.dlaczego}`).join("\n") || "- (brak kotwic)"}
`;
  fs.mkdirSync(path.dirname(PLIK_ZARZUTOW), { recursive: true });
  fs.writeFileSync(PLIK_ZARZUTOW, md);
  return { plik: PLIK_ZARZUTOW, ...z };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = zapiszZarzuty();
  console.log(fs.readFileSync(r.plik, "utf8"));
}
