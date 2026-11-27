# Podpowiedzi i narzędzia we właściwym momencie: plan wykonania

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prowadząca na każdym etapie rolki widzi „Teraz: …”, a narzędzia montażu podpowiadają się same przy konkretnym ujęciu i sekundzie, z powodem i przyciskiem „Dodaj” (tryb prosty: „Co dodał Claude” + „Możesz jeszcze”, tryb zaawansowany: przy ujęciach i w „Narzędziach ujęcia”).

**Architecture:** Czysty moduł reguł `scripts/podpowiedzi.mjs` liczy podpowiedzi ze stanu rolki składanego przez serwer z plików, które już są (rolka.json, .zloz.json, przedmioty.json, raporty skryptów, stan modeli). Serwer zwraca wynik w danych projektu i wykonuje akcję podpowiedzi (łatka rolka.json albo istniejący skrypt, kroki po kolei). Ślad „co dodał Claude” = różnica rolka.json przed i po zadaniu Claude.

**Tech Stack:** Node 22+ (ESM, bez zależności), `node --test`, panel w czystym JS (`panel/public/*.js`), po polsku.

**Spec:** `docs/superpowers/specs/2026-11-27-podpowiedzi-narzedzi-design.md`

## Global Constraints

- Bez nowych wywołań Claude i bez nowych analiz: reguły tylko czytają istniejące pliki.
- Moduły wspólne (podpowiedzi, zmiany-rolki, katalog) bez importów Node: panel ładuje je z `/lib/`, testy z Node.
- Wszystkie teksty po polsku, językiem prowadzącej, bez nazw technicznych (SAM, zoom_na, proxy) i bez długich myślników.
- Tryb prosty: maks. 3 podpowiedzi naraz; „Nie teraz” zapamiętane w `kompozycja/podpowiedzi.json` (`pominiete: [id]`).
- Montaż naturalny (`rolka.montaz === "naturalny"`): bez podpowiedzi `obiekt`, `tekst_za_postacia`, `gest`.
- Narzędzie bez wymaganego modelu: zamiast akcji pole `wymaga: { model, nazwa, rozmiarTxt }` i w UI „wymaga pobrania modelu …”.
- „Dodaj” zablokowane (serwer: 409), gdy dla rolki trwa zadanie autopilota albo Claude.
- Po „Dodaj”: tryb prosty = złożenie + render roboczy; tryb zaawansowany = tylko złożenie.
- Id podpowiedzi stałe: `${funkcja}:${ujecie}:${t}` (ujęcie 1-based, `t` z 1 miejscem po przecinku, `-` gdy brak), np. `kamera_na_przedmiot:4:7.2`, `operator:-:-`.

## Review Focus

1. Rolka bez `.zloz.json` (nigdy nie złożona) albo bez słów (brak mowy): reguły słów milczą, reszta działa, nic nie rzuca wyjątku. Test w Task 2.
2. Rolka, w której prowadząca sama włączyła efekt przed autopilotem: „Co dodał Claude” go nie pokazuje. Test w Task 3.
3. Kliknięcie „Dodaj” na podpowiedź, która po odświeżeniu już nie istnieje (np. ktoś usunął ujęcie): serwer odpowiada 404 „Ta podpowiedź jest już nieaktualna”, nic nie zmienia. Test w Task 5.
4. `--ujecie N` spoza zakresu albo ujęcie bez kandydatów: skrypt kończy się spokojnie z „· Brak propozycji dla ujęcia N”, rolka.json bez zmian. Weryfikacja w Task 4.
5. Rolka z montażem naturalnym i bez zgody na wizerunek: podpowiedzi wykluczone zgodnie z ograniczeniami, „Teraz” mówi o zgodzie przed finałem. Test w Task 2.

---

### Task 1: Testy i pola katalogu `kiedy`, `nie_pasuje`

**Files:**
- Modify: `package.json` (skrypt `"test": "node --test tests/"`)
- Modify: `scripts/katalog-funkcji.mjs` (pola w `FUNKCJE`)
- Create: `tests/katalog-funkcji.test.mjs`

**Interfaces:**
- Produces: każda funkcja używana przez reguły (`obiekt`, `kamera_na_przedmiot`, `operator`, `krzywa`, `zajawka`, `przed_po`, `gest`, `tekst_za_postacia`) ma `kiedy: string` i `nie_pasuje: string`; nowy wpis `mapa_przedmiotow` (ikona 🔎, nazwa „Sprawdź, co widać w nagraniach”, `kiedy`, `daje`, `nagraj: ""`).

- [ ] **Step 1: Test** `tests/katalog-funkcji.test.mjs`: `test("funkcje reguł mają kiedy i nie_pasuje")` sprawdza, że dla listy 8 id + `mapa_przedmiotow` wpis istnieje, a `kiedy` i `nie_pasuje` (poza mapą) to niepuste napisy bez znaku `—`.
- [ ] **Step 2:** `npm test` → FAIL (brak pól).
- [ ] **Step 3:** Dopisz pola w `FUNKCJE` (jedno zdanie każde, językiem prowadzącej), dodaj `"test"` do `package.json`. Jeśli id `przed_po` / `gest` / `obiekt` mają w katalogu inne nazwy, użyj istniejących id i zaktualizuj listę w teście.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `Katalog funkcji: kiedy pasuje i czego brakuje; testy node --test`.

### Task 2: Moduł reguł `scripts/podpowiedzi.mjs`

**Files:**
- Create: `scripts/podpowiedzi.mjs`
- Create: `tests/podpowiedzi.test.mjs`, `tests/dane/stan-wkladka.json` (stan złożony z rolki z wkładką: rolka, zloz {slowa, ujecia}, przedmioty.klipy z `pole`, raporty, modele)
- Modify: `scripts/mapa-przedmiotow.mjs` (`odcinki()` dopisuje `pole`: mediana udziału ramki w kadrze z klatek odcinka)

**Interfaces:**
- Consumes: `FUNKCJE` (Task 1), `przedmiotZeSlowa` z `katalog-funkcji.mjs`.
- Produces:
  - `podpowiedziRolki(stan, { pominiete = [] } = {}) -> { teraz, dodane, mozesz, nie_pasuje }`
  - `stan = { rolka, zloz: {slowa:[[tekst,start,end]], ujecia:[{i, rolka, src, start, dur, od, tempo}]} | null, przedmioty: {klipy:{[src]:{odcinki:[{pojecie,nazwa,od,do,max,pole}]}}} | null, raporty: { obiektyAuto, gestyAuto }, rozpoznanie, modele: [{id, stan, nazwa, rozmiarTxt}], zmianyClaude: [{opis, pole, ujecie}], pliki: {raw, render, final}, pola (brief), trwaZadanie: bool, maMape: bool }`
  - element `mozesz`: `{ id, funkcja, ikona, nazwa, gdzie: {ujecie, t} | null, dlaczego, efekt, czas, akcja: {kroki:[{typ:"rolka", zmiany:[{sciezka:[...], wartosc} | {sciezka:[...], dopisz}]} | {typ:"skrypt", skrypt, args}]}, wymaga? }`
  - `teraz`: `{ tekst, po_co }`; `dodane`: `[{ nazwa, gdzie, dlaczego }]`; `nie_pasuje`: `{ [funkcja]: { powod, co_nagrac } }`

- [ ] **Step 1: Testy** w `tests/podpowiedzi.test.mjs` na `stan-wkladka.json`:
  - `obiekt w chwili słowa`: jest `mozesz` z `funkcja: "obiekt"`, `gdzie.ujecie` = ujęcie, w którym pada „wkładka” i mapa ją widzi, `akcja.kroki[0]` = `{typ:"skrypt", skrypt:"obiekty-auto", args:[<projekt>, "--zapisz", "--ujecie", "<N>"]}` (projekt wstawia serwer: w module `args` bez projektu, serwer dokleja na początek).
  - `kamera dla małego przedmiotu`: przedmiot z `pole < 0.04` w ujęciu → `kamera_na_przedmiot`, łatka `["ujecia", idx, "zoom_na"]` = `{przedmiot: <nazwa>, start: <s od początku ujęcia>}`.
  - `operator przy mowie`: ujęcie z `dzwiek: true` albo `kwestia` i `efekty.operator` ≠ true → jedna podpowiedź `operator:-:-`, łatka `["efekty","operator"]` = true.
  - `krzywa dla długiego zabiegu`: wideo bez mowy, `do - od > 6`, bez `krzywa`/`tempo≠1`/`segmenty` → łatka `krzywa: "efekt"`.
  - `wykluczenia naturalny`: `rolka.montaz = "naturalny"` → brak `obiekt`, `tekst_za_postacia`, `gest`.
  - `brak modelu`: `modele` bez `sam2` w stanie „jest” → podpowiedź `obiekt` ma `wymaga.model === "sam2"`.
  - `pominiete`: id na liście `pominiete` nie wraca.
  - `bez zloz`: `zloz: null` → brak wyjątku, brak podpowiedzi zależnych od słów.
  - `brak mapy`: `maMape: false` i w scenariuszu albo słowach pada przedmiot → jedna podpowiedź `mapa_przedmiotow:-:-` (skrypt `mapa-przedmiotow`, args `[]`).
  - `teraz`: brak `pliki.raw` → tekst zawiera „Wgraj nagrania”; montaż jest, twarz klientki „tak” bez zgody → „zgod”; `trwaZadanie` → „Claude”.
  - `kolejność`: `mozesz` posortowane malejąco po sile reguły, przy remisie po czasie w rolce.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Zaimplementuj w `scripts/podpowiedzi.mjs` reguły z tabeli spec (obiekt, kamera_na_przedmiot, operator, krzywa, zajawka, przed_po, gest, tekst_za_postacia) + `mapa_przedmiotow`. Progi: mała ramka `pole < 0.04`, długie ujęcie `> 6 s` źródła, przedmiot w chwili słowa = ujęcie na ekranie od `start - 0.15` do `start + 0.5` (jak `obiekty-auto`). Siła: obiekt 5, kamera 4, zajawka 4, przed_po 4, tekst_za_postacia 3, operator 3, krzywa 2, gest 2, mapa 6. `czas`: łatki „ok. 1 min” (złożenie + render roboczy), obiekty-auto „ok. 2 min”, mapa „kilka minut” bez karty, „ok. 2 min” z kartą (pole `maKarte` w stanie). Wymagane modele: obiekt → `sam2` i (`maMape` albo `sam3`), gest → `dlonie`, mapa → `sam3`. `przed_po`: pliki z `rozpoznanie.pliki[].przed_po` „przed” i „po”, łatka `dopisz` do `["sceny"]`: `{szablon:"przed-po", start: <koniec ujęć - 3>, czas: 3, dane:{tryb:"wipe", dopisek:"efekt indywidualny"}, media:{przed, po}}`. `tekst_za_postacia`: ujęcie 1 z mową, brak sceny `tekst-za-postacia` → kroki: `{typ:"skrypt", skrypt:"wytnij-tlo", args:[<src>]}`, potem `dopisz` sceny `{szablon:"tekst-za-postacia", start:0, czas: min(2.5, dur), dane:{tekst: <hook z scenariusz.hooki wybrany albo tytul>}, media:{tlo:<src>, wyciete:"wyciete/<base>.webm"}}`. `dodane`: z `zmianyClaude` + wpisy `auto` w `obiekty` / `sledzenie` / `przejscie_ai`. `teraz`: etapy w kolejności: brak nagrań, trwa zadanie, nagrania bez ujęć, montaż bez aktualnego renderu, brak zgody przy twarzy klientki, final gotowy bez publikacji, opublikowana.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit `Podpowiedzi narzędzi: moduł reguł`.

### Task 3: Ślad zmian Claude `scripts/zmiany-rolki.mjs`

**Files:**
- Create: `scripts/zmiany-rolki.mjs`, `tests/zmiany-rolki.test.mjs`
- Modify: `panel/server.mjs` (`claudeZadanie`: kopia rolka.json przy starcie, porównanie przy końcu, dopisanie do `kompozycja/zmiany-claude.json`)

**Interfaces:**
- Produces: `roznicaRolki(przed, po) -> [{ pole, ujecie | null, opis }]` (opis po polsku, np. „Operator kamery włączony”, „Obrys przedmiotu w ujęciu 3”, „Nowa scena: przed-po”); `kompozycja/zmiany-claude.json` = `[{ data, zadanie, rodzaj, zmiany:[...] }]` (ostatnie 50).

- [ ] **Step 1: Testy:** włączony efekt (false→true) daje wpis; efekt już włączony przed i po nie daje nic (Review Focus 2); nowe `obiekty`/`zoom_na`/`kadr`/`krzywa` w ujęciu dają wpis z numerem ujęcia (1-based); dodana scena daje „Nowa scena: <szablon>”; zmiana samych czasów `od`/`do` nie daje wpisu.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Zaimplementuj `roznicaRolki`; w serwerze przy `claudeZadanie` z projektem: przeczytaj `rolka.json` przed startem, przy końcu zadania (kod 0) policz różnicę i dopisz, gdy niepusta.
- [ ] **Step 4:** `npm test` → PASS; `node --check panel/server.mjs`.
- [ ] **Step 5:** Commit `Ślad zmian Claude w rolce`.

### Task 4: Filtr `--ujecie N` w `obiekty-auto` i `gesty-auto`

**Files:**
- Modify: `scripts/obiekty-auto.mjs`, `scripts/gesty-auto.mjs`

**Interfaces:**
- Produces: `--ujecie N` (1-based): kandydaci tylko z tego ujęcia; przy `--zapisz` podmieniane są wyłącznie wpisy `auto` tego ujęcia; inne ujęcia bez zmian. Bez kandydatów: komunikat `· Brak propozycji dla ujęcia N`, kod 0, rolka.json bez zmian.

- [ ] **Step 1:** Zaimplementuj w obu skryptach (filtr na `rIdx`/`ri` przed wyborem; limit rolki i odstępy liczone jak dziś tylko w obrębie filtra; zapis ogranicza czyszczenie `auto` do ujęcia N).
- [ ] **Step 2: Weryfikacja** na kopii rolki z wkładką (folder `01_PROJEKTY/<data>_podologia_zz-test-podpowiedzi`, usuń na końcu zadania): `node scripts/obiekty-auto.mjs zz-test-podpowiedzi --ujecie 3` → `kompozycja/obiekty-auto.json` `wybrane` tylko z `ujecie: 3`; `--ujecie 99` → „Brak propozycji”, `rolka.json` bez zmian (porównaj skrótem).
- [ ] **Step 3:** Commit `obiekty-auto i gesty-auto: filtr --ujecie`.

### Task 5: Serwer: stan, podpowiedzi w danych projektu, akcja i „Nie teraz”

**Files:**
- Modify: `panel/server.mjs`
- Modify: `panel/server.mjs` trasy `/lib/` (dodaj `/lib/podpowiedzi.mjs`, `/lib/zmiany-rolki.mjs`)
- Create: `tests/akcja-podpowiedzi.test.mjs`

**Interfaces:**
- Consumes: `podpowiedziRolki` (Task 2), `zmiany-claude.json` (Task 3), `stanModeli()`, `podsumowanieMap()`.
- Produces:
  - `stanPodpowiedzi(p) -> stan` (z plików; `trwaZadanie` = trwa zadanie z `projekt === nazwa` i `opis` Claude/autopilot; `maKarte` z `stanSam().test.urzadzenie !== "cpu"`)
  - pole `podpowiedzi` w odpowiedzi `GET /api/projekt/<p>` (wynik `podpowiedziRolki` z `pominiete` z `kompozycja/podpowiedzi.json`)
  - `zastosujZmiany(rolka, zmiany) -> rolka` (czysta funkcja w `scripts/podpowiedzi.mjs`, eksportowana) dla `{sciezka, wartosc}` i `{sciezka, dopisz}`
  - `POST /api/projekt/<p>/podpowiedz/<id>` body `{tryb: "prosty"|"zaawansowany"}` → zadanie (kroki po kolei: łatki przez `zastosujZmiany` + zapis rolka.json, skrypty przez `noweZadanie`; na końcu `zloz`, w trybie prostym też `render`); 409 gdy `trwaZadanie`; 404 „Ta podpowiedź jest już nieaktualna” gdy id nie ma w świeżo policzonym `mozesz`.
  - `POST /api/projekt/<p>/podpowiedz/<id>/pomin` → dopisuje id do `pominiete`.

- [ ] **Step 1: Testy** `zastosujZmiany`: ustawienie zagnieżdżonego pola tworzy brakujące obiekty; `dopisz` do tablicy; ścieżka do nieistniejącego indeksu ujęcia rzuca błąd (serwer zamienia go na 404).
- [ ] **Step 2:** `npm test` → FAIL; implementacja; `npm test` → PASS.
- [ ] **Step 3:** Trasy w serwerze. Kroki łańcucha uruchamiaj kolejno (następny po kodzie 0 poprzedniego), jedno zadanie widoczne w panelu („Podpowiedź: <nazwa>”).
- [ ] **Step 4: Weryfikacja** na kopii rolki (tymczasowy serwer `PANEL_PORT=4396 node panel/server.mjs --bez-przegladarki`): `GET` projektu zawiera `podpowiedzi.mozesz`; `POST .../podpowiedz/operator:-:-` z `tryb: "zaawansowany"` → `efekty.operator: true` w rolka.json i nowy `index.html`; to samo id drugi raz → 404; `.../pomin` → id znika z `mozesz`.
- [ ] **Step 5:** Commit `Serwer: podpowiedzi w danych projektu i ich akcje`.

### Task 6: Tryb prosty: „Teraz”, „Co dodał Claude”, „Możesz jeszcze”

**Files:**
- Modify: `panel/public/prosty.js` (`ekranRolkiProsty`), `panel/public/style.css`

**Interfaces:**
- Consumes: `S.projekt.podpowiedzi` (Task 5), trasy akcji i „Nie teraz”.

- [ ] **Step 1:** Pod paskiem 3 kroków linia „Teraz: <teraz.tekst>” (podpowiedź `po_co` w `title`). Przy filmie karty: „🪄 Co dodał Claude” (z `dodane`, ukryta gdy pusto) i „✨ Możesz jeszcze” (pierwsze 3 z `mozesz`: ikona, nazwa, „gdzie” po ludzku „w 7,2 s”, `dlaczego`, przyciski „Dodaj <czas>” i „Nie teraz”; z `wymaga`: zamiast „Dodaj” link „Pobierz model <nazwa> (<rozmiar>)” do `oknoModeli()`). Przycisk „Dodaj” nieaktywny z opisem, gdy trwa zadanie rolki.
- [ ] **Step 2:** „Dodaj” → `POST .../podpowiedz/<id>` `{tryb:"prosty"}` → `sledz(...)` → `odswiezProjekt()`; „Nie teraz” → `.../pomin` → odśwież.
- [ ] **Step 3: Weryfikacja w przeglądarce** (tymczasowy serwer, kopia rolki): karty widoczne, jedno „Dodaj” łatki daje nową wersję roboczą, „Nie teraz” chowa pozycję; zrzut ekranu.
- [ ] **Step 4:** Commit `Tryb prosty: Teraz, Co dodał Claude, Możesz jeszcze`.

### Task 7: Tryb zaawansowany: „Teraz”, podpowiedzi przy ujęciach, kolejność narzędzi

**Files:**
- Modify: `panel/public/app.js` (karta „Co tu robisz”, lista ujęć w kroku Nagrania, „✨ Narzędzia ujęcia”)

- [ ] **Step 1:** W karcie „💡 Co tu robisz” dopisz wiersz „Teraz: <teraz.tekst>” (tylko gdy włączone podpowiedzi w ⚙ Opcje).
- [ ] **Step 2:** W kroku Nagrania przy ujęciu z podpowiedziami znaczek „💡 N”; klik otwiera listę (jak w Task 6, bez limitu 3) z „Dodaj” (`tryb: "zaawansowany"`) i „Nie teraz”.
- [ ] **Step 3:** W „✨ Narzędzia ujęcia”: na górze ramka „Pasuje tu” z podpowiedziami tego ujęcia; przy sekcjach narzędzi, których reguła nie pasuje, szara linia „nie pasuje teraz: <powod>; nagraj: <co_nagrac>” z `nie_pasuje`.
- [ ] **Step 4: Weryfikacja w przeglądarce** na kopii rolki; zrzut ekranu.
- [ ] **Step 5:** Commit `Tryb zaawansowany: podpowiedzi przy ujęciach`.

### Task 8: Dokumentacja i sprzątanie

**Files:**
- Modify: `docs/PANEL.md` (sekcja „## Podpowiedzi narzędzi”), `CLAUDE.md` (pozycja w spisie), `docs/MONTAZ.md` (`--ujecie` w opisach obiekty-auto i gesty-auto)

- [ ] **Step 1:** Opisz: moduł, reguły i progi, stan, trasy, „Nie teraz”, ślad zmian Claude, filtr `--ujecie`; jak dodać regułę (wpis w `FUNKCJE` + reguła w `podpowiedzi.mjs` + test).
- [ ] **Step 2:** `npm test` → PASS; `node --check` zmienionych plików; usuń kopię testową rolki.
- [ ] **Step 3:** Commit `Dokumentacja podpowiedzi narzędzi`.
