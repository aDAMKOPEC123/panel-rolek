// NARZĘDZIE AUTORA: wydanie nowej wersji Panelu rolek na serwer wydań (Cloudflare Worker + R2, cloudflare/worker.js).
// Folder cloudflare/ jest w repozytorium, ale nie trafia do paczki dla klientek (scripts/aktualizuj.mjs -> plikAplikacji).
// Sekrety leżą w narzedzia/wydania/ (poza gitem): klucz-prywatny.pem (podpis Ed25519) i pieprz.txt (HMAC kodów licencji).
//
//   node cloudflare/wydanie.mjs --klucze                 raz: klucz podpisu + pieprz; klucz publiczny trafia do scripts/wydania-klucz.mjs
//   node cloudflare/wydanie.mjs --adres https://panel-rolek-wydania.<konto>.workers.dev   adres Workera (po wdrożeniu)
//   node cloudflare/wydanie.mjs --pieprz-do-workera      ustawia sekret PIEPRZ w Workerze (wrangler secret put)
//   node cloudflare/wydanie.mjs --licencje               lista kodów dla Workera (z KODY_LICENCJI_panel-rolek.txt na Pulpicie) -> R2
//   node cloudflare/wydanie.mjs 2026.12.01 [--opis plik.md | "tekst"]   paczka + podpisany wydanie.json -> R2
// Dodatkowo: --lokalnie (R2 z wrangler dev, do testów), --bez-wysylki (tylko pliki w narzedzia/wydania/).
// Commit przed wydaniem: paczka bierze ostatni commit (git archive HEAD). Ten sam numer wersji drugi raz = nadpisanie.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KAT = path.join(ROOT, "narzedzia", "wydania");
const PRYW = path.join(KAT, "klucz-prywatny.pem"), PIEPRZ = path.join(KAT, "pieprz.txt");
const KLUCZ_JS = path.join(ROOT, "scripts", "wydania-klucz.mjs");
const BUCKET = "panel-rolek-wydania";
const KODY_TXT = path.join(os.homedir(), "Desktop", "KODY_LICENCJI_panel-rolek.txt");
const a = process.argv.slice(2);
const opt = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : null; };
const LOKALNIE = a.includes("--lokalnie"), BEZ_WYSYLKI = a.includes("--bez-wysylki");
const IS_WIN = process.platform === "win32";
const stop = (t) => { console.error("✗ " + t); process.exit(1); };
const normalizuj = (kod) => String(kod || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^ROLKI/, "");

function zapiszKlucz({ adres, klucz }) {
  const s = fs.existsSync(KLUCZ_JS) ? fs.readFileSync(KLUCZ_JS, "utf8") : "";
  const stary = (n) => s.match(new RegExp(`export const ${n} = "([^"]*)"`))?.[1] || "";
  fs.writeFileSync(KLUCZ_JS, `// Serwer wydań i klucz publiczny do sprawdzania podpisu aktualizacji (scripts/aktualizacje.mjs).
// Plik ustawia narzędzie autora: node cloudflare/wydanie.mjs --klucze / --adres <url>. Pusty ADRES = aktualizacje wyłączone.
export const ADRES = "${adres ?? stary("ADRES")}";
export const KLUCZ = "${klucz ?? stary("KLUCZ")}";
`);
}

function wrangler(args, input) {
  const r = spawnSync(IS_WIN ? "npx.cmd" : "npx", ["--yes", "wrangler@4", ...args], { cwd: path.join(ROOT, "cloudflare"), encoding: "utf8", shell: IS_WIN, input, stdio: input != null ? ["pipe", "inherit", "inherit"] : "inherit" });
  if (r.status !== 0) stop(`wrangler ${args.slice(0, 3).join(" ")} się nie udał (zalogowany? npx wrangler login).`);
}
const doR2 = (klucz, plik, typ) => wrangler(["r2", "object", "put", `${BUCKET}/${klucz}`, "--file", plik, "--content-type", typ, LOKALNIE ? "--local" : "--remote"]);

if (a.includes("--klucze")) {
  if (fs.existsSync(PRYW) && !a.includes("--nadpisz")) stop(`Klucz już jest (${PRYW}). Nowy klucz = stare instalacje odrzucą aktualizacje. Jeśli na pewno: --klucze --nadpisz.`);
  fs.mkdirSync(KAT, { recursive: true });
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  fs.writeFileSync(PRYW, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  if (!fs.existsSync(PIEPRZ)) fs.writeFileSync(PIEPRZ, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  zapiszKlucz({ klucz: publicKey.export({ type: "spki", format: "der" }).toString("base64") });
  console.log(`✓ Klucz podpisu: ${PRYW}\n✓ Pieprz licencji: ${PIEPRZ}\n✓ Klucz publiczny wpisany do scripts/wydania-klucz.mjs (commit).\nZrób kopię folderu narzedzia/wydania (np. na pendrive): bez niego nie wydasz aktualizacji, które przyjmą obecne instalacje.`);
} else if (opt("--adres")) {
  const u = opt("--adres").replace(/\/+$/, "");
  if (!/^https:\/\/[\w.-]+(:\d+)?$/.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u)) stop("Adres w postaci https://panel-rolek-wydania.<konto>.workers.dev");
  zapiszKlucz({ adres: u });
  console.log(`✓ Adres serwera wydań: ${u} (scripts/wydania-klucz.mjs, commit i wydanie).`);
} else if (a.includes("--pieprz-do-workera")) {
  if (!fs.existsSync(PIEPRZ)) stop("Najpierw: --klucze");
  wrangler(["secret", "put", "PIEPRZ"], fs.readFileSync(PIEPRZ, "utf8").trim());
  console.log("✓ Sekret PIEPRZ ustawiony w Workerze.");
} else if (a.includes("--licencje")) {
  if (!fs.existsSync(PIEPRZ)) stop("Najpierw: --klucze");
  if (!fs.existsSync(KODY_TXT)) stop(`Brak ${KODY_TXT} (tam licencje-admin zapisuje kody).`);
  const pieprz = fs.readFileSync(PIEPRZ, "utf8").trim();
  const hm = (k) => crypto.createHmac("sha256", pieprz).update(normalizuj(k)).digest("hex");
  const kody = [...new Set(fs.readFileSync(KODY_TXT, "utf8").match(/ROLKI-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/g) || [])];
  // unieważnione: te kody, których skrót scrypt jest na liście unieważnionych aplikacji (licencja/kody.json)
  const K = JSON.parse(fs.readFileSync(path.join(ROOT, "licencja", "kody.json"), "utf8"));
  const scr = (k) => crypto.scryptSync(normalizuj(k), Buffer.from(K.sol, "base64"), 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString("base64");
  const uniew = new Set(K.uniewaznione || []), zyje = new Set(K.skroty || []);
  const lista = { kody: [], uniewaznione: [] };
  for (const k of kody) { const s = scr(k); if (uniew.has(s)) lista.uniewaznione.push(hm(k)); else if (zyje.has(s)) lista.kody.push(hm(k)); }
  const plik = path.join(KAT, "licencje.json");
  fs.writeFileSync(plik, JSON.stringify(lista));
  console.log(`✓ Licencje dla Workera: ${lista.kody.length} ważnych, ${lista.uniewaznione.length} unieważnionych (z ${kody.length} kodów w pliku).`);
  if (!BEZ_WYSYLKI) { doR2("licencje.json", plik, "application/json"); console.log("✓ Wysłane do R2."); }
} else if (/^\d{4}\.\d{2}\.\d{2}(?:\.\d{1,3})?$/.test(a[0] || "")) {
  const wersja = a[0];
  if (!fs.existsSync(PRYW)) stop("Najpierw: node cloudflare/wydanie.mjs --klucze");
  const zip = path.join(KAT, `${wersja}.zip`);
  const p = spawnSync(process.execPath, [path.join(ROOT, "scripts", "paczka.mjs"), "--wersja", wersja, "--out", zip], { cwd: ROOT, stdio: "inherit" });
  if (p.status !== 0 || !fs.existsSync(zip)) stop("Paczka się nie udała.");
  const buf = fs.readFileSync(zip);
  // co nowego: --opis plik.md albo tekst, inaczej .wydania/wydanie-v<wersja>.md
  const o = opt("--opis");
  const zrodlo = o && fs.existsSync(o) ? fs.readFileSync(o, "utf8") : o || (fs.existsSync(path.join(ROOT, ".wydania", `wydanie-v${wersja}.md`)) ? fs.readFileSync(path.join(ROOT, ".wydania", `wydanie-v${wersja}.md`), "utf8") : "");
  if (!zrodlo.trim()) console.log("! Brak opisu „Co nowego” (--opis albo .wydania/wydanie-v<wersja>.md).");
  const commit = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
  const dane = JSON.stringify({ format: 1, wersja, data: new Date().toISOString(), commit, rozmiar: buf.length, sha256: crypto.createHash("sha256").update(buf).digest("hex"), co_nowego: zrodlo.trim().slice(0, 8000), min_node: 22 });
  const podpis = crypto.sign(null, Buffer.from(dane), crypto.createPrivateKey(fs.readFileSync(PRYW))).toString("base64");
  const man = path.join(KAT, "wydanie.json");
  fs.writeFileSync(man, JSON.stringify({ dane, podpis }));
  console.log(`✓ Wydanie ${wersja}: ${(buf.length / 1048576).toFixed(1)} MB, podpisane.`);
  if (!BEZ_WYSYLKI) {
    doR2(`wydania/${wersja}.zip`, zip, "application/zip"); // najpierw paczka, potem opis: panel nie zobaczy wersji bez paczki
    doR2("wydanie.json", man, "application/json");
    console.log(`✓ Wysłane${LOKALNIE ? " (lokalnie)" : ""}. Panele z licencją zobaczą aktualizację w ciągu kilku godzin (sprawdzają co 12 h i przy starcie).`);
  }
} else {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).slice(0, 13).map((l) => l.slice(3)).join("\n"));
}
