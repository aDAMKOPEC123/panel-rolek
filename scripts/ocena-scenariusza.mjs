// Twarda ocena scenariusza rolki (bez AI), plan: docs/PLAN_scenariusz_hook.md, etap 1.
// Czysty moduł bez importów Node: używa go serwer panelu, przeglądarka (/lib/ocena-scenariusza.mjs) i CLI:
//   npm run ocen-scenariusz -- <id pomysłu | projekt>
// Wejście: pomysl.json / scenariusz.json ({ profil, hooki, utrzymanie, scenariusz }).
// Wynik 0-100 w grupach: hook 45, dynamika 35, czytelność 10, struktura 10. Test bez danych jest pomijany,
// a wynik przeliczany na dostępne punkty (pole "czesciowa").

export const PROGI = {
  hookSlowaEkran: [3, 7], hookSlowaMowa: 10, hookCiecie: 2, tempoMowy: [2.3, 3.2], tempoMiekko: [1.8, 3.6],
  zmianaObrazu: 2.5, rownoTempo: 0.7, czytanieStart: 0.6, czytanieSlowo: 0.3, tekstPrzyMowie: 4,
};
const DLUGOSC = { zasieg: [12, 25], edukacja: [20, 40], sprzedaz: [15, 30] };

const OTWARCIA = ["cześć", "hej", "siema", "dzień dobry", "dzisiaj", "dziś", "w tym filmiku", "w tym filmie", "w dzisiejszym", "pokażę ci", "pokażę wam", "zapraszam", "chciałam", "chciałabym", "chcę wam", "chcę ci", "witajcie", "witam", "kochani", "dziewczyny,"];
const REKLAMA = ["oferujemy", "zapraszamy", "profesjonaln", "kompleksow", "najlepsz", "innowacyjn", "gwarancj", "gwarantuj", "nowoczesn", "wyjątkow", "luksusow", "renomowan", "skorzystaj z oferty", "w atrakcyjnej cenie"];
const KLISZE = ["nie uwierzysz", "sekret, którego", "sekret którego", "to zmieni wszystko", "zmieni twoje życie", "game changer", "game-changer", "hack", "musisz to zobaczyć", "nikt ci nie powie", "nikt o tym nie mówi", "czekaj do końca", "obejrzyj do końca"];
// słowa w opisie obrazu, które znaczą ruch / efekt / detal w pierwszej sekundzie
const WIZUAL_MOCNY = /zbliżen|makro|ruch|efekt|zajawk|wjeżdża|wjeżdżaj|unosi|odsłan|speed|zwolnien|slow|gest|odwraca|kontrast|reakcj|lustr|błysk|zapala|świeci|dotyka|nakłada|sunie|jedzie|przesuwa|rozjeżdża|przed i po|przed\/po|szarpn|rzuca|wyciąga|spada|pryska|para|dym|kropl/i;
const CIECIE = /cięcie|potem|następnie|→|->|przeskok|zmiana kadru|nowe ujęcie|zbliżenie na|przebitk|\d+[,.]\d+ s\b/i;
const REHOOK = /zwrot|\bale\b|uwaga|najważniejsz|a teraz|i tu|czekaj|nie koniec|najlepsze|druga rzecz|trzecia|\d\s*\/\s*\d|niespodzian|tego nie|zaskocz/i;
const NAGRODA = /efekt|\bpo\b|wynik|odpowied|reakcj|przed i po|przed\/po|finał|gotowe|końcowy|rezultat|zobacz/i;
const CTA = /zapisz|obserwuj|link w bio|umów|booksy|wyślij|napisz|skomentuj|zostaw|zadzwoń|rezerw|zapisy/i;
// ---------- treść (grupa „tresc”): najczęstsze zarzuty recenzentki AI zamienione na testy bez AI ----------
// placeholder zostawiony przez scenarzystkę: [wpisz czas], XX zł, ???, TODO
const PLACEHOLDER = /\[[^\]]{2,}\]|\bwpisz\b|\bX{2,}\b|\?\?\?|\bTODO\b|\.\.\. ?zł|\bilość\?/i;
// zapowiedź albo ogólnik zamiast treści zaraz po hooku (sekundy 2-4,5 decydują, czy widz zostaje)
const ZAPOWIEDZ = /^(a\s+)?(słyszę to|często słyszę|ciągle słyszę|wiele z was|dużo z was|dostaję|pytacie|pytałyście|dzisiaj|dziś|w tym (filmiku|odcinku|filmie)|zaraz (ci |wam )?(pokażę|powiem|zobaczysz)|pokażę (ci|wam)|opowiem|mam dla (was|ciebie)|zobaczcie|posłuchaj|słuchajcie|chcę (ci|wam)|zanim zaczniemy|najpierw powiem)|stopy mają ciężko|skóra ma ciężko|każda z nas|wszystkie to znamy|to temat, który/i;
// mowa o gabinecie zamiast o widzu (ulotka)
const ULOTKA = /(^|[\s„"(])u nas\b|\bw naszym\b|\bnasz(ym|a|e)? gabinet|\boferujemy\b|\bwykonujemy\b|\bdorabiamy\b|\bproponujemy\b|\bnasz(ych|ym|e)? (klientek|klientki|zabieg)/i;
const ULOTKA_NAZWA = /w gabinecie [A-ZŁŚŻŹ]/; // „w gabinecie Wiktorii”: wielkość liter ma znaczenie
// obraz, który tylko „mówi” (osoba do kamery, gest) i obraz-dowód (pokazuje to, o czym mowa)
const TYLKO_MOWI = /do kamery|mówi do|gada|gestykul|pokazuje palcami|na palcach|liczy na palcach|gest(em)?\b|siedzi|stoi przy|na tle|kiwa|uśmiecha się do kamery|talking/i;
const DOWOD = /zbliżen|makro|detal|przebitk|pokazuje na|pokazuje (efekt|produkt|narzędzie|stop|brw|rzęs|skór|paznok)|przed i po|przed\/po|efekt|nakłada|demonstr|w trakcie|zabieg|narzędzi|produkt|split|porówn|lupa|kadr na|ręce|dłoń z|aplikuj|szczotecz|pęset|frez|pilnik|wosk|pianka|wkładk|skan/i;
// święta, miesiące i dni piszemy wielką literą, ale to nie nazwy sprzętu
const SWIETA = /^(Mikołaj|Święt|Boż|Wigil|Sylwest|Walentyn|Wielkan|Dzień|Dnia|Nowy|Now[ye]go|Styczn|Lut|Marc|Kwie|Maj|Czerw|Lip|Sierp|Wrze|Paździer|Listopad|Grud|Poniedział|Wtor|Środ|Czwart|Piąt|Sobot|Niedziel)/;
// ograne szablony hooka: działają tylko z zaskoczeniem w obrazie albo konkretną sytuacją
const OGRANY = /^(\d+|trzy|dwa|cztery|pięć)\s+([\p{L}]+\s+)?(błęd|rzecz|sposob|powod|mit)|mit czy fakt|mit vs|fakt czy mit|robisz (to|te|ten)\b|nie rób tego|stop[,!]|przestań|to musisz wiedzieć|musisz to wiedzieć|czy wiesz, że/iu;
const ZASKOCZENIE = /odwrotnie|zamiast|wbrew|nie (to|tak), co|a jednak|zaskocz|nieoczywist|kontrast|przekreśl|ups|wpadka|prawdziwa sytuacja|pov/i;
// pytania klientki przed zapisem: czy boli, ile trwa, dla kogo, jak wygląda po, ile kosztuje
const PYTANIA_KLIENTKI = [
  ["ból i komfort", /\bboli|\bból|bezbol|szczyp|piecze|komfort|przyjemn|relaks|czuć|czujesz|nieprzyjemn|delikatn/i],
  ["czas", /\d+\s*(min|minut|godz|h\b)|minut|godzin|trwa|tydzień|tygodni|miesiąc|ile to zajmuje|na ile/i],
  ["dla kogo", /dla (ciebie|kogo|osób|każdej|ciebie, jeśli)|jeśli masz|gdy masz|nadaje się|sprawdzi się|przy (cienkich|rzadkich|wrażliw|suchej|tłustej)|nie dla/i],
  ["jak wygląda po", /po zabiegu|zaraz po|następnego dnia|utrzymuje|wygląda po|efekt (od razu|naturalny)|bez (zaczerwien|opuchl)|wracasz/i],
  ["cena", /\d+\s*zł|złotych|cena|kosztuje|koszt\b|w cenie/i],
];
// Zasady treści do promptów scenarzystki i autorki poprawek (te same testy co niżej, jednym tekstem).
export const ZASADY_SCENARIUSZA = "TREŚĆ (twarde testy, recenzentka karze za to najczęściej): napis hooka NIE powtarza mowy (wspólny temat, inne słowa; obraz, tekst i głos mówią jedną myśl z trzech stron); zero placeholderów typu [wpisz czas] albo XX zł (bierz czasy i ceny z profilu gabinetu, a gdy ich nie ma, napisz zdanie bez liczby); zaraz po hooku (do 4,5 s) pierwsza konkretna wartość albo werdykt, nigdy zapowiedź czy ogólnik („słyszę to często”, „dzisiaj pokażę”); mów o widzu i jego sytuacji, nie o gabinecie (bez „u nas”, „oferujemy”, „dorabiamy”, bez nazw sprzętu, których klientka nie zna); każda wartość ma obraz-dowód (zbliżenie, przebitka, efekt, produkt w ręku), a nie samą osobę do kamery z gestem; żadne dwa fragmenty nie mają tego samego obrazu ani tego samego napisu; ograny szablon hooka („3 błędy”, „mit czy fakt”, „robisz to?”) tylko z zaskoczeniem w obrazie albo konkretną sytuacją widza; odpowiedz na co najmniej 2 pytania klientki (czy boli, ile trwa, dla kogo, jak wygląda po, ile kosztuje); jedno wezwanie na końcu, bez „lub” i „albo”.";
const rdzen = (s) => slowa(s).map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "")).filter((w) => w.length >= 4).map((w) => w.slice(0, 5));
// wszystkie napisy z dowolnej struktury (teleprompter bywa tekstem, listą albo listą obiektów)
const teksty = (x) => (typeof x === "string" ? [x] : Array.isArray(x) ? x.flatMap(teksty) : x && typeof x === "object" ? Object.values(x).flatMap(teksty) : []);
function nakladanie(a, b) {
  const A = new Set(rdzen(a)), B = new Set(rdzen(b));
  if (!A.size || !B.size) return 0;
  let wsp = 0; for (const x of A) if (B.has(x)) wsp++;
  return wsp / Math.min(A.size, B.size);
}

const bezAkcentow = (s) => String(s || "").replace(/\*/g, "");
export const slowa = (s) => bezAkcentow(s).replace(/[„”"«»()\[\]]/g, " ").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
const r1 = (x) => Math.round(x * 10) / 10;
const pl = (x) => String(r1(x)).replace(".", ","); // liczba do tekstu po polsku
const zawiera = (tekst, lista) => { const t = String(tekst || "").toLowerCase(); return lista.filter((w) => t.includes(w)); };
const poczatek = (tekst, lista) => { const t = bezAkcentow(tekst).toLowerCase().trim().replace(/^[„"]+/, ""); return lista.find((w) => t.startsWith(w)); };
const celRolki = (c) => (/sprzed/i.test(c || "") ? "sprzedaz" : /eduk/i.test(c || "") ? "edukacja" : /zasi/i.test(c || "") ? "zasieg" : null);

export function ocenScenariusz(P) {
  P = P || {};
  const hooki = Array.isArray(P.hooki) ? P.hooki : [];
  const hook = hooki.find((h) => h.wybrany) || hooki[0] || null;
  const sc = (Array.isArray(P.scenariusz) ? P.scenariusz : []).map((w, i) => ({ ...w, i, od: Number(w.od) || 0, do: Number(w.do) || 0 }))
    .filter((w) => w.do > w.od).sort((a, b) => a.od - b.od);
  const D = sc.length ? Math.max(...sc.map((w) => w.do)) : 0;
  const testy = [];
  const dodaj = (t) => testy.push({ pkt: Math.round(t.waga * Math.max(0, Math.min(1, t.wynik)) * 10) / 10, ok: t.wynik >= 0.999, ...t });
  const brak = (grupa, id, waga, tekst, powod) => testy.push({ grupa, id, waga, tekst, pominiety: true, zle: powod, pkt: 0, ok: false });
  const nazwaW = (w) => `${pl(w.od)}-${pl(w.do)} s`;

  // ---------- HOOK (45) ----------
  if (!hook) {
    for (const [id, w, t] of [["hook_tekst", 8, "Tekst hooka 3-7 słów"], ["hook_mowa", 8, "Zdanie mówione do 10 słów"], ["hook_otwarcie", 7, "Pierwsze słowo niesie treść"], ["hook_obraz", 7, "Mocny obraz w 1. sekundzie"], ["hook_ciecie", 6, "Pierwsze cięcie do 2 s"], ["hook_reklama", 5, "Hook nie brzmi jak reklama"], ["hook_klisze", 4, "Bez klisz AI"]]) brak("hook", id, w, t, "Brak hooka w scenariuszu.");
  } else {
    const n = slowa(hook.tekst).length, akc = (String(hook.tekst || "").match(/\*[^*]+\*/g) || []).length;
    const [a, b] = PROGI.hookSlowaEkran;
    dodaj({ grupa: "hook", id: "hook_tekst", waga: 8, tekst: "Tekst hooka 3-7 słów, jeden akcent",
      wynik: n >= a && n <= b ? (akc <= 1 ? 1 : 0.7) : n > b ? Math.max(0, 1 - (n - b) * 0.25) : 0.5,
      zle: n > b ? `Tekst hooka ma ${n} słów (maks. ${b}): nikt tego nie przeczyta w 1,5 s` : n < a ? `Tekst hooka ma tylko ${n} ${n === 1 ? "słowo" : "słowa"}` : `${akc} akcenty w hooku: wyróżnij jedno słowo`,
      naprawa: `Skróć tekst hooka na ekranie do ${a}-${b} słów z jednym słowem w *gwiazdkach*. Zachowaj typ hooka i sens.` });
    const m = slowa(hook.mowisz).length, segH = sc[0];
    const czasH = segH ? segH.do - segH.od : null;
    dodaj({ grupa: "hook", id: "hook_mowa", waga: 8, tekst: "Zdanie mówione w hooku do 10 słów",
      // kara za liczbę słów i za tempo, którego nie da się naturalnie wypowiedzieć (powyżej 3,2 słowa/s)
      wynik: !m ? 1 : Math.min(m <= PROGI.hookSlowaMowa ? 1 : Math.max(0, 1 - (m - PROGI.hookSlowaMowa) * 0.15), czasH ? Math.max(0, 1 - Math.max(0, m / czasH - PROGI.tempoMowy[1]) * 0.6) : 1),
      zle: `Pierwsze zdanie ma ${m} słów${czasH ? ` w ${pl(czasH)} s (${pl(m / czasH)} słowa/s, naturalnie 2,5-3)` : ""}: za długo na hook`,
      naprawa: `Skróć pierwsze zdanie mówione (hook) do maks. ${PROGI.hookSlowaMowa} słów: jedna myśl, najmocniejsze słowo na początku. Popraw też teleprompter materiału z hookiem.` });
    const otw = poczatek(hook.mowisz, OTWARCIA) || poczatek(hook.tekst, OTWARCIA);
    dodaj({ grupa: "hook", id: "hook_otwarcie", waga: 7, tekst: "Pierwsze słowo niesie treść (bez „cześć”, „dzisiaj”, „pokażę ci”)",
      wynik: otw ? 0 : 1, zle: `Hook zaczyna się od „${otw}”: to sygnał do przewinięcia`,
      naprawa: `Hook zaczyna się od „${otw}”. Zacznij od treści: problemu, liczby, zaskoczenia albo obrazu. Bez powitań i zapowiedzi.` });
    const wiz = String(hook.wizual || "") + " " + String(segH?.co_widac || "");
    dodaj({ grupa: "hook", id: "hook_obraz", waga: 7, tekst: "Mocny obraz w 1. sekundzie (ruch, efekt, zbliżenie)",
      wynik: !hook.wizual && !segH ? 0.5 : WIZUAL_MOCNY.test(wiz) ? 1 : 0.2,
      zle: hook.wizual ? `Obraz hooka („${String(hook.wizual).slice(0, 60)}…”) nie ma ruchu, efektu ani zbliżenia` : "Hook nie ma opisanego obrazu",
      naprawa: "Daj w 1. sekundzie hooka mocny obraz: ruch, efekt po, makro detalu albo zajawkę efektu. Opisz go w polu wizual." });
    if (segH) {
      const ciecieWSrodku = CIECIE.test(String(segH.co_widac || "") + " " + String(segH.bodziec || ""));
      dodaj({ grupa: "hook", id: "hook_ciecie", waga: 6, tekst: `Pierwsze cięcie najpóźniej w ${PROGI.hookCiecie} s`,
        wynik: segH.do <= PROGI.hookCiecie ? 1 : ciecieWSrodku && segH.do <= 3.5 ? 0.6 : Math.max(0, 1 - (segH.do - PROGI.hookCiecie) * 0.4),
        zle: `Pierwszy fragment trwa ${pl(segH.do - segH.od)} s${ciecieWSrodku ? " (cięcie jest tylko w opisie)" : ""}: hook ma się skończyć cięciem do ${PROGI.hookCiecie} s`, gdzie: [segH.i],
        naprawa: `Podziel pierwszy fragment scenariusza tak, żeby hook kończył się cięciem najpóźniej w ${PROGI.hookCiecie} s (osobny wiersz od 0 do maks. ${PROGI.hookCiecie} s).` });
    } else brak("hook", "hook_ciecie", 6, `Pierwsze cięcie do ${PROGI.hookCiecie} s`, "Brak scenariusza.");
    const rek = zawiera(`${hook.tekst} ${hook.mowisz}`, REKLAMA);
    dodaj({ grupa: "hook", id: "hook_reklama", waga: 5, tekst: "Hook nie brzmi jak reklama", wynik: rek.length ? 0 : 1,
      zle: `Słowa reklamowe w hooku: ${rek.join(", ")}`, naprawa: `Usuń z hooka słowa reklamowe (${rek.join(", ")}). Mów jak do koleżanki, nie jak ulotka.` });
    const kl = zawiera(`${hook.tekst} ${hook.mowisz}`, KLISZE);
    dodaj({ grupa: "hook", id: "hook_klisze", waga: 4, tekst: "Bez klisz („nie uwierzysz”, „sekret, którego…”)", wynik: kl.length ? 0 : 1,
      zle: `Klisza w hooku: ${kl.join(", ")}`, naprawa: `Zamień kliszę (${kl.join(", ")}) na konkret z tego zabiegu: liczbę, sytuację albo obraz.` });
  }

  // ---------- DYNAMIKA (35) ----------
  if (!sc.length) {
    for (const [id, w, t] of [["zmiana_obrazu", 10, "Zmiana obrazu co 2,5 s"], ["tempo_mowy", 8, "Tempo mowy 2,3-3,2 słowa/s"], ["rowne_tempo", 5, "Bez dołków energii"], ["rehook", 6, "Ponowny hook w połowie"], ["nagroda", 6, "Nagroda na końcu"]]) brak("dynamika", id, w, t, "Brak scenariusza.");
  } else {
    const dlugie = sc.filter((w) => w.do - w.od > PROGI.zmianaObrazu && !String(w.bodziec || "").trim() && !CIECIE.test(String(w.co_widac || "")));
    dodaj({ grupa: "dynamika", id: "zmiana_obrazu", waga: 10, tekst: `Zmiana obrazu co ${String(PROGI.zmianaObrazu).replace(".", ",")} s`,
      wynik: 1 - dlugie.length / sc.length, gdzie: dlugie.map((w) => w.i),
      zle: `Bez zmiany obrazu dłużej niż ${String(PROGI.zmianaObrazu).replace(".", ",")} s: ${dlugie.map(nazwaW).join(", ")}`,
      naprawa: `We fragmentach ${dlugie.map(nazwaW).join(", ")} dodaj zmianę obrazu (zbliżenie, przebitka, inny kadr) i wpisz ją w pole "bodziec".` });
    const zMowa = sc.filter((w) => slowa(w.mowisz).length).map((w) => ({ w, t: slowa(w.mowisz).length / (w.do - w.od) }));
    if (zMowa.length) {
      const [lo, hi] = PROGI.tempoMowy, [mlo, mhi] = PROGI.tempoMiekko;
      const oc = zMowa.map(({ t }) => (t >= lo && t <= hi ? 1 : t >= mlo && t <= mhi ? 0.5 : 0));
      const zle = zMowa.filter((_, k) => oc[k] < 1);
      dodaj({ grupa: "dynamika", id: "tempo_mowy", waga: 8, tekst: "Tempo mowy 2,3-3,2 słowa/s", wynik: oc.reduce((s, x) => s + x, 0) / oc.length, gdzie: zle.map(({ w }) => w.i),
        zle: `Tempo poza 2,3-3,2 słowa/s: ${zle.map(({ w, t }) => `${nazwaW(w)}: ${pl(t)}`).join(", ")}`,
        naprawa: `Dopasuj długość zdań do czasu fragmentów (2,3-3,2 słowa/s): ${zle.map(({ w, t }) => `${nazwaW(w)} ma ${pl(t)} słowa/s, ${t > hi ? "skróć tekst albo wydłuż fragment" : "dopisz konkret albo skróć fragment"}`).join("; ")}.` });
      const srednie = zMowa.reduce((s, x) => s + slowa(x.w.mowisz).length, 0) / zMowa.reduce((s, x) => s + (x.w.do - x.w.od), 0);
      const dolki = zMowa.filter(({ t }) => t < PROGI.rownoTempo * srednie);
      dodaj({ grupa: "dynamika", id: "rowne_tempo", waga: 5, tekst: "Bez dołków energii (żaden fragment poniżej 70% średniego tempa)", wynik: dolki.length ? Math.max(0, 1 - dolki.length * 0.35) : 1, gdzie: dolki.map(({ w }) => w.i),
        zle: `Dołek energii: ${dolki.map(({ w, t }) => `${nazwaW(w)} (${pl(t)} przy średniej ${pl(srednie)})`).join(", ")}`,
        naprawa: `Fragmenty ${dolki.map(({ w }) => nazwaW(w)).join(", ")} są wyraźnie wolniejsze niż reszta. Skróć je albo dodaj w nich konkret i zmianę obrazu, żeby energia nie siadała.` });
    } else {
      brak("dynamika", "tempo_mowy", 8, "Tempo mowy 2,3-3,2 słowa/s", "Rolka bez mowy.");
      brak("dynamika", "rowne_tempo", 5, "Bez dołków energii", "Rolka bez mowy.");
    }
    const okno = sc.filter((w) => w.od < D * 0.65 && w.do > D * 0.35);
    const rh = okno.find((w) => w.rola === "rehook") || okno.find((w) => REHOOK.test(`${w.mowisz || ""} ${w.na_ekranie || ""} ${w.bodziec || ""}`));
    dodaj({ grupa: "dynamika", id: "rehook", waga: 6, tekst: "Ponowny hook w połowie (35-65% rolki)", wynik: rh ? 1 : 0,
      zle: `Między ${pl(D * 0.35)} a ${pl(D * 0.65)} s nic nie podbija ciekawości: tu odpada najwięcej osób`,
      naprawa: `Dodaj ponowny hook między ${pl(D * 0.35)} a ${pl(D * 0.65)} s: zwrot, „ale najważniejsze…”, licznik 2/3 albo nową obietnicę. Oznacz ten fragment "rola": "rehook".` });
    const koniec = sc.filter((w) => w.do > D * 0.7);
    const ng = koniec.find((w) => w.rola === "nagroda") || koniec.find((w) => NAGRODA.test(`${w.co_widac || ""} ${w.mowisz || ""} ${w.na_ekranie || ""}`));
    dodaj({ grupa: "dynamika", id: "nagroda", waga: 6, tekst: "Nagroda (efekt, odpowiedź) w ostatnich 30%", wynik: ng ? 1 : 0,
      zle: "W końcówce nie ma nagrody: widz nie dostaje tego, co obiecał hook",
      naprawa: `Zamknij pętlę z hooka w ostatnich 30% rolki (po ${pl(D * 0.7)} s): pokaż efekt albo daj odpowiedź. Oznacz fragment "rola": "nagroda".` });
  }

  // ---------- CZYTELNOŚĆ (10) ----------
  const zTekstem = sc.filter((w) => slowa(w.na_ekranie).length);
  if (zTekstem.length) {
    const zaKrotko = zTekstem.filter((w) => PROGI.czytanieStart + PROGI.czytanieSlowo * slowa(w.na_ekranie).length > w.do - w.od + 0.05);
    dodaj({ grupa: "czytelnosc", id: "czas_czytania", waga: 6, tekst: "Tekst na ekranie da się przeczytać w czasie fragmentu", wynik: 1 - zaKrotko.length / zTekstem.length, gdzie: zaKrotko.map((w) => w.i),
      zle: `Za mało czasu na przeczytanie: ${zaKrotko.map((w) => `${nazwaW(w)} (${slowa(w.na_ekranie).length} słów, trzeba ${pl(PROGI.czytanieStart + PROGI.czytanieSlowo * slowa(w.na_ekranie).length)} s)`).join(", ")}`,
      naprawa: `Skróć tekst na ekranie we fragmentach ${zaKrotko.map(nazwaW).join(", ")}: maks. ${Math.floor((2.5 - PROGI.czytanieStart) / PROGI.czytanieSlowo)} słów na 2,5 s. Resztę niech powie głos.` });
    const dwa = zTekstem.filter((w) => slowa(w.mowisz).length && slowa(w.na_ekranie).length > PROGI.tekstPrzyMowie);
    dodaj({ grupa: "czytelnosc", id: "jeden_tekst", waga: 4, tekst: "Jeden tekst naraz (przy mowie maks. 4 słowa na ekranie)", wynik: 1 - dwa.length / zTekstem.length, gdzie: dwa.map((w) => w.i),
      zle: `Napisy z mową i długi tekst naraz: ${dwa.map(nazwaW).join(", ")}`,
      naprawa: `We fragmentach z mową (${dwa.map(nazwaW).join(", ")}) skróć tekst na ekranie do maks. ${PROGI.tekstPrzyMowie} słów (hasło), bo pod spodem lecą napisy.` });
  } else if (sc.length) {
    brak("czytelnosc", "czas_czytania", 6, "Tekst da się przeczytać", "Brak tekstów na ekranie.");
    brak("czytelnosc", "jeden_tekst", 4, "Jeden tekst naraz", "Brak tekstów na ekranie.");
  } else {
    brak("czytelnosc", "czas_czytania", 6, "Tekst da się przeczytać", "Brak scenariusza.");
    brak("czytelnosc", "jeden_tekst", 4, "Jeden tekst naraz", "Brak scenariusza.");
  }

  // ---------- STRUKTURA (10) ----------
  const cel = celRolki(P.profil?.cel);
  if (sc.length && cel) {
    const [a, b] = DLUGOSC[cel];
    dodaj({ grupa: "struktura", id: "dlugosc", waga: 4, tekst: `Długość pasuje do celu (${a}-${b} s)`, wynik: D >= a && D <= b ? 1 : Math.max(0, 1 - Math.min(Math.abs(D - a), Math.abs(D - b)) / 8),
      zle: `Rolka ma ${pl(D)} s, a przy celu „${P.profil.cel}” najlepiej ${a}-${b} s`, naprawa: `Dopasuj długość scenariusza do ${a}-${b} s (cel: ${P.profil.cel}). Tnij najpierw kontekst, nigdy hook i nagrodę.` });
  } else brak("struktura", "dlugosc", 4, "Długość pasuje do celu", sc.length ? "Profil nie ma celu." : "Brak scenariusza.");
  if (sc.length) {
    const wczesne = sc.filter((w) => w.do <= D * 0.8 && CTA.test(`${w.mowisz || ""} ${w.na_ekranie || ""}`));
    const naKoncu = sc.filter((w) => w.do > D * 0.8 && CTA.test(`${w.mowisz || ""} ${w.na_ekranie || ""}`));
    // „wyślij komuś… lub zadzwoń”: dwa różne wezwania w jednym zdaniu = żadne nie wybrzmiewa
    const tekstCta = naKoncu.map((w) => `${w.mowisz || ""} ${w.na_ekranie || ""}`).join(" ");
    const czasownikiCta = new Set((tekstCta.toLowerCase().match(/zapisz|obserwuj|umów|wyślij|napisz|skomentuj|zostaw|zadzwoń|rezerw/g) || []));
    const dwaCta = naKoncu.length && (czasownikiCta.size >= 2 && /\s(lub|albo)\s/i.test(tekstCta) || czasownikiCta.size >= 3);
    dodaj({ grupa: "struktura", id: "jedno_cta", waga: 3, tekst: "Jedno wezwanie (CTA) w ostatnich 20%", wynik: naKoncu.length && !wczesne.length && !dwaCta ? 1 : naKoncu.length ? 0.5 : 0, gdzie: [...wczesne, ...(dwaCta ? naKoncu : [])].map((w) => w.i),
      zle: !naKoncu.length ? "Brak wezwania na końcu" : dwaCta ? `Wezwanie ciągnie w ${czasownikiCta.size} strony naraz (${[...czasownikiCta].join(", ")}): żadne nie wybrzmiewa` : `Wezwanie też wcześniej: ${wczesne.map(nazwaW).join(", ")}`,
      naprawa: !naKoncu.length ? "Dodaj na końcu jedno krótkie wezwanie (zapisz, wyślij, umów się)." : dwaCta ? `Zostaw jedno wezwanie na końcu (najlepiej to, które pasuje do celu rolki) i usuń pozostałe (${[...czasownikiCta].join(", ")}), bez „lub” i „albo”.` : `Usuń wezwania z fragmentów ${wczesne.map(nazwaW).join(", ")}: jedno CTA, dopiero na końcu.` });
    const wys = /wysła|wyślij|udostępn|oznacz/i.test(`${(P.utrzymanie || []).join(" ")} ${sc.map((w) => `${w.mowisz || ""} ${w.na_ekranie || ""}`).join(" ")}`);
    dodaj({ grupa: "struktura", id: "moment_wyslania", waga: 3, tekst: "Moment do wysłania znajomej", wynik: wys ? 1 : 0,
      zle: "Nie ma momentu, przy którym widz pomyśli „muszę to wysłać X”",
      naprawa: "Dodaj jeden moment do wysłania (rozpoznawalny błąd, sytuacja „to Ty”) i wpisz go do planu utrzymania." });
  } else {
    brak("struktura", "jedno_cta", 3, "Jedno CTA na końcu", "Brak scenariusza.");
    brak("struktura", "moment_wyslania", 3, "Moment do wysłania", "Brak scenariusza.");
  }

  // ---------- TREŚĆ (25): najczęstsze zarzuty recenzentki AI, sprawdzane bez AI ----------
  const tekstW = (w) => `${w.mowisz || ""} ${w.na_ekranie || ""}`;
  if (hook) {
    const nakl = nakladanie(hook.tekst, hook.mowisz);
    const zle = hook.tekst && hook.mowisz && nakl > 0.6;
    dodaj({ grupa: "tresc", id: "hook_dubel", waga: 3, tekst: "Napis hooka nie powtarza mowy", wynik: zle ? Math.max(0, 1 - (nakl - 0.6) * 2.5) : 1, gdzie: sc[0] ? [sc[0].i] : [],
      zle: `Napis „${bezAkcentow(hook.tekst)}” powtarza zdanie „${hook.mowisz}” (${Math.round(nakl * 100)}% tych samych słów): widz dostaje jedną informację zamiast dwóch`,
      naprawa: "Napis hooka ma mówić o tym samym temacie innymi słowami niż mowa: np. mowa zadaje pytanie, a napis daje liczbę, przedmiot albo stawkę. Obraz, tekst i głos to jedna myśl z trzech stron." });
    const ogr = OGRANY.test(bezAkcentow(hook.tekst).trim()) || OGRANY.test(String(hook.mowisz || "").trim());
    const zask = ZASKOCZENIE.test(`${hook.wizual || ""} ${hook.tekst || ""} ${hook.mowisz || ""} ${hook.typ || ""}`);
    dodaj({ grupa: "tresc", id: "hook_ograny", waga: 2, tekst: "Hook nie jest samym ogranym szablonem", wynik: ogr && !zask ? 0.3 : 1,
      zle: `„${bezAkcentow(hook.tekst)}” to szablon znany z setek rolek („3 błędy”, „mit czy fakt”, „robisz to?”) bez zaskoczenia`,
      naprawa: "Hook jest ogranym szablonem. Daj mu zaskoczenie: konkretną sytuację widza (przedmiot, miejsce, moment dnia), kontrast w obrazie albo odwrotną tezę. Zostaw liczbę tylko, gdy obraz od razu pokazuje pierwszy błąd." });
  } else {
    brak("tresc", "hook_dubel", 3, "Napis hooka nie powtarza mowy", "Brak hooka.");
    brak("tresc", "hook_ograny", 2, "Hook nie jest ogranym szablonem", "Brak hooka.");
  }
  const wszystkieTeksty = [...hooki.map((h) => ({ t: `${h.tekst || ""} ${h.mowisz || ""}`, i: null })), ...sc.map((w) => ({ t: `${tekstW(w)} ${w.co_widac || ""}`, i: w.i })), ...(Array.isArray(P.materialy) ? P.materialy : []).map((m) => ({ t: teksty(m.teleprompter).join(" "), i: null }))];
  if (hooki.length || sc.length) {
    const ph = wszystkieTeksty.filter((x) => PLACEHOLDER.test(x.t));
    const przyklad = ph.length ? (ph[0].t.match(PLACEHOLDER) || [""])[0] : "";
    dodaj({ grupa: "tresc", id: "placeholder", waga: 4, tekst: "Bez placeholderów ([wpisz…], XX zł)", wynik: ph.length ? 0 : 1, gdzie: ph.map((x) => x.i).filter((i) => i != null),
      zle: `W tekście został placeholder „${przyklad}”: dokładnie o to zapyta klientka`,
      naprawa: `Usuń placeholdery (np. „${przyklad}”). Wpisz prawdziwy czas albo cenę z profilu gabinetu (lista zabiegów), a gdy jej nie znasz, przeredaguj zdanie tak, żeby nie potrzebowało liczby. Popraw też teleprompter.` });
  } else brak("tresc", "placeholder", 4, "Bez placeholderów", "Brak scenariusza.");
  if (sc.length > 1) {
    const poHooku = sc.slice(1).filter((w) => w.od < 4.5);
    const pusty = poHooku.filter((w) => ZAPOWIEDZ.test(String(w.mowisz || "").trim().replace(/^[„"]+/, "")) || ZAPOWIEDZ.test(String(w.na_ekranie || "").trim()));
    dodaj({ grupa: "tresc", id: "szybka_wartosc", waga: 3, tekst: "Zaraz po hooku konkret, nie zapowiedź (do 4,5 s)", wynik: pusty.length ? 0 : 1, gdzie: pusty.map((w) => w.i),
      zle: `${pusty.map((w) => `${nazwaW(w)}: „${String(w.mowisz || w.na_ekranie).slice(0, 60)}”`).join("; ")}: zapowiedź albo ogólnik w momencie, gdy odpada najwięcej widzów`,
      naprawa: `Fragment ${pusty.map(nazwaW).join(", ")} zamień na pierwszą konkretną wartość albo werdykt (np. od razu „To mit, bo…”, pierwszy błąd z obrazem). Zapowiedzi i ogólniki wytnij.` });
    const ul = sc.filter((w) => ULOTKA.test(tekstW(w)) || ULOTKA_NAZWA.test(tekstW(w)));
    const firmy = sc.filter((w) => {
      // nazwy sprzętu i marek w mowie: ≥2 słowa z wielkiej litery w środku zdania (Mesopeel, Nanocrystal…)
      const s = slowa(w.mowisz); let n = 0;
      for (let k = 1; k < s.length; k++) { const w = s[k].replace(/[^\p{L}]/gu, ""); if (/^[A-ZŁŚŻŹĆŃÓ][a-ząćęłńóśźż]{3,}[A-Z]?/.test(w) && !/[.!?:]$/.test(s[k - 1]) && !SWIETA.test(w)) n++; }
      return n >= 2;
    });
    const zleU = [...new Set([...ul, ...firmy])];
    dodaj({ grupa: "tresc", id: "ulotka", waga: 3, tekst: "Mowa o widzu, nie o gabinecie (bez „u nas”, nazw sprzętu)", wynik: zleU.length ? Math.max(0, 1 - zleU.length * 0.5) : 1, gdzie: zleU.map((w) => w.i),
      zle: `Brzmi jak ulotka: ${zleU.map((w) => `${nazwaW(w)} „${String(w.mowisz || w.na_ekranie).slice(0, 50)}”`).join("; ")}`,
      naprawa: `We fragmentach ${zleU.map(nazwaW).join(", ")} mów o widzu i jego sytuacji („masz…”, „jeśli…”), nie o gabinecie („u nas”, „oferujemy”, „dorabiamy”). Nazwy sprzętu zamień na to, co klientka poczuje albo zobaczy.` });
    const wartosci = sc.slice(1).filter((w) => w.rola === "wartosc" || (!w.rola && slowa(w.mowisz).length && w.do <= D * 0.8));
    const tylkoMowi = wartosci.filter((w) => TYLKO_MOWI.test(String(w.co_widac || "")) && !DOWOD.test(`${w.co_widac || ""} ${w.bodziec || ""}`));
    if (wartosci.length) dodaj({ grupa: "tresc", id: "pokaz", waga: 4, tekst: "Pokaż, nie mów (wartość ma obraz-dowód)", wynik: 1 - tylkoMowi.length / wartosci.length, gdzie: tylkoMowi.map((w) => w.i),
      zle: `Widz musi uwierzyć na słowo: ${tylkoMowi.map((w) => `${nazwaW(w)} (${String(w.co_widac).slice(0, 45)})`).join("; ")}`,
      naprawa: `We fragmentach ${tylkoMowi.map(nazwaW).join(", ")} zamiast samej osoby do kamery daj obraz, który udowadnia to, co pada w mowie: zbliżenie, przebitkę na zabieg, produkt w ręku, błąd odegrany w kadrze. Wpisz go w "co_widac" i dopisz materiał, jeśli trzeba go nagrać.` });
    else brak("tresc", "pokaz", 4, "Pokaż, nie mów", "Brak fragmentów z wartością.");
    const powt = [];
    for (let a = 0; a < sc.length; a++) for (let b = a + 1; b < sc.length; b++) {
      const ta = bezAkcentow(sc[a].na_ekranie).toLowerCase().trim(), tb = bezAkcentow(sc[b].na_ekranie).toLowerCase().trim();
      const ekran = ta && ta === tb && !/efekt indywidualny/.test(ta);
      const obraz = nakladanie(sc[a].co_widac, sc[b].co_widac) >= 0.8 && rdzen(sc[a].co_widac).length >= 3;
      if (ekran || obraz) powt.push([sc[a], sc[b], ekran ? "ten sam napis" : "prawie ten sam obraz"]);
    }
    dodaj({ grupa: "tresc", id: "powtorki", waga: 2, tekst: "Bez powtórzeń obrazu i napisu", wynik: powt.length ? Math.max(0, 1 - powt.length * 0.4) : 1, gdzie: [...new Set(powt.flatMap(([a, b]) => [a.i, b.i]))],
      zle: `Powtórka: ${powt.slice(0, 3).map(([a, b, co]) => `${nazwaW(a)} i ${nazwaW(b)} (${co})`).join("; ")}: kilka sekund bez nowej informacji`,
      naprawa: `Fragmenty ${powt.slice(0, 3).map(([a, b]) => `${nazwaW(a)} / ${nazwaW(b)}`).join(", ")} pokazują to samo. Drugi z pary zamień na nowy kadr i nową informację albo wytnij i skróć rolkę.` });
    const caloscTekst = [...sc.map(tekstW), ...(P.utrzymanie || [])].join(" ");
    const odp = PYTANIA_KLIENTKI.filter(([, re]) => re.test(caloscTekst)).map(([n]) => n);
    const brakuje = PYTANIA_KLIENTKI.map(([n]) => n).filter((n) => !odp.includes(n));
    dodaj({ grupa: "tresc", id: "pytania_klientki", waga: 4, tekst: "Odpowiedź na min. 2 pytania klientki (ból, czas, dla kogo, po, cena)", wynik: odp.length >= 2 ? 1 : odp.length * 0.4,
      zle: odp.length ? `Rolka odpowiada tylko na: ${odp.join(", ")}. Klientka dalej nie wie: ${brakuje.slice(0, 3).join(", ")}` : `Rolka nie odpowiada na żadne pytanie, które decyduje o zapisie (${brakuje.slice(0, 3).join(", ")})`,
      naprawa: `Wpleć w scenariusz odpowiedź na ${odp.length ? "jeszcze jedno" : "dwa"} z pytań klientki: ${brakuje.slice(0, 3).join(", ")}. Krótko, mówione, z prawdziwą liczbą z profilu gabinetu (czas, cena) albo odczuciem („czujesz tylko ciepło”). Bez obietnic efektu.` });
  } else for (const [id, w, t] of [["szybka_wartosc", 3, "Konkret zaraz po hooku"], ["ulotka", 3, "Mowa o widzu, nie o gabinecie"], ["pokaz", 4, "Pokaż, nie mów"], ["powtorki", 2, "Bez powtórzeń"], ["pytania_klientki", 4, "Pytania klientki"]]) brak("tresc", id, w, t, "Brak scenariusza.");

  // ---------- reklama i klisze w całym tekście (bez punktów, tylko uwaga) ----------
  const caly = sc.map((w) => `${w.mowisz || ""} ${w.na_ekranie || ""}`).join(" ");
  const uwagi = [];
  const rekC = zawiera(caly, REKLAMA), klC = zawiera(caly, KLISZE);
  if (rekC.length) uwagi.push(`Słowa reklamowe w scenariuszu: ${rekC.join(", ")}`);
  if (klC.length) uwagi.push(`Klisze w scenariuszu: ${klC.join(", ")}`);

  const GRUPY = { hook: ["Hook", 45], tresc: ["Treść", 25], dynamika: ["Dynamika", 35], czytelnosc: ["Czytelność", 10], struktura: ["Struktura", 10] };
  const MAKS = Object.values(GRUPY).reduce((s, [, m]) => s + m, 0);
  const grupy = Object.fromEntries(Object.entries(GRUPY).map(([k, [nazwa, max]]) => {
    const t = testy.filter((x) => x.grupa === k && !x.pominiety);
    const mozliwe = t.reduce((s, x) => s + x.waga, 0);
    return [k, { nazwa, max, pkt: r1(t.reduce((s, x) => s + x.pkt, 0)), mozliwe }];
  }));
  const mozliwe = Object.values(grupy).reduce((s, g) => s + g.mozliwe, 0);
  const zdobyte = Object.values(grupy).reduce((s, g) => s + g.pkt, 0);
  return {
    wynik: mozliwe ? Math.round((zdobyte / mozliwe) * 100) : 0,
    czesciowa: mozliwe < MAKS,
    sprawdzone: mozliwe,
    maks: MAKS,
    grupy,
    testy,
    uwagi,
    dlugosc: r1(D),
  };
}

// Jedno polecenie dla Claude z wszystkimi poprawkami (najpierw hook, potem dynamika), dla przycisku „Napraw wszystko”.
export function poleceniePoprawek(ocena) {
  const kol = ["hook", "tresc", "dynamika", "czytelnosc", "struktura"];
  const zle = ocena.testy.filter((t) => !t.ok && !t.pominiety && t.naprawa).sort((a, b) => kol.indexOf(a.grupa) - kol.indexOf(b.grupa) || b.waga - b.pkt - (a.waga - a.pkt));
  if (!zle.length) return "";
  return `Panel ocenił scenariusz na ${ocena.wynik}/100. Popraw w tej kolejności (zmieniaj tylko to, nie ruszaj fragmentów z "zablokowany": true):\n${zle.map((t, k) => `${k + 1}. ${t.naprawa}`).join("\n")}\nPo poprawkach scenariusz ma spełniać progi oceny. Popraw też teleprompter w materiałach, jeśli zmienia się to, co osoba mówi w nagraniu.`;
}

// Podpis treści scenariusza (hooki, scenariusz, cel): recenzja AI z innym podpisem jest nieaktualna.
export function podpisScenariusza(P) {
  const s = JSON.stringify({ h: (P?.hooki || []).map((h) => [h.tekst, h.mowisz, h.wizual, !!h.wybrany]), s: (P?.scenariusz || []).map((w) => [w.od, w.do, w.co_widac, w.mowisz, w.na_ekranie, w.bodziec]), c: P?.profil?.cel || "" });
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// Kryteria recenzentki AI i ich wagi w ocenie hooka (etap 2 planu).
export const KRYTERIA_HOOKA = [
  ["zatrzymanie", "Zatrzymanie kciuka", 25], ["ciekawosc", "Luka ciekawości", 20], ["konkret", "Konkret", 15],
  ["to_o_mnie", "„To o mnie”", 15], ["spojnosc", "Obraz + tekst + głos", 10], ["autentycznosc", "Autentyczność", 15],
];
// Kryteria dynamiki (cała rolka po hooku). Zamiast jednej liczby, która zawsze wychodziła 6/10, cztery oceny z kotwicami.
export const KRYTERIA_DYNAMIKI = [
  ["nowa_informacja", "Nowa informacja co fragment", 30], ["dowod", "Dowód obrazem", 30],
  ["narastanie", "Narastanie napięcia", 20], ["nagroda", "Nagroda na końcu", 20],
];
// Ocena dynamiki 1-10: średnia ważona kryteriów, a dla starych recenzji (bez kryteriów) pole "ocena".
export function ocenaDynamiki(d) {
  if (!d) return null;
  if (d.kryteria && KRYTERIA_DYNAMIKI.every(([k]) => d.kryteria[k]?.ocena != null))
    return Math.round((KRYTERIA_DYNAMIKI.reduce((s, [k, , w]) => s + w * Number(d.kryteria[k].ocena), 0) / KRYTERIA_DYNAMIKI.reduce((s, [, , w]) => s + w, 0)) * 10) / 10;
  return d.ocena != null ? Number(d.ocena) : null;
}
// Wiedza z Instagrama (źródła: 03_BIBLIOTEKA/research/zasady-instagrama.md) do promptów scenarzystki, autorki i recenzentki.
export const WIEDZA_INSTAGRAMA = "CO MÓWI INSTAGRAM (Mosseri i oficjalny przewodnik Reels 2026): ranking opiera się na czasie oglądania, polubieniach na zasięg i WYSŁANIACH na zasięg, a wysłania najmocniej decydują o pokazaniu rolki osobom, które nie obserwują; liczy się odsetek, nie liczba. Dlatego każda rolka ma jeden konkretny powód, żeby wysłać ją jednej osobie (koleżanka, która boi się zabiegu; siostra, która robi ten błąd; mama z tym problemem) i zdanie albo obraz, przy którym ta osoba przychodzi widzowi do głowy. Pierwsze sekundy decydują (Instagram: odważne zdanie, zaskakujący obraz albo pytanie; wytnij wolny start), mierzone współczynnikiem pominięć. Dużo zapisów przy małej liczbie wysłań = treść „nie do wysłania”. Oryginalność od pierwszej sekundy: własne nagrania z gabinetu, nie przeróbki. Długość: 15-60 s na porady i kulisy, 3-15 s na szybkie przejścia. Tekst na ekranie podkreśla kluczowe momenty, napisy pokazują całą mowę (wiele osób ogląda bez dźwięku). W beauty najlepiej niosą proces i odsłona efektu: hook w 2 s nazywa zabieg i obawę albo efekt, efekt na końcu.";
// Wysyłka (sends per reach): osobna ocena recenzentki 1-10, bo to sygnał, który Instagram wskazuje dla zasięgu poza obserwującymi.
export const WAGI_RECENZJI = { hook: 0.6, dynamika: 0.25, wysylka: 0.15 };
// Wynik recenzentki 0-100: z wysyłką 60% hook + 25% dynamika + 15% wysyłka; starsze recenzje (bez wysyłki)
// 70% hook + 30% dynamika. Łączny: 60% twarda ocena + 40% recenzentka.
export function wynikRecenzji(r) {
  if (!r?.hook?.kryteria) return null;
  const suma = KRYTERIA_HOOKA.reduce((s, [k, , w]) => s + w * (Number(r.hook.kryteria[k]?.ocena) || 0), 0) / KRYTERIA_HOOKA.reduce((s, [, , w]) => s + w, 0);
  const hook = Math.round(suma * 10);
  const od = ocenaDynamiki(r.dynamika);
  const dyn = od != null ? Math.round(od * 10) : null;
  const wys = Number(r.wysylka?.ocena) > 0 ? Math.round(Number(r.wysylka.ocena) * 10) : null;
  if (dyn == null) return { hook, dynamika: null, wysylka: wys, wynik: hook };
  if (wys == null) return { hook, dynamika: dyn, wynik: Math.round(0.7 * hook + 0.3 * dyn) };
  const W = WAGI_RECENZJI;
  return { hook, dynamika: dyn, wysylka: wys, wynik: Math.round(W.hook * hook + W.dynamika * dyn + W.wysylka * wys) };
}
export const wynikLaczny = (twarda, recenzja) => (recenzja == null ? twarda : Math.round(0.6 * twarda + 0.4 * recenzja));

// Krzywa napięcia (etap 5): dane do wykresu sekunda po sekundzie dla każdego fragmentu scenariusza.
// Energia z pola "energia" (1-5), a bez niego szacowana: 3 bazowo, +1 rola hook/rehook/nagroda, +1 bodziec albo
// cięcie w opisie, -1 dołek tempa (poniżej 70% średniego). Uwagi = niezaliczone testy, które wskazują ten fragment.
export const ROLE = ["hook", "kontekst", "wartosc", "rehook", "nagroda", "cta"];
export function krzywaNapiecia(P, ocena = ocenScenariusz(P)) {
  const sc = (Array.isArray(P?.scenariusz) ? P.scenariusz : []).map((w, i) => ({ w, i, od: Number(w.od) || 0, do: Number(w.do) || 0 })).filter((x) => x.do > x.od).sort((a, b) => a.od - b.od);
  if (!sc.length) return null;
  const D = Math.max(...sc.map((x) => x.do));
  const tempa = sc.map((x) => (slowa(x.w.mowisz).length ? slowa(x.w.mowisz).length / (x.do - x.od) : null));
  const zMowa = sc.filter((_, k) => tempa[k] != null);
  const sr = zMowa.length ? zMowa.reduce((s, x) => s + slowa(x.w.mowisz).length, 0) / zMowa.reduce((s, x) => s + (x.do - x.od), 0) : null;
  const pierwszaNagroda = sc.find((x) => x.w.rola === "nagroda" && x.od >= D * 0.7) || sc.find((x) => x.od >= D * 0.7 && NAGRODA.test(`${x.w.co_widac || ""} ${x.w.mowisz || ""} ${x.w.na_ekranie || ""}`));
  const fragmenty = sc.map((x, k) => {
    const rola = ROLE.includes(x.w.rola) ? x.w.rola : k === 0 ? "hook" : x.do > D * 0.8 && CTA.test(`${x.w.mowisz || ""} ${x.w.na_ekranie || ""}`) ? "cta" : x === pierwszaNagroda ? "nagroda" : null;
    const bodziec = !!String(x.w.bodziec || "").trim() || CIECIE.test(String(x.w.co_widac || ""));
    const dolek = tempa[k] != null && sr != null && tempa[k] < PROGI.rownoTempo * sr;
    const podana = Number(x.w.energia);
    const energia = podana >= 1 && podana <= 5 ? podana : Math.max(1, Math.min(5, 3 + (["hook", "rehook", "nagroda"].includes(rola) ? 1 : 0) + (bodziec ? 1 : 0) - (dolek ? 1 : 0)));
    return {
      i: x.i, od: x.od, do: x.do, rola, rolaPodana: !!x.w.rola, energia, energiaSzacowana: !(podana >= 1 && podana <= 5),
      tempo: tempa[k] == null ? null : r1(tempa[k]), bodziec, dolek, pytanie: x.w.pytanie_widza || "",
      uwagi: ocena.testy.filter((t) => !t.ok && !t.pominiety && (t.gdzie || []).includes(x.i)).map((t) => t.tekst),
      opis: x.w.mowisz || x.w.co_widac || "",
    };
  });
  const petla = pierwszaNagroda ? { od: fragmenty[0].od, do: pierwszaNagroda.od } : null;
  return { D, srednieTempo: sr == null ? null : r1(sr), fragmenty, petla, tempoCel: PROGI.tempoMowy };
}
