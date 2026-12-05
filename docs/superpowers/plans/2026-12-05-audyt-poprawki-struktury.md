# Audyt autopilota: poprawki struktury, plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Recenzentka audytu autopilota sama przycina, przyspiesza, przestawia i usuwa ujęcia w `rolka.json`, a wersja zostaje tylko, gdy wyszła lepiej. Prowadząca może cofnąć zmiany.

**Architecture:** Czyste funkcje w nowym `scripts/poprawki-struktury.mjs` sprawdzają i wykonują operacje oraz przesuwają sceny i znaczniki. `scripts/audyt-autopilota.mjs` dostaje nowe pole w schemacie recenzji, łączy operacje z dotychczasowymi poprawkami globalnymi i ma ostrzejszy warunek przyjęcia. Kopia rolki przed zapisem, trasa serwera i przycisk w panelu do cofania.

**Tech Stack:** Node ESM bez zależności, `node --test`, panel w czystym JS.

**Spec:** `docs/superpowers/specs/2026-12-05-audyt-poprawki-struktury-design.md`

## Global Constraints

- Wszystkie teksty dla użytkownika po polsku, bez długich myślników (—), liczby z przecinkiem dziesiętnym („1,9 s”).
- Bez nowych zależności npm.
- Nie wpisuj imienia prowadzącej na sztywno.
- Kod edytuj narzędziem Edit/Write, nie heredokiem ani PowerShellem (wcześniej gubiły się ukośniki w wyrażeniach regularnych).
- Nie commituj `outputs/` ani `pokaz_sam3/`.
- Testy: `npm test` (189 testów przed zmianą: 188 zaliczonych, 1 pominięty) muszą przejść.
- Commit kończy linia `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Maks. 4 operacje struktury na rundę; ujęcie po operacji ≥ 0,6 s na ekranie; tempo przyspieszenia 1,5–3; rolka po zmianach ≥ max(7 s, 60% pierwotnej długości ujęć); `limitRund` = 3; przyjęcie zmian struktury wymaga recenzji wyższej o ≥ 5 pkt.
- Rolka z `voiceover.src`: żadnych operacji struktury. `montaz: "naturalny"` albo `vlog.naturalny`: tylko `przytnij` i `przyspiesz`.

## Review Focus

- Operacje odnoszące się do tego samego ujęcia (np. `przytnij 3` i `usun 3`, dwa razy `przenies 3`): nic nie wybucha, druga dostaje powód odrzucenia.
- Ujęcie bez `do` (do końca pliku): przycięcie i oś liczą się z `dlugoscPliku(src)`, nie z `undefined`.
- Zdjęcie albo plansza (bez `od/do`): `przytnij` i `przyspiesz` odrzucone z powodem, `przenies`/`usun` działają.
- Recenzentka zwraca numer ujęcia spoza listy, ułamek albo ujemny: odrzucone z powodem, reszta operacji idzie dalej.
- Audyt bez recenzji AI (`bladAi`): operacji struktury nie ma, pętla działa jak dziś.

---

### Task 1: Moduł `scripts/poprawki-struktury.mjs`

**Files:**
- Create: `scripts/poprawki-struktury.mjs`
- Modify: `scripts/zloz.mjs:151` (tabela `ZAKLADKA` importowana z nowego modułu zamiast lokalnej stałej, wartości bez zmian)
- Test: `tests/poprawki-struktury.test.mjs`

**Interfaces:**
- Produces:
  - `export const ZAKLADKA_PRZEJSC = { przenikanie: 0.3, fala: 0.45, ostrosc: 0.4, przez_postac: 0.6, przez_przedmiot: 0.6 }`
  - `export function trybStruktury(rolka) -> "pelny" | "przycinanie" | "brak"` (brak: `voiceover?.src` albo brak ujęć; przycinanie: `montaz === "naturalny"` albo `vlog?.naturalny`; inaczej pelny)
  - `export function osUjec(ujecia, { dlugoscPliku = () => Infinity, fps = 30 } = {}) -> [{ start, dur, end }]` liczone jak w `zloz.mjs:193-228`: czas wideo = (min(do, dlugoscPliku) − od) / tempo (tempo w 0,25–8, domyślnie 1), zdjęcie i plansza = `czas` (domyślnie 2), zakładka = min(ZAKLADKA_PRZEJSC[poprzednie przejscie_po], dur poprzedniego × 0,5), start = naKlatke(max(0, t − zakładka)), dur = naKlatke(czas).
  - `export function dociagnijDoSlow(od, doo, slowa, { min, max }) -> { od, do }`: `slowa` = `[{ t0, t1 }]` danego pliku; `od` w środku słowa (t0 < od < t1) przesuwa się na `t0 − 0.05`, `do` w środku słowa na `t1 + 0.08`; wynik przycięty do `[min, max]` (pierwotne granice ujęcia).
  - `export function zastosujStrukture(rolka, operacje, { slowa = [], dlugoscPliku = () => Infinity, fps = 30 } = {}) -> { r, zmiany: string[], odrzucone: [{ operacja, powod }] }`. Nie modyfikuje wejścia. `slowa` w formacie `.zloz.json -> slowa` (`{ zr, t0, t1 }`, `zr` = `src` ujęcia).

Operacje: `{ typ: "przytnij", ujecie, od, do }`, `{ typ: "przyspiesz", ujecie, tempo }`, `{ typ: "przenies", ujecie, na }`, `{ typ: "usun", ujecie }`. `ujecie` to numer od 1 w liście **przed** zmianami. Kolejność wykonania: przytnij i przyspiesz, potem usun, potem przenies (`na` = pozycja od 1 w liście po usunięciach; `na` większe niż długość = na koniec). Po wykonaniu wszystkie elementy z czasem od początku rolki są przesuwane (niżej).

Odrzucenia (powód po polsku, operacja trafia do `odrzucone`, reszta idzie dalej):
- tryb `brak`: wszystkie; tryb `przycinanie`: `przenies` i `usun`;
- powyżej 4 operacji: nadmiarowe;
- numer spoza listy, niecałkowity, albo ujęcie już usunięte/przeniesione przez wcześniejszą operację;
- `przytnij`: nie-wideo; `od < pierwotne od` albo `do > pierwotne do` albo `od >= do`; ujęcie z mową (`dzwiek === true` albo `kwestia`) → granice przez `dociagnijDoSlow` ze słowami tego pliku; wynik < 0,6 s na ekranie;
- `przyspiesz`: nie-wideo, ujęcie z mową, tempo poza 1,5–3, wynik < 0,6 s;
- `przenies`/`usun`: `przejscie_recznie === true`;
- `usun`: ujęcie z `kwestia`, której nie ma w żadnym innym pozostającym ujęciu.
- Po wszystkim: jeśli suma długości ujęć < max(7, 0,6 × pierwotna) → cofnij wszystkie operacje, każda do `odrzucone` z powodem „rolka byłaby za krótka”.

Przesuwanie (`sceny[].start`, `znaczniki[].t`), na osi starej i nowej z `osUjec`:
- start ≤ 0,05 → zostaje;
- scena z `czas`, której koniec (start + czas) ≥ stary koniec rolki − 0,3 → start = nowy koniec − czas (min 0);
- inaczej: znajdź stare ujęcie, w którym element się zaczyna, przesunięcie od jego startu przytnij do nowej długości tego ujęcia i dodaj do jego nowego startu; ujęcie usunięte → start następnego pozostającego (ostatnie → nowy koniec, jak wyżej);
- wynik zaokrąglony do 3 miejsc.

Opisy w `zmiany`: „Ujęcie 3 skrócone do 1,9 s”, „Ujęcie 4 przyspieszone ×2”, „Ujęcie 2 usunięte”, „Ujęcie 5 przeniesione na początek” (na = 1) albo „Ujęcie 5 przeniesione na pozycję 3”.

- [ ] **Step 1: Napisz testy** w `tests/poprawki-struktury.test.mjs`, każdy jako osobny `test(...)`:
  - `osUjec` daje start drugiego ujęcia = koniec pierwszego przy cięciu i koniec − 0,3 przy `przenikanie`; ujęcie bez `do` liczy się z `dlugoscPliku`.
  - `trybStruktury`: voiceover → "brak", `montaz: "naturalny"` → "przycinanie", zwykła → "pelny".
  - `dociagnijDoSlow(1.0, 3.0, [{t0:0.9,t1:1.2},{t0:2.8,t1:3.3}], {min:0.5,max:3.2})` → `{ od: 0.85, do: 3.2 }`.
  - `przytnij` ujęcia wideo bez mowy zmienia `od/do` i daje opis z przecinkiem; `przytnij` poza pierwotnymi granicami → odrzucone.
  - `przytnij` ujęcia z `dzwiek: true` dociąga do słów (sprawdź wynik).
  - `przyspiesz` ujęcia z mową → odrzucone; tempo 2 na cichym → `tempo: 2`, opis „×2”.
  - `usun` ujęcia z jedyną kwestią „M1.1” → odrzucone; z kwestią powtórzoną w innym ujęciu → usunięte.
  - `przenies {ujecie:3, na:1}` daje kolejność 3,1,2; `przejscie_recznie` → odrzucone.
  - tryb przycinanie (`montaz: "naturalny"`): `przenies` i `usun` odrzucone, `przytnij` przechodzi.
  - pięć operacji → piąta odrzucona; `przytnij 2` + `usun 2` → druga odrzucona; numer 9 i 1.5 → odrzucone.
  - zbyt duże cięcie (rolka < 7 s albo < 60%) → `r` równe wejściu, wszystkie w `odrzucone`.
  - przesuwanie: scena na 0 zostaje; CTA na końcu idzie na nowy koniec; scena w środku ujęcia 3 po przeniesieniu ujęcia 3 na początek ma start = to samo przesunięcie od 0; znacznik w usuniętym ujęciu ląduje na starcie następnego.
  - wejście nie jest modyfikowane (`structuredClone` przed, `deepEqual` po).
- [ ] **Step 2:** `node --test tests/poprawki-struktury.test.mjs` → FAIL (brak modułu).
- [ ] **Step 3:** Zaimplementuj moduł; w `zloz.mjs` zamień lokalne `const ZAKLADKA = {...}` na import `ZAKLADKA_PRZEJSC` (nazwa lokalna może zostać przez `import { ZAKLADKA_PRZEJSC as ZAKLADKA }`).
- [ ] **Step 4:** `node --test tests/poprawki-struktury.test.mjs` → PASS, potem `npm test` → wszystko zielone (w tym `zloz-naturalny.test.mjs`).
- [ ] **Step 5:** Commit „Audyt: moduł poprawek struktury montażu (przycinanie, tempo, kolejność)”.

### Task 2: Operacje struktury w pętli audytu

**Files:**
- Modify: `scripts/audyt-autopilota.mjs`
- Modify: `scripts/zgodnosc-scenariusza.mjs:143` (`zgodnoscProjektu(proj, { rolka, dlugosc } = {})`: gdy podane, używa ich zamiast pliku `rolka.json` i `.zloz.json`; bez argumentów działa jak dziś)
- Test: `tests/audyt-struktura.test.mjs`

**Interfaces:**
- Consumes: `trybStruktury`, `zastosujStrukture` z Task 1.
- Produces:
  - `export function proponowaneZmiany(rolka, audyt, cfg, { slowa = [], dlugoscPliku } = {}) -> { r, zmiany, odrzucone, struktura: boolean }` (dotychczasowe poprawki globalne bez zmian, plus `audyt.recenzja?.struktura` przez `zastosujStrukture`; `struktura` = czy któraś operacja struktury przeszła).
  - `export function czyLepszy(stary, nowy, { struktura = false } = {}) -> boolean`: wszystkie dotychczasowe warunki odrzucenia bez zmian; gdy `struktura`, zwraca true tylko jeśli obie recenzje istnieją, `nowy.recenzja.ocena >= stary.recenzja.ocena + 5` i `(nowy.zgodnosc?.krytyczne ?? 0) + (nowy.zgodnosc?.wazne ?? 0) <= (stary.zgodnosc?.krytyczne ?? 0) + (stary.zgodnosc?.wazne ?? 0)`.

Zmiany w `audyt-autopilota.mjs`:
- `limitRund = 3`.
- W schemacie recenzji nowe pole `struktura`: tablica (maxItems 4) obiektów `{ typ: enum ["przytnij","przyspiesz","przenies","usun"], ujecie: integer, od: number, do: number, tempo: number, na: integer }` (schemat ma `additionalProperties: false` i `required` wszystkich pól, więc niepotrzebne pola recenzentka podaje jako 0; `zastosujStrukture` czyta tylko pola swojego typu). `recenzuj` przepuszcza `struktura` dalej (filtr typów).
- W prompcie: dane ujęć jako `{ nr, src, od, do, tempo, dzwiek, kwestia, recznie }` i nowy akapit o operacjach struktury: kiedy ich użyć (dłużyzny, hook nie na początku, zbędne ujęcie), zakazy z Global Constraints, tryb tej rolki (`trybStruktury`), przy trybie „brak” zdanie, że operacji nie podaje.
- Funkcja `audyt` dodaje do wyniku `zgodnosc: zgodnoscProjektu(proj, { rolka: r, dlugosc })` (dlugosc z `.zloz.json` próby; błąd → null).
- Pętla: `proponowaneZmiany(..., { slowa: z .zloz.json najlepszej próby, dlugoscPliku: (src) => ffprobe(path.resolve(proj, src)).duration })`; do `rundy` trafiają też `odrzucone` (tablica tekstów „<opis operacji>: <powód>”); `czyLepszy(najlepszy, kandydat, { struktura })`.
- Przed zapisem przyjętej rolki (`najlepszy.r !== oryginal`): kopia obecnego `rolka.json` do `kompozycja/rolka.przed-audytem.json`; w raporcie `kopia: true`.

- [ ] **Step 1: Napisz testy** w `tests/audyt-struktura.test.mjs`:
  - `proponowaneZmiany` z recenzją zawierającą `przenies {ujecie:2, na:1}` i poprawkę `glosnosc_muzyki` daje obie zmiany i `struktura: true`.
  - ta sama recenzja na rolce z `voiceover.src` → `struktura: false`, operacja w `odrzucone`.
  - `czyLepszy(..., { struktura: true })`: recenzja +4 → false; +5 i ta sama zgodność → true; +5 i jeden brak ważny więcej → false; brak recenzji → false.
  - `czyLepszy` bez `struktura` zachowuje się jak dotąd (przypadek: lepszy wynik obrazu → true).
  - `zgodnoscProjektu(proj, { rolka })` na tymczasowym projekcie (scenariusz.json z jedną sceną) używa podanej rolki, nie pliku.
- [ ] **Step 2:** `node --test tests/audyt-struktura.test.mjs` → FAIL.
- [ ] **Step 3:** Zaimplementuj zmiany.
- [ ] **Step 4:** `node --test tests/audyt-struktura.test.mjs` → PASS, `npm test` → zielone.
- [ ] **Step 5:** Commit „Audyt: recenzentka przycina i przestawia ujęcia, 3 rundy”.

### Task 3: Cofanie w panelu i dokumentacja

**Files:**
- Modify: `scripts/audyt-autopilota.mjs` (`export function cofnijAudyt(proj)`; `stanAudytuAutopilota` dodaje `kopia: fs.existsSync(<kopia>)`)
- Modify: `panel/server.mjs` (trasa `POST /api/projekt/<p>/cofnij-audyt` obok `audyt-autopilota`, z `sprawdzZadanieAutopilota`, zwraca `{ ok: true }`)
- Modify: `panel/public/audyt-autopilota.js` (przycisk w `kartaAudytuAutopilota`, obsługa w `podepnijAudytAutopilota`)
- Modify: `docs/MONTAZ.md` (nowa sekcja `## Audyt autopilota: poprawki struktury`), `CLAUDE.md` (pozycja w spisie MONTAZ.md; plik ma zostać ok. 10 KB)
- Test: `tests/audyt-struktura.test.mjs` (dopisz)

**Interfaces:**
- Produces: `cofnijAudyt(proj) -> void`: kopia istnieje → zapisuje ją jako `kompozycja/rolka.json` (`zapiszDokumentRezyserii`) i usuwa kopię; brak kopii → `Error("Brak kopii sprzed poprawek recenzentki.")`.

Panel: gdy `a?.kopia`, w karcie przycisk `<button class="btn maly jasny" data-audyt-cofnij data-zadanie>Cofnij poprawki recenzentki</button>`; klik → `confirm("Przywrócić montaż sprzed poprawek recenzentki?")` → POST → `odswiezProjekt()` i `toast("Przywrócono montaż sprzed poprawek.")`; błąd przez `blad`.

- [ ] **Step 1: Dopisz testy:** `cofnijAudyt` przywraca treść kopii i usuwa kopię; bez kopii rzuca błąd z tym tekstem.
- [ ] **Step 2:** testy → FAIL.
- [ ] **Step 3:** Zaimplementuj funkcję, trasę, przycisk i dokumentację (sekcja w MONTAZ.md: co recenzentka może, zabezpieczenia, tryby, warunek przyjęcia, cofanie).
- [ ] **Step 4:** `npm test` → zielone; `node --check panel/server.mjs` i `node --check panel/public/audyt-autopilota.js`.
- [ ] **Step 5:** Commit „Audyt: cofanie poprawek recenzentki w panelu, dokumentacja”.
