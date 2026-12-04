# Vlog naturalny: plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nowa komenda `npm run vlog-naturalny`, która z nagrań dnia układa vlog w jednym z trzech rodzajów (dzień z telefonem, lektor wieczorem, opowieść z przebitkami), z mową ciętą jak u vlogerki, płynnym dźwiękiem i bez elementów reklamowych.

**Architecture:** Skrypty liczą to, co mierzalne (transkrypcja, cięcie mowy, jakość okien klipów, twarze, rytm), Claude dostaje zdania i opisy okien i zwraca plan bloków, czysty moduł sprawdza plan i składa `rolka.json`. `zloz` dostaje poprawki mikrocięć, ciągłe tło z nagrań i jedną ścieżkę dźwięku ujęć z wyciszeniami w montażu naturalnym.

**Tech Stack:** Node.js (ESM, bez zależności), ffmpeg/ffprobe, Python (MediaPipe przez `scripts/twarz.py`, `scripts/analiza_akcji.py`), `claude -p` przez `scripts/claude-json.mjs`, HyperFrames, testy `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-04-vlog-naturalny-design.md`

## Global Constraints

- Wszystko po polsku (kod, komunikaty, raporty, UI). Bez długich myślników (—) w tekstach dla użytkownika.
- Imię prowadzącej nigdy na sztywno: `osobaZConfigu()` (skrypty), `OS()` (panel).
- Twarz klientki tylko za zgodą: `zgodaNaWizerunek(proj) === "tak"`; bez niej okna z `twarz: true` nie trafiają do montażu.
- Bez wygładzania skóry i podbijania nasycenia (kolor tylko balans bieli 0,88-1,12 i jasność ±0,05, jak `kolor.mjs`).
- Montaż reklamowy (`montaz` różny od `"naturalny"`) ma działać dokładnie jak dziś, poza poprawką J-cut na kawałkach (Task 5).
- Obecny `npm run vlog` zostaje bez zmian zachowania (Task 2 tylko przenosi jego funkcje do modułu).
- Długość: `--dlugosc` domyślnie 45, zakres 15-90. Przebitka 1,2-4 s. Maks. 3 teksty na ekranie. Długość planu ≤ cel × 1,2.
- Progi startowe: pauza w mowie wycinana > 0,5 s (w `dopasuj-kwestie` dalej 0,35 s); twarz w oknie = ≥ 4% kadru w ≥ 30% klatek; mowa = momentary > -30 LUFS przez ≥ 2 s i > 45% klipu, potwierdzona ≥ 1,2 słowa/s; tło z nagrań: fragmenty < -40 LUFS, łącznie 6-10 s, głośność docelowa ok. -32 LUFS; wyciszenie na brzegach kawałków dźwięku 25 ms; J-cut 0,3 s.
- Przyspieszone ujęcie (`tempo` ≠ 1 albo `krzywa`) jest zawsze bez dźwięku (decyzja użytkownika 1a).
- W montażu naturalnym kawałki `segmenty` nie dostają naprzemiennego `skala` 1,08 (decyzja użytkownika 2a).
- Format rolki vloga naturalnego: `format: 12`. Raport: `kompozycja/vlog-naturalny.json`. Kopia przed nadpisaniem: `kompozycja/rolka.przed-vlog.json`.
- Nowa funkcja = sekcja w `docs/MONTAZ.md` / `docs/PANEL.md` i pozycja w spisie `CLAUDE.md`; nowe pola w `.claude/skills/rolki-beauty/references/rolka-json.md`.

## Review Focus

1. Rolka bez żadnego nagrania z mową w rodzaju `dzien` (same chwile): ma powstać film z samych chwil i tekstów, nie błąd. Test w Task 3.
2. Klip bez godziny w metadanych (data pliku): kolejność bloków `dzien` wg dostępnej godziny, ostrzeżenie w raporcie, bez wywrotki. Test w Task 3 (plan bez AI z mieszanymi `zrodlo_godziny`).
3. Claude zwraca id spoza listy, okno z twarzą bez zgody albo to samo okno dwa razy: walidacja usuwa/zastępuje, nic z tego nie trafia do `rolka.json`. Testy w Task 3.
4. Za mało okien na przebitki w `opowiesc` (np. 2 okna na 40 s mowy): zamiast powtarzać okna, wraca twarz (`twarz: "cala"`) i ostrzeżenie. Test w Task 3.
5. Transkrypcja jednego pliku pusta albo nieudana: plik traktowany jako ujęcie bez mowy, wpis w raporcie, reszta działa. Test w Task 3 (`wykryjRodzaj` i podział na mowę przy pustych słowach) + obsługa w Task 9.

---

### Task 1: Wspólne cięcie mowy (`scripts/ciecie-mowy.mjs`)

**Files:**
- Create: `scripts/ciecie-mowy.mjs`
- Modify: `scripts/dopasuj-kwestie.mjs` (linie ok. 63-140: `WYPELNIACZE`, `norm`, budowa `segmenty`)
- Test: `tests/ciecie-mowy.test.mjs`

**Interfaces:**
- Produces:
  - `WYPELNIACZE: Set<string>` (przeniesione bez zmian)
  - `norm(s: string): string` (jak dziś w dopasuj-kwestie)
  - `segmentyMowy(slowa: Slowo[], { od: number, do: number, pauza = 0.35 }): number[][]` — `Slowo = {text, start, end}`; zwraca `[[od, do], ...]` dokładnie tak, jak dziś liczy dopasuj-kwestie (wypełniacze, zająknięcia, pauzy > `pauza`, scalanie przerw < 0,12 s).
  - `podzielNaZdania(slowa: Slowo[], { plik: string, prefiks = "Z", start = 1, pauza = 0.6 }): Zdanie[]` — `Zdanie = {id, plik, tekst, od, do, segmenty, dl, slowa}`; granica zdania = słowo kończące się na `.?!` albo przerwa > `pauza`; `segmenty` z `segmentyMowy(..., { pauza: 0.5 })`; `dl` = suma długości segmentów.
  - `usunPowtorzenia(zdania: Zdanie[], { prog = 0.7 }): { zdania: Zdanie[], usuniete: {id, zamiast, powod}[] }` — zdanie podobne (udział wspólnych słów po `norm`, LCS / długość dłuższego) ≥ `prog` do zdania bezpośrednio przed nim: zostaje późniejsze, chyba że ma więcej wypełniaczy niż wcześniejsze.

- [ ] **Step 1: Write the failing tests**

```js
// tests/ciecie-mowy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { segmentyMowy, podzielNaZdania, usunPowtorzenia } from "../scripts/ciecie-mowy.mjs";
const S = (text, start, end) => ({ text, start, end });

test("segmentyMowy wycina yyy i pauzę > 0,35 s", () => {
  const w = [S("Dzień", 0, 0.4), S("yyy", 0.5, 0.9), S("dobry", 1.0, 1.4), S("wszystkim", 2.0, 2.6)];
  assert.deepEqual(segmentyMowy(w, { od: 0, do: 2.8 }), [[0, 0.48], [0.94, 1.48], [1.94, 2.8]]);
});
test("próg 0,5 s zostawia pauzę 0,45 s", () => {
  const w = [S("Raz", 0, 0.4), S("dwa", 0.85, 1.2)];
  assert.equal(segmentyMowy(w, { od: 0, do: 1.3, pauza: 0.5 }).length, 1);
});
test("zająknięcie jest jest: pierwsze wypada", () => {
  const w = [S("to", 0, 0.2), S("jest", 0.25, 0.45), S("jest", 0.9, 1.1), S("dobre", 1.15, 1.5)];
  assert.deepEqual(segmentyMowy(w, { od: 0, do: 1.6 }), [[0, 0.24], [0.84, 1.6]]);
});
test("podzielNaZdania tnie na kropce i długiej przerwie", () => {
  const w = [S("Cześć.", 0, 0.5), S("Dziś", 0.6, 0.9), S("sprzątam", 0.95, 1.5), S("rano", 2.3, 2.7)];
  const z = podzielNaZdania(w, { plik: "proxy/a.mp4" });
  assert.deepEqual(z.map((x) => x.tekst), ["Cześć.", "Dziś sprzątam", "rano"]);
  assert.deepEqual(z.map((x) => x.id), ["Z1", "Z2", "Z3"]);
});
test("powtórzone podejście: zostaje późniejsze", () => {
  const z = [{ id: "Z1", tekst: "dziś mam dziewięć klientek", slowa: [] }, { id: "Z2", tekst: "dziś mam dziewięć klientek przed świętami", slowa: [] }];
  const r = usunPowtorzenia(z);
  assert.deepEqual(r.zdania.map((x) => x.id), ["Z2"]);
  assert.equal(r.usuniete[0].id, "Z1");
});
test("późniejsze z większą liczbą yyy przegrywa", () => {
  const z = [{ id: "Z1", tekst: "mam dziś wolne", slowa: [] }, { id: "Z2", tekst: "mam yyy dziś yyy wolne", slowa: [] }];
  assert.deepEqual(usunPowtorzenia(z).zdania.map((x) => x.id), ["Z1"]);
});
```

- [ ] **Step 2: Run to verify fail** — `node --test tests/ciecie-mowy.test.mjs` → FAIL (moduł nie istnieje).
- [ ] **Step 3: Implement** `scripts/ciecie-mowy.mjs` (czysty moduł, bez I/O). `segmentyMowy` = logika z dopasuj-kwestie linie ok. 127-138 (`zostaw`, grupowanie po przerwie, marginesy -0,06/+0,08, scalanie < 0,12, pierwszy początek = `od`, ostatni koniec = `do`).
- [ ] **Step 4: Regression test** — dopisz do `tests/ciecie-mowy.test.mjs` test na danych z istniejącej rolki: weź `napisy/kwestie.json` i `napisy/slowa/*.json` z `firmy/beskidstudio/01_PROJEKTY/2026-11-21_podologia_wkladka-formowana-pod-twoja-stope` (jeśli są; inaczej test `skip`), wylicz `segmentyMowy` dla każdego `wybrane` i porównaj z zapisanymi `segmenty`.
- [ ] **Step 5: Podmień w `dopasuj-kwestie.mjs`** lokalne `WYPELNIACZE`, `norm` i budowę segmentów na import z `ciecie-mowy.mjs` (wynik bez zmian).
- [ ] **Step 6: Run** `npm test` → PASS.
- [ ] **Step 7: Commit** `git add scripts/ciecie-mowy.mjs scripts/dopasuj-kwestie.mjs tests/ciecie-mowy.test.mjs && git commit -m "Cięcie mowy: wspólny moduł (dopasuj-kwestie bez zmian wyniku)"`

### Task 2: Wspólna jakość klipów (`scripts/jakosc-klipow.mjs`)

**Files:**
- Create: `scripts/jakosc-klipow.mjs`
- Modify: `scripts/vlog.mjs` (funkcje `godzinaNagrania`, `seria`, `glosnosc`, `ocenaProbki`, wykrywanie mowy)
- Test: `tests/jakosc-klipow.test.mjs`

**Interfaces:**
- Produces:
  - `godzinaNagrania(plik: string): { data: string, min: number, zrodlo: "telefon"|"plik" }` (I/O, przeniesione)
  - `probkiKlipu(plik: string, { krok = 0.25 }): Probka[]` (I/O: `seria` + głośność momentary) — `Probka = {t, blur, y, ruch, M}`
  - `medianyDnia(probki: Probka[]): { blur: number, ruch: number }`
  - `ocenaProbki(p: Probka, med): number` (wzór z vlog.mjs bez zmian)
  - `czyMowa(probki: Probka[]): { mowa: boolean, mowaS: number }` (reguła z vlog.mjs: > -30 przez ≥ 2 s i > 45% próbek)
  - `najlepszeOkna(probki: Probka[], med, { ile = 3, min = 1.2, max = 4, krok = 0.25 }): {od, do, ocena}[]` — okna nienachodzące, posortowane malejąco po ocenie, długość: `max` gdy klip pozwala, inaczej cały klip ≥ `min`.

- [ ] **Step 1: Failing tests** — `ocenaProbki` daje to samo co dziś dla 3 próbek (nieostra, ciemna, z umiarkowanym ruchem: oczekiwane wartości policz z obecnego wzoru); `czyMowa` na 12 próbkach -25 LUFS = `{mowa: true, mowaS: 3}`; `najlepszeOkna` na 40 próbkach z dwoma „dobrymi” obszarami zwraca 2-3 nienachodzące okna, pierwsze w lepszym obszarze, każde 1,2-4 s.
- [ ] **Step 2: Run** `node --test tests/jakosc-klipow.test.mjs` → FAIL.
- [ ] **Step 3: Implement** moduł; `vlog.mjs` importuje te funkcje zamiast lokalnych (zachowanie bez zmian).
- [ ] **Step 4: Run** `npm test` → PASS. Ręcznie: `npm run vlog -- termolifting --force` na kopii rolki daje ten sam `kompozycja/vlog.json` (`decyzje`) co przed zmianą (porównaj `git stash`-em albo zapisaną kopią).
- [ ] **Step 5: Commit** `"Vlog: pomiary jakości klipów we wspólnym module"`

### Task 3: Plan vloga: rodzaj, plan bez AI, walidacja (`scripts/vlog-naturalny-plan.mjs`, część 1)

**Files:**
- Create: `scripts/vlog-naturalny-plan.mjs`
- Test: `tests/vlog-naturalny.test.mjs`

**Interfaces:**
- Consumes: `Zdanie` (Task 1).
- Produces (typy w JSDoc na górze modułu):
  - `Okno = {id: "P1", src, od, do, opis, godzina: "09:12", min, zrodlo_godziny: "telefon"|"plik", twarz: boolean, tempo_propozycja: 1|2|3|4, ocena, zrodlo: "rolka"}`
  - `Plan = {bloki: Blok[], pominiete_zdania: string[], uzasadnienie: string}`; `Blok = {typ: "mowa", zdania: string[], twarz: "cala"|"poczatek"|"brak", przebitki: {id, start_zdanie, czas}[]} | {typ: "chwila", przebitka: string, czas: number, dzwiek: boolean} | {typ: "tekst", tekst: string, przy_bloku: number}`
  - `wykryjRodzaj({ lektor: string|null, nagraniaMowy: {plik, dl, mowaS}[] }): { rodzaj: "dzien"|"lektor"|"opowiesc", powod: string }` — lektor → `lektor`; jedno nagranie z `dl ≥ 30` i `mowaS/dl ≥ 0.6` → `opowiesc`; inaczej `dzien`.
  - `SCHEMAT_PLANU` (JSON Schema dla `claudeJson`).
  - `planBezAI({ rodzaj, zdania, okna, cel }): Plan` — reguły ze spec (`dzien`: bloki po `min`, mowa z twarzą `"cala"`, między nimi najlepsze okno z najbliższej godziny jako chwila 2 s; `lektor`: jeden blok mowy `twarz: "brak"`, przebitki po kolei w czasie, równo; `opowiesc`: twarz `"poczatek"` w pierwszym bloku, przebitki po kolei w czasie, ostatnie zdanie z twarzą).
  - `walidujPlan(plan, { rodzaj, zdania, okna, cel, zgoda: "tak"|"nie"|"nie dotyczy" }): { plan: Plan, poprawki: string[], bledy: string[] }` — naprawia: przebitka < 1,2 → 1,2, > 4 → 4, poza oknem → przycięta; > 3 teksty → pierwsze 3; okno użyte drugi raz → usunięte; okno `twarz: true` bez zgody → usunięte; przyspieszona chwila (`tempo_propozycja` > 1) → `dzwiek: false`; w `dzien`/`opowiesc` pierwszy blok mowy bez twarzy → `"poczatek"`; za mało przebitek dla bloku `"brak"` (pokrycie < 60% długości bloku) → `twarz: "cala"` + poprawka „za mało przebitek”; długość > cel × 1,2 → odcina ostatnie bloki mowy po całych zdaniach (do `pominiete_zdania`). `bledy` (nie do naprawy) = nieznane id zdań w > 50% bloków albo brak bloków.
  - `dlugoscPlanu(plan, { zdania, okna }): number`.

- [ ] **Step 1: Failing tests** w `tests/vlog-naturalny.test.mjs` (dane z fabryczek `zdanie(id, dl)` i `okno(id, {min, twarz, tempo})`):
  - `wykryjRodzaj`: lektor → lektor; jedno nagranie 40 s / mowa 30 s → opowiesc; trzy nagrania po 5 s → dzien; **puste `nagraniaMowy` → dzien** (Review Focus 1, 5).
  - `planBezAI` dla każdego rodzaju: `dzien` z oknami o `min` 600, 540, 720 daje chwile w kolejności 540, 600, 720; **`dzien` bez zdań = same chwile** (RF1); **mieszane `zrodlo_godziny`: kolejność po `min`, bez wyjątku** (RF2); `opowiesc` pierwszy blok `"poczatek"`.
  - `walidujPlan`: **nieznane id przebitki usunięte; okno `twarz: true` bez zgody usunięte, ze zgodą zostaje; to samo okno dwa razy → drugie usunięte** (RF3); przebitka 6 s → 4; 5 tekstów → 3; przyspieszona chwila → `dzwiek: false`; **2 okna pod blok 40 s `"brak"` → `"cala"` + poprawka** (RF4); plan 80 s przy celu 45 → ≤ 54 s, zdania w `pominiete_zdania`; 3 z 4 bloków z nieznanymi zdaniami → `bledy.length > 0`.
- [ ] **Step 2: Run** `node --test tests/vlog-naturalny.test.mjs` → FAIL.
- [ ] **Step 3: Implement** funkcje w `scripts/vlog-naturalny-plan.mjs` (czysty moduł, bez I/O).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Vlog naturalny: rodzaj, plan bez AI i walidacja planu"`

### Task 4: Składanie `rolka.json` z planu (`vlog-naturalny-plan.mjs`, część 2)

**Files:**
- Modify: `scripts/vlog-naturalny-plan.mjs`
- Test: `tests/vlog-naturalny.test.mjs`

**Interfaces:**
- Consumes: `Plan`, `Zdanie`, `Okno` (Task 3).
- Produces: `zlozRolke({ rolka, rodzaj, plan, zdania, okna, lektor: {src, napisy} | null, cel }): object` — nowy `rolka.json`:
  - `montaz: "naturalny"`, `format: 12`, `vlog: {rodzaj, dlugosc_cel: cel, utworzono, naturalny: true}`, pola rolki spoza montażu (`tytul`, `kategoria`, `styl`, `znaczniki`…) zachowane.
  - blok mowy z jednego pliku = ujęcie `{src, od, do, segmenty, dzwiek: true, glosnosc: 1, przebitki}`; blok ze zdaniami z kilku plików = kolejne ujęcia, po jednym na plik; `przebitki[].start` liczony od początku ujęcia po `segmenty` (czas rolki, nie pliku); `twarz: "brak"` = pierwsza przebitka od 0; `"poczatek"` = od końca pierwszego zdania.
  - chwila = `{src, od, do: od + czas × tempo, dzwiek, glosnosc: 0.8, tempo?}` (`tempo` z `tempo_propozycja` gdy > 1, wtedy `dzwiek: false`).
  - blok mowy po chwili dostaje `dzwiek_wczesniej: 0.3`.
  - `lektor`: `voiceover: {src: lektor.src, start: 0}`, `napisy: {wlacz: true, plik: lektor.napisy, zrodlo: lektor.src}`, ujęcia = przebitki po kolei `{src, od, do, dzwiek: true, glosnosc: 0.15}` ułożone na osi lektora wg `start_zdanie` (początek zdania w uciętym lektorze).
  - inne rodzaje: `napisy: {wlacz: true, zrodla: {<src>: "napisy/slowa/<nazwa>.json"}}`.
  - tekst = scena `{szablon: "tekst-natywny", start: <start bloku> + 0.3, czas: 1.8, dane: {tekst}}`.
  - `przejscie_po: "ciecie"`, `"przenikanie"` gdy następny blok jest > 90 min później.
  - `efekty`: `{...rolka.efekty, zapetlenie: true, wytnij_cisze: false, tlo_z_nagran: true}`.

- [ ] **Step 1: Failing tests**: blok mowy z segmentami [[0,2],[3,5]] i przebitką od `Z2` (Z2 zaczyna się w 3 s pliku) → `przebitki[0].start === 2`; chwila z `tempo_propozycja: 3` → `tempo: 3`, `dzwiek: false`, `do - od === czas * 3`; mowa po chwili ma `dzwiek_wczesniej: 0.3`; `lektor` → `voiceover.src`, `napisy.plik`, brak `dzwiek: true, glosnosc: 1` na ujęciach; tekst → scena `tekst-natywny`; `tytul` i `znaczniki` zachowane; przerwa 120 min → `przenikanie`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Vlog naturalny: składanie rolka.json z planu"`

### Task 5: `zloz`: mikrocięcia bez przybliżeń i J-cut tylko na pierwszym kawałku

**Files:**
- Modify: `scripts/zloz.mjs:164-168` (rozkład `segmenty`)
- Create: `scripts/segmenty.mjs` (czysta funkcja wyjęta z zloz)
- Test: `tests/segmenty.test.mjs`

**Interfaces:**
- Produces: `rozlozSegmenty(ujecia: object[], { naturalny: boolean }): object[]` — to samo co dziś (kawałki z `grupa`, `przejscie_po` tylko na ostatnim, `przebitki` tylko na pierwszym), ale: `skala = u.skala ?? (naturalny ? 1 : (k % 2 ? 1.08 : 1))`; `dzwiek_wczesniej` tylko na kawałku 0 (pozostałe `undefined`) w obu trybach.

- [ ] **Step 1: Failing tests**: reklamowy → skale [1, 1.08, 1]; naturalny → [1, 1, 1]; jawne `skala: 1.2` zostaje w obu; `dzwiek_wczesniej: 0.3` tylko na pierwszym kawałku; ujęcie bez `segmenty` bez zmian.
- [ ] **Step 2: Run** `node --test tests/segmenty.test.mjs` → FAIL.
- [ ] **Step 3: Implement** `rozlozSegmenty`, w zloz zastąp pętlę wywołaniem z `{ naturalny: !!NAT }`.
- [ ] **Step 4: Run** `npm test` → PASS; `npm run zloz -- wkladka --force` na istniejącej rolce reklamowej: `index.html` różni się najwyżej brakiem zdublowanych `<audio id="uja…">` przy kawałkach (sprawdź `git diff --stat` na kopii).
- [ ] **Step 5: Commit** `"zloz: mikrocięcia bez przybliżeń w montażu naturalnym, J-cut tylko na pierwszym kawałku"`

### Task 6: `zloz`: tło z nagrań i jedna ścieżka dźwięku ujęć (montaż naturalny)

**Files:**
- Create: `scripts/dzwiek-ujec.mjs`
- Modify: `scripts/zloz.mjs` (emisja `<video>`/`<audio>` ujęć ok. linii 1389-1396; blok `ef.ambient` ok. 1324)
- Test: `tests/dzwiek-ujec.test.mjs`

**Interfaces:**
- Produces:
  - `kawalkiDzwieku(uj: {src, start, dur, od, tempo, dzwiek, glosnosc, wczesniej}[]): {src, od, start, dur, vol}[]` — tylko ujęcia z `dzwiek` i `tempo === 1`; J-cut: `start -= w`, `od -= w`, `dur += w` (w jak dziś w zloz: `min(wczesniej, od, poprzednie.dur - 0.1)`).
  - `komendaSciezki(kawalki, { wyjscie, dlugosc, fade = 0.025 }): string[]` — argumenty ffmpeg: na każdy kawałek `-ss od -t dur -i src`, `afade=in:d=fade,afade=out:st=dur-fade:d=fade,volume=vol,adelay=start*1000:all=1`, `amix=inputs=N:normalize=0`, `apad`, `-t dlugosc`, wav 48 kHz.
  - `wybierzCiszeTla(pomiary: {src, M: {t, M}[]}[], { prog = -40, min = 6, max = 10 }): {src, od, do}[]` — fragmenty ≥ 1 s z momentary < `prog`, najdłuższe pierwsze, łącznie do `max` s; `[]`, gdy łącznie < `min`... wtedy zwraca to, co jest, jeśli ≥ 2 s, inaczej `[]`.
- W zloz, gdy `NAT`: (a) `kompozycja/assets/dzwiek_ujec.wav` z `komendaSciezki` (cache: nazwa z md5 listy kawałków; plik istnieje = pomiń), jeden `<audio id="dzwiek-ujec" class="clip" data-start="0" data-track-index="30">`, wszystkie `<video>` ujęć `muted`, bez osobnych `uja*`; (b) gdy `ef.tlo_z_nagran`: `wybierzCiszeTla` po nagraniach ujęć (pomiar `ebur128` momentary jak w `jakosc-klipow.probkiKlipu`), sklejenie z `acrossfade=d=0.5`, zapętlenie `aloop` do długości rolki, `loudnorm=I=-32`, `kompozycja/assets/tlo_z_nagran.wav` (cache po md5 listy fragmentów), `<audio id="tlo" data-track-index="65">`; pusta lista → zachowanie jak `ef.ambient`.
- Przed implementacją (a) sprawdź w skillu `hyperframes-audio`, czy HyperFrames ma natywne wyciszenia dźwięku `<video>` na brzegach; jeśli tak, użyj ich zamiast renderu ffmpeg i zapisz to w MONTAZ.md (Task 12).

- [ ] **Step 1: Failing tests**: `kawalkiDzwieku` pomija ujęcie z `tempo: 2`; J-cut 0,3 przesuwa start i od o 0,3; `komendaSciezki` zawiera `afade=t=in:d=0.025`, `adelay=1500:all=1` dla startu 1,5 i `amix=inputs=2:normalize=0`; `wybierzCiszeTla` wybiera najdłuższe ciche odcinki do 10 s, zwraca `[]` przy 1,5 s ciszy.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** moduł i podpięcie w zloz.
- [ ] **Step 4: Run** `npm test` → PASS. Ręcznie: rolka testowa z `montaz: "naturalny"` i `segmenty` → `npm run render -- <p>` (draft), odsłuch: brak trzasków na cięciach, tło ciągłe.
- [ ] **Step 5: Commit** `"zloz: tło z nagrań i ścieżka dźwięku ujęć z wyciszeniami w montażu naturalnym"`

### Task 7: `kolor`: tylko wskazane klipy i przebitki

**Files:**
- Modify: `scripts/kolor.mjs` (zbieranie `uzycia`, flagi)

**Interfaces:**
- Produces: flaga `--tylko <src1,src2,...>` (ścieżki względem rolki): mierzy i poprawia tylko te klipy; zbieranie `uzycia` obejmuje też `przebitki[]` ujęć (zakres `od`..`od+czas*tempo`). Bez flagi: jak dziś plus przebitki.

- [ ] **Step 1: Implement** (logika I/O, bez testu jednostkowego; zbieranie `uzycia` wydziel do funkcji `uzyciaKlipow(rolka, tylko)` w tym pliku i sprawdź ręcznie).
- [ ] **Step 2: Verify** na kopii rolki: `npm run kolor -- <p> --wzor proxy/<mowa>.mp4 --tylko proxy/<b>.mp4 --podmien` → zmieniony tylko `<b>` (`_kolor.mp4`), także w `przebitki`, `src` nagrań z mową bez zmian.
- [ ] **Step 3: Commit** `"kolor: --tylko i przebitki"`

### Task 8: Ucięty lektor (`scripts/lektor.mjs`)

**Files:**
- Create: `scripts/lektor.mjs` (komenda) i `scripts/lektor-czasy.mjs` (czysta funkcja)
- Modify: `package.json` (`"lektor": "node scripts/lektor.mjs"`), `panel/server.mjs` (`SKRYPTY` + `"lektor"`)
- Test: `tests/lektor.test.mjs`

**Interfaces:**
- Consumes: `segmentyMowy` (Task 1).
- Produces:
  - `przeliczSlowa(slowa: Slowo[], segmenty: number[][]): Slowo[]` — słowa poza segmentami wypadają, czasy przesunięte o sumę wyciętych odcinków przed nimi.
  - `znajdzLektora(proj): string | null` — `audio/lektor.*` (najnowszy), potem `rolka.voiceover.src`, potem `proxy/L1_*` (pierwszy).
  - Komenda `npm run lektor -- <projekt> [plik]`: plik (domyślnie `znajdzLektora`) → `audio/lektor_czysty.wav` (łańcuch czystego głosu i odszumianie AI jak `normalizuj` dla mowy; użyj tej samej funkcji/łańcucha, nie kopiuj) → transkrypcja `transkrybuj --do napisy/slowa/lektor_czysty.json` → `segmentyMowy(slowa, {od: 0, do: dl, pauza: 0.5})` → `audio/lektor_ciety.wav` (kawałki z wyciszeniem 25 ms, sklejone `concat`) → `napisy/lektor_ciety.json` (`przeliczSlowa`). Wypisuje długość przed/po.

- [ ] **Step 1: Failing tests** `przeliczSlowa`: segmenty [[0,1],[2,3]], słowa w 0,2-0,5 / 1,2-1,5 (wycięte) / 2,2-2,6 → dwa słowa, drugie 1,2-1,6. `znajdzLektora` na katalogu tymczasowym z `proxy/L1_lektor.mp4` → `proxy/L1_lektor.mp4`; z `audio/lektor.webm` też → `audio/lektor.webm`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; ręcznie na nagraniu z pauzami: `lektor_ciety.wav` krótszy, napisy zgrane (podgląd w Studio).
- [ ] **Step 5: Commit** `"Lektor: czysty i ucięty z przeliczonymi napisami"`

### Task 9: Komenda `npm run vlog-naturalny`

**Files:**
- Create: `scripts/vlog-naturalny.mjs`
- Modify: `package.json` (`"vlog-naturalny": "node scripts/vlog-naturalny.mjs"`), `panel/server.mjs` (`SKRYPTY`), `scripts/modele-claude.mjs` (rodzaj zadania `vlog-naturalny`, domyślny model jak `rozpoznaj`)

**Interfaces:**
- Consumes: wszystko z Task 1-4, 7, 8; `claudeJson` (`scripts/claude-json.mjs`), `zgodaNaWizerunek`, `osobaZConfigu`, `czytajBrief`, `uruchom`, `ffprobe` (`lib.mjs`).
- Produces: `zrodlaPrzebitek(proj, { okna }): Okno[]` (eksport; w tym projekcie zwraca okna rolki z `zrodlo: "rolka"`) — miejsce na projekty 2 i 3; raport `kompozycja/vlog-naturalny.json` = `{utworzono, rodzaj, powod_rodzaju, cel, dlugosc, zdan, okien, decyzje: [{plik, decyzja, powod}], usuniete_powtorzenia, poprawki, ostrzezenia, plan_z: "claude"|"bez-ai"|"bez-ai po błędzie", koszt_usd}`.

Przebieg (kolejność ze spec, Etapy 1-4):
1. Ochrona jak w `vlog.mjs` (ręczne ujęcia bez `--force` → `blad`; kopia `rolka.przed-vlog.json`).
2. `normalizuj` nowych plików z `raw/` bez `--cisza`; `godzinaNagrania` i `probkiKlipu` każdego (Task 2).
3. Lektor: `znajdzLektora`; jeśli jest, a nie ma `audio/lektor_ciety.wav` nowszego niż źródło → uruchom `npm run lektor` (Task 8).
4. Mowa: `czyMowa` → transkrypcja `transkrybuj --do napisy/slowa/<nazwa>.json` (cache jak dopasuj-kwestie) → < 1,2 słowa/s albo błąd transkrypcji = ujęcie bez mowy + wpis w `decyzje` (RF5). `podzielNaZdania` (ciągła numeracja Z1… po plikach w kolejności godzin), `usunPowtorzenia`.
5. `wykryjRodzaj` (gdy `--rodzaj auto`).
6. Okna: `najlepszeOkna` dla ujęć bez mowy; twarz: `scripts/twarz.py` (cache `kompozycja/twarz/`), okno `twarz: true` przy ≥ 4% kadru w ≥ 30% klatek; rytm: `scripts/analiza_akcji.py` jak w `akcja.mjs`, okno w rytmie ≥ 0,55 przez ≥ 2,5 s → `tempo_propozycja` 3 (2 przy 2,5-4 s).
7. Opisy okien (pomijane przy `--bez-ai`): klatka ze środka każdego okna (`ffmpeg -ss … -frames:v 1 -vf scale=360:-2`) do katalogu tymczasowego, jedno `claudeJson(prompt, schemat, { obrazy: kat })` → `{id, opis, czynnosc, twarz_innej_osoby}` na okno; `twarz_innej_osoby: true` też ustawia `twarz: true`. Cache `kompozycja/vlog-naturalny/okna.json` (klucz: src + mtime + od + do). Gdy istnieje `kompozycja/rozpoznanie.json`, jego opis pliku idzie do promptu jako kontekst dla okien tego pliku.
8. Plan: `claudeJson(prompt, SCHEMAT_PLANU)` z zasadami ze spec (Etap 3, akapit „Zasady dla Claude”), imieniem z `osobaZConfigu()`, zgodą z `zgodaNaWizerunek`. `walidujPlan`; `bledy` → jedna ponowna próba z listą błędów w prompcie; dalej błąd albo `--bez-ai` → `planBezAI`.
9. `zlozRolke` → zapis `rolka.json`.
10. Po zapisie: stabilizacja (`stabilizuj --podmien`) maks. 3 okien użytych w montażu z `ruch > 6 × mediana`; kolor `kolor --wzor <pierwsze nagranie z mową> --tylko <src ujęć bez mowy i przebitek> --podmien` (pomiń przy `--bez-koloru` albo braku nagrań z mową).
11. Raport + podsumowanie w konsoli (`ok`/`uwaga`), na końcu `Dalej: npm run zloz -- <p>`.

- [ ] **Step 1: Implement** `scripts/vlog-naturalny.mjs` wg przebiegu (I/O; logika decyzji tylko w modułach z Task 1-4).
- [ ] **Step 2: Verify `--bez-ai`** na kopii rolki z wieloma klipami dnia (np. kopia `firmy/beskidstudio/01_PROJEKTY/2026-11-18_gabinet_termolifting` do katalogu tymczasowego w `01_PROJEKTY` tej firmy): `npm run vlog-naturalny -- <kopia> --bez-ai --force` → `rolka.json` z `format: 12`, raport bez błędów, `npm run zloz` i `npm run render` (draft) przechodzą.
- [ ] **Step 3: Verify z Claude** na tej samej kopii: plan z Claude (`plan_z: "claude"`), koszt w raporcie i `_koszty-ai.jsonl`; obejrzyj render: mowa bez „yyy”, przebitki pasują do zdań, brak plansz i CTA.
- [ ] **Step 4: Verify każdy rodzaj**: `--rodzaj opowiesc` (jedno dłuższe nagranie z mową) i `--rodzaj lektor` (nagranie lektora w `audio/lektor.webm`), render roboczy każdego.
- [ ] **Step 5: Run** `npm test` → PASS. **Commit** `"Vlog naturalny: komenda vlog-naturalny"`

### Task 10: Panel: karta vloga i nagrywanie lektora

**Files:**
- Modify: `panel/public/app.js` (`kartaVloga`, `podepnijVlog`, prompt asystenta vloga ok. linii 2836-2850), `panel/server.mjs` (trasa zapisu lektora, `vlogNaturalny` w danych projektu obok `vlog`), `panel/public/style.css`

**Interfaces:**
- Consumes: skrypty `vlog-naturalny`, `lektor` (Task 8, 9) przez `uruchom(...)`; raport `kompozycja/vlog-naturalny.json`.
- Produces: `POST /api/projekt/<p>/lektor` (body: surowy plik audio, nagłówek nazwy jak przy wgrywaniu) → zapis `audio/lektor.webm` (nadpisuje, poprzedni jako `audio/lektor.poprzedni.webm`), odpowiedź `{ok, plik}`; dane projektu mają `vlogNaturalny` (raport albo null).

- [ ] **Step 1: Karta**: przełącznik „🎬 naturalny (mowa, dźwięk z miejsca) | 🎵 w rytmie muzyki”, domyślnie naturalny dla rolek bez `vlog` albo z `vlog.naturalny`; przy naturalnym: rodzaj (auto / dzień z telefonem / lektor wieczorem / opowieść), długość (15-90, domyślnie 45), „Ułóż vlog” → `uruchom("vlog-naturalny", [P.nazwa, "--rodzaj", r, "--dlugosc", d, ...(force ? ["--force"] : [])])`, okno „Zastąpić ułożone ujęcia?” jak dziś. Raport: chipy `decyzje`, `usuniete_powtorzenia`, `poprawki`, `ostrzezenia`, rodzaj z `powod_rodzaju`. Karta widoczna także dla `rolka.vlog?.naturalny`.
- [ ] **Step 2: „🎙️ Nagraj lektora”**: okno z tekstem lektora z brief.md (sekcja, którą dziś pisze asystent) w teleprompterze (użyj istniejącej funkcji `teleprompter` z app.js, jeśli przyjmie dowolny tekst; inaczej wydziel jej przewijanie), nagrywanie `getUserMedia({audio: true})` + `MediaRecorder` (webm/opus), odsłuch, „Nagraj jeszcze raz”, „Zapisz” → POST trasy, potem `uruchom("lektor", [P.nazwa])`.
- [ ] **Step 3: Asystent vloga**: krok 5 promptu zamiast materiału L1 kieruje do „🎙️ Nagraj lektora” (tekst zapisuje do brief.md jak dziś).
- [ ] **Step 4: Verify** (panel przez Eksplorator/API wg pamięci projektu, nie z narzędzi Claude): ułożenie vloga z panelu, nagranie lektora w przeglądarce, plik w `audio/`, ponowne ułożenie w rodzaju lektor; zrzut ekranu karty.
- [ ] **Step 5: Commit** `"Panel: vlog naturalny i nagrywanie lektora"`

### Task 11: Telefon: lektor

**Files:**
- Modify: `panel/telefon.mjs` (nowa trasa), `panel/telefon/telefon.html`, `panel/server.mjs` (funkcja `wgrajLektor` w `api` telefonu, wspólna z trasą z Task 10)

**Interfaces:**
- Consumes: zapis lektora z Task 10 (ta sama funkcja serwera).
- Produces: `POST /t/<klucz>/api/rolka/<p>/lektor` (te same zabezpieczenia co reszta telefonu), `GET /t/<klucz>/api/rolka/<p>/lektor-tekst` → `{tekst}` z brief.md.

- [ ] **Step 1: Implement**: przy rolce z `vlog.naturalny` albo `format: 12` przycisk „🎙️ Lektor”: tekst w istniejącym teleprompterze telefonu (`teleprompter(m)` przyjmie obiekt z polem `teleprompter: [tekst]`), nagranie audio (`MediaRecorder`), odsłuch, wysyłka.
- [ ] **Step 2: Verify** z telefonu w tej samej sieci: nagranie trafia do `audio/lektor.webm` rolki.
- [ ] **Step 3: Commit** `"Telefon: nagrywanie lektora do vloga"`

### Task 12: Dokumentacja

**Files:**
- Modify: `docs/MONTAZ.md` (nowa sekcja `## Vlog naturalny`; w „Vlog / daily” zdanie, że to tryb „w rytmie muzyki”; w „Ujęcia w rolka.json mogą mieć” uwaga o skali kawałków w montażu naturalnym), `docs/PANEL.md` (karta vloga, nagrywanie lektora w panelu i na telefonie), `CLAUDE.md` (linie komend `vlog-naturalny` i `lektor`, pozycja „Vlog naturalny” w spisie MONTAZ), `.claude/skills/rolki-beauty/references/rolka-json.md` (`efekty.tlo_z_nagran`, `vlog.rodzaj`, `vlog.naturalny`, `format: 12`, kawałki `segmenty` bez 1,08 w naturalnym)

- [ ] **Step 1: Write** sekcje: przepływ, progi (te z Global Constraints, poprawione po próbach z Task 9), plan Claude i walidacja, tło z nagrań, ścieżka dźwięku ujęć, lektor, testy, wynik prób (czas, koszt, rodzaje).
- [ ] **Step 2: Check** `CLAUDE.md` dalej ok. 10 KB (`wc -c CLAUDE.md`).
- [ ] **Step 3: Commit** `"Dokumentacja: vlog naturalny"`
