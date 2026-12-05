# Rolki beauty: system montażu (HyperFrames)

System do montażu rolek IG/TikTok dla gabinetu beauty: kosmetologia (brwi, rzęsy, twarz) i podologia (pedicure, stopy, paznokcie). Montaż = HyperFrames (HTML/CSS/GSAP -> MP4). Mówi osoba z ustawień (`config.json -> gabinet.osoba`, w dokumentach: prowadząca): imię z ustawień, w poleceniach dla Claude odmienione (`scripts/osoba.mjs` `odmienImie` -> mian/dop/cel/bier/narz/wol (wołacz do powitań: Wiktorio, Aniu, Marku); w skryptach `osobaZConfigu()` z lib.mjs jako `OS.dop`, czytane przy każdym użyciu; w panelu `OS().dop` z `/lib/osoba.mjs`). Puste imię = „autorka rolki”. W nowym kodzie nie wpisuj imienia na sztywno. Wszystko po polsku.

**Do montażu rolki używaj skilla `rolki-beauty`** (`.claude/skills/rolki-beauty/SKILL.md`). Do HyperFrames: skille `hyperframes`, `hyperframes-cli`, `hyperframes-registry`, `media-use`.

## Struktura
Kilka gabinetów: dane każdego (`config.json`, `00_INBOX`, `01_PROJEKTY`, `02_BRAND`, `05_ARCHIWUM`, `03_BIBLIOTEKA/research`) są w `firmy/<id>/` w tym samym układzie, ścieżki niżej dotyczą wybranego gabinetu (`ROLKI_FIRMA`, `--firma <id>`; `docs/PANEL.md` > Wiele gabinetów). Kod, szablony, narzędzia, licencja i reszta biblioteki są wspólne.
- `00_INBOX/` surowe pliki z telefonu
- `01_PROJEKTY/<RRRR-MM-DD_kategoria_temat>/` jedna rolka: `raw/ proxy/ wyciete/ audio/ napisy/ kompozycja/ render/ final/ brief.md`. Szablon: `_SZABLON_ROLKI`.
- `02_BRAND/` ton i zakazane słowa (`brand.md`), role kolorów, styl napisów (`caption-skin.json`), fonty, logo, watermark
- `03_BIBLIOTEKA/` b-roll, muzyka z licencją, sfx, tła, research hooków
- `04_SZABLONY_HF/compositions/` szablony scen (opis + pola `rolka.json`: `04_SZABLONY_HF/README.md`)
- `05_ARCHIWUM/` opublikowane rolki + `wyniki.csv`
- `panel/` panel graficzny (serwer + front)
- `scripts/` skrypty Node (`lib.mjs` wspólne), `docs/` workflow i specyfikacje, `config.json` ustawienia (TODO do uzupełnienia)

## Panel graficzny
`npm run panel` otwiera http://localhost:4321 (tryb prosty domyślnie, zaawansowany: 8 kroków). Kod: `panel/server.mjs` (bez zależności) + `panel/public/`. Panel tylko wywołuje skrypty z `scripts/` i edytuje `brief.md`, `rolka.json`, `napisy/transcript.json` (tylko pole text). Rozmowy z Claude: `claude -p` (`claudeZadanie`, koszt w `01_PROJEKTY/_koszty-ai.jsonl`); oceny bez narzędzi i bez tego pliku: `scripts/claude-json.mjs`.

**Opis każdej części (co robi, pliki, API, testy): `docs/PANEL.md`.** Czytaj tylko sekcję, której dotyczy zadanie. Spis:
- Start
- Ocena scenariusza
- Reżyseria i dobór montażu
- Prowadzenie montażu ze scenariusza
- Autopilot
- Telefon przez kod QR
- Tryb prosty
- Kreator pierwszego uruchomienia
- Plan rolek na tydzień
- Gotowe pomysły i kontekst
- Plan tygodnia ze scenariuszami
- Wyniki z Instagrama same
- Kalendarz miesiąca
- Licencja i GitHub
- Aktualizacje i modele AI
- Profil gabinetu
- Kreator 8 kroków, „Poproś Claude”, Opcje, „Dokończ z Claude”
- Koszty AI
- Podpowiedzi narzędzi
- Modele Claude
- Vlog naturalny i nagrywanie lektora
- Planowanie dzień po dniu
- Wiele gabinetów
- Trendy tygodnia

## Komendy (z katalogu głównego)
```bash
npm run panel                                        # panel graficzny w przeglądarce
npm run srodowisko                                   # sprawdza narzędzia
npm run firmy [-- wybierz <id> | dodaj "Nazwa" | migruj [--proba]]  # gabinety; każda komenda: -- ... --firma <id>
npm run inbox                                        # lista plików w 00_INBOX
npm run nowa-rolka -- <kategoria> "temat" [--z-inbox] [--data RRRR-MM-DD] [--vlog [rodzaj]]
npm run normalizuj -- <projekt> [--cisza]            # raw -> proxy (1080x1920, 30 fps, -14 LUFS)
npm run rozdziel-dzwiek -- <projekt> [raw/<plik>]       # czy w nagraniach gra muzyka z gabinetu (usuwa ją normalizuj; npm run instaluj-demucs)
npm run transkrybuj -- <projekt> proxy/<klip>.mp4    # napisy/transcript.json + .srt (pl)
npm run dopasuj-kwestie -- <projekt>                 # kwestie z teleprompera -> najlepsze podejście (napisy/kwestie.json)
npm run montuj -- <projekt> [--bez-ai] [--force]     # rolka ze scenariuszem: normalizuj, rozpoznaj, kwestie, ujęcia, karta, zgodność (kompozycja/przebieg.json)
npm run karta -- <projekt>                           # kompozycja/karta-rezyserska.md: plan scena po scenie dla agenta
npm run zgodnosc -- <projekt> [--json]               # czy rolka.json realizuje scenariusz.json -> kompozycja/zgodnosc.json
npm run wytnij-tlo -- <projekt> proxy/<klip>.mp4     # wyciete/<klip>.webm
npm run vlog -- <projekt> [--tempo 100] [--dlugosc 40] [--force]  # automatyczny montaż vloga/daily z klipów dnia (w rytmie muzyki)
npm run vlog-naturalny -- <projekt> [--rodzaj auto|dzien|lektor|opowiesc] [--dlugosc 45] [--bez-ai] [--force]  # vlog naturalny (mowa z miejsca)
npm run lektor -- <projekt> [plik]                   # lektor: czysty głos, cięcie pauz -> audio/lektor_ciety.wav
npm run stabilizuj -- <projekt> proxy/<klip>.mp4 [--sila 10] [--podmien]   # vidstab -> proxy/<klip>_stab.mp4
npm run sledz -- <projekt> proxy/<klip>.mp4 --x 540 --y 900 --od 1.2 [--do 4] [--id s1]  # kompozycja/sledzenie/<id>.json
npm run twarz -- <projekt> proxy/<klip>.mp4 | --wszystkie [--force]   # mapa twarzy -> kompozycja/twarz/*.json
npm run obiekt -- <projekt> proxy/<klip>.mp4 --x 540 --y 900 --t 1.2 [--od 0] [--do 5] [--id o1]  # SAM 2: wyciete/<klip>__<id>.webm + obiekty/<id>.json
npm run usun-przedmiot -- <projekt> proxy/<klip>.mp4 --x 540 --y 900 --t 1.2 [--podmien]  # SAM 2 + LaMa: przedmiot znika z kadru -> proxy/<klip>_bez_<id>.mp4
npm run wydluz -- <projekt> proxy/<klip>.mp4 [--o 1.5] [--podmien]  # +1-2 s: RIFE zwalnia spokojną końcówkę albo zatrzymanie z najazdem -> _dl.mp4
npm run rozpoznaj -- <projekt> [--przypisz [--mapa '{"raw/a.mov":"M2"}'] [--tylko raw/a.mov]] [--cofnij]  # co jest w raw/ -> kompozycja/rozpoznanie.json
npm run akcja -- <projekt> [--zapisz] [--cofnij]           # cięcia na akcji + przyspieszenie ruchów (kompozycja/akcja.json)
npm run kontrola-obrazu -- <projekt> [--znaczniki]        # bot ogląda render: twarz, strefy IG, kontrast, jasność (+ odsłuch)
npm run trendy [-- --force]                          # trendy tygodnia (Claude z wyszukiwarką) -> research/trendy.md
npm run przeglad-kont -- --dane '{"tekst":"..."}'    # rolki kont z branży (wklejka) -> bank hooków + research/konta.md
npm run kontrola-dzwieku -- <projekt> [--znaczniki]       # odsłuch: skoki i trzaski na cięciach, muzyka pod głosem, cisza
npm run ulepsz -- <projekt> proxy/<klip>.mp4 [--szybki] [--sila 50] [--wygladz 50] [--podmien]  # upscaling AI -> proxy/<klip>_hd.mp4 (zdjęcie -> _hd.png)
npm run ulepsz -- <projekt> --final [--szybki]       # final/<nazwa>_4K.mp4 (2160x3840)
npm run ulepsz -- <projekt> wyciete/<plik>.webm --krawedzie [--wygladz 50]  # gładka obwódka wycięcia (oryginał: _surowe)
npm run instaluj-sam [-- --cpu|--od-nowa|--sprawdz]  # środowisko SAM 2/3 z PyTorch pod kartę NVIDIA / Apple / procesor (narzedzia/sam-env)
npm run mapa-przedmiotow -- <projekt> [--auto]       # SAM 3: co widać w nagraniach i kiedy -> kompozycja/przedmioty.json
npm run zloz -- <projekt> [--force]                  # rolka.json -> kompozycja/index.html
npm run podglad -- <projekt> [--stop]                # Studio w przeglądarce
npm run render -- <projekt> [--standard|--final]     # lint + render (draft/standard/high)
npm run okladka -- <projekt> [--tytul "..."]         # final/okladka.jpg
npm run warianty-hooka -- <projekt>                  # final/warianty/<nazwa>_hook_B.mp4 ... (test hooków na IG)
npm run sprawdz -- <projekt>                         # kontrola finalu, status w brief.md
npm run archiwizuj -- <projekt>                      # do 05_ARCHIWUM + wyniki
npm run demo-media [-- <projekt>]                    # placeholdery do testów
npm run podglad-szablonow                            # wszystkie szablony z nakładką safe zone
```
`<projekt>` = nazwa folderu albo jej fragment, np. `laminacja`.

## Jak to działa
- Montaż opisuje `kompozycja/rolka.json` (ujęcia, przejścia, sceny z szablonów, napisy, audio). `zloz` generuje z niego `index.html` i kopie scen w `compositions/` (id `<szablon>-2` itd.), a media linkuje do `kompozycja/assets/`. Nie edytuj `index.html` ręcznie (zloz odmówi bez `--force`).
- Jakość: final z `--video-bitrate 10M` (`hyperframes.bitrate_final`), `sprawdz` pilnuje 8-12 Mb/s. `normalizuj` czyści głos i mierzy obraz (szczegóły: `docs/MONTAZ.md` > Jakość). Nigdy nie wygładzamy skóry ani nie podbijamy nasycenia.
- Brand (kolory, fonty, safe zone) idzie z `config.json` do zmiennych CSS (`--akcent`, `--font-naglowki`, `--safe-top`...). Szablony używają tylko tych zmiennych.
- Transkrypcja: `hyperframes transcribe --language pl` (silnik Parakeet), fallback faster-whisper. Nigdy modele `.en`.
- TTS HyperFrames nie ma polskiego głosu: nie używamy go do treści po polsku.
- **Pola `rolka.json`: `.claude/skills/rolki-beauty/references/rolka-json.md`.** Działanie każdej funkcji (algorytmy, progi, cache, testy): `docs/MONTAZ.md`. Nie czytaj `scripts/zloz.mjs`, żeby poznać pola.

Nową funkcję opisuj w `docs/PANEL.md` albo `docs/MONTAZ.md` (sekcja `##`), tu tylko pozycja w spisie (plik czyta każda tura każdej rozmowy, ma zostać ok. 10 KB). Nowe pole `rolka.json`: też w `references/rolka-json.md`.

Spis `docs/MONTAZ.md`:
- Ujęcia w rolka.json mogą mieć też
- Mapa twarzy
- Przed/po wyrównane
- Napisy reagują na głos
- Styl ruchu marki
- Zdjęcie 3D
- Obiekty
- Wirtualny operator kamery
- Rozpoznawanie nagrań
- Cięcia na akcji i tempo
- Kontrola obrazu po renderze
- Look marki z ochroną skóry
- Kontrola dźwięku po renderze
- Rozdzielanie dźwięku: muzyka z gabinetu
- Usuwanie przedmiotu z kadru
- Wydłużanie ujęcia
- Audyt autopilota: poprawki struktury
- Edytor osi czasu
- Montaż premium
- Montaż premium: Claude-reżyser
- Montaż premium: Slow motion
- Montaż premium: Rytm
- Montaż premium: Kolor
- Montaż premium: Dźwięk
- Montaż premium: Szablon glebia-tla
- Montaż premium: Wzór
- Przejścia
- AI dobór przejść
- Animacje jak z After Effects
- Ulepszanie obrazu
- Ujęcia w rolka.json mogą mieć
- Wyniki z Instagrama
- Samouczący się przepis
- Vlog / daily
- Vlog naturalny
- Efekty montażu
- Wynik retencji
- Stylistyka rolki
- Montaż naturalny, jak u vlogerki
- Kwestie
- Katalog funkcji montażu
- Nowinki AI
- Nowinki AI: Mądre kadrowanie
- Nowinki AI: Odszumianie AI
- Nowinki AI: Kontakt wzrokowy
- Nowinki AI: Krzywa prędkości
- Nowinki AI: Automatyczne wyróżnianie przedmiotów
- Nowinki AI: Efekty wplecione w scenę
- Nowinki AI: SAM 3
- Nowinki AI: SAM na karcie graficznej i każdym komputerze
- Nowinki AI: Mapa przedmiotów
- Nowinki AI: Kamera na przedmiot
- Nowinki AI: Kontrola przedmiotów po wgraniu
- Nowinki AI: Przedmiot pod nakładką w kontroli obrazu

## Zasady (szczegóły w skillu rolki-beauty)
- Zero obietnic medycznych i gwarancji. Przed/po zawsze z "efekt indywidualny" (szablon to wymusza).
- Podologia estetycznie, bez szokującego startu, bez diagnoz, odsyłamy na konsultację.
- Twarz klientki tylko za zgodą (`zgoda na wizerunek: tak` w brief.md). `render --final` blokuje bez niej.
- Muzyka tylko z licencją albo dodawana w aplikacji (render bez muzyki + notatka).
- Styl influencerski, mówiony, nie reklama. Bez długich myślników (—) i sztucznych zwrotów.
- Tekst w safe zone: 220 px góra, 420 px dół, 140 px prawo.
- Przed każdym renderem lint (robi to `npm run render`). Po zmianach w szablonach: `cd 04_SZABLONY_HF && npx hyperframes lint --include-unmounted`.
