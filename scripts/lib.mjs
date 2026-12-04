// Wspólne funkcje skryptów. Wszystkie komunikaty po polsku.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { odmienImie } from "./osoba.mjs";
import { wymagajLicencji } from "./licencja.mjs";

process.noDeprecation = true; // ostrzeżenie Node o shell:true przy npx na Windows

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Licencja: każdy skrypt z scripts/ uruchomiony bezpośrednio (konsola, npm run, zadanie z panelu) wymaga aktywnego kodu.
if (/[\\/]scripts[\\/][^\\/]+\.m?js$/i.test(process.argv[1] || "")) wymagajLicencji();
export const SZABLON_ROLKI = path.join(ROOT, "01_PROJEKTY", "_SZABLON_ROLKI"); // szablon z repozytorium, wspólny
export const SZABLONY_HF = path.join(ROOT, "04_SZABLONY_HF");
export const IS_WIN = process.platform === "win32";

// ---- Wiele gabinetów (firm): docs/PANEL.md, sekcja „Wiele gabinetów” ----
// Dane gabinetu (config.json, 02_BRAND, 00_INBOX, 01_PROJEKTY, 05_ARCHIWUM, 03_BIBLIOTEKA/research) są w firmy/<id>/,
// w tym samym układzie co dawniej w katalogu głównym. Kod, szablony, narzedzia/, licencja i reszta 03_BIBLIOTEKA: wspólne.
// Wybór firmy dla procesu: --firma <id> > zmienna ROLKI_FIRMA > firmy/firmy.json -> ostatnia > pierwsza z listy.
// Bez firm (instalacja jeszcze niezmigrowana, scripts/firmy.mjs) dane są w katalogu głównym (FIRMA = null).
// Serwer panelu przełącza firmę bez restartu (ustawFirme): stałe poniżej to żywe powiązania (export let), a moduły
// z pochodnymi ścieżkami przeliczają je w naZmianeFirmy(). ustawFirme ustawia też process.env.ROLKI_FIRMA, więc każdy
// proces potomny (skrypty, claude -p i jego Bash) pracuje na tej samej firmie.
export const FIRMY = path.resolve(process.env.ROLKI_FIRMY_DIR || path.join(ROOT, "firmy"));
export const PLIK_FIRM = path.join(FIRMY, "firmy.json");
export const RESEARCH_WSPOLNY = path.join(ROOT, "03_BIBLIOTEKA", "research"); // kotwice, zasady Instagrama (z repo)
export const ID_FIRMY = /^[a-z0-9][a-z0-9-]{0,39}$/;
export let FIRMA = null;
export let DANE = ROOT;
export let PROJEKTY, ARCHIWUM, BRAND, INBOX, RESEARCH;
const sluchaczeFirmy = new Set();
let startoweSprawdzone = false;

/** Rejestruje przeliczenie pochodnych ścieżek (wywołuje od razu i po każdej zmianie firmy). */
export function naZmianeFirmy(fn) { sluchaczeFirmy.add(fn); fn(); return fn; }

export function czytajFirmy(katalog = FIRMY) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(katalog, "firmy.json"), "utf8"));
    return { ostatnia: typeof j.ostatnia === "string" ? j.ostatnia : null, firmy: Array.isArray(j.firmy) ? j.firmy.filter((f) => ID_FIRMY.test(f?.id || "")) : [] };
  } catch { return { ostatnia: null, firmy: [] }; }
}
export function zapiszFirmy(r, katalog = FIRMY) {
  fs.mkdirSync(katalog, { recursive: true });
  const plik = path.join(katalog, "firmy.json"), t = `${plik}.${process.pid}.czesc`;
  fs.writeFileSync(t, JSON.stringify({ ostatnia: r.ostatnia || null, firmy: r.firmy || [] }, null, 2) + "\n", "utf8");
  fs.renameSync(t, plik);
}
export const katalogFirmy = (id) => path.join(FIRMY, id);
export function firmaIstnieje(id) { return ID_FIRMY.test(String(id || "")) && czytajFirmy().firmy.some((f) => f.id === id) && fs.existsSync(katalogFirmy(id)); }

function ustawSciezki(id) {
  FIRMA = id || null;
  DANE = id ? katalogFirmy(id) : ROOT;
  PROJEKTY = path.join(DANE, "01_PROJEKTY");
  ARCHIWUM = path.join(DANE, "05_ARCHIWUM");
  BRAND = path.join(DANE, "02_BRAND");
  INBOX = path.join(DANE, "00_INBOX");
  RESEARCH = path.join(DANE, "03_BIBLIOTEKA", "research");
  if (id) process.env.ROLKI_FIRMA = id; else delete process.env.ROLKI_FIRMA;
  startoweSprawdzone = false;
  for (const fn of sluchaczeFirmy) fn();
}

/** Przełącza firmę w tym procesie (serwer panelu). zapamietaj: zapisuje ją jako ostatnią (terminal też jej użyje). */
export function ustawFirme(id, { zapamietaj = false } = {}) {
  if (id != null && !firmaIstnieje(id)) blad(`Nie ma gabinetu „${id}”.`, "Lista gabinetów: npm run firmy");
  ustawSciezki(id);
  if (zapamietaj && id) { const r = czytajFirmy(); r.ostatnia = id; zapiszFirmy(r); }
  return FIRMA;
}

/** Firma dla nowego procesu: --firma <id> (usuwane z argv, żeby skrypty go nie widziały) > ROLKI_FIRMA > ostatnia > pierwsza. */
function firmaStartowa() {
  const a = process.argv;
  let z = null;
  for (let i = 2; i < a.length; i++) {
    if (a[i] === "--firma" && a[i + 1] != null) { z = a[i + 1]; a.splice(i, 2); break; }
    if (a[i].startsWith("--firma=")) { z = a[i].slice(8); a.splice(i, 1); break; }
  }
  const r = czytajFirmy();
  if (z != null) {
    if (!firmaIstnieje(z)) { console.error(`✗ BŁĄD: Nie ma gabinetu „${z}”. Dostępne: ${r.firmy.map((f) => f.id).join(", ") || "(brak)"}`); process.exit(1); }
    return z;
  }
  for (const k of [process.env.ROLKI_FIRMA, r.ostatnia]) if (k && firmaIstnieje(k)) return k;
  return r.firmy.find((f) => firmaIstnieje(f.id))?.id || null;
}
ustawSciezki(firmaStartowa());

export const KATEGORIE = ["brwi", "rzesy", "twarz", "podologia", "pedicure", "gabinet", "edukacja"];

const kolor = (c) => (s) => (process.stdout.isTTY ? `\x1b[${c}m${s}\x1b[0m` : s);
export const zielony = kolor(32);
export const czerwony = kolor(31);
export const zolty = kolor(33);
export const szary = kolor(90);
export const pogrubiony = kolor(1);

export function info(msg) { console.log(msg); }
export function ok(msg) { console.log(zielony("✓ ") + msg); }
export function uwaga(msg) { console.log(zolty("! ") + msg); }

/** Kończy skrypt czytelnym błędem po polsku, z podpowiedzią co zrobić. */
export function blad(msg, podpowiedz) {
  // Panel (serwer) nie może się zamknąć przez błąd jednej operacji: tam rzucamy wyjątek.
  if (globalThis.__ROLKI_RZUCAJ) throw Object.assign(new Error(msg + (podpowiedz ? ` Co zrobić: ${podpowiedz}` : "")), { status: 400 });
  console.error(czerwony("✗ BŁĄD: ") + msg);
  if (podpowiedz) console.error(szary("  Co zrobić: ") + podpowiedz);
  process.exit(1);
}

/** Brakujące config.json i pliki marki wybranej firmy (albo katalogu głównego bez firm) kopiowane z szablon_startowy/
 *  (istniejących nie rusza). Firma dostaje też 02_BRAND/brand.md z katalogu głównego (ton i zakazane słowa). */
export function zapewnijPlikiStartowe(dane = DANE) {
  if (dane === DANE) { if (startoweSprawdzone) return; startoweSprawdzone = true; }
  const SZ = path.join(ROOT, "szablon_startowy");
  if (!fs.existsSync(SZ)) return;
  const kopiuj = (zrodlo, cel) => { if (!fs.existsSync(cel) && fs.existsSync(zrodlo)) { fs.mkdirSync(path.dirname(cel), { recursive: true }); fs.copyFileSync(zrodlo, cel); } };
  kopiuj(path.join(SZ, "config.json"), path.join(dane, "config.json"));
  for (const n of fs.existsSync(path.join(SZ, "02_BRAND")) ? fs.readdirSync(path.join(SZ, "02_BRAND")) : []) kopiuj(path.join(SZ, "02_BRAND", n), path.join(dane, "02_BRAND", n));
  if (dane !== ROOT) kopiuj(path.join(ROOT, "02_BRAND", "brand.md"), path.join(dane, "02_BRAND", "brand.md"));
  for (const d of ["00_INBOX", "01_PROJEKTY/_pomysly", "01_PROJEKTY/_plan", "05_ARCHIWUM", "02_BRAND/style", "02_BRAND/logo", "02_BRAND/watermark", "02_BRAND/fonty", "03_BIBLIOTEKA/research"]) fs.mkdirSync(path.join(dane, d), { recursive: true });
}

export function wczytajConfig() {
  zapewnijPlikiStartowe();
  const p = path.join(DANE, "config.json");
  if (!fs.existsSync(p)) blad(FIRMA ? `Brak pliku config.json gabinetu „${FIRMA}” (firmy/${FIRMA}/config.json).` : "Brak pliku config.json w katalogu głównym.", "Przywróć config.json z kopii albo z repozytorium.");
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    blad(`config.json ma błąd składni: ${e.message}`, "Sprawdź przecinki i cudzysłowy, np. na jsonlint.com.");
  }
}

/** Imię osoby z config.json (gabinet.osoba) w przypadkach: mian, dop, cel, bier, narz (scripts/osoba.mjs). */
export function osobaZConfigu(cfg = wczytajConfig()) { return odmienImie(cfg.gabinet?.osoba); }

/** Zapis config.json z panelu: ten sam układ co plik (końce linii, końcowy enter), bo bywa edytowany ręcznie. */
export function zapiszConfig(cfg) {
  const p = path.join(DANE, "config.json");
  const stary = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : "";
  let t = JSON.stringify(cfg, null, 2);
  if (!stary || /\n$/.test(stary)) t += "\n";
  fs.writeFileSync(p, stary.includes("\r\n") ? t.replace(/\n/g, "\r\n") : t);
}

export function czyTodo(v) { return v == null || v === "" || String(v).trim().toUpperCase() === "TODO"; }

/** Uruchamia komendę i zwraca {code, stdout, stderr}. Na Windows przez powłokę dla npx. */
export function uruchom(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    cwd: opts.cwd || ROOT,
    encoding: opts.kodowanie === "buffer" ? "buffer" : "utf8", // "buffer": surowe dane (np. klatki z ffmpeg)
    shell: IS_WIN && /^(npx|npm|auto-editor)$/.test(cmd),
    stdio: opts.input != null ? ["pipe", "pipe", "pipe"] : opts.cicho ? ["ignore", "pipe", "pipe"] : opts.pokaz ? "inherit" : ["ignore", "pipe", "pipe"],
    ...(opts.input != null ? { input: opts.input } : {}),
    maxBuffer: 1024 * 1024 * 200,
    env: { ...process.env, ...(opts.env || {}) },
    timeout: opts.timeout,
  });
  if (r.error && r.error.code === "ENOENT") return { code: 127, stdout: "", stderr: `nie znaleziono programu: ${cmd}` };
  if (opts.kodowanie === "buffer") return { code: r.status ?? 1, stdout: r.stdout || Buffer.alloc(0), stderr: r.stderr ? r.stderr.toString("utf8") : "" };
  return { code: r.status ?? 1, stdout: r.stdout || "", stderr: r.stderr || "" };
}

/** Argumenty z cudzysłowami dla shell:true na Windows. */
export function q(s) {
  s = String(s);
  return IS_WIN && /[\s&()^%!"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s;
}

export function hf(args, opts = {}) {
  const cfg = wczytajConfig();
  const ver = cfg.hyperframes?.wersja ? `hyperframes@${cfg.hyperframes.wersja}` : "hyperframes";
  return uruchom("npx", ["--yes", ver, ...args.map(q)], opts);
}

// Robocze kompozycje recenzji mają własne pliki, ale korzystają z materiałów oryginalnego projektu.
export function katalogProbyMontazu(projekt, args) {
  const prefiks = "--audyt=";
  const proba = args.find((a) => a.startsWith(prefiks));
  if (proba == null) return null;
  const id = proba.slice(prefiks.length);
  if (!/^[a-f0-9]{8,32}$/.test(id)) blad("Nieprawidłowy identyfikator próby montażu.");
  return path.join(projekt, "kompozycja", ".proby-montazu", id);
}

export function znacznikiKontroli(znaczniki, problemy) {
  const pl = (t) => String(Math.round(t * 10) / 10).replace(".", ",");
  const zachowane = (znaczniki || []).filter((z) => z.autor !== "kontrola" || z.stan === "zrobione");
  const id = Date.now().toString(36);
  return [...zachowane, ...problemy.map((p, i) => ({
    id: `k${id}${i}`, t: Math.round(p.od * 10) / 10, tekst: `${p.opis} (${pl(p.od)}–${pl(p.do)} s)`,
    propozycja: p.propozycja, waga: p.waga, autor: "kontrola", stan: "do zrobienia",
  }))];
}

export function wymagaj(prog, instalacja) {
  const r = uruchom(prog, prog === "auto-editor" ? ["--version"] : ["-version"], { cicho: true });
  if (r.code !== 0) blad(`Brak programu "${prog}".`, instalacja);
}

/** ffprobe -> {width, height, fps, duration, hasAudio, rotation, codec} */
export function ffprobe(plik) {
  const r = uruchom("ffprobe", ["-v", "error", "-print_format", "json", "-show_streams", "-show_format", plik], { cicho: true });
  if (r.code !== 0) blad(`ffprobe nie umie odczytać pliku: ${plik}`, "Sprawdź, czy plik nie jest uszkodzony i czy to wideo/audio.");
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === "video");
  const a = j.streams.find((s) => s.codec_type === "audio");
  let rotation = 0;
  if (v) {
    const sd = (v.side_data_list || []).find((d) => d.rotation != null);
    rotation = sd ? Number(sd.rotation) : Number(v.tags?.rotate || 0);
  }
  const [n, d] = (v?.avg_frame_rate || v?.r_frame_rate || "0/1").split("/").map(Number);
  return {
    width: v?.width || 0,
    height: v?.height || 0,
    fps: d ? n / d : 0,
    duration: Number(j.format?.duration || v?.duration || 0),
    hasAudio: !!a,
    hasVideo: !!v,
    rotation: ((rotation % 360) + 360) % 360,
    codec: v?.codec_name || "",
    pixFmt: v?.pix_fmt || "",
    size: Number(j.format?.size || 0),
    raw: j,
  };
}

/** Mierzy zintegrowaną głośność (LUFS) i true peak przez ebur128. */
export function glosnosc(plik) {
  const r = uruchom("ffmpeg", ["-hide_banner", "-nostats", "-i", plik, "-af", "ebur128=peak=true", "-f", "null", "-"], { cicho: true });
  const s = r.stderr;
  const i = s.lastIndexOf("Summary:");
  const sum = i >= 0 ? s.slice(i) : s;
  const lufs = Number((sum.match(/I:\s+(-?[\d.]+) LUFS/) || [])[1]);
  const tp = Number((sum.match(/Peak:\s+(-?[\d.]+) dBFS/) || [])[1]);
  return { lufs: isFinite(lufs) ? lufs : null, truePeak: isFinite(tp) ? tp : null };
}

/** Znajduje projekt rolki: pełna ścieżka, nazwa, fragment nazwy albo bieżący katalog. */
export function znajdzProjekt(arg) {
  const zFolderu = (dir) => {
    let d = path.resolve(dir);
    while (d.startsWith(PROJEKTY) && d !== PROJEKTY) {
      if (path.dirname(d) === PROJEKTY) return d;
      d = path.dirname(d);
    }
    return null;
  };
  if (!arg) {
    const z = zFolderu(process.cwd());
    if (z) return z;
    blad("Nie podano projektu rolki.", "Dodaj nazwę projektu, np.: npm run render -- 2026-11-12_brwi_laminacja");
  }
  if (fs.existsSync(arg) && fs.statSync(arg).isDirectory()) {
    const z = zFolderu(arg) || path.resolve(arg);
    return z;
  }
  const bezpos = path.join(PROJEKTY, arg);
  if (fs.existsSync(bezpos)) return bezpos;
  const pasujace = fs.readdirSync(PROJEKTY).filter((n) => !n.startsWith("_") && n.toLowerCase().includes(arg.toLowerCase()));
  if (pasujace.length === 1) return path.join(PROJEKTY, pasujace[0]);
  if (pasujace.length > 1) blad(`Nazwa "${arg}" pasuje do kilku projektów: ${pasujace.join(", ")}`, "Podaj dłuższy fragment nazwy.");
  blad(`Nie znalazłam projektu "${arg}" w 01_PROJEKTY.`, "Sprawdź nazwę (ls 01_PROJEKTY) albo utwórz rolkę: npm run nowa-rolka -- <kategoria> \"temat\"");
}

/** Czyta pola "klucz: wartość" z brief.md (sekcja metadanych na górze). */
export function czytajBrief(proj) {
  const p = path.join(proj, "brief.md");
  if (!fs.existsSync(p)) blad("Brak brief.md w projekcie.", "Skopiuj brief.md z 01_PROJEKTY/_SZABLON_ROLKI.");
  const txt = fs.readFileSync(p, "utf8");
  const pola = {};
  for (const m of txt.matchAll(/^\s*[-*]?\s*\*{0,2}([a-ząćęłńóśźż _/]+?)\*{0,2}\s*:\s*(.*)$/gim)) {
    const k = m[1].trim().toLowerCase();
    if (!(k in pola)) pola[k] = m[2].trim();
  }
  return { txt, pola, sciezka: p };
}

/** Ustawia pole "klucz: wartość" w brief.md (zamienia pierwsze wystąpienie). */
export function ustawWBrief(proj, klucz, wartosc) {
  const p = path.join(proj, "brief.md");
  let txt = fs.readFileSync(p, "utf8");
  const re = new RegExp(`^(\\s*[-*]?\\s*\\*{0,2}${klucz.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\*{0,2}\\s*:)(.*)$`, "im");
  if (re.test(txt)) txt = txt.replace(re, `$1 ${wartosc}`);
  else txt += `\n- ${klucz}: ${wartosc}\n`;
  fs.writeFileSync(p, txt, "utf8");
}

export function zgodaNaWizerunek(proj) {
  const { pola } = czytajBrief(proj);
  const v = (pola["zgoda na wizerunek"] || "").toLowerCase();
  if (/^tak\b/.test(v)) return "tak";
  if (/^nie dotyczy|^brak twarzy|^n\/d/.test(v)) return "nie dotyczy";
  return "nie";
}

export function wczytajRolke(proj) {
  const p = path.join(proj, "kompozycja", "rolka.json");
  if (!fs.existsSync(p)) blad("Brak kompozycja/rolka.json.", "Utwórz go (skill rolki-beauty robi to sam) albo skopiuj z _SZABLON_ROLKI/kompozycja/rolka.json.");
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    blad(`rolka.json ma błąd składni: ${e.message}`, "Sprawdź przecinki i cudzysłowy.");
  }
}

export function nastepnaWersja(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const nums = fs.readdirSync(dir).map((n) => Number((n.match(/_v(\d+)/) || [])[1] || 0));
  return String(Math.max(0, ...nums) + 1).padStart(2, "0");
}

/** Hardlink (szybko, bez zajmowania miejsca), a jak się nie da, kopia. */
/** Zapis wyniku bez uszkodzonych plików: zapisz(cel) pisze do <plik>.czesc.<ext>, po sukcesie zamiana na właściwą nazwę.
 *  Przerwane zadanie (zamknięty panel, wyłączony komputer) zostawia tylko .czesc, nie popsuty wynik. */
export function zapiszBezpiecznie(out, zapisz) {
  const czesc = out.replace(/(\.[^.\\/]+)$/, ".czesc$1");
  fs.rmSync(czesc, { force: true });
  zapisz(czesc);
  if (!fs.existsSync(czesc)) blad(`Nie powstał plik ${path.basename(out)}.`);
  fs.rmSync(out, { force: true });
  fs.renameSync(czesc, out);
  return out;
}

export function zapiszJSONAtomowo(plik, dane) {
  const tymczasowy = `${plik}.${process.pid}.czesc`;
  try {
    fs.writeFileSync(tymczasowy, JSON.stringify(dane, null, 2) + "\n", "utf8");
    fs.renameSync(tymczasowy, plik);
  } finally { fs.rmSync(tymczasowy, { force: true }); }
}

export function podlinkuj(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (fs.existsSync(dst)) {
    const a = fs.statSync(src), b = fs.statSync(dst);
    if (a.size === b.size && a.mtimeMs <= b.mtimeMs) return;
    fs.rmSync(dst);
  }
  try { fs.linkSync(src, dst); } catch { fs.copyFileSync(src, dst); }
}

export function slug(s) {
  return String(s)
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function dzis() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const ROZSZ_WIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|3gp|hevc)$/i;
export const ROZSZ_AUDIO = /\.(wav|mp3|m4a|aac|flac|ogg|opus)$/i;
export const ROZSZ_OBRAZ = /\.(jpe?g|png|webp|heic)$/i;

// ---- SAM 2 / SAM 3: osobne środowisko z PyTorch dobranym do komputera (scripts/instaluj-sam.mjs) ----
// narzedzia/sam-env: CUDA na Windows z kartą NVIDIA, MPS na Macu z Apple Silicon, PyTorch 2.2.2 na Macu z Intelem.
// Bez środowiska SAM liczy się w głównym Pythonie (procesor), jak dotąd. Urządzenie wybiera scripts/sam_urzadzenie.py,
// a config.json -> sam.urzadzenie (auto | cuda | mps | cpu) je nadpisuje.
export const SAM_ENV = path.join(ROOT, "narzedzia", "sam-env");
/**
 * Windows: PyTorch ma pliki ok. 130 znaków w głąb środowiska (torch/include/ATen/...), a bez włączonych długich ścieżek
 * limit to 260 znaków. Za głęboki folder = błąd pip „No such file or directory” w połowie instalacji, więc instalatory
 * środowisk (instaluj-sam, instaluj-clearvoice) sprawdzają to przed pobraniem. Zwraca { stan: ok|uwaga|blad, tekst, rada }.
 */
export function sprawdzDlugoscSciezki(folderSrodowiska) {
  if (!IS_WIN) return { stan: "ok" };
  const dl = path.resolve(folderSrodowiska).length;
  if (dl <= 100) return { stan: "ok" };
  const klucz = String.raw`SYSTEM\CurrentControlSet\Control\FileSystem`;
  const r = uruchom("reg", ["query", "HKLM\\" + klucz, "/v", "LongPathsEnabled"], { cicho: true });
  if (/LongPathsEnabled\s+REG_DWORD\s+0x1\b/i.test(r.stdout)) return { stan: "ok" };
  const tekst = `Ścieżka folderu środowiska jest długa (${dl} zn.: ${path.resolve(folderSrodowiska)}), a Windows bez długich ścieżek obsługuje 260 znaków, z czego pliki PyTorch zajmują w środowisku ok. 130.`;
  const rada = "Przenieś folder panelu płycej (np. C:\\panel-rolek) albo włącz długie ścieżki w Windows: PowerShell jako administrator > " +
    "New-ItemProperty -Path HKLM:\\" + klucz + " -Name LongPathsEnabled -Value 1 -PropertyType DWORD -Force";
  return { stan: dl + 130 > 259 ? "blad" : "uwaga", tekst, rada };
}

export function pythonSamEnv() { return path.join(SAM_ENV, IS_WIN ? "Scripts/python.exe" : "bin/python"); }
/** { py, env } do uruchomienia obiekt.py / sam3_wskaz.py. */
export function pythonSam() {
  const p = pythonSamEnv();
  let urz = "auto", prec = "polowa";
  try { const c = wczytajConfig()?.sam || {}; urz = String(c.urzadzenie || "auto"); prec = String(c.precyzja || "polowa"); } catch {}
  return { py: fs.existsSync(p) ? p : IS_WIN ? "python" : "python3", env: { ROLKI_SAM_URZADZENIE: urz, ROLKI_SAM_PRECYZJA: prec, PYTHONUTF8: "1" }, srodowisko: fs.existsSync(p) };
}
/** Stan SAM dla panelu i instalatora: środowisko, test urządzenia (cache w narzedzia/sam-env/.test.json), wagi. */
export function stanSam({ odswiez = false } = {}) {
  const { py, env, srodowisko } = pythonSam();
  const s = { srodowisko, wagi_sam3: fs.existsSync(path.join(ROOT, "narzedzia", "sam3", "sam3.pt")), wagi_sam2: fs.existsSync(path.join(ROOT, "narzedzia", "sam2", "sam2.1_t.pt")), test: null };
  const plik = path.join(srodowisko ? SAM_ENV : path.join(ROOT, "narzedzia"), ".sam-test.json");
  const kod = fs.statSync(path.join(ROOT, "scripts", "sam_urzadzenie.py")).mtimeMs;
  const znacznik = [srodowisko ? fs.statSync(pythonSamEnv()).mtimeMs : "glowny", kod, env.ROLKI_SAM_URZADZENIE, env.ROLKI_SAM_PRECYZJA].join(":");
  if (!odswiez) {
    try { const c = JSON.parse(fs.readFileSync(plik, "utf8")); if (c.znacznik === znacznik) { s.test = c.test; return s; } } catch {}
  }
  const r = uruchom(py, ["-X", "utf8", path.join(ROOT, "scripts", "sam_urzadzenie.py")], { cicho: true, env, timeout: 3 * 60 * 1000 });
  try { s.test = JSON.parse(r.stdout.trim().split(/\r?\n/).pop()); } catch { s.blad = (r.stderr || r.stdout || "").trim().split("\n").slice(-2).join(" "); }
  if (s.test) try { fs.mkdirSync(path.dirname(plik), { recursive: true }); fs.writeFileSync(plik, JSON.stringify({ znacznik, test: s.test })); } catch {}
  return s;
}
