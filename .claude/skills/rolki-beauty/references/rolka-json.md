# rolka.json: ściąga pól

`kompozycja/rolka.json` opisuje montaż. `npm run zloz -- <p>` robi z niego `index.html` (nie edytuj go ręcznie). Czasy w sekundach. `od`/`do` = fragment pliku źródłowego, `start`/`czas` w scenach = czas rolki. Ścieżki względem folderu rolki. Brak pola = domyślne / wyłączone. Szczegóły działania: `docs/MONTAZ.md`; szablony scen i ich pola `dane`: `04_SZABLONY_HF/README.md`. Nie czytaj `scripts/zloz.mjs`, żeby poznać pola: wszystko jest tutaj.

## Rolka (góra pliku)

| Pole | Wartość |
|---|---|
| `tytul`, `kategoria` | tekst; kategoria: brwi, rzesy, twarz, podologia… |
| `ujecia` | lista ujęć A-roll po kolei (niżej) |
| `sceny` | nakładki i plansze z szablonów (niżej) |
| `napisy` | napisy z mowy (niżej) |
| `voiceover` | `{src, start, od, glosnosc}` mowa pod całością (`od` = start w pliku); w vlogu naturalnym rodzaju lektor `{src: "audio/lektor_ciety.wav", start: 0}` |
| `muzyka` | `{src, glosnosc}` tylko z licencją, inaczej `null` |
| `efekty` | `{nazwa: true/false}` (niżej) |
| `montaz` | `"naturalny"` = jak u vlogerki (zloz sam upraszcza sceny i efekty), brak = reklamowy |
| `format` | numer formatu; `12` = vlog naturalny (ustawia `vlog-naturalny`), `11` = vlog w rytmie muzyki |
| `vlog` | `{rodzaj: dzien\|lektor\|opowiesc, dlugosc_cel, utworzono, naturalny: true}` (ustawia `vlog-naturalny`; panel pokazuje po tym kartę vloga); w rytmie muzyki inne pola (`vlog.mjs`); nie wpisuj ręcznie |
| `styl` | id zestawu z `02_BRAND/style/` (brak = marka) |
| `ruch` | klasyczny \| miekki \| elegancki \| sprezysty \| dynamiczny |
| `zajawka` | `{src, od, kadr}` własne 0,8 s efektu na start (gdy `efekty.zajawka`) |
| `znaczniki` | `[{id, t, tekst, stan: "do zrobienia"\|"zrobione", autor, waga, propozycja, zaakceptowany}]` |
| `watermark`, `debug_safe_zone`, `glosnosc` | znak wodny, nakładka stref IG (final odmówi), głośność całości |

## Ujęcie (`ujecia[]`)

Wideo: `{src: "proxy/M3_x.mp4", od, do}`. Zdjęcie: `{src: "raw/po.jpg", czas}`. Plansza: `{kolor: "#E9D9CF", czas, etykieta}`.

| Pole | Wartość |
|---|---|
| `przejscie_po` | ciecie, przenikanie, zoom, przyciemnienie, swiatlo, flash, swipe, swipe_gora, whip, fala, ostrosc, przez_postac (wymaga `wyciete/<klip>.webm`), przez_przedmiot |
| `przejscie_kierunek` | whip: lewo \| prawo \| gora \| dol (brak = z ruchu) |
| `przejscie_obiekt` | id obiektu dla przez_przedmiot |
| `przejscie_recznie` | true = AI (przejscia, gesty-auto) nie rusza |
| `dzwiek` | true = dźwięk z nagrania (mowa w ujęciu); `glosnosc` (w montażu naturalnym dźwięk idzie osobnymi kawałkami z wyciszeniem 25 ms) |
| `dzwiek_wczesniej` | s, J-cut: dźwięk wchodzi przed obrazem |
| `tempo` | 2 = 2x szybciej (bez dźwięku) |
| `krzywa` | "efekt" \| "rozped" \| "hamowanie" \| `[[t, tempo], …]` (t od `od`, tempo 0,5-4) |
| `skala` | stałe powiększenie (1,08 maskuje skok; w montażu naturalnym kawałki `segmenty` dostają skalę 1, bez przybliżeń) |
| `segmenty` | `[[od, do], …]` mikrocięcia jednej kwestii |
| `kwestia` | "M1.1" kwestia z `napisy/kwestie.json` |
| `przebitki` | `[{src, od, start, czas, tempo}]` obraz nad głosem, `start` od początku ujęcia, `czas` = na ekranie, `tempo` (opcjonalne, 0,25-8, zwykle 2-3) = przyspieszenie, z pliku idzie `czas × tempo` s |
| `kadr` | `{x, y, skala}` stały kadr; albo `{twarz: "oczy"}` / `{przedmiot: "stopa"}` (skala sama) |
| `zoom_na` | `{x, y, skala, start, czas}` najazd; albo `{twarz: "brwi", start}` / `{przedmiot: "wkładka", start}` |
| `operator_na` | "dłoń" = operator kamery prowadzi przedmiot (z `efekty.operator`) |
| `stopklatka` | `{czas}` ostatnia klatka stoi (w vlogu naturalnym lektora wypełnia lukę, gdy zabrakło ujęć) |
| `sledzenie` | `[{plik \| twarz \| obiekt, element: kolko\|punkt\|strzalka\|etykieta, tekst, start, czas}]`; twarz: `{element: "proporcje", strona: obie\|lewa\|prawa, etykiety}`, `{element: "obrys", twarz: brwi\|brew_lewa\|brew_prawa\|rzesy}` |
| `obiekty` | `[{id, efekt: reflektor\|poswiata\|tekst_za\|obrys\|aureola\|iskry, tekst, tekst_y, sila, start, czas, auto}]` id z `npm run obiekt` / `obiekty-auto` |
| `napisy_na` | `[{plik, tekst, start, czas}]` napis na powierzchni (`scripts/plaszczyzna.py`) |
| `foley` | `[{typ: peseta\|szczoteczka\|spray\|stukniecie\|szelest\|puder, start, glosnosc}]` |
| `akcja`, `vlog`, `grupa` | ustawiają skrypty (akcja, vlog); nie wpisuj ręcznie |

Kotwice twarzy: brwi, brew_lewa/prawa_poczatek/luk/koniec/srodek, oczy, rzesy_lewa/prawa, oko_lewa/prawa_dol, nos, usta, czolo, broda, twarz. Przedmioty po polsku: wkładka, but, stopa, dłoń, krem, serum, pęseta, pędzel, pilnik, frezarka, głowica, nożyczki, paznokcie, brwi, zegarek… (inne po angielsku). Co widać w nagraniach: sekcja „Co widać” w `kompozycja/karta-rezyserska.md` albo `kompozycja/przedmioty.json`.

## Scena (`sceny[]`)

`{szablon, start, czas, dane: {…}, media: {slot: "raw/plik.jpg"}, media_od, y}` (`media_od` = start w pliku wideo). Szablony: hook-tytul, tekst-animowany (efekt: pojawianie\|maszyna\|przekreslenie+nowy\|marker\|kolko\|licznik\|wyskok; pozycja gora\|srodek\|dol), tekst-natywny, tekst-za-postacia, przed-po (media przed/po; tryb wipe\|luk…; zawsze „efekt indywidualny”), lista-krokow, lower-third, cena-oferta, cena-za-postacia, cta-koncowe, ig-obserwuj, ozdobniki, kino, zdjecie-3d, glebia-tla, efekt-ae, animacja-lottie, vlog-godzina, przejscie-flash, przejscie-swiatlo, watermark, z rejestru HyperFrames: pytanie-dm, hook-podmiana, liczba-kontekst, notatka-telefon, lista-ptaszki, opinia-klientki (tylko prawdziwe opinie), zaznacz-detal, dymek, stopklatka-kolaz, przejscie-atrament, przejscie-kreski, mit-fakt, odpowiedz-komentarz, cta-komentarz, cta-zapisz, rehook-postep, czas-zabiegu (rola, kiedy i pola wszystkich scen: `scripts/katalog-funkcji.mjs` `SZABLONY_SCEN`), własne `moj-*`. Pola `dane` każdego szablonu: `04_SZABLONY_HF/README.md` i nagłówek pliku w `04_SZABLONY_HF/compositions/`. `*słowo*` w tekście = akcent.

## Napisy (`napisy`)

| Pole | Wartość |
|---|---|
| `wlacz` | true/false |
| `plik`, `zrodlo` | transkrypcja i plik, z którego jest (voiceover albo klip) |
| `zrodla` | `{"proxy/M1_x.mp4": "napisy/slowa/M1_x.json", …}` napisy z kilku nagrań (ustawia `dopasuj-kwestie`) |
| `styl` | styl napisów (brak = `02_BRAND/caption-skin.json`); `vlog` w montażu naturalnym |
| `wyroznij` | słowa w kolorze akcentu |
| `od`, `do` | okno napisów w czasie rolki |
| `od_dolu` | odległość od dołu (px), domyślnie 620 |
| `slow_w_grupie`, `frazy` | ile słów naraz / true = grupowanie fraz |
| `nacisk` | false = bez reakcji na głos |
| `przesuniecie` | s, przesunięcie całości |

## Efekty (`efekty`)

wytnij_cisze, zajawka, bodziec, punch_in, emoji, dzwieki, wycisz_muzyke, pasek_postepu, zapetlenie, operator (wirtualny operator kamery), rozmycie_ruchu, ambient (+ `ambient_glosnosc`), `tlo_z_nagran` (tylko montaż naturalny: ciągłe tło pomieszczenia z najcichszych miejsc własnych nagrań, brak ciszy = zwykły ambient; ustawia `vlog-naturalny`), czysty_glos, korekta_obrazu, kadr_auto, odszumianie_ai, `usun_muzyke` (false = zostaw muzykę, która grała w gabinecie w nagraniu; domyślnie normalizuj ją wycina, `docs/MONTAZ.md` > Rozdzielanie dźwięku), grading.

## Przykład

```json
{
  "tytul": "Wkładka formowana", "kategoria": "podologia",
  "ujecia": [
    { "src": "proxy/M1_mowa.mp4", "od": 0.2, "do": 3.1, "dzwiek": true, "kwestia": "M1.1", "przejscie_po": "whip" },
    { "src": "proxy/M4_nagrzewanie.mp4", "od": 0.5, "do": 5.1, "tempo": 2, "zoom_na": { "przedmiot": "wkładka", "start": 1 } },
    { "src": "proxy/M7_gotowa.mp4", "od": 0, "do": 3, "obiekty": [{ "id": "o1", "efekt": "obrys", "start": 0.3, "czas": 1.5 }] }
  ],
  "sceny": [{ "szablon": "hook-tytul", "start": 0, "czas": 2, "dane": { "tekst": "Cały dzień *na nogach*?" } }],
  "napisy": { "wlacz": true, "zrodla": { "proxy/M1_mowa.mp4": "napisy/slowa/M1_mowa.json" } },
  "efekty": { "wytnij_cisze": true, "zajawka": true, "dzwieki": true, "operator": true }
}
```
