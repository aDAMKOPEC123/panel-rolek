# Bloki z rejestru HyperFrames jako szablony scen (projekt)

## Po co
CapCut ma tysiące szablonów, my 25. Rejestr HyperFrames ma ok. 450 bloków, ale agenci ich nie znają i nie mogą ich wstawić: `zloz` przyjmuje tylko sceny z `04_SZABLONY_HF/compositions/` w naszym formacie. Cel: większa różnorodność montażu w rolach, których dziś brakuje.

## Decyzja prowadzącego
Przerobić 10-12 bloków na pełne szablony (zamiast spisu 30-50 kandydatów do przeróbki przy pierwszym użyciu), żeby wszystko, co agent zaproponuje, dało się wstawić.

## Podejścia
1. **Wybrane:** 11 szablonów przerobionych z bloków, każdy z rolą, „kiedy użyć” i polami `dane` w katalogu funkcji.
2. Spis 30-50 bloków przerabianych na żądanie przez „Animacja z opisu”: tanio teraz, ale każde użycie kosztuje rozmowę z Claude, a marka i lint sprawdzane dopiero przy montażu.
3. Ogólna scena `blok` w `zloz` z blokiem prosto z rejestru: bloki mają angielskie teksty i własne kolory, więc łamią markę.

## Szablony (źródło w rejestrze)
| szablon | rola | źródło |
|---|---|---|
| `pytanie-dm` | hook: pytanie klientki w wiadomości i odpowiedź | message-thread-reveal |
| `notatka-telefon` | wartość: zalecenia pisane w notatce na telefonie | notes-reveal |
| `opinia-klientki` | dowód: prawdziwa opinia z gwiazdkami i źródłem | social-proof-card |
| `zaznacz-detal` | czytelność: odręczne kółko, strzałka albo podkreślenie w punkcie kadru | hw-callout-circle, hw-arrow, hw-underline |
| `dymek` | akcent: odręczny dymek z myślą przy postaci | hw-text-cloud |
| `hook-podmiana` | hook: zdanie z jednym podmienianym słowem | kinetic-type-swap |
| `lista-ptaszki` | wartość: odręczna lista z ptaszkami na kartce | marker-checklist-card |
| `stopklatka-kolaz` | akcent: papier, taśma i błysk przy stopklatce | freeze-frame-dressing |
| `przejscie-atrament` | przejście: plama w kolorze akcentu zakrywa i odsłania kadr | ink-bleed-reveal |
| `przejscie-kreski` | przejście: odręczne kreski zakrywają kadr | hw-scribble-transition |
| `liczba-kontekst` | wartość: duża liczba, potem zdanie, które ją wyjaśnia | pull-back-reveal |

## Zasady
- Kontrakt szablonu z `04_SZABLONY_HF/README.md`: `<template>`, jeden `.clip`, id z prefiksem, zmienne przez `data-composition-variables`, ruch GSAP z `--ruch-*`, kolory i fonty tylko ze zmiennych marki, tekst w safe zone (220 / 420 / 140 px).
- Teksty domyślne po polsku, bez długich myślników. Nic nie wygładza skóry ani nie podbija nasycenia.
- `opinia-klientki`: tylko prawdziwe opinie (katalog i nagłówek szablonu to mówią). Przejścia to sceny kładzione na cięciu (start = cięcie − połowa czasu), bez zmian w `zloz`.
- Oryginały bloków w `04_SZABLONY_HF/_katalog/`.

## Wpięcie
- `scripts/katalog-funkcji.mjs`: `SZABLONY_SCEN` (szablon, nazwa, rola, kiedy, dane) i sekcja w `katalogDoPromptu()` (scenarzystka, reżyseria, recenzentka, audyt). Nie trafiają do `FUNKCJE` (nie wymagają nagrania, nie są w enum `pod_funkcje`).
- `scripts/karta-rezyserska.mjs` `MAPA_ANIMACJI` + `references/mapa-animacji.md`, `references/rolka-json.md`, tabela w `04_SZABLONY_HF/README.md`, `index.html` biblioteki, nazwy w panelu.
- Testy: każdy szablon z katalogu istnieje, ma zmienne z domyślnymi, prefiksy id, zmienne marki, brak długich myślników; lint biblioteki; render testowy.
