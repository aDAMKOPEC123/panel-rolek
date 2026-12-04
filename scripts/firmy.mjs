// Wiele gabinetów (firm) w jednej instalacji: lista, dodawanie, migracja danych z katalogu głównego.
// Opis: docs/PANEL.md, sekcja „Wiele gabinetów”. Ścieżki i wybór firmy w procesie: scripts/lib.mjs (FIRMA, DANE, ustawFirme).
//
// npm run firmy                         lista gabinetów (* = ostatnio wybrany, ten bierze terminal)
// npm run firmy -- wybierz <id>         ustawia ostatnio wybrany gabinet
// npm run firmy -- dodaj "Nazwa"        nowy gabinet (kreator pierwszego uruchomienia zrobi panel)
// npm run firmy -- migruj [--proba]     przenosi dane z katalogu głównego do pierwszej firmy (panel robi to sam przy starcie;
//                                       --proba tylko wypisuje, co by przeniósł)
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ROOT, FIRMY, ID_FIRMY, FIRMA, czytajFirmy, zapiszFirmy, katalogFirmy, firmaIstnieje, zapewnijPlikiStartowe, slug, ok, info, blad, uwaga,
} from "./lib.mjs";

// Sekcje config.json wspólne technicznie (nie marka): nowy gabinet bierze je z bieżącego, żeby nie ustawiać wszystkiego od nowa.
export const SEKCJE_TECHNICZNE = ["hyperframes", "sam", "claude_modele", "transkrypcja", "ulepszanie", "audio", "rolka", "safe_zone", "aktualizacje"];

const czytajJ = (p, d) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const pierwszyObraz = (dir) => { try { return fs.readdirSync(dir).find((n) => /\.(png|jpe?g|webp|svg)$/i.test(n)) || null; } catch { return null; } };
const todo = (v) => !v || /^todo$/i.test(String(v).trim());

/** Wpisy do ekranu wyboru: nazwa i kolor z config.json firmy, logo z 02_BRAND/logo, liczba rolek. */
export function listaFirm(katalog = FIRMY) {
  const r = czytajFirmy(katalog);
  return {
    ostatnia: r.ostatnia,
    firmy: r.firmy.filter((f) => fs.existsSync(path.join(katalog, f.id))).map((f) => {
      const d = path.join(katalog, f.id), cfg = czytajJ(path.join(d, "config.json"), {});
      const g = cfg.gabinet || {};
      let rolki = 0;
      try { rolki = fs.readdirSync(path.join(d, "01_PROJEKTY")).filter((n) => /^\d{4}-\d{2}-\d{2}_/.test(n)).length; } catch {}
      return {
        id: f.id, nazwa: todo(g.nazwa) ? f.nazwa || f.id : g.nazwa, osoba: todo(g.osoba) ? "" : g.osoba, miasto: todo(g.miasto) ? "" : g.miasto,
        kolor: cfg.kolory?.akcent || f.kolor || "#8a6d5a", logo: pierwszyObraz(path.join(d, "02_BRAND", "logo")),
        kreator: !!cfg.kreator?.zrobiony, rolki, utworzono: f.utworzono || null,
      };
    }),
  };
}

function wolneId(nazwa, zajete) {
  const baza = (slug(nazwa) || "gabinet").replace(/^-+/, "").slice(0, 34) || "gabinet";
  let id = ID_FIRMY.test(baza) ? baza : "gabinet";
  for (let i = 2; zajete.has(id); i++) id = `${baza}-${i}`;
  return id;
}

/** Nowy gabinet: firmy/<id>/ z plikami startowymi, nazwą i (opcjonalnie) kolorem. Sekcje techniczne z bieżącej firmy. */
export function dodajFirme(nazwa, { kolor = null, katalog = FIRMY, wzor = null } = {}) {
  nazwa = String(nazwa || "").trim().slice(0, 80);
  if (!nazwa) blad("Podaj nazwę gabinetu.");
  const r = czytajFirmy(katalog);
  const id = wolneId(nazwa, new Set([...r.firmy.map((f) => f.id), ...(fs.existsSync(katalog) ? fs.readdirSync(katalog) : [])]));
  const d = path.join(katalog, id);
  fs.mkdirSync(d, { recursive: true });
  zapewnijPlikiStartowe(d);
  const p = path.join(d, "config.json"), cfg = czytajJ(p, {});
  cfg.gabinet = { ...(cfg.gabinet || {}), nazwa };
  if (kolor && /^#[0-9a-f]{6}$/i.test(kolor)) cfg.kolory = { ...(cfg.kolory || {}), akcent: kolor };
  const zrodlo = wzor ?? (FIRMA ? czytajJ(path.join(katalogFirmy(FIRMA), "config.json"), null) : czytajJ(path.join(ROOT, "config.json"), null));
  for (const k of SEKCJE_TECHNICZNE) if (zrodlo?.[k] !== undefined) cfg[k] = structuredClone(zrodlo[k]);
  delete cfg.kreator; // kreator pierwszego uruchomienia tylko dla tej firmy
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2) + "\n", "utf8");
  r.firmy.push({ id, nazwa, utworzono: new Date().toISOString() });
  if (!r.ostatnia) r.ostatnia = id;
  zapiszFirmy(r, katalog);
  return id;
}

// ---------- polecenia dla Claude (claude -p z katalogu głównego) ----------
// Polecenia, skill i CLAUDE.md piszą o 01_PROJEKTY/, 02_BRAND/... jak dawniej. Dla wybranej firmy zamieniamy te ścieżki na
// firmy/<id>/... i dopisujemy na początku, gdzie są dane gabinetu (Claude nie zagląda do innych firm).
const SCIEZKI_DANYCH = /(^|[^\w/.\\-])((?:01_PROJEKTY(?![\\/]_SZABLON_ROLKI)|02_BRAND|05_ARCHIWUM|00_INBOX)(?=[\\/\s`'"”),.:;]|$)|config\.json\b|03_BIBLIOTEKA\/research\/(?:zarzuty-recenzentki\.md|pytania\.json|hooki\.(?:json|md)))/g;
export function przepiszSciezkiDlaFirmy(tekst, id, nazwa = "") {
  if (!id || typeof tekst !== "string") return tekst;
  const baza = `firmy/${id}`;
  const naglowek = `DANE GABINETU: pracujesz dla gabinetu „${nazwa || id}”. Jego dane są w ${baza}/ (${baza}/config.json, ${baza}/02_BRAND/, ${baza}/00_INBOX/, ${baza}/01_PROJEKTY/, ${baza}/05_ARCHIWUM/, ${baza}/03_BIBLIOTEKA/research/). Ścieżki 01_PROJEKTY/, 02_BRAND/, 05_ARCHIWUM/, 00_INBOX/ i config.json ze skilla i CLAUDE.md oznaczają tu te foldery. Nie czytaj innych folderów w firmy/. Komendy npm run same pracują na tym gabinecie (zmienna ROLKI_FIRMA). Kod, szablony 04_SZABLONY_HF i reszta 03_BIBLIOTEKA są wspólne w katalogu głównym.`;
  return `${naglowek}\n\n${tekst.replace(SCIEZKI_DANYCH, (m, przed, sc) => `${przed}${baza}/${sc}`)}`;
}

// ---------- migracja: dane jedynego gabinetu z katalogu głównego -> firmy/<id>/ ----------
// Przenosimy (rename: szybko, bez kopiowania GB wideo) wszystko z danych gabinetu. Pliki z repozytorium (README.md,
// 02_BRAND/brand.md) zostają w katalogu głównym i dostają kopię w firmie; szablon rolki zostaje tylko w katalogu głównym.
// Przed przeniesieniem: kopia małych plików (ustawienia, plany, pomysły, opisy, wyniki) do .kopia-migracji-firm-<czas>/.
// Błąd w połowie = wszystko wraca na miejsce.
const KATALOGI_DANYCH = ["02_BRAND", "00_INBOX", "01_PROJEKTY", "05_ARCHIWUM"];
const ZOSTAJE = new Set(["01_PROJEKTY/_SZABLON_ROLKI"]);
const KOPIUJ = new Set(["02_BRAND/brand.md"]);
const W_GLAB = new Set(["02_BRAND/logo", "02_BRAND/watermark", "02_BRAND/fonty"]);
const RESEARCH_FIRMY = ["zarzuty-recenzentki.md", "pytania.json", "hooki.json", "hooki.md"];
const MALY = 2 * 1024 * 1024;
const MEDIA = /\.(mp4|mov|m4v|mkv|webm|avi|3gp|hevc|wav|mp3|m4a|aac|flac|ogg|opus|png|jpe?g|heic|webp|pt|onnx)$/i;

export function potrzebnaMigracja(root = ROOT, katalog = FIRMY) {
  return fs.existsSync(path.join(root, "config.json")) && !czytajFirmy(katalog).firmy.length;
}

function planMigracji(root, cel) {
  const ruchy = [], kopie = [];
  const plan = (rel) => {
    const src = path.join(root, rel);
    if (!fs.existsSync(src)) return;
    for (const n of fs.readdirSync(src)) {
      const r = `${rel}/${n}`;
      if (ZOSTAJE.has(r)) continue;
      if (n === "README.md" || KOPIUJ.has(r)) { kopie.push(r); continue; }
      if (W_GLAB.has(r) && fs.statSync(path.join(root, r)).isDirectory()) { plan(r); continue; }
      ruchy.push(r);
    }
  };
  if (fs.existsSync(path.join(root, "config.json"))) ruchy.push("config.json");
  for (const k of KATALOGI_DANYCH) plan(k);
  for (const n of RESEARCH_FIRMY) if (fs.existsSync(path.join(root, "03_BIBLIOTEKA", "research", n))) ruchy.push(`03_BIBLIOTEKA/research/${n}`);
  return { ruchy, kopie, cel };
}

function kopiaMalych(root, ruchy, kopia) {
  let n = 0;
  const idz = (rel) => {
    const p = path.join(root, rel);
    let st; try { st = fs.lstatSync(p); } catch { return; }
    if (st.isDirectory()) { for (const x of fs.readdirSync(p)) if (x !== ".hyperframes" && x !== "node_modules") idz(`${rel}/${x}`); return; }
    if (!st.isFile() || st.size > MALY || MEDIA.test(rel)) return;
    const d = path.join(kopia, rel);
    fs.mkdirSync(path.dirname(d), { recursive: true });
    fs.copyFileSync(p, d);
    n++;
  };
  for (const r of ruchy) idz(r);
  return n;
}

/** Przenosi dane gabinetu z katalogu głównego do nowej firmy. Zwraca { id, przeniesiono, kopia, plikiKopii } albo null. */
export function migrujDaneGlowne({ root = ROOT, katalog = FIRMY, teraz = new Date() } = {}) {
  if (!potrzebnaMigracja(root, katalog)) return null;
  const cfg = czytajJ(path.join(root, "config.json"), {});
  const nazwa = todo(cfg.gabinet?.nazwa) ? "Mój gabinet" : String(cfg.gabinet.nazwa);
  const id = wolneId(nazwa, new Set(fs.existsSync(katalog) ? fs.readdirSync(katalog) : []));
  const cel = path.join(katalog, id);
  const { ruchy, kopie } = planMigracji(root, cel);
  const znacznik = teraz.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const kopia = path.join(root, `.kopia-migracji-firm-${znacznik}`);
  const plikiKopii = kopiaMalych(root, ruchy, kopia);
  fs.mkdirSync(cel, { recursive: true });
  const zrobione = [];
  try {
    for (const r of ruchy) {
      const z = path.join(root, r), d = path.join(cel, r);
      fs.mkdirSync(path.dirname(d), { recursive: true });
      if (fs.existsSync(d)) throw new Error(`W gabinecie już jest ${r}.`);
      fs.renameSync(z, d);
      zrobione.push(r);
    }
  } catch (e) {
    const zostaly = [];
    for (const r of zrobione.reverse()) { try { fs.renameSync(path.join(cel, r), path.join(root, r)); } catch { zostaly.push(r); } }
    if (!zostaly.length) fs.rmSync(cel, { recursive: true, force: true });
    const powod = /EPERM|EBUSY|EACCES/.test(e.code || e.message) ? "Któryś plik jest otwarty w innym programie (odtwarzacz, edytor, OneDrive). Zamknij go i uruchom panel ponownie." : e.message;
    throw new Error(zostaly.length ? `Przenoszenie danych do gabinetu przerwane, nie wróciło na miejsce: ${zostaly.join(", ")} (są w ${cel}). Kopia ustawień: ${kopia}. ${powod}` : `Przenoszenie danych do gabinetu przerwane, wszystko zostało na miejscu. ${powod}`);
  }
  for (const r of kopie) { const d = path.join(cel, r); fs.mkdirSync(path.dirname(d), { recursive: true }); if (!fs.existsSync(d)) fs.copyFileSync(path.join(root, r), d); }
  zapewnijPlikiStartowe(cel);
  fs.writeFileSync(path.join(cel, ".migracja.json"), JSON.stringify({ data: teraz.toISOString(), z: root, przeniesiono: ruchy, skopiowano: kopie, kopia }, null, 2) + "\n", "utf8");
  const r = czytajFirmy(katalog);
  r.firmy.unshift({ id, nazwa, utworzono: teraz.toISOString(), migracja: true });
  r.ostatnia = id;
  zapiszFirmy(r, katalog);
  return { id, nazwa, przeniesiono: ruchy.length, kopia, plikiKopii };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [cmd, ...reszta] = process.argv.slice(2);
  if (cmd === "migruj" && reszta.includes("--proba")) {
    if (!potrzebnaMigracja()) info("Nie ma czego przenosić.");
    else {
      const { ruchy, kopie } = planMigracji(ROOT, null);
      info(`Do przeniesienia do firmy/<gabinet>/ (${ruchy.length}):\n  ${ruchy.join("\n  ")}\nZostaje i dostaje kopię w gabinecie (${kopie.length}):\n  ${kopie.join("\n  ")}`);
    }
  } else if (cmd === "migruj") {
    const w = migrujDaneGlowne();
    if (!w) info(czytajFirmy().firmy.length ? "Dane są już w gabinetach (firmy/)." : "W katalogu głównym nie ma danych gabinetu (brak config.json).");
    else ok(`Przeniesiono dane do gabinetu „${w.nazwa}” (firmy/${w.id}, ${w.przeniesiono} pozycji). Kopia ustawień: ${path.relative(ROOT, w.kopia)} (${w.plikiKopii} plików).`);
  } else if (cmd === "dodaj") {
    const id = dodajFirme(reszta.join(" "));
    ok(`Nowy gabinet: firmy/${id}. Uzupełnij profil w panelu (kreator) albo: npm run firmy -- wybierz ${id}`);
  } else if (cmd === "wybierz") {
    const id = reszta[0];
    if (!firmaIstnieje(id)) blad(`Nie ma gabinetu „${id}”.`, "Lista: npm run firmy");
    const r = czytajFirmy(); r.ostatnia = id; zapiszFirmy(r);
    ok(`Wybrany gabinet: ${id}. Skrypty z terminala pracują teraz na jego danych.`);
  } else if (!cmd) {
    const { ostatnia, firmy } = listaFirm();
    if (potrzebnaMigracja()) uwaga("Dane są jeszcze w katalogu głównym. Panel przeniesie je przy starcie albo: npm run firmy -- migruj");
    if (!firmy.length) info("Brak gabinetów. Dodaj: npm run firmy -- dodaj \"Nazwa gabinetu\"");
    for (const f of firmy) info(`${f.id === ostatnia ? "*" : " "} ${f.id.padEnd(28)} ${f.nazwa}${f.miasto ? ", " + f.miasto : ""} · rolek: ${f.rolki}`);
    if (firmy.length) info("\nInny gabinet dla jednej komendy: npm run <komenda> -- ... --firma <id>");
  } else blad(`Nieznana komenda „${cmd}”.`, "npm run firmy [-- wybierz <id> | dodaj \"Nazwa\" | migruj]");
}
