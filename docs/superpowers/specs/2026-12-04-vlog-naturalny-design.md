# Vlog naturalny: projekt silnika

Data: 2026-12-04. Projekt 1 z 3 (2: katalog nagrań z biblioteki i archiwum, 3: przebitki z internetu, osobno, później).

## Po co

Obok rolek montowanych „profesjonalnie” (hook, plansze, efekty, cięcia na bit) gabinet potrzebuje filmów, które wyglądają jak vlog nagrany i zmontowany przez prowadzącą: ludzki, mówiony, bez reklamy. Obecny `npm run vlog` (`scripts/vlog.mjs`) tego nie daje: tnie wszystko na bit, mowę skraca do 6 s na klip, dokłada `hook-tytul`, CTA „Obserwuj”, dźwięki i `punch_in`, a dźwięk z miejsca ścisza osobno w każdym klipie (tło skacze na cięciach). W vlogu naturalność robi głos i dźwięk z miejsca, nie rytm cięć.

## Trzy rodzaje vloga (ustalone z użytkownikiem)

Jeden silnik: główna ścieżka głosu, pod nią obraz dnia.

| Rodzaj (`--rodzaj`) | Kręgosłup | Obraz |
|---|---|---|
| `dzien` | wypowiedzi do telefonu z ciągu dnia, po kolei w czasie | między wypowiedziami „chwile”: krótkie ujęcia dnia z dźwiękiem z miejsca |
| `lektor` | jedno nagranie komentarza, nagrane wieczorem | ujęcia dnia pod głosem, dobrane do zdań; dźwięk z miejsca cicho |
| `opowiesc` | jedno (lub kilka) dłuższe nagranie „siedzę i opowiadam” | twarz na początku i w ważnych zdaniach, reszta to przebitki pasujące do treści |

Przebitki w tym projekcie: tylko nagrania tej rolki (`raw/` -> `proxy/`). Biblioteka, archiwum i internet dojdą w projektach 2 i 3 przez to samo miejsce: funkcję zwracającą listę kandydatów na przebitki (niżej „Źródła przebitek”).

## Cele

- Film, który da się opublikować bez ręcznego montażu, w każdym z trzech rodzajów.
- Mowa cięta jak u vlogerki: bez „yyy”, zająknięć, długich pauz i powtórzonych podejść, ale z oddechem (nie robotycznie).
- Dźwięk płynny: jedno ciągłe tło pod całością, bez trzasków i skoków głośności na cięciach, głos lekko zachodzi na sąsiednie ujęcia.
- Domyślnie wygląd naturalny: `montaz: "naturalny"` (już istnieje w `scripts/montaz-naturalny.mjs`), napisy w stylu `vlog`.
- Przebitki pasują do treści zdania (decyzja Claude), a nie tylko do kolejności.
- Lektor nagrywany w panelu i na telefonie z tekstem w teleprompterze.

## Nie-cele (w tym projekcie)

- Katalog biblioteki i archiwum, przebitki z internetu (projekty 2 i 3).
- Cięcia na bit, muzyka (bez zmian: muzyka tylko z licencją albo w aplikacji IG).
- Polski TTS (nie ma), klonowanie głosu.
- Rozmycie twarzy klientek (v1 tylko pomija takie fragmenty; rozmycie może dojść później).
- Usunięcie obecnego `npm run vlog`: zostaje jako „vlog w rytmie muzyki”.

## Antycele (porażka, nawet jeśli działa)

- Film wygląda jak reklama albo szablon CapCut (plansze, CTA, efekty dźwiękowe, zoomy).
- Mowa brzmi poszatkowana: cięcia w środku słowa, wycięte wszystkie oddechy, skoki głośności.
- W kadrze twarz klientki bez zgody na wizerunek.
- Prowadząca musi ręcznie układać przebitki, żeby wynik miał sens.
- Przebitka pokazuje coś sprzecznego ze zdaniem (np. „pierwsza klientka” na tle sprzątania wieczorem).

## Ograniczenia

- Zasady z CLAUDE.md: zero obietnic medycznych, twarz klientki tylko za zgodą (`zgoda na wizerunek: tak` w brief.md), bez wygładzania skóry i podbijania nasycenia, safe zone, wszystko po polsku, bez długich myślników, imię prowadzącej z `osobaZConfigu()`.
- Transkrypcja: `scripts/transkrybuj.mjs` (`--language pl`, Parakeet, fallback faster-whisper).
- Claude bez narzędzi przez `claudeJson` (`scripts/claude-json.mjs`), z obrazkami przez opcję `obrazy` (tylko Read w katalogu tymczasowym), koszt zapisuje się sam.
- Panel tylko wywołuje skrypty (`uruchom(...)` w `panel/public/app.js`, lista `SKRYPTY` w `panel/server.mjs`).
- Testy: `node --test "tests/**/*.test.mjs"`; logika decyzji w czystych modułach, testowalna bez ffmpeg i Claude.

## Podejścia (rozważone)

- **A. Rozbudować `vlog.mjs`** o trzy tryby i dobór przebitek po słowach kluczowych. Najszybsze, ale skrypt od podstaw układa wszystko pod bit, a słowa kluczowe słabo trafiają przebitki („i wtedy się zaczęło” nie mówi, co pokazać). Odrzucone.
- **B. Nowy przepływ: skrypty liczą, Claude układa, skrypt składa.** Skrypty robią to, co mierzalne (transkrypcja, cięcie mowy, jakość klipów, kolor, przyspieszenia, twarze), Claude dostaje zdania z czasami i opisy przebitek i zwraca plan, skrypt sprawdza plan i pisze `rolka.json`. Tak działają już `rozpoznaj` i reżyseria. **Wybrane przez użytkownika.**
- **C. Claude montuje sam przez autopilota** (pisze `rolka.json` od zera). Mało kodu, ale wynik za każdym razem inny, droższy, trudny do testów, a zgadywane czasy cięć psują naturalną mowę. Odrzucone.

## Projekt

### Komenda

```
npm run vlog-naturalny -- <projekt> [--rodzaj auto|dzien|lektor|opowiesc] [--dlugosc 45] [--bez-ai] [--bez-koloru] [--force]
```

- `scripts/vlog-naturalny.mjs`: przepływ (ffmpeg, transkrypcja, Claude, zapis).
- `scripts/vlog-naturalny-plan.mjs`: czysty moduł (cięcie mowy na potrzeby vloga, wykrywanie powtórzonych podejść, plan bez AI, walidacja planu Claude, składanie `rolka.json`). Testy w `tests/vlog-naturalny.test.mjs`.
- `--rodzaj auto` (domyślnie): jest lektor -> `lektor`. Lektor szukany w kolejności: `audio/lektor.*` (nowe nagrania z panelu i telefonu), `rolka.voiceover.src`, nagranie materiału `L1` ze scenariusza (`proxy/L1_*`, tak nagrywa go dziś asystent vloga); jedno nagranie z mową ≥ 30 s i mową w ≥ 60% czasu -> `opowiesc`; inaczej `dzien`. Wynik i powód w raporcie.
- `--dlugosc`: cel w sekundach (domyślnie 45, zakres 15-90). Mowa ma pierwszeństwo: przy dłuższej mowie Claude skraca, wybierając całe zdania, nie przyspieszając.
- `--force`: nadpisuje ręcznie ułożony montaż (jak w `vlog.mjs`, z kopią `kompozycja/rolka.przed-vlog.json`).
- Wynik: `kompozycja/rolka.json` + raport `kompozycja/vlog-naturalny.json` (rodzaj, decyzje, odrzucone klipy z powodem, ostrzeżenia, koszt).

### Etap 1: przygotowanie materiału

1. `normalizuj` nowych plików z `raw/` (bez `--cisza`: ciszę w mowie tnie ten silnik na granicach słów, a w ujęciach bez mowy cisza jest częścią klimatu).
2. Podział na nagrania z mową i bez: pomiar głośności jak w `vlog.mjs` (`glosnosc`, momentary > -30 LUFS przez ≥ 2 s i > 45% klipu), potwierdzony transkrypcją (≥ 1,2 słowa/s). Lektor (`audio/lektor.*`) zawsze jako mowa.
3. Transkrypcja nagrań z mową do `napisy/slowa/<plik>.json` (cache jak w `dopasuj-kwestie`: pomija, gdy json nowszy od proxy).
4. Jakość ujęć bez mowy: ocena próbek co 0,25 s jak w `vlog.mjs` (ostrość, jasność, ruch, względem mediany dnia). Wspólną część (pomiary `seria`, `ocenaProbki`, godzina nagrania) przenieść do modułu współdzielonego, żeby `vlog.mjs` i nowy silnik liczyły to samo. Z każdego klipu do 3 najlepszych okien 1,2-4 s (nie jedno, bo Claude potrzebuje wyboru).
5. Opis „co widać” **każdego okna** (nie pliku: `rozpoznaj` opisuje cały plik z 3 klatek i pomija pliki użyte w montażu, więc tu go nie wystarcza): po jednej klatce ze środka każdego okna, wszystkie klatki rolki w jednym wywołaniu `claudeJson(..., { obrazy })`, wynik na okno: opis (do 12 słów), czynność, czy widać twarz osoby innej niż prowadząca. Cache `kompozycja/vlog-naturalny/okna.json` po pliku, jego czasie zmiany i oknie. Szacunek kosztu: jak `rozpoznaj` na 9 plików (ok. 0,2-0,4 USD), do potwierdzenia na próbie. `rozpoznanie.json`, jeśli jest, idzie do promptu jako dodatkowy kontekst. `--bez-ai` = opis z nazwy pliku i godziny.
6. Twarze: dla ujęć bez mowy mapa twarzy (`scripts/twarz.py`, cache `kompozycja/twarz/`). Okno z twarzą zajmującą ≥ 4% kadru w ≥ 30% klatek oznaczone `twarz: true` (moja propozycja progów, do strojenia). W nagraniach z mową twarz to prowadząca i nie jest oznaczana.
7. Długie czynności: okna z rytmem z `analiza_akcji.py` (jak w `akcja.mjs`, rytm ≥ 0,55 przez ≥ 2,5 s) dostają propozycję przyspieszenia `tempo` 2-4 albo `krzywa: "rozped"`, żeby 20 minut zabiegu zmieściło się w 2-3 s. **Decyzja użytkownika: przyspieszone ujęcia są bez własnego dźwięku** (tak działa dziś `zloz`: tempo ≠ 1 i `krzywa` wyciszają ujęcie), słychać pod nimi ciągłe tło z nagrań. Walidacja ustawia `dzwiek: false` przy przyspieszeniu.
8. Poruszone ujęcia z dobrą treścią: zamiast odrzucenia stabilizacja (maks. 3 na film, bo trwa; reszta zostaje z uwagą w raporcie).
9. Kolor dnia: wyrównanie do pierwszego nagrania z mową (tylko balans bieli i jasność, bez nasycenia). `--bez-koloru` pomija.
10. Kolejność dla 8 i 9 (decyzja budującego po recenzji): `kolor` i `stabilizuj` z `--podmien` przepisują tylko `src` w istniejącym `rolka.json` i zmieniają nazwy na `_kolor.mp4` / `_stab.mp4`. Dlatego oba biegną **po** zapisaniu `rolka.json` i **tylko na ujęciach bez mowy** (przebitki, chwile). Nagrania z mową zostają bez zmian nazwy, więc klucze `napisy.zrodla`, cache słów i twarzy działają dalej. Budujący sprawdza, że `--podmien` przepisuje też `src` w `przebitki[]`; jeśli nie, dopisuje to.

### Etap 2: cięcie mowy

- Wspólna logika z `dopasuj-kwestie` (wypełniacze `WYPELNIACZE`, powtórzone słowa, pauzy) przeniesiona do modułu współdzielonego i używana w obu miejscach (bez zmiany wyników `dopasuj-kwestie`: test regresji).
- Na potrzeby vloga łagodniej: pauza wycinana dopiero > 0,5 s (zostaje ok. 0,25 s oddechu), żeby nie brzmiało robotycznie. Moja propozycja progów, do strojenia na nagraniach.
- Powtórzone podejścia: gdy prowadząca powtarza zdanie (podobieństwo słów ≥ 0,7 do zdania tuż przed, w tym samym albo kolejnym pliku), zostaje ostatnie albo lepiej ocenione (mniej „yyy”, pełne zdanie), reszta wypada. Decyzja w raporcie.
- Zdania: podział transkrypcji na zdania (interpunkcja z transkrypcji, a gdy jej brak, pauza > 0,6 s). Każde zdanie dostaje id (`Z1`, `Z2`…), tekst, plik, od/do, segmenty, długość.

### Etap 3: plan od Claude

`claudeJson` (bez obrazów, opisy są już tekstem) dostaje: rodzaj, cel długości, zdania z id i czasem, listę przebitek (id, opis, godzina, długość, `twarz`, propozycja tempa), imię prowadzącej (`osobaZConfigu()`), zgodę na wizerunek z brief.md i zasady naturalnego montażu. Zwraca JSON (schemat w module):

```json
{
  "bloki": [
    { "typ": "mowa", "zdania": ["Z1", "Z2"], "twarz": "cala|poczatek|brak",
      "przebitki": [{ "id": "P4", "start_zdanie": "Z2", "czas": 2.4 }] },
    { "typ": "chwila", "przebitka": "P7", "czas": 2.0, "dzwiek": true },
    { "typ": "tekst", "tekst": "9:12, kawa nr 2", "przy_bloku": 2 }
  ],
  "pominiete_zdania": ["Z5"],
  "uzasadnienie": "krótko"
}
```

Zasady dla Claude w prompcie: zacznij od najciekawszego momentu (zdanie albo chwila), nie od powitania; nie wymyślaj tekstu do napisów mowy (napisy idą z transkrypcji); teksty na ekranie maks. 3, krótkie, mówione; w `dzien` kolejność bloków zgodna z godziną; w `opowiesc` twarz w pierwszym zdaniu i przy puencie; przebitka ma pasować do treści zdania; okien z `twarz: true` nie używaj bez zgody; koniec naturalny (ostatnie zdanie albo chwila pod zapętlenie), bez CTA.

**Walidacja (czysty moduł)** przed zapisem: istniejące id; przebitka 1,2-4 s i mieści się w swoim oknie; żadne okno użyte dwa razy; w `dzien` i `opowiesc` twarz w pierwszym bloku mowy; okna `twarz: true` odrzucone, gdy brak zgody; długość ≤ cel + 20%; maks. 3 teksty. Błędy naprawialne (za długa przebitka, za dużo tekstów) poprawiane automatycznie z wpisem w raporcie; plan nie do naprawy (np. nieistniejące id w większości bloków) = jedna ponowna próba z listą błędów, potem plan bez AI.

**Plan bez AI** (`--bez-ai` albo błąd Claude): `dzien` = bloki po godzinie, wypowiedzi z twarzą, między nimi najlepsza chwila z sąsiedniej godziny; `lektor` = przebitki po kolei w czasie, równo pod zdaniami; `opowiesc` = twarz w pierwszym i ostatnim zdaniu, przebitki po kolei w czasie pod resztą.

### Etap 4: złożenie `rolka.json`

- `montaz: "naturalny"`, `format: 12` (nowy numer formatu „vlog naturalny”; 11 zostaje dla vloga w rytmie, do sprawdzenia przez budującego, czy numer 12 jest wolny), `vlog: { rodzaj, dlugosc_cel, utworzono, naturalny: true }`.
- Blok mowy = ujęcie `{src, od, do, segmenty, dzwiek: true, glosnosc: 1}`; przebitki w polu `przebitki` (obraz nad głosem, `start` względem ujęcia). `twarz: "brak"` = przebitki pokrywają całe ujęcie; `"poczatek"` = twarz przez pierwsze zdanie.
- Chwila = ujęcie z `dzwiek: true`, `glosnosc` ok. 0,8 (dźwięk z miejsca słychać); przyspieszona chwila (`tempo`/`krzywa`) bez dźwięku.
- J-cut: `dzwiek_wczesniej` 0,3 s dostaje **blok mowy** po chwili (to jego głos wchodzi wcześniej, pod koniec chwili), nie chwila.
- `lektor`: `voiceover: {src: "audio/lektor_ciety.wav", start: 0}`, ujęcia = przebitki po kolei z `dzwiek: true, glosnosc: 0,15` (dźwięk z miejsca cicho pod głosem), czasy z planu przeliczone na oś lektora.
- Tekst = scena `tekst-natywny` (start = początek wskazanego bloku + 0,3 s, czas 1,8 s).
- `napisy: { wlacz: true, zrodla: {...} }` z plików mowy (dla lektora `plik`/`zrodlo` z transkrypcji lektora), styl `vlog` ustawi montaż naturalny.
- `efekty`: `zapetlenie: true`, `wytnij_cisze: false`, `tlo_z_nagran: true` (niżej); reszta efektów reklamowych wyłączona przez montaż naturalny.
- Przejścia: `ciecie`; między blokami z dużą zmianą godziny (> 90 min) `przenikanie`.

### Zmiany w `zloz` dla mikrocięć (z recenzji kodu)

- **Cięcia w mowie bez przybliżeń (decyzja użytkownika: zwykłe cięcie ze skokiem, jak u vlogerek).** Dziś `zloz` rozkłada `segmenty` na kawałki ze `skala` na zmianę 1 / 1,08. W montażu naturalnym kawałki dostają `u.skala ?? 1` (bez naprzemiennego 1,08). Montaż reklamowy bez zmian.
- **J-cut tylko na pierwszym kawałku.** Dziś kawałki powstają przez `...u`, więc `dzwiek_wczesniej` trafia do każdego kawałka i każdy odtwarza wcześniej wycięte „yyy” albo pauzę. Poprawka (dotyczy wszystkich rolek, to błąd): `dzwiek_wczesniej` zostaje tylko na pierwszym kawałku, pozostałe dostają `undefined`.

### Nowe w `zloz`: tło z nagrań i miękkie cięcia dźwięku

- `efekty.tlo_z_nagran`: ciągłe tło pod całym filmem z prawdziwego dźwięku gabinetu, nie z szumu generowanego (`ambient`). Z nagrań rolki wybrać ok. 6-10 s najcichszych fragmentów bez mowy (momentary < -40 LUFS, bez trzasków), skleić z przenikaniem, zapętlić na długość filmu, głośność ok. -32 LUFS, pod mową i lektorem. Plik w `kompozycja/assets/tlo_z_nagran.wav` (cache po liście źródeł). Gdy nie ma cichych fragmentów: fallback do obecnego `ambient`.
- Miękkie cięcia (recenzja: `zloz` nie ma dziś żadnych wyciszeń dźwięku ujęć, jedyne `data-fade-out` jest na muzyce; dźwięk ujęcia to sam `<video>` albo zwykły `<audio>`). Decyzja budującego: w montażu naturalnym `zloz` renderuje **jedną ścieżkę dźwięku ujęć** ffmpegiem (`kompozycja/assets/dzwiek_ujec.wav`): każdy kawałek dźwięku (ujęcia, `segmenty`, J-cuty, głośności) wycięty z pliku, z wyciszeniem 25 ms na obu brzegach, ułożony na osi rolki (`adelay` + `amix` bez normalizacji); wideo ujęć wtedy wyciszone, w kompozycji jeden `<audio>`. Cache po skrócie listy kawałków. Gdy HyperFrames ma natywne wyciszenia dla dźwięku `<video>`, budujący może użyć ich zamiast tego (sprawdzić w skillu `hyperframes-audio`). Montaż reklamowy bez zmian.

### Lektor: nagrywanie

Kolejność pracy: najpierw tekst, potem nagranie, potem montaż pod głos (obraz idzie za głosem, więc nie trzeba patrzeć na obraz w trakcie nagrywania).

1. Tekst: istniejący asystent „✦ Claude: opisy rozdziałów, twarze, lektor” rozszerzony o tryb dla vloga naturalnego: pisze tekst lektora z opisów klipów dnia (ok. 2,2 słowa/s na cel długości, mówiony, po polsku, bez obietnic medycznych) do `brief.md` (sekcja lektora, jak dziś).
2. Nagranie w panelu: przycisk „🎙️ Nagraj lektora” w karcie vloga: teleprompter z tym tekstem (jak istniejący teleprompter), nagrywanie mikrofonem w przeglądarce (MediaRecorder), odsłuch, „Nagraj jeszcze raz”, zapis do `audio/lektor.webm` (serwer: nowa trasa zapisu pliku do `audio/`).
3. Nagranie na telefonie: w `panel/telefon` przy rolce vloga przycisk „🎙️ Lektor”: ten sam tekst w teleprompterze, nagranie audio, wysyłka do `audio/` tej rolki (rozszerzenie `wgrajRaw`/nowa trasa, ten sam klucz i zabezpieczenia co reszta telefonu).
4. Po nagraniu: `normalizuj`-owy łańcuch czystego głosu (odszumianie AI, jeśli zainstalowane) do `audio/lektor_czysty.wav` i transkrypcja. `voiceover` w `zloz` to jeden ciągły klip bez kawałków, więc (decyzja budującego) silnik **renderuje ucięty lektor** `audio/lektor_ciety.wav` (kawałki z etapu 2 sklejone z wyciszeniami 25 ms) i zapisuje transkrypcję z przeliczonymi czasami `napisy/lektor_ciety.json` (`napisy.plik`/`zrodlo` wskazują na nie). `zloz` bez zmian dla lektora. Potem `vlog-naturalny --rodzaj lektor` układa przebitki pod zdania uciętego lektora.
5. Asystent vloga przestaje nagrywać lektora jako materiał `L1`: prompt kieruje do przycisku „🎙️ Nagraj lektora”. Stare rolki z `L1` dalej działają (wykrywanie wyżej).

### Panel

- Karta vloga (`kartaVloga` w `panel/public/app.js`): wybór „Charakter: 🎬 naturalny (mowa, dźwięk z miejsca) | 🎵 w rytmie muzyki (dotychczasowy)”, przy naturalnym: rodzaj (auto / dzień z telefonem / lektor wieczorem / opowieść), długość, „Ułóż vlog”, „🎙️ Nagraj lektora”. Domyślnie naturalny dla nowych vlogów.
- Raport: chipy decyzji jak dziś (wybrane, odrzucone z powodem, pominięte zdania, powtórzone podejścia, przyspieszenia, ostrzeżenia o twarzach), plus rodzaj i powód wyboru przy `auto`.
- Karta pokazuje się też przy rolkach z `vlog.naturalny`.

### Dokumentacja

- `docs/MONTAZ.md`: nowa sekcja `## Vlog naturalny` (przepływ, progi, plan Claude, walidacja, tło z nagrań, lektor), wzmianka w sekcji „Vlog / daily”, że stary tryb to „w rytmie muzyki”.
- `CLAUDE.md`: linia komendy `npm run vlog-naturalny` i pozycja w spisie MONTAZ.
- `.claude/skills/rolki-beauty/references/rolka-json.md`: `efekty.tlo_z_nagran`, `vlog.rodzaj`/`vlog.naturalny`, format 12.
- `docs/PANEL.md`: karta vloga i nagrywanie lektora (panel i telefon).

### Źródła przebitek (miejsce na projekty 2 i 3)

`zrodlaPrzebitek(proj, opcje)` zwraca listę `[{id, src, od, do, opis, godzina, twarz, tempo_propozycja, zrodlo: "rolka"}]`. W tym projekcie tylko `zrodlo: "rolka"`. Katalog biblioteki dopisze `zrodlo: "biblioteka"`, internet `zrodlo: "internet"` (z licencją i oznaczeniem w panelu), bez zmian w planie Claude i walidacji.

## Ustalenia z recenzji kodu (stan na 2026-12-04)

Sprawdzone: format 12 jest wolny (11 używają `vlog.mjs` i `opcje-montazu.mjs`); `przebitki`, `dzwiek_wczesniej`, `voiceover`, `napisy.zrodla`, `tekst-natywny`, `ambient` działają jak opisano; przebitki dotyczą całego ujęcia z `segmenty`, `start` liczony od pierwszego kawałka. Decyzje użytkownika: przyspieszone ujęcia bez dźwięku (1a), cięcia w mowie zwykłe, bez przybliżeń (2a).

## Testy

- Cięcie mowy dla vloga (próg pauzy 0,5 s, wypełniacze, zająknięcia) i test regresji: `dopasuj-kwestie` daje te same segmenty po przeniesieniu logiki.
- Powtórzone podejścia: zostaje ostatnie / lepsze.
- `--rodzaj auto` na sztucznych danych.
- Walidacja planu: każdy błąd z listy wykryty, naprawialne poprawione, twarz bez zgody odrzucona.
- Plan bez AI dla każdego rodzaju.
- Składanie `rolka.json`: przebitki w czasie ujęcia, lektor na osi voiceover, J-cut na bloku mowy, teksty, przyspieszone chwile bez dźwięku.
- `zloz`: kawałki `segmenty` w montażu naturalnym ze skalą 1; `dzwiek_wczesniej` tylko na pierwszym kawałku (też w reklamowym); ścieżka dźwięku ujęć z wyciszeniami (lista kawałków liczona w czystej funkcji).
- Ucięty lektor: przeliczenie czasów transkrypcji po wycięciu kawałków.
- Ręcznie: jedna prawdziwa rolka każdego rodzaju, render roboczy, odsłuch cięć i tła.

## Zostawione budującemu

- Dokładne progi (pauza, twarz 4%/30%, głośność tła) po próbach na nagraniach; zapisać wynik w MONTAZ.md.
- Gdzie dokładnie leżą moduły współdzielone (np. `scripts/ciecie-mowy.mjs`, `scripts/jakosc-klipow.mjs`).
- Kształt promptu Claude i schematu (byle spełniał zasady wyżej), model z `modele-claude.mjs` pod nowym rodzajem zadania.
- Wygląd przycisków i okienek w panelu i na telefonie (w stylu istniejących).
