// Katalog funkcji montażu: co panel umie zrobić z nagraniem, co trzeba NAGRAĆ, żeby z tego skorzystać,
// i którą część oceny rolki to podnosi. Jedno źródło dla scenarzystki (promptPomyslu), reżyserii scen (rezyseruj),
// autopilota, recenzentki i panelu (karta „🎬 Nagraj pod funkcje” przy materiałach, telefon).
// Czysty moduł bez importów Node: panel ładuje go z /lib/katalog-funkcji.mjs.
// Zmieniasz funkcję montażu albo dodajesz nową: dopisz ją tutaj, a wszyscy agenci zaczną ją proponować.

// poprawia: hook (pierwsze 2 s), dynamika (zmiana obrazu, tempo), nagroda (efekt, domknięcie), czytelnosc, jakosc (obraz/dźwięk)
export const FUNKCJE = [
  { id: "zajawka", ikona: "⚡", nazwa: "Zajawka efektu na start", poprawia: ["hook"], technika: "odsloniecie",
    daje: "0,8 s gotowego efektu w pierwszej sekundzie zatrzymuje kciuk, a widz czeka, jak do tego doszło",
    nagraj: "efekt końcowy osobno: 3-4 s nieruchomo, najlepsze światło, bez ręki w kadrze", pole: "efekty.zajawka / rolka.zajawka" },
  { id: "tekst_za_postacia", ikona: "🅰️", nazwa: "Tekst za postacią", poprawia: ["hook", "czytelnosc"], technika: "tekst_za_postacia",
    daje: "duży napis schowany za Tobą wygląda jak z kampanii i od razu mówi, o czym jest rolka",
    nagraj: "stań ok. 1 m przed spokojnym, jasnym tłem, zostaw wolne miejsce nad głową, statyw, bez ruchu kamery 3 s", pole: "scena tekst-za-postacia (npm run wytnij-tlo)" },
  { id: "kontakt_wzrokowy", ikona: "👁", nazwa: "Mówienie prosto w obiektyw", poprawia: ["hook", "jakosc"],
    daje: "patrzenie w kamerę buduje zaufanie; panel wybiera podejście, w którym patrzysz w obiektyw",
    nagraj: "teleprompter na telefonie w trybie „przy obiektywie”, 2-3 podejścia każdej kwestii", pole: "dopasuj-kwestie (wzrok)" },
  { id: "operator", ikona: "🎥", nazwa: "Wirtualny operator kamery", poprawia: ["dynamika"],
    daje: "kadr sam płynnie jedzie za twarzą i dobija na mocnych słowach, jakby nagrywał operator",
    nagraj: "telefon na statywie, twarz w górnej 1/3 kadru, zapas miejsca wokół (nie przybliżaj sama)", pole: "efekty.operator" },
  { id: "kamera_na_przedmiot", ikona: "🎯", nazwa: "Kamera na przedmiot (najazd, kadr, operator)", poprawia: ["czytelnosc", "dynamika"],
    daje: "kadr sam najeżdża na wkładkę, stopę czy krem albo prowadzi je przez całe ujęcie, więc widz patrzy tam, gdzie trzeba",
    nagraj: "szerzej niż zwykle, z zapasem wokół przedmiotu (system sam przybliży), przedmiot widoczny min. 2 s; w mowie nazwij go, wtedy operator sam go prowadzi",
    pole: "zoom_na {przedmiot}, kadr {przedmiot}, operator_na (mapa przedmiotów SAM 3)" },
  { id: "krzywa", ikona: "🎚", nazwa: "Krzywa prędkości", poprawia: ["dynamika", "nagroda"], technika: "odsloniecie",
    daje: "zabieg leci szybko, a na odsłonięciu efektu obraz zwalnia: widz czuje moment „wow”",
    nagraj: "cały zabieg w jednym ujęciu ze statywu, z 2 s zapasu przed i po odsłonięciu efektu", pole: "ujęcie: krzywa" },
  { id: "ciecie_na_akcji", ikona: "✂️", nazwa: "Cięcie na akcji", poprawia: ["dynamika"], technika: "match_cut",
    daje: "ruch ręki przechodzi przez cięcie do następnego ujęcia, montaż wygląda na płynny i drogi",
    nagraj: "skończ ujęcie A ruchem ręki (np. odkładasz pędzel w prawo), zacznij B tym samym ruchem w tę samą stronę", pole: "npm run akcja" },
  { id: "przejscie_whip", ikona: "💨", nazwa: "Przejście whip (rzut kamerą)", poprawia: ["dynamika"], technika: "machniecie_reka",
    daje: "energiczne przejście ze smugą, dobre między etapami zabiegu", nagraj: "na końcu ujęcia szybki ruch telefonem w bok, następne zacznij szybkim ruchem z tej samej strony", pole: "przejscie_po: whip" },
  { id: "zasloniecie", ikona: "✋", nazwa: "Przejście przez zasłonięcie obiektywu", poprawia: ["dynamika"], technika: "zasloniecie_obiektywu",
    daje: "dłoń zasłania obiektyw i odsłania nowe miejsce lub efekt: naturalne „przed i po” bez planszy",
    nagraj: "na końcu A zbliż dłoń do obiektywu, aż zrobi się ciemno; B zacznij od dłoni przy obiektywie i odsłoń kadr", pole: "przejscie_po: przyciemnienie / ostrosc" },
  { id: "przez_postac", ikona: "🚶", nazwa: "Przejście przez postać", poprawia: ["dynamika"], technika: "przejscie_za_postacia",
    daje: "tło za Tobą zamyka się i odsłania kolejne ujęcie, Ty zostajesz w kadrze", nagraj: "Ty w kadrze na spokojnym tle (jak do tekstu za postacią), 2 s bez ruchu na końcu", pole: "przejscie_po: przez_postac" },
  { id: "przed_po", ikona: "🪞", nazwa: "Przed/po wyrównane", poprawia: ["nagroda"],
    daje: "zdjęcia przed i po same się wyrównują (twarz, światło), a porównanie suwakiem jest uczciwe i czytelne",
    nagraj: "zdjęcie przed i po z tego samego miejsca, odległości i światła, twarz frontalnie (podologia: stopa w tej samej pozycji)", pole: "scena przed-po" },
  { id: "mapa_twarzy", ikona: "🙂", nazwa: "Proporcje i obrys brwi/rzęs", poprawia: ["czytelnosc", "nagroda"],
    daje: "linie proporcji i złoty obrys rysują się na twarzy i jadą za nią: widać, co zrobiłaś i dlaczego",
    nagraj: "twarz frontalnie, brwi odsłonięte (bez grzywki), 3 s nieruchomo, dobre światło z przodu", pole: "sledzenie: proporcje / obrys" },
  { id: "przejscie_przez_przedmiot", ikona: "🪟", nazwa: "Przejście przez kształt przedmiotu", poprawia: ["dynamika"], technika: "przejscie_przez_przedmiot",
    daje: "następna scena wyłania się z kształtu wkładki, pędzla albo słoiczka i rośnie na cały ekran",
    nagraj: "pod koniec ujęcia trzymaj przedmiot wyraźnie w kadrze aż do cięcia (bez zasłaniania ręką) i nazwij go w mowie", pole: "przejscie_po: przez_przedmiot + przejscie_obiekt (automat: npm run obiekty-auto)" },
  { id: "napis_na_powierzchni", ikona: "🧾", nazwa: "Napis położony na powierzchni", poprawia: ["czytelnosc", "hook"], technika: "napis_na_powierzchni",
    daje: "krótki tekst leży na macie, blacie albo wkładce i trzyma perspektywę, gdy kamera się rusza: wygląda jak nadruk",
    nagraj: "płaska, matowa powierzchnia z fakturą (mata, ręcznik, wkładka) 2-3 s w kadrze, spokojny ruch kamery, nic nie zasłania; nazwij przedmiot w mowie", pole: "napisy_na (npm run plaszczyzna / obiekty-auto)" },
  { id: "gest", ikona: "🫰", nazwa: "Gest steruje montażem", poprawia: ["dynamika"], technika: "gest",
    daje: "machnięcie dłonią na końcu ujęcia = przejście whip w tę stronę, pstryknięcie = błysk, wskazanie palcem = etykieta jedzie za palcem",
    nagraj: "na końcu ujęcia machnij dłonią w bok albo pstryknij palcami (w ciszy, nie w trakcie zdania); przedmiot wskazuj palcem min. 0,5 s, mówiąc jego nazwę", pole: "npm run gesty-auto" },
  { id: "obiekt", ikona: "🔦", nazwa: "Efekt na przedmiocie (obrys, reflektor, aureola, iskry, etykieta)", poprawia: ["czytelnosc"],
    daje: "gdy mówisz o wkładce, pęsecie albo kremie, a widać go w kadrze, przedmiot dostaje efekt dokładnie na tym słowie: złoty obrys, reflektor, ciepłą aureolę albo iskry za nim, czasem etykietę",
    nagraj: "przedmiot w całości w kadrze przez 2-3 s, nie zasłaniany ręką; w mowie nazwij go wtedy wprost (np. „ta wkładka”), bo automat łapie efekt na słowie", pole: "obiekty (npm run obiekty-auto, ręcznie npm run obiekt --tekst)" },
  { id: "przebitka", ikona: "🎞", nazwa: "Przebitki nad głosem", poprawia: ["dynamika", "czytelnosc"], technika: "przebitka",
    daje: "gdy mówisz o czymś, obraz od razu to pokazuje, a głos leci dalej", nagraj: "krótkie detale tego, o czym mówisz (preparat, narzędzie, etap), 3-5 s każdy", pole: "przebitki" },
  { id: "stopklatka", ikona: "⏸", nazwa: "Stopklatka przed efektem", poprawia: ["nagroda"],
    daje: "obraz zatrzymuje się na ułamek sekundy „czekaj…”, a potem pada efekt", nagraj: "ostatnia sekunda ujęcia przed odsłonięciem bez ruchu kamery", pole: "stopklatka" },
  { id: "zdjecie_3d", ikona: "🌌", nazwa: "Zdjęcie 3D", poprawia: ["dynamika"],
    daje: "zwykłe zdjęcie dostaje głębię i ruch kamery, a tekst może schować się za postacią", nagraj: "zdjęcie z wyraźnym pierwszym planem (twarz, dłoń, produkt) i dalszym tłem", pole: "scena zdjecie-3d" },
  { id: "foley", ikona: "🔉", nazwa: "Dźwięki zabiegu", poprawia: ["jakosc"],
    daje: "pęseta, spray, szczoteczka słychać z bliska: rolka brzmi „drogo”", nagraj: "telefon blisko narzędzi, cisza w gabinecie (bez muzyki w tle)", pole: "foley" },
  { id: "czysty_glos", ikona: "🎙", nazwa: "Czysty głos (AI)", poprawia: ["jakosc"],
    daje: "szum urządzeń i gabinetu znika, głos jest równy", nagraj: "mów do telefonu z ok. 1 m, bez muzyki w tle; szum urządzeń AI usunie", pole: "normalizuj (odszumianie AI)" },
  { id: "kadr_auto", ikona: "📐", nazwa: "Kadr pionu z poziomego nagrania", poprawia: ["jakosc"],
    daje: "gdy nagrasz poziomo, pion sam ustawi się na twarzy albo akcji", nagraj: "najlepiej pion; poziomo tylko szeroki plan gabinetu", pole: "normalizuj (kadr_pion)" },
];

// Sceny z szablonów przerobionych z bloków rejestru HyperFrames (04_SZABLONY_HF/compositions, oryginały w _katalog).
// Nic nie trzeba nagrywać: to sceny w rolka.json -> sceny[] {szablon, start, czas, dane}. Nie są w FUNKCJE (enum pod_funkcje).
// Nowy szablon z rejestru: dopisz go tu (rola, kiedy, dane, czas), wtedy agenci zaczną go proponować.
export const SZABLONY_SCEN = [
  { szablon: "pytanie-dm", nazwa: "Pytanie z wiadomości", rola: "hook", czas: "4-5 s",
    kiedy: "rolka odpowiada na pytanie, które klientki naprawdę zadają; pytanie w DM zatrzymuje kciuk lepiej niż sam tytuł",
    dane: "nadawca, wiadomosci (k:pytanie|j:odpowiedź), pozycja gora|srodek" },
  { szablon: "hook-podmiana", nazwa: "Hook z podmienianym słowem", rola: "hook", czas: "2,5-3 s",
    kiedy: "hook typu „mit czy fakt”, „to nie jest X, to Y”: jedno słowo przewija się, ostatnie zostaje",
    dane: "tekst ({} = miejsce na słowo, | = nowa linia), slowa (oddziel |, ostatnie zostaje), pozycja, tlo pigulka|brak" },
  { szablon: "liczba-kontekst", nazwa: "Liczba, potem wyjaśnienie", rola: "wartosc", czas: "3-4 s",
    kiedy: "pada konkretna liczba (ile trzyma, ile trwa, po ilu zabiegach); najpierw sama liczba, potem zdanie; bez obietnic, pisz „zwykle”, „u większości”",
    dane: "liczba, jednostka, tekst, tlo karta|plansza" },
  { szablon: "notatka-telefon", nazwa: "Notatka w telefonie", rola: "wartosc", czas: "4-6 s",
    kiedy: "zalecenia po zabiegu, co zabrać, krótka ściąga; tekst pisze się jak w notatkach",
    dane: "tytul, tekst (| = nowa linia, do 6), pozycja gora|srodek" },
  { szablon: "lista-ptaszki", nazwa: "Lista z ptaszkami na kartce", rola: "wartosc", czas: "4-6 s",
    kiedy: "przygotowanie do wizyty, „3 znaki, że…”; luźniejsza, notesowa odmiana lista-krokow",
    dane: "tytul, punkty (oddziel |, do 5), pozycja gora|srodek" },
  { szablon: "opinia-klientki", nazwa: "Opinia klientki z gwiazdkami", rola: "dowod", czas: "3-4 s",
    kiedy: "przed CTA albo po efekcie, TYLKO z prawdziwą opinią (Booksy, Google, wiadomość) za zgodą autorki, dosłownie i bez nazwiska",
    dane: "cytat, podpis, gwiazdki 1-5, zrodlo, pozycja gora|srodek" },
  { szablon: "zaznacz-detal", nazwa: "Odręczne zaznaczenie detalu", rola: "czytelnosc", czas: "2-3 s",
    kiedy: "trzeba pokazać mały detal na spokojnym kadrze (łuk brwi, końcówka rzęsy, linia wkładki); styl odręczny, efekt-ae ramka/strzalka to wersja czysta",
    dane: "ksztalt kolko|strzalka|podkreslenie, x, y (px kadru 1080x1920), szerokosc, tekst, kolor akcent|bialy|zloto" },
  { szablon: "dymek", nazwa: "Dymek z myślą", rola: "akcent", czas: "2-3 s",
    kiedy: "żartobliwa myśl klientki albo wtrącony komentarz przy osobie w kadrze; najwyżej raz na rolkę",
    dane: "tekst (krótko, *słowo* = akcent), x, y (środek dymka), ogonek lewo|prawo|dol" },
  { szablon: "stopklatka-kolaz", nazwa: "Stopklatka jak zdjęcie z albumu", rola: "akcent", czas: "1,5-2 s",
    kiedy: "razem ze stopklatką ujęcia (stopklatka) albo na zdjęciu efektu: błysk, papierowa ramka, taśma, podpis",
    dane: "podpis, blysk true|false" },
  { szablon: "przejscie-atrament", nazwa: "Przejście: atrament", rola: "przejscie", czas: "1-1,4 s",
    kiedy: "między etapami albo przed odsłonięciem efektu; scena na cięciu, start = cięcie − czas/2",
    dane: "kolor akcent|nude|granat" },
  { szablon: "przejscie-kreski", nazwa: "Przejście: pociągnięcia pędzla", rola: "przejscie", czas: "1-1,4 s",
    kiedy: "lżejsze, „ręczne” przejście między częściami rolki; scena na cięciu, start = cięcie − czas/2",
    dane: "kolor akcent|nude|granat" },
];

/** Ściąga szablonów scen do promptów (role: hook, wartosc, dowod, czytelnosc, akcent, przejscie). */
export function szablonyDoPromptu() {
  return SZABLONY_SCEN.map((s) => `- ${s.szablon} (${s.nazwa}; rola: ${s.rola}; ${s.czas}): ${s.kiedy}. DANE: ${s.dane}.`).join("\n");
}

// Przedmioty z gabinetu, które SAM 3 umie znaleźć po angielskiej nazwie. Klucz = początek polskiego słowa (łapie odmianę:
// wkładka, wkładki, wkładkę), wartość = pojęcie dla SAM 3. Części ciała celowo pominięte (twarz i brwi robi mapa twarzy).
export const PRZEDMIOTY = [
  [/^wkład|^wklad/, "insole", "wkładka"], [/^pęset|^peset/, "tweezers", "pęseta"], [/^pędzel|^pędzl|^pedzel|^pedzl/, "brush", "pędzel"],
  [/^szczotecz|^szczoteczk/, "brush", "szczoteczka"], [/^grzebie|^grzebyk/, "comb", "grzebyk"], [/^pilnik/, "nail file", "pilnik"],
  [/^frezar/, "nail drill", "frezarka"], [/^głowic|^glowic/, "handpiece", "głowica"], [/^krem/, "cream jar", "krem"],
  [/^serum/, "serum bottle", "serum"], [/^butel/, "bottle", "butelka"], [/^słoicz|^sloicz/, "jar", "słoiczek"],
  [/^lusterk/, "mirror", "lusterko"], [/^rękawicz|^rekawicz/, "glove", "rękawiczka"], [/^bucik|^but$|^buty$|^buta$|^butów$|^butach$/, "shoe", "but"],
  [/^voucher|^bon$|^bonu$|^bonem$/, "gift card", "voucher"], [/^zalotk/, "eyelash curler", "zalotka"], [/^wałecz|^walecz/, "lash lift rod", "wałeczki"],
  [/^henn/, "henna bowl", "henna"], [/^nożycz|^nozycz/, "scissors", "nożyczki"], [/^cążk|^cazk|^obcin/, "nail clippers", "cążki"],
];
/** Słowo z mowy -> { pojecie (dla SAM 3), nazwa } albo null. */
export function przedmiotZeSlowa(slowo) {
  const s = String(slowo || "").toLowerCase().replace(/[^\p{L}]/gu, "");
  if (s.length < 3) return null;
  const p = PRZEDMIOTY.find(([re]) => re.test(s));
  return p ? { pojecie: p[1], nazwa: p[2] } : null;
}

// Podpowiedzi narzędzi w panelu (scripts/podpowiedzi.mjs): kiedy funkcja ma sens na konkretnym filmie i czego zwykle
// brakuje, gdy nie pasuje. Jedno zdanie, językiem prowadzącej. Nowa reguła podpowiedzi = dopisz tu oba teksty.
const KIEDY = {
  obiekt: ["gdy mówisz o przedmiocie, a widać go w kadrze: efekt pojawia się dokładnie na tym słowie",
    "przedmiotu nie widać w chwili, gdy o nim mówisz, albo widać go za krótko"],
  kamera_na_przedmiot: ["gdy przedmiot jest w kadrze, ale mały: kadr sam do niego podjedzie",
    "przedmiotu nie widać albo już wypełnia kadr"],
  operator: ["gdy mówisz do kamery: kadr trzyma Twoją twarz i lekko dobija na ważnych słowach",
    "w rolce nie ma ujęć, w których mówisz do kamery"],
  krzywa: ["gdy zabieg trwa długo w jednym ujęciu: środek leci szybciej, efekt zwalnia",
    "ujęcia są krótkie albo mówisz w nich, więc przyspieszenie zepsułoby mowę"],
  zajawka: ["gdy masz ujęcie gotowego efektu: pierwsza sekunda rolki pokazuje, do czego dojdziesz",
    "nie ma ujęcia z gotowym efektem ani zdjęcia po zabiegu"],
  przed_po: ["gdy masz zdjęcie albo ujęcie przed i po zabiegu: porównanie z suwakiem robi wrażenie",
    "brakuje zdjęcia przed albo po zabiegu"],
  gest: ["gdy machasz ręką albo pstrykasz na końcu ujęcia: przejście samo idzie za gestem",
    "w nagraniach nie ma wyraźnego machnięcia ani pstryknięcia na końcu ujęcia"],
  tekst_za_postacia: ["gdy zaczynasz rolkę, mówiąc do kamery: duży napis staje za Tobą jak w kampanii",
    "pierwsze ujęcie nie jest mową do kamery"],
};
for (const f of FUNKCJE) if (KIEDY[f.id]) [f.kiedy, f.nie_pasuje] = KIEDY[f.id];

// Narzędzia samego panelu (nie funkcje do nagrania): nie trafiają do promptów agentów ani do enum pod_funkcje.
export const NARZEDZIA_PANELU = [
  { id: "mapa_przedmiotow", ikona: "🔎", nazwa: "Sprawdź, co widać w nagraniach", poprawia: ["czytelnosc"],
    daje: "system ogląda nagrania i zapamiętuje, gdzie widać przedmioty, o których mówisz; potem podpowie efekty na nich",
    kiedy: "gdy w rolce mówisz o przedmiocie (wkładka, krem, pęseta), a nagrania nie są jeszcze sprawdzone",
    nie_pasuje: "w rolce nie pada żaden przedmiot z gabinetu", nagraj: "" },
];

const MAPA = Object.fromEntries(FUNKCJE.map((f) => [f.id, f]));
export const funkcja = (id) => MAPA[id] || null;
/** Funkcja montażu albo narzędzie panelu (dla podpowiedzi). */
export const funkcjaPanelu = (id) => MAPA[id] || NARZEDZIA_PANELU.find((f) => f.id === id) || null;

/** Krótka ściąga do promptów agentów (scenarzystka, reżyseria, autopilot, recenzentka). */
export function katalogDoPromptu() {
  return FUNKCJE.map((f) => `- ${f.id} (${f.nazwa}; podnosi: ${f.poprawia.join(", ")}): ${f.daje}. NAGRAJ: ${f.nagraj}.`).join("\n")
    + `\nSCENY Z SZABLONÓW (bez nagrywania, rolka.json -> sceny[] {szablon, start, czas, dane}; to nie są funkcje do pod_funkcje):\n${szablonyDoPromptu()}`;
}

const zawiera = (t, re) => re.test(String(t || "").toLowerCase());

/**
 * Funkcje, pod które warto nagrać dany materiał (maks. 3, od najważniejszej). Najpierw te wpisane przez scenarzystkę
 * (material.pod_funkcje), potem dopasowane z typu, opisu i ról scen, w których materiał występuje.
 * @param {object} m materiał ze scenariusza ({id, typ, opis, nazwa_pliku, pod_funkcje})
 * @param {object[]} sceny scenariusz[] (rola, material, przebitka, co_widac)
 */
export function funkcjeDlaMaterialu(m, sceny = [], ile = 3) {
  const wynik = [];
  const dodaj = (id) => { if (MAPA[id] && !wynik.includes(id)) wynik.push(id); };
  (Array.isArray(m?.pod_funkcje) ? m.pod_funkcje : []).forEach(dodaj);
  const tekst = `${m?.opis || ""} ${m?.nazwa_pliku || ""} ${m?.jak || ""}`;
  const role = new Set(sceny.filter((s) => s && (s.material === m?.id || s.przebitka === m?.id)).map((s) => s.rola));
  const typ = m?.typ;
  if (typ === "mowa") {
    dodaj("kontakt_wzrokowy");
    if (role.has("hook")) dodaj("tekst_za_postacia");
    dodaj("operator");
    dodaj("czysty_glos");
  }
  if (typ === "zdjecie") {
    if (zawiera(tekst, /przed|po\b|_po|efekt/)) dodaj("przed_po");
    dodaj("zdjecie_3d");
  }
  if (zawiera(tekst.toLowerCase().replace(/bez (twarz|oczu|brwi)\S*/g, ""), /(^|[\s_(,.])(brwi|brew|rzęs|rzes|twarz|oczy|usta(\s|$|[,.]))/) && typ !== "mowa") dodaj("mapa_twarzy");
  if (typ === "wideo" || typ === "zblizenie") {
    if (role.has("nagroda") || zawiera(tekst, /efekt|gotow|odsłon|odslon|końcow|koncow|po zabiegu/)) { dodaj("zajawka"); dodaj("krzywa"); dodaj("stopklatka"); }
    if (zawiera(tekst, /zabieg|czesan|piłow|pilow|nakład|naklad|formowan|skan|nagrzew|frez|henn|laminac|stylizac|regulac/)) { dodaj("krzywa"); dodaj("ciecie_na_akcji"); dodaj("foley"); }
    if (zawiera(tekst, /pęset|peset|wkładk|wkladk|pędzel|pedzel|urządzen|urzadzen|głowic|glowic|frezark|preparat|krem|serum|butelk|słoicz|sloicz/)) dodaj("obiekt");
    if (role.has("wartosc") || role.has("kontekst")) dodaj("przebitka");
    if (role.has("rehook")) dodaj("przejscie_whip");
  }
  if (typ === "ekran") dodaj("przebitka");
  return wynik.slice(0, ile).map((id) => MAPA[id]);
}

/** Pary „funkcja -> co nagrać” dla całego scenariusza, bez powtórek, do karty w panelu i do podsumowań agenta. */
export function planNagranPodFunkcje(P) {
  const sceny = Array.isArray(P?.scenariusz) ? P.scenariusz : [];
  return (Array.isArray(P?.materialy) ? P.materialy : []).map((m) => ({ material: m.id, funkcje: funkcjeDlaMaterialu(m, sceny) }))
    .filter((x) => x.funkcje.length);
}
