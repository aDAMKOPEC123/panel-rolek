// Aktualizacje z panelu: serwer wydań (cloudflare/worker.js) -> podpisany wydanie.json -> paczka tylko z ważnym kodem licencji.
// Bezpieczeństwo: opis wydania podpisany Ed25519 (klucz publiczny w scripts/wydania-klucz.mjs, prywatny ma tylko autor),
// paczka sprawdzana skrótem SHA-256 z podpisanego opisu, podmiana plików przez scripts/aktualizuj.mjs (lista dozwolonych
// ścieżek, skróty z AKTUALIZACJA.json, kopia zastąpionych plików, wycofanie przy błędzie).
// Pliki startowe (Uruchom/Aktualizuj panel.bat/.command) nie są podmieniane z panelu: działający .bat jest czytany
// z dysku linia po linii. Zmieni je ręczny aktualizator z paczki.
// Wersja instalacji: WERSJA.txt („Panel rolek, wersja 2026.12.01 …”). Brak numeru i folder .git = wersja deweloperska
// (bez aktualizacji); brak numeru bez .git = starsza paczka (aktualizacja proponowana).
// Stan ostatniej aktualizacji (cofnięcie, „Co nowego” po restarcie): .aktualizacja.json w folderze instalacji.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { aktualizuj } from "./aktualizuj.mjs";
import { ADRES, KLUCZ } from "./wydania-klucz.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STAN = path.join(ROOT, ".aktualizacja.json");
export const STARTOWE = ["Uruchom panel.bat", "Uruchom panel.command", "Aktualizuj panel.bat", "Aktualizuj panel.command"];
const WZOR = /^\d{4}\.\d{2}\.\d{2}(?:\.\d{1,3})?$/;
const czytaj = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const adres = () => (process.env.ROLKI_WYDANIA || ADRES || "").replace(/\/+$/, "");

export function wersjaLokalna() {
  try {
    const m = fs.readFileSync(path.join(ROOT, "WERSJA.txt"), "utf8").match(/wersja (\d{4}\.\d{2}\.\d{2}(?:\.\d{1,3})?)\b/);
    if (m) return { wersja: m[1], dev: false };
  } catch {}
  return { wersja: null, dev: fs.existsSync(path.join(ROOT, ".git")) };
}
export function porownaj(a, b) {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

/** Sprawdza podpis i zwraca dane wydania (obiekt) albo rzuca błąd. */
export function sprawdzPodpis(man, klucz = KLUCZ) {
  if (!klucz) throw new Error("Brak klucza wydań w tej instalacji.");
  if (typeof man?.dane !== "string" || typeof man?.podpis !== "string") throw new Error("Nieprawidłowy opis wydania.");
  const pub = crypto.createPublicKey({ key: Buffer.from(klucz, "base64"), format: "der", type: "spki" });
  if (!crypto.verify(null, Buffer.from(man.dane), pub, Buffer.from(man.podpis, "base64"))) throw new Error("Podpis wydania się nie zgadza (to nie jest wydanie autora panelu).");
  const d = JSON.parse(man.dane);
  if (d.format !== 1 || !WZOR.test(d.wersja) || !/^[a-f0-9]{64}$/.test(d.sha256) || !(d.rozmiar > 0)) throw new Error("Opis wydania ma nieprawidłowe pola.");
  return d;
}

let pamiec = null; // { czas, wynik }
/** { wlaczone, lokalna, dev, dostepna, nowa, co_nowego, rozmiar, data, blad, zainstalowano } */
export async function sprawdzAktualizacje({ wymus = false } = {}) {
  const lok = wersjaLokalna();
  const st = czytaj(STAN, null);
  const baza = { wlaczone: !!adres() && !!KLUCZ, lokalna: lok.wersja, dev: lok.dev, zainstalowano: st?.pokaz ? { z: st.z, na: st.na, co_nowego: st.co_nowego, pominiete: st.pominiete || [] } : null, mozna_cofnac: !!(st?.kopia && fs.existsSync(st.kopia)) ? st.z || "poprzednia" : null };
  if (!baza.wlaczone) return { ...baza, nowa: false };
  if (!wymus && pamiec && Date.now() - pamiec.czas < 60 * 60e3) return { ...baza, ...pamiec.wynik };
  let wynik;
  try {
    const r = await fetch(`${adres()}/wydanie.json`, { signal: AbortSignal.timeout(15000), cache: "no-store" });
    if (!r.ok) throw new Error(`serwer wydań odpowiedział ${r.status}`);
    const d = sprawdzPodpis(await r.json());
    const nowa = !lok.dev && (!lok.wersja || porownaj(d.wersja, lok.wersja) > 0);
    wynik = { dostepna: d.wersja, nowa, co_nowego: d.co_nowego || "", rozmiar: d.rozmiar, data: d.data, min_node: d.min_node || 0 };
  } catch (e) { wynik = { nowa: false, blad: e.message }; }
  pamiec = { czas: Date.now(), wynik };
  return { ...baza, ...wynik };
}

function kodLicencji() {
  const a = czytaj(path.join(ROOT, ".licencja.json"), null);
  if (!a?.kod) throw new Error("Panel nie ma aktywnej licencji: aktualizację pobiera się kodem licencji.");
  return a.kod;
}
function tarExe() { return process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "/usr/bin/tar"; }

/** Pobiera i instaluje najnowsze wydanie. log(tekst) dostaje postęp („POSTEP 40”). Zwraca { z, na, liczba, pominiete }. */
export async function zainstalujAktualizacje(log = () => {}) {
  const lok = wersjaLokalna();
  if (lok.dev) throw new Error("To wersja deweloperska (folder z repozytorium Git): aktualizuj przez git.");
  const r0 = await fetch(`${adres()}/wydanie.json`, { signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!r0.ok) throw new Error(`Serwer wydań odpowiedział ${r0.status}.`);
  const d = sprawdzPodpis(await r0.json());
  if (lok.wersja && porownaj(d.wersja, lok.wersja) <= 0) throw new Error(`Panel ma już wersję ${lok.wersja}.`);
  if (d.min_node && Number(process.versions.node.split(".")[0]) < d.min_node) throw new Error(`Nowa wersja wymaga Node.js ${d.min_node} albo nowszego (masz ${process.version}). Zainstaluj nowszy Node.js i spróbuj ponownie.`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "panel-aktualizacja-"));
  try {
    const zip = path.join(tmp, "paczka.zip");
    log("Pobieram paczkę …");
    const r = await fetch(`${adres()}/pobierz`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kod: kodLicencji(), wersja: d.wersja }), signal: AbortSignal.timeout(30 * 60e3) });
    if (!r.ok) { let b = {}; try { b = await r.json(); } catch {} throw new Error(b.blad || `Serwer wydań odpowiedział ${r.status}.`); }
    const hash = crypto.createHash("sha256"), out = fs.createWriteStream(zip);
    let ile = 0, ost = -1;
    for await (const k of r.body) {
      hash.update(k); ile += k.length;
      if (!out.write(k)) await new Promise((ok) => out.once("drain", ok));
      const p = Math.floor((ile / d.rozmiar) * 100); if (p !== ost) { ost = p; log(`POSTEP ${p}`); }
    }
    await new Promise((ok, zle) => out.end((e) => (e ? zle(e) : ok())));
    if (ile !== d.rozmiar || hash.digest("hex") !== d.sha256) throw new Error("Pobrana paczka jest niekompletna albo zmieniona (skrót się nie zgadza). Spróbuj ponownie.");
    log("Rozpakowuję …");
    const roz = path.join(tmp, "roz");
    fs.mkdirSync(roz);
    const t = spawnSync(tarExe(), ["-xf", zip, "-C", roz], { encoding: "utf8" });
    if (t.status !== 0) throw new Error("Rozpakowanie paczki się nie udało: " + (t.stderr || t.error?.message || "").slice(-200));
    const zr = path.join(roz, "panel-rolek");
    if (!fs.existsSync(path.join(zr, "AKTUALIZACJA.json"))) throw new Error("W paczce brakuje spisu plików.");
    log("Podmieniam pliki aplikacji …");
    const w = aktualizuj(zr, ROOT, { pomin: STARTOWE });
    const st = { z: lok.wersja, na: d.wersja, data: new Date().toISOString(), kopia: w.kopia || null, nowe: w.nowe || [], pominiete: w.pominiete || [], co_nowego: d.co_nowego || "", pokaz: true };
    fs.writeFileSync(STAN, JSON.stringify(st, null, 2));
    pamiec = null;
    return { z: lok.wersja, na: d.wersja, liczba: w.liczba, pominiete: st.pominiete };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/** Wraca do plików sprzed ostatniej aktualizacji (kopia .kopia-aktualizacji-*). */
export function cofnijAktualizacje() {
  const st = czytaj(STAN, null);
  if (!st?.kopia || !fs.existsSync(st.kopia)) throw new Error("Nie ma kopii poprzedniej wersji.");
  const kopia = path.resolve(st.kopia);
  if (path.dirname(kopia) !== ROOT || !path.basename(kopia).startsWith(".kopia-aktualizacji-")) throw new Error("Nieprawidłowa ścieżka kopii.");
  const pliki = [];
  const zbierz = (d, rel = "") => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) zbierz(path.join(d, e.name), r); else pliki.push(r); } };
  zbierz(kopia);
  for (const r of pliki) { const cel = path.join(ROOT, r); fs.mkdirSync(path.dirname(cel), { recursive: true }); fs.copyFileSync(path.join(kopia, r), cel); }
  for (const r of st.nowe || []) fs.rmSync(path.join(ROOT, r), { force: true });
  fs.writeFileSync(STAN, JSON.stringify({ cofnieto: st.na, do: st.z, data: new Date().toISOString() }, null, 2));
  pamiec = null;
  return { do: st.z, z: st.na, plikow: pliki.length, usunietych: (st.nowe || []).length };
}

/** „Co nowego” już pokazane po restarcie. */
export function oznaczWidziane() {
  const st = czytaj(STAN, null);
  if (st?.pokaz) { st.pokaz = false; fs.writeFileSync(STAN, JSON.stringify(st, null, 2)); }
  return { ok: true };
}

// CLI (panel uruchamia przez /api/uruchom jako zadanie z paskiem postępu):
//   node scripts/aktualizacje.mjs --sprawdz | --zainstaluj | --cofnij
import { pathToFileURL } from "node:url";
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const a = process.argv.slice(2);
  try {
    if (a.includes("--zainstaluj")) {
      let ost = -1;
      const w = await zainstalujAktualizacje((t) => { const p = t.match(/^POSTEP (\d+)/); if (p) { if (+p[1] !== ost) { ost = +p[1]; console.log(`█ Pobieranie ${p[1]}%`); } } else console.log(t); });
      console.log(`✓ Zaktualizowano ${w.z || "panel"} -> ${w.na} (${w.liczba} plików).${w.pominiete.length ? ` Pliki startowe (${w.pominiete.join(", ")}) zmieni ręczna aktualizacja z paczki.` : ""}`);
      console.log(`AKTUALIZACJA ${JSON.stringify(w)}`);
    } else if (a.includes("--cofnij")) {
      const w = cofnijAktualizacje();
      console.log(`✓ Przywrócono wersję ${w.do || "poprzednią"} (${w.plikow} plików, usunięto ${w.usunietych} nowych).`);
    } else {
      const s = await sprawdzAktualizacje({ wymus: true });
      console.log(JSON.stringify(s, null, 1));
    }
  } catch (e) {
    console.error("✗ BŁĄD: " + e.message);
    process.exitCode = 1;
  }
}
