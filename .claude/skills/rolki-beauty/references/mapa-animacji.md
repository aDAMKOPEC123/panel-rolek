# Mapa animacji: zdarzenie reżyserii → czym je zrobić

Zdarzenia z `scenariusz[].rezyseria.zdarzenia` (typy z `TYPY_ZDARZEN` w `scripts/rezyseria-montazu.mjs`) realizujesz w tej kolejności:
1. **pole ujęcia albo efekt** w `rolka.json` (najtańsze, zgodne ze stylem ruchu marki),
2. **gotowy szablon** z `04_SZABLONY_HF/compositions` (pola: `04_SZABLONY_HF/README.md`),
3. **własny szablon `moj-*`**, który już istnieje (przeczytaj `<title>` i komentarz na górze pliku),
4. **blok z katalogu HyperFrames**: `npx hyperframes catalog --query "<po angielsku>" --json` (skill `/hyperframes-registry`), przerobiony na szablon w stylu projektu,
5. **nowy `moj-<id>.html`** dopiero wtedy, gdy nic wyżej nie pasuje.

Sceny według ról (hook, rehook, wartość, porównanie, cena, dowód, CTA, przejście) i podpowiedź, które szablony powtarzały się w ostatnich rolkach, agenci dostają z `katalogDoPromptu({ uzycia })` (`scripts/katalog-funkcji.mjs`, `scripts/uzycia-szablonow.mjs`).

Zawsze: jeden efekt z uzasadnieniem zamiast kilku ozdobników, tekst w safe zone, ruch przez role `RUCH.we|wy|ak|pl`, a nie nazwy krzywych. W montażu naturalnym (`montaz: "naturalny"`) plansze marki i efekty AE zamień na `tekst-natywny` i cięcia.

| typ zdarzenia | pierwszy wybór | gdy nie pasuje |
|---|---|---|
| `typografia` (słowo, hasło na ekranie) | krótki tekst na macie/blacie/wkładce: `napisy_na` (`python scripts/plaszczyzna.py`, automat w `obiekty-auto`), `tekst-animowany` (`efekt` pojawianie / marker / kolko / wyskok / maszyna), w hooku `hook-tytul` albo `hook-podmiana` (jedno słowo się podmienia), mit do obalenia: `mit-fakt` | `tekst-za-postacia` (po `wytnij-tlo`), `efekt-ae` (`efekt` swiatlo = połysk / smuga = rozmycie ruchu / tekst3d / akwarela / glebia), obiekt z `efekt: tekst_za` |
| `dane` (liczba, cena, wynik ze źródła) | `tekst-animowany` z `efekt: licznik` albo `liczba-kontekst` (liczba na cały ekran, potem zdanie), czas wizyty: `czas-zabiegu`, lista: `lista-krokow`, `lista-ptaszki`, `notatka-telefon`, cena: `cena-oferta`, `cena-za-postacia`, prawdziwa opinia: `opinia-klientki` | blok wykresu z katalogu (`chart`, `counter`) |
| `grafika` (strzałka, obrys, wskazanie detalu) | `sledzenie` ujęcia (`kolko`, `strzalka`, `etykieta`, przy twarzy `proporcje`, `obrys`), `obiekty` z `reflektor` / `poswiata` (automat `npm run obiekty-auto -- <p> --zapisz` sam daje obrys / reflektor / aureolę / iskry / etykietę na słowie z nazwą przedmiotu; efekty ręcznie: `obiekty: [{id, efekt: obrys|aureola|iskry|reflektor|tekst_za}]`; ręcznie wskazujesz słowem: `npm run obiekt -- <p> <klip> --tekst "pęseta" --t <s>`, gdy są wagi SAM 3, inaczej punktem z klatki) | `zaznacz-detal` (odręczne kółko, strzałka, podkreślenie w punkcie x,y), `efekt-ae` (`ramka`, `strzalka` do punktu x,y, `brokat` = iskry), `animacja-lottie` |
| `kamera` (najazd, kadr, dynamika) | `zoom_na`, `kadr` (także `{przedmiot: "wkładka"}` z mapy przedmiotów), `stopklatka`, `efekty.operator` (+ `operator_na`: przedmiot), `punch_in`, tempo: `krzywa` (efekt / rozped / hamowanie); przy stopklatce scena `stopklatka-kolaz` | `zdjecie-3d` (zdjęcie), `glebia-tla` (przesuw ostrości), `npm run zwolnij` (slow motion) |
| `przejscie` | `przejscie_po` (ciecie, whip, fala, ostrosc, przez_postac, przez_przedmiot + `przejscie_obiekt`…) albo `npm run przejscia`; gest na końcu ujęcia: `npm run gesty-auto` | `przejscie-atrament`, `przejscie-kreski`, `przejscie-swiatlo`, `przejscie-flash` jako scena na cięciu (start = cięcie − czas/2) |
| `wideo` (przebitka, ujęcie) | `przebitki` ujęcia z mową albo osobne ujęcie, `tempo` dla nudnych fragmentów | `node scripts/szukaj-ujec.mjs <p> "opis kadru"` / `dopasuj-ujecia`, inaczej nazwij, co dograć |
| `zdjecie` | ujęcie ze zdjęciem (`kadr`, `zoom_na`), `zdjecie-3d`, przed/po: `przed-po` | kolaż z bloku katalogu |
| `komentarz` (pytanie klientki, komentarz) | pytanie klientki: `pytanie-dm`, prawdziwy komentarz widza: `odpowiedz-komentarz`, myśl przy osobie: `dymek`, dalej `tekst-natywny` albo `moj-*` karta komentarza z podpisem „Komentarze ilustracyjne” | blok social z katalogu (bez nazwisk, awatarów i liczby reakcji, jeśli materiał nie jest rzeczywisty) |
| `interfejs` (ekran, wyszukiwarka, aplikacja) | nagranie ekranu jako ujęcie z `kadr` / `zoom_na` | blok UI z katalogu, oryginalna oprawa |
| `dzwiek` | `foley`, `dzwiek_wczesniej` (J-cut), `efekty.dzwieki`, `efekty.ambient` | plik z `03_BIBLIOTEKA/sfx` z licencją |
| rehook w środku rolki | `rehook-postep` („krok 2 z 3”, „efekt za chwilę”) | `tekst-animowany` |
| CTA (koniec) | `cta-koncowe` (zapis, adres), `cta-komentarz` (słowo w komentarzu, wysyłka w DM), `cta-zapisz` (rolka-ściąga), `ig-obserwuj` | `tekst-natywny` w montażu naturalnym |
| `inne` | najbliższy typ z tabeli | nowy `moj-*` |

## Nowa animacja `moj-<id>.html`
- Jeden `.clip`, zmienne przez `data-*`, safe zone przez `var(--safe-*)`, kolory i fonty tylko ze zmiennych marki, linia `var RUCH = ...` przed pierwszym `gsap.timeline(` (wzór w każdym szablonie).
- Na górze pliku komentarz HTML: `<id>: co robi`, typ zdarzenia z tabeli i pola (jak w `moj-zlota-brew.html`), żeby następna rolka mogła jej użyć ponownie zamiast pisać nową.
- `cd 04_SZABLONY_HF && npx hyperframes lint --include-unmounted`, potem złóż rolkę i obejrzyj 3 klatki animacji (wejście, środek, wyjście: `npx hyperframes snapshot --at ...`). Popraw, zanim zgłosisz montaż.
