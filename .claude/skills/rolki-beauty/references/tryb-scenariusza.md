# Tryb scenariusza: montaż rolki zaplanowanej w panelu

Dotyczy rolki, która ma `scenariusz.json` (powstał w „Wymyśl nową rolkę”, w planie tygodnia albo z gotowych pomysłów). Prowadząca nagrała materiały M1, M2… według listy i wgrała je do `raw/` (nazwy `M1_<nazwa_pliku>`, kolejne podejścia `_2`, `_3`). Scenariusz jest decyzją: kąt, hook, kolejność scen, CTA i długość są przyjęte. Agent ich nie zmienia i nie pyta o nie. Pyta tylko o to, czego scenariusz nie rozstrzyga (zgoda na wizerunek, brakujący materiał, dźwięk albo styl, jeśli nie ma ich nigdzie zapisanych).

Ten plik to jedyne źródło zasad układania w tym trybie. Prompty panelu (autopilot, „✦ Claude: sprawdź i ułóż wg scenariusza”) tylko na niego wskazują.

## Co czytasz na starcie
Najpierw `npm run karta -- <p>` i przeczytaj `kompozycja/karta-rezyserska.md`: zbiera wszystko poniżej w jeden plan scena po scenie (mowa z wybranym podejściem, materiał wgrany czy brak, teksty, reżyseria z podpowiedzią, czym ją zrobić, decyzje planu montażu, braki nagrań). Uruchom ją ponownie po dopasowaniu kwestii. Pliki źródłowe czytaj, gdy karta czegoś nie rozstrzyga:

| plik | po co |
|---|---|
| `scenariusz.json` | `scenariusz[]` (od, do, mowisz, co_widac, rola, material, na_ekranie, rezyseria), `hooki[]` (wybrany), `materialy[]` (nazwa_pliku, teleprompter, obowiazkowy, pliki) |
| `kompozycja/plan-montazu.json` | przyjęty dobór montażu: koncepcja, styl (`montaz.przyjety`), efekty (`przyjety`), narzędzia (`uzyj` / `pomin` / `po_przygotowaniu`). Brak pliku = decyzje są tylko w `rolka.json` |
| `kompozycja/rolka.json` | decyzje już zapisane (efekty, styl napisów, montaz, ruch). Mają pierwszeństwo przed propozycjami ze scenariusza |
| `kompozycja/rozpoznanie.json`, `proxy/.obraz.json` | co jest na nagraniach, jakość, twarz klientki |
| `napisy/kwestie.json` | najlepsze podejście każdej kwestii (`wybrane`) |
| `kompozycja/dopasowania-ujec.json` | kandydaci na fragmenty do scen bez mowy (zakresy do obejrzenia) |
| `02_BRAND/gabinet.md`, `02_BRAND/autopilot.json` | profil gabinetu, pamięć decyzji |

## Przygotowanie (bez pytania)
1. `npm run montuj -- <p>`: normalizacja nowych nagrań (`--cisza`, chyba że `efekty.wytnij_cisze: false`), rozpoznanie (Claude), dopasowanie kwestii (tylko po nowym nagraniu z mową, ręczne wybory zostają), mapa przedmiotów (SAM 3 na karcie graficznej: co widać w każdym nagraniu i kiedy, sekcja „Co widać w nagraniach” w karcie; efekt na przedmiocie kładź tylko tam, gdzie mapa go widzi), dopasowanie ujęć, karta reżyserska i zgodność obecnego montażu. Kroki aktualne pomija, stan w `kompozycja/przebieg.json`. Panel robi to samo z `--bez-ai` po wgraniu ostatniego obowiązkowego materiału. Krok z błędem powtórz ręcznie (`normalizuj`, `dopasuj-kwestie`, `node scripts/dopasuj-ujecia.mjs`). Nie uruchamiaj zwykłego `transkrybuj` na nagraniach z kwestiami i nie zgaduj cięć mowy.
2. Przy fragmentach z `dopasowania-ujec.json` obejrzyj klatki z podanych zakresów, zanim wybierzesz fragment.
3. Sprawdź każdy plik względem opisu materiału: `kompozycja/kontrola-nagran.json` (pion, długość, światło, ostrość) i rozpoznanie (czy to właściwa czynność; lokalna kontrola tego nie widzi, np. kamera w podłogę). Powiedz krótko, co jest super, a co warto nagrać jeszcze raz.

## Układanie `rolka.json`
- **Kwestie.** Każda kwestia = ujęcie z `kwestie[].wybrane`: `src` = `wybrane.plik`, `od`/`do` jak w pliku, `"dzwiek": true`, kolejność ze scenariusza. Czasów nie zmieniaj (prowadząca mogła wybrać podejście ręcznie). Kwestia bez `wybrane` = powiedz, której brakuje. `wybrane.segmenty` przepisz do ujęcia (`"segmenty": [[od, do], ...]`): zloz wytnie „yyy” i pauzy, a skoki zamaskuje zmianą kadru. Ujęcie z kwestią oznacz `"kwestia": "M1.1"`. Napisy idą z `napisy.zrodla` (ustawia je dopasuj-kwestie, nie ruszaj).
- **Przebitki nad głosem (L-cut).** Gdy kwestia mówi o czymś, co widać na innym materiale (zabieg, preparat, efekt): `"przebitki": [{"src": "proxy/M3_x.mp4", "od": 0, "start": <s od początku ujęcia>, "czas": 1.2-2}]`. Zwykle jedna na kwestię dłuższą niż 3 s, nigdy w pierwszej sekundzie kwestii (widz ma zobaczyć twarz).
- **Tempo.** Nudne przygotowanie przyspiesz (`"tempo": 2-3`, ujęcie bez dźwięku), efekt i odsłonięcie zostaw w tempie 1.
- **Obraz.** Ujęć z uwagami „za ciemne”, „przepalone”, odcień (z `proxy/.obraz.json`) nie dawaj na start ani na efekt końcowy. Jeśli są kluczowe, powiedz, co nagrać jeszcze raz i jak (światło z okna, lampa).
- **B-roll** w czasach ze scenariusza (z `proxy/`), `hook-tytul` z wybranym hookiem od 0 s, plansze z `na_ekranie`, `przed-po`, jeśli są zdjęcia przed/po, CTA na końcu.
- **Plan montażu.** Trzymaj się koncepcji i stylu z `plan-montazu.json`. Narzędzia `uzyj` zrealizuj, `pomin` pomiń, `po_przygotowaniu` zrób, jeśli przygotowanie jest możliwe (np. wycięcie tła), inaczej nazwij brak. Efektów z `przyjety: false` nie zmieniaj.
- **Reżyseria scen.** `scenariusz[].rezyseria.zdarzenia` mają czasy względem początku sceny. Po dopasowaniu kwestii i mikrocięciach zakotwicz je do właściwej kwestii zgodnie z polem `synchronizacja`. Zatwierdzone zdarzenia (`stan: "zatwierdzony"`) zrealizuj z dostępnym materiałem. Pozostałe to propozycje: użyj ich, gdy pasują do planu montażu. Szablon do każdego typu zdarzenia: `references/mapa-animacji.md`.
- **Sugestie nagrań.** Przy zdarzeniu z `sugestia_nagrania.stan: "przyjeta"` użyj materiału z `ujecia[].material` (np. końcówki A i początku B przejścia). Sprawdź kierunek ruchu na klatkach i sklej w momencie z instrukcji.
- **Komentarze i dane.** Komentarz jest rzeczywisty tylko z zatwierdzonym materiałem typu komentarz z rzeczywistym źródłem, inaczej w kadrze podpis „Komentarze ilustracyjne”, bez liczby reakcji i fikcyjnej tożsamości. Liczby tylko ze źródła.

- **Gesty.** `npm run gesty-auto -- <p> --zapisz`: machnięcie dłonią / pstryknięcie na końcu ujęcia = przejście whip / błysk, wskazanie palcem = etykieta za palcem (ręczne przejścia zostają).
- **Wyróżnianie przedmiotów.** Po ułożeniu ujęć i napisów: `npm run obiekty-auto -- <p> --zapisz`. Sam znajduje słowa z nazwą przedmiotu (wkładka, pęseta, krem…), sprawdza, które ujęcie jest wtedy na ekranie, potwierdza przedmiot w kadrze przez SAM 3 i daje efekt od tego słowa: hook = obrys, nagroda = aureola, CTA = iskry, słowo z określeniem = obrys + etykieta, materiał z pod_funkcje "napis_na_powierzchni" = tekst sceny położony na przedmiocie; gdy przedmiot jest w kadrze do końca ujęcia, także przejście przez jego kształt (maks. 2 efekty, 1 przejście). Raport z pominiętymi i powodami: `kompozycja/obiekty-auto.json`. Przedmiot, o którym nikt nie mówi: ręcznie `npm run obiekt -- <p> <klip> --tekst "pęseta" --t <s>`.

Potem `npm run zloz -- <p>` i krótkie podsumowanie: co zrealizowane, co pominięte i dlaczego, czego brakuje. Zgodność ze scenariuszem sprawdza `npm run zgodnosc -- <p>` (audyt robi to sam).
