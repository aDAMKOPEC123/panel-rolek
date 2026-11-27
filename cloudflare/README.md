# Serwer wydań Panelu rolek (Cloudflare)

Panel sam sprawdza nowe wersje (przy starcie i co 12 h), pokazuje „Co nowego” i aktualizuje się jednym kliknięciem.
Paczkę pobiera tylko instalacja z ważnym kodem licencji. Ten folder jest w repozytorium, ale nie trafia do paczki dla klientek.

Jak to działa:
- `worker.js`: `GET /wydanie.json` (podpisany opis wydania, publiczny), `POST /pobierz` (`{kod, wersja}` → ZIP z R2, tylko dla kodu z listy).
- Lista licencji w R2 (`licencje.json`) to skróty HMAC-SHA256 kodów z tajnym kluczem `PIEPRZ` (sekret Workera). Z listy nie da się odtworzyć kodów, a skróty z aplikacji (`licencja/kody.json`) nie otwierają pobierania.
- Opis wydania jest podpisany kluczem Ed25519. Klucz prywatny jest tylko u Ciebie (`narzedzia/wydania/klucz-prywatny.pem`), a publiczny siedzi w aplikacji (`scripts/wydania-klucz.mjs`). Panel odrzuca paczkę bez Twojego podpisu albo z innym skrótem.
- Sekrety leżą w `narzedzia/wydania/` (poza gitem): `klucz-prywatny.pem`, `pieprz.txt`. **Zrób kopię tego folderu** (pendrive, menedżer haseł). Bez klucza nie wydasz aktualizacji, które przyjmą obecne instalacje.

## Pierwsze uruchomienie (raz)

Klucze są już wygenerowane (`node cloudflare/wydanie.mjs --klucze`). Dalej:

1. Załóż darmowe konto na dash.cloudflare.com i włącz R2 (menu R2 Object Storage). Cloudflare może poprosić o kartę przy włączaniu R2. Darmowy limit to 10 GB, a pobieranie z R2 jest bezpłatne.
2. W terminalu, w folderze `cloudflare/`:
   ```
   npx wrangler@4 login
   npx wrangler@4 r2 bucket create panel-rolek-wydania
   npx wrangler@4 deploy
   ```
   `deploy` wypisze adres, np. `https://panel-rolek-wydania.<twoje-konto>.workers.dev`.
3. W folderze panelu:
   ```
   node cloudflare/wydanie.mjs --pieprz-do-workera
   node cloudflare/wydanie.mjs --adres https://panel-rolek-wydania.<twoje-konto>.workers.dev
   node cloudflare/wydanie.mjs --licencje
   ```
   `--licencje` czyta kody z `KODY_LICENCJI_panel-rolek.txt` na Pulpicie i wysyła listę do R2.
4. Zrób commit (w tym `scripts/wydania-klucz.mjs` z adresem i kluczem publicznym), potem pierwsze wydanie (niżej).
5. **Obecnym klientkom wyślij tę pierwszą paczkę ręcznie** (stary aktualizator: „Aktualizuj panel.bat/.command”). Ich instalacje nie mają jeszcze adresu ani klucza. Od następnej wersji panel aktualizuje się sam.

## Każde kolejne wydanie

1. Commit zmian (paczka bierze ostatni commit).
2. Opis „Co nowego” w `.wydania/wydanie-v2026.12.01.md` (Markdown: `## nagłówek`, `- punkt`).
3. `node cloudflare/wydanie.mjs 2026.12.01`: paczka z numerem wersji, podpis, wysyłka paczki i opisu do R2.
   Wersja: `RRRR.MM.DD`, druga tego samego dnia: `RRRR.MM.DD.2`. Ten sam numer drugi raz nadpisuje wydanie.
4. Jeśli wydanie potrzebuje nowego modelu AI: dopisz go w `scripts/modele.mjs` (`MODELE`). Panel po aktualizacji sam zaproponuje pobranie.

## Licencje

- Nowe kody: `node narzedzia/licencje-admin.mjs --dodaj 5`, potem `node cloudflare/wydanie.mjs --licencje` (i commit `licencja/kody.json`).
- Unieważnienie: `node narzedzia/licencje-admin.mjs --uniewaznij ROLKI-...`, potem `node cloudflare/wydanie.mjs --licencje`. Pobieranie aktualizacji blokuje się od razu, a sama aplikacja po następnej aktualizacji.

## Testy lokalne (bez konta)

```
cd cloudflare
echo PIEPRZ=<zawartość narzedzia/wydania/pieprz.txt> > .dev.vars
npx wrangler@4 dev --local --port 8787
```
Potem `--licencje --lokalnie` i `2026.12.01 --lokalnie`, a panel z `ROLKI_WYDANIA=http://127.0.0.1:8787`.

Podgląd ruchu na żywo: `npx wrangler@4 tail` (pobrania i odmowy z końcówką kodu, bez pełnych kodów).
