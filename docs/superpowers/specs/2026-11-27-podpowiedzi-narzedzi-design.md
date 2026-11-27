# Podpowiedzi i narzędzia we właściwym momencie: projekt

Data: 2026-11-27. Status: do akceptacji.

## Po co

Panel działa, nic nie przeszkadza. Cel: żeby prowadząca (klientka, właścicielka gabinetu, nie montażystka) na każdym etapie rolki wiedziała, gdzie jest i co zrobić dalej, oraz żeby narzędzia montażu same się jej pokazywały wtedy, kiedy mają sens na jej konkretnym filmie, z wyjaśnieniem dlaczego. Dziś wiedza o narzędziach jest w katalogu funkcji (`scripts/katalog-funkcji.mjs`), w raportach skryptów i w głowie autora; w panelu są listy przycisków („✨ Narzędzia ujęcia”) i stałe karty „Co tu robisz / Po co”.

## Cele

1. **„Teraz: …”**: na każdym etapie jedno zdanie, co zrobić teraz i po co, liczone ze stanu rolki (nie stały tekst kroku).
2. **Podpowiedzi narzędzi z kontekstu**: „W tym ujęciu widać wkładkę, a mówisz o niej w 3,6 s: możesz ją obrysować”. Każda podpowiedź mówi: co, gdzie (ujęcie, sekunda), dlaczego tu, co się stanie po kliknięciu i ile to potrwa.
3. **Kiedy narzędzie NIE pasuje**: przy narzędziu, którego nie da się teraz użyć, krótko dlaczego i co nagrać, żeby się dało („Obrys działa, gdy przedmiot widać min. 2 s: nagraj go bliżej”).
4. **Tryb prosty (Claude montuje)**: po montażu karta „Co dodałem i dlaczego” + „Możesz jeszcze…” (maks. 3, przycisk „Dodaj”).
5. **Tryb zaawansowany**: podpowiedzi przy konkretnych ujęciach i w krokach, przycisk „Dodaj”; w „✨ Narzędzia ujęcia” narzędzia pasujące do tego ujęcia na górze, z powodem.

## Poza zakresem

- Zmiany w tym, jak autopilot podejmuje decyzje, i w jakości montażu.
- Przyspieszanie renderów i kontroli (osobny temat).
- Nowe wywołania Claude: podpowiedzi liczą się regułami w kodzie, za darmo i od razu.
- Przebudowa liczby kroków i układu trybów.

## Czego nie chcemy (porażka, nawet jeśli działa)

- Zasypania podpowiedziami: w trybie prostym maks. 3 naraz, „Nie teraz” zapamiętane dla rolki.
- Podpowiedzi sprzecznych z zasadami: montaż naturalny nie dostaje efektownych narzędzi (te same wyłączenia co `scripts/montaz-naturalny.mjs`), nic z twarzą klientki bez zgody, przed/po zawsze z „efekt indywidualny”.
- Podpowiedzi, które po kliknięciu nie zadziałają: narzędzie wymagające brakującego modelu (`stanModeli()` w `scripts/modele.mjs`) pokazuje „wymaga pobrania modelu X (N MB)” zamiast „Dodaj”.
- Technicznych słów w treści (SAM, zoom_na, proxy): mówimy językiem prowadzącej.

## Ograniczenia

- Panel bez zależności (`panel/server.mjs` + `panel/public/` w czystym JS), moduły wspólne dla przeglądarki i Node jak `katalog-funkcji.mjs` (bez importów Node, ładowane z `/lib/`).
- Wszystko po polsku, styl jak w reszcie panelu, bez długich myślników.
- Działa bez karty graficznej i bez SAM 3: reguły, które potrzebują mapy przedmiotów, po prostu milczą, gdy jej nie ma.
- Kliknięcie „Dodaj” robi to samo, co już umie panel (zmiana `rolka.json` + złożenie + render roboczy, albo istniejący skrypt jako zadanie z paskiem postępu). Bez nowych ścieżek montażu.

## Rozważone drogi

1. **Reguły w kodzie na stanie rolki (wybrana).** Moduł sprawdza, co system już wie (mapa przedmiotów, rozpoznanie nagrań, kwestie, scenariusz, `rolka.json`, raporty skryptów), i zwraca listę podpowiedzi. Darmowe, natychmiastowe, powtarzalne, łatwe do testowania; nowe narzędzie = wpis w katalogu + reguła.
2. Claude pisze podpowiedzi po montażu: ładniejszy język, łapie nietypowe sytuacje, ale kilkadziesiąt sekund i 0,1-0,3 USD na rolkę, wyniki za każdym razem inne.
3. Same stałe opisy „kiedy używać” przy narzędziach: najtańsze, ale nie wie nic o filmie, więc nie odpowiada na „kiedy mogę tego użyć”.

Wybór prowadzącego projekt: droga 1. Podział trybów: wariant C (oba, wg trybu: prosty = Claude decyduje + panel tłumaczy, zaawansowany = prowadząca decyduje przyciskiem).

## Jak to działa

### 1. Moduł reguł `scripts/podpowiedzi.mjs`

Czysty moduł (przeglądarka i Node), wejście: obiekt `stan` złożony przez serwer z tego, co już jest na dysku, wyjście:

```
{
  teraz: { tekst, po_co, akcja? },                 // jedno zdanie na górę ekranu rolki
  dodane: [{ funkcja, gdzie, dlaczego }],          // co dodał Claude (z raportów i pól auto)
  mozesz: [{ id, funkcja, gdzie: { ujecie, t }, dlaczego, efekt, czas, akcja, wymaga? }],
  nie_pasuje: { [funkcja]: { powod, co_nagrac } }  // dla listy narzędzi w trybie zaawansowanym
}
```

- `akcja` to jedno z: `{ typ: "rolka", zmiana }` (łatka na `rolka.json`, potem złożenie i render roboczy jak w `poprawka()` bez Claude) albo `{ typ: "skrypt", skrypt, args }` (istniejący skrypt przez `/api/uruchom`, np. `obiekty-auto --zapisz`, `akcja --zapisz`, `gesty-auto --zapisz`).
- Każda reguła ma: warunek, siłę (do sortowania), wykluczenia (montaż naturalny, brak zgody, brak modelu) i teksty z katalogu funkcji.
- Kolejność `mozesz`: siła reguły, potem rola sceny (hook i nagroda wyżej), potem czas w rolce.

**Reguły na start** (każda odpowiada funkcji z `FUNKCJE`):

| Funkcja | Kiedy pasuje (warunek) | Akcja |
|---|---|---|
| obiekt (obrys/reflektor/aureola) | przedmiot pada w mowie i mapa przedmiotów widzi go w tym ujęciu, ujęcie bez obiektów | skrypt `obiekty-auto --zapisz` |
| kamera_na_przedmiot | przedmiot widoczny, ale mały w kadrze (ramka < ok. 4% kadru) | łatka `zoom_na: {przedmiot, start}` |
| operator | ujęcie z mową do kamery (rozpoznanie: typ mowa / twarz) i `efekty.operator` wyłączone | łatka `efekty.operator: true` |
| krzywa / ciecie_na_akcji | długie ujęcie bez mowy (> ok. 6 s) albo powtarzalny ruch | skrypt `akcja --zapisz` albo łatka `krzywa: "efekt"` |
| zajawka | jest ujęcie z efektem końcowym albo przed/po, `efekty.zajawka` wyłączone | łatka `efekty.zajawka: true` |
| przed_po | są materiały przed i po (scenariusz albo rozpoznanie), brak sceny przed-po | łatka: scena `przed-po` |
| gest | wykryte machnięcie/pstryk na końcu ujęcia (cache gestów), przejście nie ręczne | skrypt `gesty-auto --zapisz` |
| tekst_za_postacia | hook z mową do kamery, spokojne tło, brak takiej sceny | skrypt `wytnij-tlo` + łatka sceny |

Lista jest początkiem; dopisanie reguły nie wymaga zmian w panelu.

### 2. Katalog funkcji

`FUNKCJE` w `scripts/katalog-funkcji.mjs` dostaje dwa pola: `kiedy` (jedno zdanie po ludzku, kiedy narzędzie ma sens) i `nie_pasuje` (krótko, czego zwykle brakuje). Pozostałe pola (`daje`, `nagraj`) już są. Teksty podpowiedzi składają się z tych pól i konkretów z reguły (ujęcie, sekunda, nazwa przedmiotu).

### 3. Serwer

`GET /api/projekt/<p>` dokłada do odpowiedzi to, czego reguły potrzebują, a czego dziś nie zwraca: podsumowanie mapy przedmiotów (`kompozycja/przedmioty.json`), raport `obiekty-auto.json`, wykryte gesty (cache), stan modeli (`stanModeli()`, w pamięci). Nowa trasa `POST /api/projekt/<p>/podpowiedz/<id>`: wykonuje `akcja` podpowiedzi (łatka + złożenie + render roboczy albo skrypt jako zadanie), zwraca zadanie. „Nie teraz” zapisuje się w `kompozycja/podpowiedzi.json` (`pominiete: [id]`), żeby nie wracało.

### 4. Tryb prosty (`panel/public/prosty.js`, ekran rolki)

```
[✓ Wrzuć nagrania] [● Claude montuje] [ Obejrzyj i pobierz ]
Teraz: obejrzyj wersję roboczą i powiedz, co poprawić. Potem „Zrób wersję końcową”.

┌ film ┐   🪄 Co dodał Claude
│      │   • Obrys wkładki w 3,6 s: mówisz o niej, a widać ją w kadrze
│      │   • Operator kamery w ujęciach z mową: twarz zostaje w kadrze
└──────┘   ✨ Możesz jeszcze
           • Najazd na wkładkę w 7,2 s (jest mała w kadrze) [Dodaj ~1 min] [Nie teraz]
           • Zajawka efektu na start (pierwsza sekunda zatrzymuje kciuk) [Dodaj] [Nie teraz]
```

- „Teraz” zastępuje ogólny opis kroku: przed nagraniami („Nagraj materiały z listy, zacznij od M1…”), w trakcie montażu („Claude układa rolkę, ok. N min”), po montażu, przed finałem (blokady: zgoda, kontrola), po finale (opis, publikacja).
- „Dodaj” = akcja podpowiedzi, potem nowa wersja robocza; karta pokazuje postęp jak inne zadania.

### 5. Tryb zaawansowany (`panel/public/app.js`)

- Karta „💡 Co tu robisz” w każdym kroku dostaje dynamiczne „Teraz: …” obok stałego tekstu z `PODPOWIEDZI`.
- Krok Nagrania: przy ujęciu znaczek „💡 2 podpowiedzi”, po kliknięciu lista z „Dodaj”.
- „✨ Narzędzia ujęcia”: na górze narzędzia pasujące do tego ujęcia z powodem; pozostałe zwinięte z „nie pasuje teraz: <powód>, nagraj: <co>”.
- Przełącznik „Podpowiedzi” w ⚙ Opcje (już jest) wyłącza też te nowe.

### 6. Testy

- Testy reguł na stałych danych (stan rolki z wkładką: przedmioty, rozpoznanie, rolka) w `node --test`: która podpowiedź wychodzi, gdzie, dlaczego; wykluczenia (naturalny, brak zgody, brak modelu); limit 3 i „Nie teraz”.
- Na żywo: rolka z wkładką w obu trybach, jedno „Dodaj” każdego typu (łatka i skrypt) i sprawdzenie, że powstaje wersja robocza.

## Zostawione budowniczemu

- Dokładne progi (wielkość przedmiotu, długość ujęcia, siła reguł) i brzmienie zdań, w ramach zasad wyżej.
- Wygląd kart i znaczków w stylu obecnego panelu.
- Jak dokładnie złożyć `stan` po stronie serwera (z istniejących plików, bez nowych analiz).

## Decyzje po recenzji (moje, do sprawdzenia przy czytaniu)

1. **„Dodaj” zmienia tylko to miejsce, którego dotyczy podpowiedź.** Skrypty, które dziś działają na całą rolkę (`obiekty-auto`, `gesty-auto`, `akcja`), dostają filtr `--ujecie N` (i `--t` dla konkretnej chwili): liczą to samo co dziś, zapisują tylko wskazane miejsce, nie ruszają innych wpisów `auto`. To filtr na istniejącej ścieżce, nie nowa ścieżka montażu. Bez tego limit 3 i „Nie teraz” nie miałyby sensu.
2. **Po „Dodaj”: tryb prosty = złożenie + render roboczy** (jak `poprawka()`), **tryb zaawansowany = tylko złożenie**: zmiana widać od razu w podglądzie na żywo w edytorze, render prowadząca robi sama, kiedy chce.
3. **„Co dodał Claude” z prawdziwego śladu, nie z domysłów.** Serwer przy każdym zakończonym zadaniu autopilota i asystenta porównuje `rolka.json` sprzed i po (kopię robi przed startem zadania) i dopisuje różnice do `kompozycja/zmiany-claude.json` (pole, ujęcie, kiedy, zadanie). Karta pokazuje tylko to, co jest w tym pliku albo ma `auto: true` z raportów skryptów. Decyzje autopilota się nie zmieniają; to księgowość panelu.
4. **Akcja może mieć kilka kroków**: `akcja: { kroki: [ {typ: "skrypt", …}, {typ: "rolka", …} ] }`, kolejny krok tylko po udanym poprzednim (np. „tekst za postacią”: najpierw wycięcie tła, potem scena).
5. **„Dodaj” jest zablokowane, gdy dla tej rolki trwa zadanie autopilota albo Claude** (ten sam warunek co `sprawdzZadanieAutopilota`): przycisk szary z opisem „Claude pracuje nad rolką, spróbuj po zakończeniu”. Serwer odrzuca akcję z błędem 409 w tej samej sytuacji.
6. **Brak mapy przedmiotów (komputer bez karty graficznej)**: gdy w mowie albo scenariuszu pada przedmiot z katalogu, a mapy nie ma, wychodzi jedna podpowiedź „🔎 Sprawdź, co widać w nagraniach” z czasem (na procesorze kilka minut), akcja `mapa-przedmiotow` (bez `--auto`). Po niej pojawiają się podpowiedzi przedmiotów.
