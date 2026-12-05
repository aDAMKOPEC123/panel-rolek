# Audyt autopilota: poprawki struktury montażu

## Po co

Recenzentka w audycie autopilota (`scripts/audyt-autopilota.mjs`) widzi słabe miejsca rolki („nudno od 6. do 9. s”, „hook za późno”), ale sama zmienia tylko 8 ustawień globalnych (napisy od dołu, głośności, wyłączenie efektu). Resztę zostawia jako radę. Cel: agent sam przycina i przestawia ujęcia, sprawdza nową wersję i zostawia ją tylko wtedy, gdy wyszła lepiej. To największa luka względem asystentów AI w Premiere 27 / After Effects 27 i EditPilot w CapCut.

## Cele

- Recenzentka może zwrócić operacje na ujęciach: przytnij, przyspiesz cichy fragment, przenieś, usuń.
- Kod sprawdza każdą operację, wykonuje ją i przesuwa elementy liczone od początku rolki (sceny, znaczniki).
- Wersja po zmianach przechodzi tę samą kontrolę co dziś i zostaje tylko, gdy jest lepsza.
- Prowadząca może jednym przyciskiem cofnąć poprawki recenzentki.

## Poza zakresem

- Dodawanie nowych scen z szablonów i nowych tekstów (wariant C odrzucony).
- Dobieranie nagrań spoza tych, które już są w `rolka.json`.
- Zmiany w „Dokończ z Claude” i w edytorze osi czasu.

## Czego nie wolno (anty-cele)

- Ucięcie słowa w połowie albo zgubienie kwestii ze scenariusza, której nie ma w żadnym innym ujęciu.
- Rozjechanie lektora z obrazem.
- Przestawianie ręcznego montażu wbrew prowadzącej, zmiana treści scen, usuwanie przed/po.
- Skrócenie rolki do strzępu.

## Podejścia

1. **Recenzentka podaje operacje, kod je wykonuje (wybrane).** Tanio, przewidywalnie, testowalne; recenzentka nie może zepsuć pliku.
2. Recenzentka zwraca całą nową listę ujęć: gubi pola ujęć, trudno sprawdzić i pokazać zmiany.
3. Osobny agent z narzędziami edytujący `rolka.json`: drogi, wolny, dubluje „Dokończ z Claude”.

Zakres B (skracanie i kolejność), droga 1: wybór prowadzącej w rozmowie 2026-12-05.

## Projekt

### Operacje (nowe pole `struktura` w odpowiedzi recenzentki, maks. 4 na rundę)

Numer ujęcia liczony od 1, jak w danych, które recenzentka dostaje.

- `przytnij {ujecie, od, do}`: nowe granice w czasie pliku, w środku obecnych granic (tylko skracanie).
- `przyspiesz {ujecie, tempo}`: 1,5–3, tylko ujęcie bez dźwięku mowy.
- `przenies {ujecie, na}`: nowa pozycja na liście.
- `usun {ujecie}`.

### Walidacja (odrzucona operacja trafia do raportu z powodem, reszta idzie dalej)

- Ujęcie istnieje; po operacji ujęcie wideo trwa co najmniej 0,6 s na ekranie.
- Ujęcie z mową (`dzwiek: true`): granice przycięcia dociągnięte do przerw między słowami z transkrypcji (`.zloz.json -> slowa`, pola `zr`, `t0`, `t1`): `od` nie wypada w środku słowa, `do` nie ucina słowa.
- Nie usuwamy ujęcia z kwestią (`kwestia`), jeśli ta kwestia nie występuje w innym ujęciu.
- Ujęcia z `przejscie_recznie: true` nie przenosimy ani nie usuwamy.
- Cała rolka po zmianach: co najmniej 60% pierwotnej długości ujęć i co najmniej 7 s.
- Zgodność ze scenariuszem (`zgodnoscScenariusza` na rolce kandydata) nie może dostać nowych braków krytycznych ani ważnych.

### Kiedy operacje są wyłączone

- Rolka z lektorem (`voiceover.src`): żadnych operacji struktury, bo przycięcie obrazu rozjedzie się z głosem. Działają dotychczasowe poprawki globalne.
- Montaż naturalny / vlog naturalny (`montaz: "naturalny"` albo `vlog.naturalny`): tylko `przytnij` i `przyspiesz`, bez przestawiania i usuwania (kolejność wynika z mowy).

(Zmiana względem rozmowy: wcześniej mówiłem, że przy lektorze dopuszczę przycinanie; przy lektorze nawet przycięcie rozjedzie obraz z głosem, więc wyłączam całkiem.)

### Przesuwanie elementów liczonych od początku rolki

Elementy wewnątrz ujęcia (przebitki, najazdy, obiekty, śledzenie, foley, napisy) liczą czas od swojego ujęcia i idą za nim same.

Oś ujęć liczona tak jak w `zloz.mjs` (czas = (do - od) / tempo, zakładka przejść z tabeli `ZAKLADKA`, wyrównanie do klatki). Tabela trafia do wspólnego miejsca, żeby obie strony liczyły tak samo.

Sceny (`sceny[]`) i znaczniki (`znaczniki[]`):
- start ≤ 0,05 s zostaje na 0 (hook-tytul na początku rolki);
- scena kończąca się w ostatnich 0,3 s rolki zostaje przypięta do nowego końca (CTA);
- pozostałe idą za ujęciem, w którym się zaczynały, z tym samym przesunięciem od jego początku (obcięte do nowej długości ujęcia); scena z usuniętego ujęcia przechodzi na początek następnego.

Muzyka (`muzyka.start`) zostaje bez zmian.

### Pętla

- `limitRund` 3 (było 2).
- Runda łączy dotychczasowe poprawki globalne i operacje struktury.
- Przyjęcie wersji z operacjami struktury: dotychczasowe `czyLepszy` i dodatkowo recenzja wyższa o co najmniej 5 punktów (sam wynik kontroli obrazu rzadko rośnie od przestawienia ujęć).
- Raport (`rundy[].zmiany`) opisuje operacje po ludzku, np. „Ujęcie 3 skrócone do 1,9 s”, „Ujęcie 5 przeniesione na początek”; odrzucone operacje z powodem.

### Cofanie

- Przed zapisem przyjętej wersji: kopia `kompozycja/rolka.przed-audytem.json` (nadpisywana przy następnym audycie).
- Nowa trasa `POST /api/projekt/<p>/cofnij-audyt` przywraca kopię, gdy istnieje.
- W widoku wyniku audytu (`panel/public/audyt-autopilota.js`) przycisk „Cofnij poprawki recenzentki”, gdy któraś runda została przyjęta.

### Dokumentacja i testy

- Sekcja w `docs/MONTAZ.md` (opis audytu), wpis w spisie w `CLAUDE.md` tylko jeśli powstaje nowa sekcja `##`.
- Testy jednostkowe: walidacja i wykonanie każdej operacji, dociąganie do słów, przesuwanie scen i znaczników, wyłączenia dla lektora i montażu naturalnego, limity długości. Pętla audytu testowana z podstawionym `generuj` i podstawionymi kontrolami.

## Zostawione budującemu

- Dokładny kształt modułu z czystymi funkcjami (proponowana nazwa `scripts/poprawki-struktury.mjs`).
- Treść instrukcji dla recenzentki o nowych operacjach (po polsku, krótko, z zakazami jak wyżej).
- Wygląd przycisku cofania w panelu.
