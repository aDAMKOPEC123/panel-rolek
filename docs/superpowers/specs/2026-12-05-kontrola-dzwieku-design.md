# Kontrola dźwięku po renderze (projekt)

## Po co
Kontrola po renderze patrzy tylko na klatki, recenzentka w audycie autopilota dostaje z dźwięku jedynie LUFS i true peak całości. Skoki głośności na cięciach, trzaski, muzyka zagłuszająca głos i dziury ciszy przechodzą niezauważone aż do publikacji.

## Cele / nie-cele
- Cele: problemy dźwięku w tym samym formacie co kontrola obrazu (`{typ, waga, od, do, opis, propozycja}`), w znacznikach i w recenzji audytu, z wpływem na `czyLepszy` (decyzja prowadzącego: „tak, jak obraz”).
- Nie-cele: automatyczne poprawianie miksu, nowy render, analiza spektralna mowy.
- Anty-cele: fałszywe alarmy na zwykłych pauzach w mowie (cięcie z ciszy na słowo to nie skok).

## Podejścia
1. **Wybrane:** czysty render kontroli obrazu (i tak powstaje) dostaje tylko głos (bez `muzyka`, `sfx*`, `foley*`, `tlo`, `ambient`). Pełny = miks, czysty = głos, energia muzyki = energia miksu − energia głosu (odejmowanie energii, odporne na przesunięcie próbek i stratny kodek). Bez dodatkowego renderu.
2. Zgadywanie muzyki z samego miksu: zawodne.
3. Odtwarzanie ścieżki muzyki ffmpegiem z `rolka.json`: dubluje logikę `zloz` (głośność, automatyka, fade).

## Progi (zatwierdzone)
- Skok na cięciu (`ujecia[].start` z `.zloz.json`, bez 0): RMS miksu 0,4 s przed i po (przy słowach tylko z pojedynczych słów, min. 0,25 s mowy na stronę; mowa / bez mowy pomijane, dopisane po próbie na prawdziwych rolkach), obie strony głośniejsze niż −40 dBFS; ≥ 6 dB kosmetyka, ≥ 10 dB ważne.
- Trzask: w ±30 ms od cięcia skok próbki > 0,25 pełnej skali i > 3× 99. percentyl skoków w otoczeniu 0,5 s (mediana dawała fałszywe trzaski w głośnej muzyce); ważne.
- Muzyka zagłusza głos: w słowach (`slowa`, łączone przy przerwie < 0,3 s), okna 0,4 s co 0,2 s, głos > −45 dBFS; muzyka ≥ głos − 6 dB przez ≥ 0,8 s = ważne, mediana muzyka − głos > 0 = krytyczne.
- Cisza: miks < −50 dBFS przez ≥ 0,8 s, bez pierwszych 0,3 s i ostatnich 0,5 s; ważne.

## Jak
- `scripts/kontrola-dzwieku.mjs`: czyste funkcje (analiza Float32Array) + dekodowanie ffmpeg (mono 24 kHz f32le) + CLI `npm run kontrola-dzwieku -- <projekt> [--znaczniki]`. Wynik `kompozycja/kontrola-dzwieku.json` {data, ocena (100 − 20/8/3), zakres {glos}, problemy}.
- `kontrola-obrazu.mjs` po renderach woła analizę dźwięku; `--znaczniki` łączy problemy obrazu i dźwięku.
- CLI samodzielnie: najnowszy render z `render/` albo `final/`, bez rozdziału głos/muzyka (`zakres.glos: false`), ostrzeżenie, gdy rolkę złożono po renderze.
- Audyt: `dzwiek.problemy` i `dzwiek.ocena` dla recenzentki, znaczniki z obu kontroli, `czyLepszy`: nowa wersja nie może mieć więcej krytycznych ani ważnych problemów dźwięku (gdy stara ma odsłuch, nowa bez odsłuchu też odpada).

## Dla wykonawcy
Szczegóły okien i komunikatów; test na plikach WAV generowanych w teście.
