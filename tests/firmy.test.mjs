// Wiele gabinetów: migracja danych do pierwszej firmy, nowa firma, przełączanie i rozdzielenie danych (scripts/firmy.mjs, lib.mjs).
// Wszystko na katalogach tymczasowych: ROLKI_FIRMY_DIR wskazuje folder firm, migracja dostaje własny „katalog główny”.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "rolki-firmy-"));
process.env.ROLKI_FIRMY_DIR = path.join(TMP, "firmy");
delete process.env.ROLKI_FIRMA;
globalThis.__ROLKI_RZUCAJ = true; // błędy jako wyjątki, jak w serwerze panelu
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const lib = await import("../scripts/lib.mjs");
const { migrujDaneGlowne, potrzebnaMigracja, dodajFirme, listaFirm, przepiszSciezkiDlaFirmy } = await import("../scripts/firmy.mjs");
const plan = await import("../scripts/plan-tygodnia.mjs");
const krokowy = await import("../scripts/plan-krokowy.mjs");
const pomysly = await import("../scripts/pomysly-ai.mjs");
const style = await import("../scripts/style-marki.mjs");
const koszty = await import("../scripts/koszty-ai.mjs");
const zarzuty = await import("../scripts/zarzuty-recenzentki.mjs");
const gabinet = await import("../scripts/gabinet.mjs");
const ig = await import("../scripts/instagram.mjs");
const { plikAplikacji } = await import("../scripts/aktualizuj.mjs");

const pisz = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); };
const jest = (p) => fs.existsSync(p);

function staraInstalacja(root) {
  pisz(path.join(root, "config.json"), JSON.stringify({ gabinet: { nazwa: "Studio Ąbc" }, hyperframes: { wersja: "1.2.3" } }));
  pisz(path.join(root, "02_BRAND/README.md"), "repo");
  pisz(path.join(root, "02_BRAND/brand.md"), "ton gabinetu");
  pisz(path.join(root, "02_BRAND/gabinet.json"), "{}");
  pisz(path.join(root, "02_BRAND/autopilot.json"), "{}");
  pisz(path.join(root, "02_BRAND/logo/README.md"), "repo");
  pisz(path.join(root, "02_BRAND/logo/logo.png"), "PNG");
  pisz(path.join(root, "02_BRAND/style/zima/styl.json"), "{}");
  pisz(path.join(root, "01_PROJEKTY/README.md"), "repo");
  pisz(path.join(root, "01_PROJEKTY/_SZABLON_ROLKI/brief.md"), "szablon");
  pisz(path.join(root, "01_PROJEKTY/2026-11-01_brwi_test/brief.md"), "rolka");
  pisz(path.join(root, "01_PROJEKTY/2026-11-01_brwi_test/raw/a.mp4"), "WIDEO");
  pisz(path.join(root, "01_PROJEKTY/_plan/_krokowy.json"), "{}");
  pisz(path.join(root, "01_PROJEKTY/_pomysly/p1/pomysl.json"), "{}");
  pisz(path.join(root, "01_PROJEKTY/_koszty-ai.jsonl"), "{}\n");
  pisz(path.join(root, "05_ARCHIWUM/README.md"), "repo");
  pisz(path.join(root, "05_ARCHIWUM/wyniki.csv"), "a;b");
  pisz(path.join(root, "00_INBOX/README.md"), "repo");
  pisz(path.join(root, "00_INBOX/klip.mov"), "WIDEO");
  pisz(path.join(root, "03_BIBLIOTEKA/research/zarzuty-recenzentki.md"), "zarzuty");
  pisz(path.join(root, "03_BIBLIOTEKA/research/kotwice-hookow.json"), "{}");
}

test("migracja: dane jedynego gabinetu trafiają do pierwszej firmy, pliki z repo i szablon rolki zostają, jest kopia", () => {
  const root = path.join(TMP, "stara"), firmy = path.join(root, "firmy");
  staraInstalacja(root);
  assert.equal(potrzebnaMigracja(root, firmy), true);
  const w = migrujDaneGlowne({ root, katalog: firmy, teraz: new Date("2026-12-02T10:00:00Z") });
  assert.equal(w.id, "studio-abc");
  const F = path.join(firmy, w.id);
  for (const p of ["config.json", "02_BRAND/gabinet.json", "02_BRAND/autopilot.json", "02_BRAND/logo/logo.png", "02_BRAND/style/zima/styl.json",
    "01_PROJEKTY/2026-11-01_brwi_test/raw/a.mp4", "01_PROJEKTY/_plan/_krokowy.json", "01_PROJEKTY/_pomysly/p1/pomysl.json", "01_PROJEKTY/_koszty-ai.jsonl",
    "05_ARCHIWUM/wyniki.csv", "00_INBOX/klip.mov", "03_BIBLIOTEKA/research/zarzuty-recenzentki.md"]) {
    assert.ok(jest(path.join(F, p)), `w firmie: ${p}`);
    assert.ok(!jest(path.join(root, p)), `nie ma już w katalogu głównym: ${p}`);
  }
  for (const p of ["02_BRAND/README.md", "02_BRAND/brand.md", "02_BRAND/logo/README.md", "01_PROJEKTY/README.md", "05_ARCHIWUM/README.md", "00_INBOX/README.md"]) {
    assert.ok(jest(path.join(root, p)) && jest(path.join(F, p)), `zostaje i jest kopia: ${p}`);
  }
  assert.ok(jest(path.join(root, "01_PROJEKTY/_SZABLON_ROLKI/brief.md")) && !jest(path.join(F, "01_PROJEKTY/_SZABLON_ROLKI")));
  assert.ok(jest(path.join(root, "03_BIBLIOTEKA/research/kotwice-hookow.json")), "kotwice są wspólne");
  // kopia małych plików bez nagrań
  assert.ok(jest(path.join(w.kopia, "config.json")) && jest(path.join(w.kopia, "01_PROJEKTY/_plan/_krokowy.json")));
  assert.ok(!jest(path.join(w.kopia, "00_INBOX/klip.mov")) && !jest(path.join(w.kopia, "01_PROJEKTY/2026-11-01_brwi_test/raw/a.mp4")));
  const r = JSON.parse(fs.readFileSync(path.join(firmy, "firmy.json"), "utf8"));
  assert.equal(r.ostatnia, w.id);
  assert.equal(potrzebnaMigracja(root, firmy), false);
  assert.equal(migrujDaneGlowne({ root, katalog: firmy }), null, "druga migracja nic nie robi");
});

test("migracja: błąd w połowie przywraca wszystko na miejsce", () => {
  const root = path.join(TMP, "przerwana"), firmy = path.join(root, "firmy");
  staraInstalacja(root);
  const org = fs.renameSync;
  let n = 0;
  fs.renameSync = (a, b) => { if (++n === 4) throw Object.assign(new Error("EBUSY: plik otwarty"), { code: "EBUSY" }); return org(a, b); };
  try {
    assert.throws(() => migrujDaneGlowne({ root, katalog: firmy }), /wszystko zostało na miejscu/);
  } finally { fs.renameSync = org; }
  assert.ok(jest(path.join(root, "config.json")) && jest(path.join(root, "02_BRAND/gabinet.json")) && jest(path.join(root, "01_PROJEKTY/_plan/_krokowy.json")));
  assert.equal(listaFirm(firmy).firmy.length, 0);
  assert.equal(potrzebnaMigracja(root, firmy), true);
});

test("nowy gabinet: pliki startowe, nazwa, sekcje techniczne z bieżącego, bez znacznika kreatora, unikalne id", () => {
  const firmy = path.join(TMP, "nowe");
  const a = dodajFirme("Salon Ewa", { katalog: firmy, kolor: "#123456", wzor: { hyperframes: { wersja: "9.9.9" }, gabinet: { nazwa: "Inny" }, kreator: { zrobiony: "x" } } });
  const b = dodajFirme("Salon Ewa", { katalog: firmy, wzor: {} });
  assert.equal(a, "salon-ewa");
  assert.equal(b, "salon-ewa-2");
  const cfg = JSON.parse(fs.readFileSync(path.join(firmy, a, "config.json"), "utf8"));
  assert.equal(cfg.gabinet.nazwa, "Salon Ewa");
  assert.equal(cfg.kolory.akcent, "#123456");
  assert.equal(cfg.hyperframes.wersja, "9.9.9");
  assert.equal(cfg.kreator, undefined);
  for (const p of ["02_BRAND/caption-skin.json", "02_BRAND/autopilot.json", "02_BRAND/brand.md", "01_PROJEKTY/_plan", "01_PROJEKTY/_pomysly", "05_ARCHIWUM", "00_INBOX"]) assert.ok(jest(path.join(firmy, a, p)), p);
  const lista = listaFirm(firmy);
  assert.deepEqual(lista.firmy.map((f) => f.id), [a, b]);
  assert.equal(lista.firmy[0].kreator, false);
});

test("przełączenie firmy: wszystkie ścieżki danych i pochodne stałe wskazują na wybraną firmę", () => {
  const A = dodajFirme("Gabinet Alfa"), B = dodajFirme("Gabinet Beta");
  lib.ustawFirme(A);
  const dA = lib.katalogFirmy(A), dB = lib.katalogFirmy(B);
  const sciezki = () => [lib.PROJEKTY, lib.BRAND, lib.ARCHIWUM, lib.INBOX, lib.RESEARCH, plan.PLAN_DIR, krokowy.PLIK_SESJI, pomysly.POMYSLY_DIR,
    style.STYLE_DIR, koszty.PLIK_KOSZTOW, zarzuty.PLIK_ZARZUTOW, gabinet.PROFIL, ig.PLIK_IG, ig.CACHE_IG];
  for (const p of sciezki()) assert.ok(p.startsWith(dA + path.sep), `${p} w firmie A`);
  assert.equal(lib.wczytajConfig().gabinet.nazwa, "Gabinet Alfa");
  assert.equal(process.env.ROLKI_FIRMA, A);
  style.nowyStyl({ nazwa: "Tylko Alfa" });
  lib.ustawFirme(B);
  for (const p of sciezki()) assert.ok(p.startsWith(dB + path.sep), `${p} w firmie B`);
  assert.equal(lib.wczytajConfig().gabinet.nazwa, "Gabinet Beta");
  assert.equal(process.env.ROLKI_FIRMA, B);
  assert.ok(!style.listaStylow().some((s) => s.nazwa === "Tylko Alfa"), "B nie widzi stylów A");
  lib.ustawFirme(A);
  assert.ok(style.listaStylow().some((s) => s.nazwa === "Tylko Alfa"));
  assert.throws(() => lib.ustawFirme("nie-ma-takiej"), /Nie ma gabinetu/);
});

test("proces potomny: ROLKI_FIRMA i --firma wybierają dane, --firma znika z argumentów skryptu", () => {
  const ids = listaFirm().firmy.map((f) => f.id);
  const [A, B] = ids.slice(-2);
  const kod = `const l = await import(${JSON.stringify(new URL("../scripts/lib.mjs", import.meta.url).href)}); console.log(JSON.stringify({ f: l.FIRMA, p: l.PROJEKTY, a: process.argv.slice(1) }));`;
  const uruchom = (args, env) => JSON.parse(spawnSync(process.execPath, ["--input-type=module", "-e", kod, "--", ...args], { encoding: "utf8", env: { ...process.env, ...env } }).stdout);
  const zEnv = uruchom([], { ROLKI_FIRMA: B });
  assert.equal(zEnv.f, B);
  assert.equal(zEnv.p, path.join(lib.katalogFirmy(B), "01_PROJEKTY"));
  const zArg = uruchom(["x", "--firma", A, "y"], { ROLKI_FIRMA: B });
  assert.equal(zArg.f, A);
  assert.ok(!zArg.a.includes("--firma") && zArg.a.includes("x") && zArg.a.includes("y"));
});

test("polecenia dla Claude: ścieżki danych wskazują na firmę, wspólne zostają", () => {
  const t = przepiszSciezkiDlaFirmy("Czytaj 02_BRAND/gabinet.md, 05_ARCHIWUM/wnioski.md, config.json, 01_PROJEKTY/x/brief.md i 03_BIBLIOTEKA/research/zarzuty-recenzentki.md. Szablon 01_PROJEKTY/_SZABLON_ROLKI, kotwice 03_BIBLIOTEKA/research/kotwice-hookow.json, już firmy/f/02_BRAND/a.", "f", "Fa");
  const tresc = t.split("\n\n").slice(1).join("\n\n");
  assert.match(t, /^DANE GABINETU: .*„Fa”/);
  for (const p of ["firmy/f/02_BRAND/gabinet.md", "firmy/f/05_ARCHIWUM/wnioski.md", "firmy/f/config.json", "firmy/f/01_PROJEKTY/x/brief.md", "firmy/f/03_BIBLIOTEKA/research/zarzuty-recenzentki.md"]) assert.ok(tresc.includes(p), p);
  assert.ok(tresc.includes(" 01_PROJEKTY/_SZABLON_ROLKI") && tresc.includes(" 03_BIBLIOTEKA/research/kotwice-hookow.json"));
  assert.ok(!tresc.includes("firmy/f/firmy/"), "bez podwójnego przedrostka");
  assert.equal(przepiszSciezkiDlaFirmy("02_BRAND/x", null), "02_BRAND/x");
});

test("aktualizacja nigdy nie dotyka danych firm", () => {
  for (const p of ["firmy/a/config.json", "firmy/firmy.json", "firmy/a/scripts/lib.mjs", "firmy/a/panel/server.mjs", ".kopia-migracji-firm-x/config.json"]) assert.equal(plikAplikacji(p), false, p);
  assert.equal(plikAplikacji("panel/public/firmy.js"), true);
  assert.equal(plikAplikacji("scripts/firmy.mjs"), true);
});

test.after(() => { try { fs.rmSync(TMP, { recursive: true, force: true }); } catch {} });
void REPO;
