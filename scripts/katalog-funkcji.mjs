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

// Sceny z szablonów (04_SZABLONY_HF/compositions) według ról w rolce: agent wybiera scenę do zadania, nie z przyzwyczajenia.
// Nic nie trzeba nagrywać (chyba że jest "media"): to sceny w rolka.json -> sceny[] {szablon, start, czas, dane, media}.
// Nie są w FUNKCJE (enum pod_funkcje). rejestr: true = przerobione z bloków rejestru HyperFrames (oryginały w _katalog,
// test kontraktu w tests/katalog-funkcji.test.mjs). Nowy szablon: dopisz go tu (rola, kiedy, dane, czas), wtedy agenci
// zaczną go proponować. Technicznych (napisy, watermark, kino, ozdobniki, vlog-godzina, safe-zone-debug) tu nie ma: wstawia je zloz.
export const ROLE_SCEN = {
  hook: "pierwsze 0-2 s: zatrzymać kciuk",
  rehook: "środek rolki (35-65%): nowa obietnica, licznik, zwrot",
  wartosc: "konkret: lista, liczba, ściąga, czas",
  porownanie: "przed/po, mit i fakt",
  cena: "cena i oferta",
  dowod: "opinia, efekt, zaufanie",
  czytelnosc: "wskazanie detalu w kadrze, podpis osoby",
  akcent: "jedna lekka wstawka, najwyżej raz na rolkę",
  cta: "ostatnie 20%: jedno wezwanie",
  przejscie: "scena na cięciu, start = cięcie − czas/2",
};
export const SZABLONY_SCEN = [
  // hook
  { szablon: "hook-tytul", nazwa: "Duży tytuł hooka", rola: "hook", czas: "1,5-2,5 s",
    kiedy: "domyślny hook z jednym *akcentem*; sięgaj po zamiennik, gdy ostatnie rolki zaczynały się tak samo",
    dane: "tekst (*akcent*, | = nowa linia), podtekst, wariant slowa|maska|skala, tlo pigulka|plansza|brak, pozycja gora|srodek" },
  { szablon: "pytanie-dm", nazwa: "Pytanie z wiadomości", rola: "hook", czas: "4-5 s", rejestr: true,
    kiedy: "rolka odpowiada na pytanie, które klientki naprawdę zadają; pytanie w DM zatrzymuje kciuk lepiej niż sam tytuł",
    dane: "nadawca, wiadomosci (k:pytanie|j:odpowiedź), pozycja gora|srodek" },
  { szablon: "odpowiedz-komentarz", nazwa: "Odpowiedź na komentarz", rola: "hook", czas: "3-4 s", rejestr: true,
    kiedy: "rolka odpowiada na prawdziwy komentarz pod poprzednią rolką; karta komentarza pisze się jak w aplikacji",
    dane: "nick (bez @, można „widzka”), komentarz (dosłownie, prawdziwy), pozycja gora|srodek" },
  { szablon: "hook-podmiana", nazwa: "Hook z podmienianym słowem", rola: "hook", czas: "2,5-3 s", rejestr: true,
    kiedy: "hook typu „mit czy fakt”, „to nie jest X, to Y”: jedno słowo przewija się, ostatnie zostaje",
    dane: "tekst ({} = miejsce na słowo, | = nowa linia), slowa (oddziel |, ostatnie zostaje), pozycja, tlo pigulka|brak" },
  { szablon: "tekst-za-postacia", nazwa: "Tekst za postacią", rola: "hook", czas: "2-3 s",
    kiedy: "pierwsze ujęcie to mowa do kamery: duży napis staje między tłem a osobą, jak w kampanii",
    dane: "tekst, kolor bialy|akcent|ciemny, wysokosc (px)", media: "tlo (proxy), wyciete (webm z npm run wytnij-tlo) + media_od" },
  { szablon: "tekst-animowany", nazwa: "Napis z efektem", rola: "hook", czas: "1,5-3 s",
    kiedy: "krótki napis z efektem: maszyna do pisania, przekreślenie i nowy tekst, marker, kółko, licznik, wyskok; działa też w środku rolki",
    dane: "tekst, nowy (przy przekreslenie+nowy), efekt pojawianie|maszyna|przekreslenie+nowy|marker|kolko|licznik|wyskok, pozycja gora|srodek|dol, tlo pigulka|brak, rozmiar" },
  { szablon: "tekst-natywny", nazwa: "Tekst jak z Instagrama", rola: "hook", czas: "2-3 s",
    kiedy: "montaż naturalny albo rolka „jak z telefonu”: linie w zaokrąglonych ramkach, bez kolorów marki",
    dane: "tekst (| = nowa linia), tlo biale|czarne|brak, pozycja gora|srodek|dol, rozmiar" },
  // rehook
  { szablon: "rehook-postep", nazwa: "Pasek postępu", rola: "rehook", czas: "2-2,5 s", rejestr: true,
    kiedy: "w środku rolki z etapami: „krok 2 z 3” albo „efekt za chwilę”; widz wie, że nagroda jest blisko",
    dane: "tekst, krok, z, podpis (zamiast „krok X z Y”, np. „efekt za 5 s”)" },
  // wartosc
  { szablon: "lista-krokow", nazwa: "Lista kroków", rola: "wartosc", czas: "4-6 s",
    kiedy: "„3 błędy przy…”, kolejne etapy zabiegu; czysta, elegancka lista",
    dane: "tytul, kroki (oddziel |), tlo plansza|nagranie" },
  { szablon: "lista-ptaszki", nazwa: "Lista z ptaszkami na kartce", rola: "wartosc", czas: "4-6 s", rejestr: true,
    kiedy: "przygotowanie do wizyty, „3 znaki, że…”; luźniejsza, notesowa odmiana lista-krokow",
    dane: "tytul, punkty (oddziel |, do 5), pozycja gora|srodek" },
  { szablon: "notatka-telefon", nazwa: "Notatka w telefonie", rola: "wartosc", czas: "4-6 s", rejestr: true,
    kiedy: "zalecenia po zabiegu, co zabrać, krótka ściąga; tekst pisze się jak w notatkach",
    dane: "tytul, tekst (| = nowa linia, do 6), pozycja gora|srodek" },
  { szablon: "liczba-kontekst", nazwa: "Liczba, potem wyjaśnienie", rola: "wartosc", czas: "3-4 s", rejestr: true,
    kiedy: "pada konkretna liczba (ile trzyma, po ilu tygodniach odnowić); najpierw sama liczba, potem zdanie; bez obietnic, pisz „zwykle”, „u większości”",
    dane: "liczba, jednostka, tekst, tlo karta|plansza" },
  { szablon: "czas-zabiegu", nazwa: "Ile trwa zabieg", rola: "wartosc", czas: "3-3,5 s", rejestr: true,
    kiedy: "pada czas wizyty („wpadasz na 45 minut”): pierścień jak zegar i licznik minut",
    dane: "minuty, zabieg, dopisek, pozycja gora|srodek" },
  // porownanie
  { szablon: "przed-po", nazwa: "Przed i po", rola: "porownanie", czas: "3-4 s",
    kiedy: "masz zdjęcie albo ujęcie przed i po; suwak albo dwa kadry obok siebie, zawsze z „efekt indywidualny”",
    dane: "tryb wipe|split, etykieta_przed, etykieta_po, dopisek (ZAWSZE „efekt indywidualny”)", media: "przed, po (zdjęcia albo klatki)" },
  { szablon: "mit-fakt", nazwa: "Mit i fakt", rola: "porownanie", czas: "4-5 s", rejestr: true,
    kiedy: "obalanie mitu: przekreślona karta MIT, potem FAKT z ptaszkiem; fakt bez obietnic („zwykle”, „u większości”)",
    dane: "mit, fakt, pozycja gora|srodek" },
  // cena
  { szablon: "cena-oferta", nazwa: "Cena i oferta", rola: "cena", czas: "3-4 s",
    kiedy: "cena albo promocja: cena i rabat odliczają od zera",
    dane: "zabieg, cena, cena_stara, rabat (np. -15%), etykieta, dopisek (| = nowa linia), tlo plansza|karta, tlo_karty biala|zlota, licznik" },
  { szablon: "cena-za-postacia", nazwa: "Cena wysuwa się zza postaci", rola: "cena", czas: "3-4 s",
    kiedy: "odpowiedź na „ile to kosztuje?” przy mowie do kamery: karta wysuwa się zza osoby, kursor klika, pojawia się cena",
    dane: "zabieg, pytanie, cena, dopisek, kadr_x/kadr_y/kadr_skala, gora, wysun", media: "tlo (proxy), wyciete (webm) + media_od" },
  // dowod
  { szablon: "opinia-klientki", nazwa: "Opinia klientki z gwiazdkami", rola: "dowod", czas: "3-4 s", rejestr: true,
    kiedy: "przed CTA albo po efekcie, TYLKO z prawdziwą opinią (Booksy, Google, wiadomość) za zgodą autorki, dosłownie i bez nazwiska",
    dane: "cytat, podpis, gwiazdki 1-5, zrodlo, pozycja gora|srodek" },
  { szablon: "efekt-ae", nazwa: "Efekt jak z After Effects", rola: "dowod", czas: "1,5-3 s",
    kiedy: "podkreślenie gotowego efektu: złote iskry (brokat), połysk światła na napisie, ramka i strzałka rysowane do detalu, głębia ostrości",
    dane: "efekt ramka|strzalka|brokat|swiatlo|smuga|glebia|tekst3d|akwarela, tekst, x, y (px), promien, pozycja gora|srodek|dol, kolor zloto|bialy|granat, rozmiar, cienka" },
  // czytelnosc
  { szablon: "zaznacz-detal", nazwa: "Odręczne zaznaczenie detalu", rola: "czytelnosc", czas: "2-3 s", rejestr: true,
    kiedy: "trzeba pokazać mały detal na spokojnym kadrze (łuk brwi, końcówka rzęsy, linia wkładki); styl odręczny, efekt-ae ramka/strzalka to wersja czysta",
    dane: "ksztalt kolko|strzalka|podkreslenie, x, y (px kadru 1080x1920), szerokosc, tekst, kolor akcent|bialy|zloto" },
  { szablon: "lower-third", nazwa: "Podpis osoby", rola: "czytelnosc", czas: "2,5-3,5 s",
    kiedy: "pierwszy raz mówi osoba, której widz może nie znać (nowa specjalistka, gość)",
    dane: "nazwa, rola" },
  // akcent
  { szablon: "dymek", nazwa: "Dymek z myślą", rola: "akcent", czas: "2-3 s", rejestr: true,
    kiedy: "żartobliwa myśl klientki albo wtrącony komentarz przy osobie w kadrze; najwyżej raz na rolkę",
    dane: "tekst (krótko, *słowo* = akcent), x, y (środek dymka), ogonek lewo|prawo|dol" },
  { szablon: "stopklatka-kolaz", nazwa: "Stopklatka jak zdjęcie z albumu", rola: "akcent", czas: "1,5-2 s", rejestr: true,
    kiedy: "razem ze stopklatką ujęcia (stopklatka) albo na zdjęciu efektu: błysk, papierowa ramka, taśma, podpis",
    dane: "podpis, blysk true|false" },
  { szablon: "zdjecie-3d", nazwa: "Zdjęcie 3D", rola: "akcent", czas: "2-4 s",
    kiedy: "zwykłe zdjęcie (efekt, gabinet) dostaje głębię i ruch kamery",
    dane: "ruch najazd|odjazd|przesuw, sila, ostrosc, tekst (*akcent*), tekst_za, tekst_y", media: "zdjęcie z wyraźnym pierwszym planem (mapy głębi robi zloz)" },
  { szablon: "glebia-tla", nazwa: "Rozmyte tło za osobą", rola: "akcent", czas: "2-4 s",
    kiedy: "mowa do kamery na zagraconym tle: tło miękko się rozmywa, osoba ostra",
    dane: "rozmycie (px), przesuw brak|na-postac|na-tlo, czas_przesuwu, przyciemnienie (0-0,4), winieta", media: "tlo (proxy), wyciete (webm)" },
  // cta
  { szablon: "cta-koncowe", nazwa: "Zakończenie z przyciskiem", rola: "cta", czas: "2,5-3,5 s",
    kiedy: "zapis na wizytę, link w bio, adres i godziny; domyślne zakończenie",
    dane: "tekst, przycisk, styl_przycisku miedz|obrys, podpis, ikona zapisz|kalendarz|serce|brak, handle, tlo plansza|nagranie, miejsce, info, dopisek, pokaz_logo" },
  { szablon: "cta-komentarz", nazwa: "Słowo w komentarzu", rola: "cta", czas: "3-3,5 s", rejestr: true,
    kiedy: "po rolce wysyłasz coś w wiadomości (ściąga, cennik): „napisz BRWI w komentarzu”; komentarze podbijają zasięg",
    dane: "tekst (*akcent*), slowo, dopisek" },
  { szablon: "cta-zapisz", nazwa: "Zapisz na później", rola: "cta", czas: "2,5-3 s", rejestr: true,
    kiedy: "rolka-ściąga (zalecenia, lista, przygotowanie): zakładka wypełnia się z „+1”; zapisy mocno liczą się w zasięgu",
    dane: "tekst (*akcent*), podtekst, pozycja srodek|dol" },
  { szablon: "ig-obserwuj", nazwa: "Karta „Obserwuj”", rola: "cta", czas: "2,5-3 s",
    kiedy: "seria albo konto, które chcesz rozwinąć: karta profilu z przyciskiem obserwowania",
    dane: "nazwa, handle, opis", media: "avatar (domyślnie logo)" },
  // przejscie
  { szablon: "przejscie-atrament", nazwa: "Przejście: atrament", rola: "przejscie", czas: "1-1,4 s", rejestr: true,
    kiedy: "między etapami albo przed odsłonięciem efektu",
    dane: "kolor akcent|nude|granat" },
  { szablon: "przejscie-kreski", nazwa: "Przejście: pociągnięcia pędzla", rola: "przejscie", czas: "1-1,4 s", rejestr: true,
    kiedy: "lżejsze, „ręczne” przejście między częściami rolki",
    dane: "kolor akcent|nude|granat" },
  { szablon: "przejscie-swiatlo", nazwa: "Przejście: ciepłe światło", rola: "przejscie", czas: "0,8-1,2 s",
    kiedy: "spokojne, ciepłe przejście (light leak), dobre do odsłonięcia efektu", dane: "brak" },
  { szablon: "przejscie-flash", nazwa: "Przejście: błysk", rola: "przejscie", czas: "0,4-0,8 s",
    kiedy: "szybkie cięcie na rytm albo „pstryk” przed efektem", dane: "brak" },
];

/**
 * Ściąga szablonów scen do promptów, pogrupowana według ról. uzycia = wynik uzyciaSzablonow() (scripts/uzycia-szablonow.mjs):
 * { rolek, ile: { szablon: liczba rolek } }; wtedy dopisuje, które szablony ostatnio się powtarzały i co jeszcze nie grało.
 */
/** Szablony, które mogą otwierać rolkę (rola hook + mit-fakt) i wezwania do działania (rola cta). Panel ma kopię w app.js (SZ_HOOK, SZ_CTA). */
export const SZABLONY_HOOKA = [...SZABLONY_SCEN.filter((s) => s.rola === "hook").map((s) => s.szablon), "mit-fakt"];
export const SZABLONY_CTA = SZABLONY_SCEN.filter((s) => s.rola === "cta").map((s) => s.szablon);
/** Tekst hooka ze sceny dowolnego szablonu hooka (do kontroli hooka i okładki). */
export function tekstHooka(dane = {}) {
  const dm = String(dane.wiadomosci || "").split("|").find((w) => /^\s*k:/.test(w));
  return String(dane.tekst || dane.komentarz || dane.mit || (dm ? dm.replace(/^\s*k:\s*/, "") : "") || "").replace(/\{\}/g, String(dane.slowa || "").split("|").pop() || "");
}

export function szablonyDoPromptu({ uzycia = null } = {}) {
  const linie = [];
  for (const [rola, opis] of Object.entries(ROLE_SCEN)) {
    const s = SZABLONY_SCEN.filter((x) => x.rola === rola);
    if (!s.length) continue;
    linie.push(`${rola.toUpperCase()} (${opis}):`);
    for (const x of s) linie.push(`- ${x.szablon} (${x.nazwa}; rola: ${x.rola}; ${x.czas}): ${x.kiedy}. DANE: ${x.dane}.${x.media ? ` MEDIA: ${x.media}.` : ""}`);
  }
  const r = rotacjaSzablonow(uzycia);
  if (r) linie.push(r);
  return linie.join("\n");
}

/** Podpowiedź różnorodności: szablony w ponad połowie ostatnich rolek i zamienniki z tej samej roli, które jeszcze nie grały. */
export function rotacjaSzablonow(uzycia) {
  const n = uzycia?.rolek || 0;
  if (n < 3) return "";
  const ile = uzycia.ile || {};
  const czeste = SZABLONY_SCEN.filter((s) => (ile[s.szablon] || 0) / n > 0.5 && s.rola !== "przejscie");
  if (!czeste.length) return "";
  const zam = (s) => SZABLONY_SCEN.filter((x) => x.rola === s.rola && x.szablon !== s.szablon && !ile[x.szablon]).slice(0, 3).map((x) => x.szablon);
  return `RÓŻNORODNOŚĆ (sprawdzone ostatnie rolki: ${n}): ${czeste.map((s) => `${s.szablon} był w ${ile[s.szablon]}/${n}${zam(s).length ? `, zamiast niego pasuje ${zam(s).join(" / ")}` : ""}`).join("; ")}. Tam, gdzie zamiennik pasuje do treści, weź go: widzowie rozpoznają powtarzalne plansze i przewijają.`;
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
export function katalogDoPromptu({ uzycia = null } = {}) {
  return FUNKCJE.map((f) => `- ${f.id} (${f.nazwa}; podnosi: ${f.poprawia.join(", ")}): ${f.daje}. NAGRAJ: ${f.nagraj}.`).join("\n")
    + `\nSCENY Z SZABLONÓW (bez nagrywania, rolka.json -> sceny[] {szablon, start, czas, dane}; to nie są funkcje do pod_funkcje; wybieraj według roli w rolce):\n${szablonyDoPromptu({ uzycia })}`;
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
