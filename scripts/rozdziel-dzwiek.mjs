// Rozdzielanie dźwięku nagrania na ścieżki (głos, rytm = perkusja + bas, reszta muzyki i tła) modelem Demucs htdemucs
// i usuwanie muzyki, która grała w gabinecie w czasie nagrania. Woła to normalizuj.mjs przed czystym głosem.
//   npm run rozdziel-dzwiek -- <projekt> [raw/<plik>] [--zawsze]   (tylko pomiar: czy w nagraniach gra muzyka)
// Wykrywanie (wykryjMuzyke): okna 0,4 s; pauzy = okna, w których głosu prawie nie ma (25 dB pod typowym poziomem
// mowy albo poniżej -45 dBFS). Muzyka gra, gdy w większości pauz ścieżki bez głosu są głośne (≥ -45 dBFS i nie więcej
// niż 25 dB pod mową). Nagranie bez mowy (b-roll): tylko przy wyraźnym rytmie (perkusja/bas), żeby nie zabrać
// dźwięku zabiegu (frezarka, szum suszarki trafiają do „reszty”).
// Tryb: config.audio.usun_muzyke "auto" (domyślnie) | "zawsze" | "nie"; efekty.usun_muzyke: false; --zostaw-muzyke.
// Cache: audio/.stemy/<klip>/ (glos.wav + wynik.json z kluczem: rozmiar, data pliku, ustawienia wycinania ciszy).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { ROOT, IS_WIN, uruchom } from "./lib.mjs";
import { dekoduj, SR } from "./kontrola-dzwieku.mjs";

const dB = (moc) => 10 * Math.log10(moc + 1e-18);
const r1 = (x) => Math.round(x * 10) / 10;

// Progi (docs/MONTAZ.md > Rozdzielanie dźwięku: muzyka z gabinetu)
export const PROGI_MUZYKI = {
  okno: 0.4, // s
  mowaPoziom: -35, // dBFS: 90. percentyl głosu od tej wartości = w nagraniu jest mowa
  pauzaPodMowa: 25, pauzaMax: -45, // okno to pauza, gdy głos 25 dB pod mową albo cichszy niż -45 dBFS
  muzykaMin: -45, // dBFS: ścieżki bez głosu w pauzie co najmniej tak głośne
  muzykaPodMowa: 25, // i nie więcej niż 25 dB pod poziomem mowy
  udzialPauz: 0.6, // tyle pauz musi mieć muzykę
  pauzMin: 3, // mniej pauz (mowa bez przerwy): liczymy wszystkie okna, muzyka w czasie mowy
  rytmBroll: -40, // dBFS: b-roll bez mowy tylko z wyraźnym rytmem (mediana perkusji + basu)
};

/** Poziomy okien w dBFS. */
export function oknaDb(a, sr = SR, okno = PROGI_MUZYKI.okno) {
  const n = Math.max(1, Math.round(sr * okno)), w = [];
  for (let i = 0; i + n <= a.length; i += n) {
    let s = 0;
    for (let j = i; j < i + n; j++) s += a[j] * a[j];
    w.push(dB(s / n));
  }
  return w;
}

const percentyl = (t, p) => { if (!t.length) return -120; const s = [...t].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/**
 * Czy w nagraniu gra muzyka. glos, rytm, reszta: Float32Array mono tej samej częstotliwości.
 * Zwraca { wykryta, mowa, poziomMowy, poziomMuzyki, rytm, pauzy, udzial, powod }.
 */
export function wykryjMuzyke({ glos, rytm, reszta, sr = SR }, P = PROGI_MUZYKI) {
  const g = oknaDb(glos, sr, P.okno), r = oknaDb(rytm, sr, P.okno), e = oknaDb(reszta, sr, P.okno);
  const n = Math.min(g.length, r.length, e.length);
  if (!n) return { wykryta: false, mowa: false, poziomMowy: -120, poziomMuzyki: -120, rytm: -120, pauzy: 0, udzial: 0, powod: "za krótkie" };
  const muz = Array.from({ length: n }, (_, i) => dB(10 ** (r[i] / 10) + 10 ** (e[i] / 10)));
  const poziomMowy = percentyl(g.slice(0, n), 0.9);
  const mowa = poziomMowy >= P.mowaPoziom;
  const progPauzy = mowa ? Math.min(poziomMowy - P.pauzaPodMowa, P.pauzaMax) : Infinity;
  let idx = [...Array(n).keys()].filter((i) => g[i] < progPauzy);
  const malo = idx.length < P.pauzMin;
  if (malo) idx = [...Array(n).keys()];
  const prog = mowa ? Math.max(P.muzykaMin, poziomMowy - P.muzykaPodMowa) : P.muzykaMin;
  const zMuzyka = idx.filter((i) => muz[i] >= prog).length;
  const udzial = zMuzyka / idx.length;
  const poziomMuzyki = percentyl(idx.map((i) => muz[i]), 0.5);
  const rytmMed = percentyl(idx.map((i) => r[i]), 0.5);
  const wynik = { mowa, poziomMowy: r1(poziomMowy), poziomMuzyki: r1(poziomMuzyki), rytm: r1(rytmMed), pauzy: malo ? 0 : idx.length, udzial: Math.round(udzial * 100) / 100 };
  if (udzial < P.udzialPauz) return { ...wynik, wykryta: false, powod: mowa ? "w przerwach między słowami cicho" : "cicho" };
  if (!mowa && rytmMed < P.rytmBroll) return { ...wynik, wykryta: false, powod: "bez mowy i bez rytmu (pewnie dźwięk zabiegu, zostaje)" };
  return { ...wynik, wykryta: true, powod: mowa ? (malo ? "muzyka pod mową" : "muzyka w przerwach między słowami") : "muzyka z rytmem w nagraniu bez mowy" };
}

/** Tryb usuwania muzyki: "auto" | "zawsze" | "nie". */
export function trybUsuwania({ args = [], cfg = {}, rolkaEf = {} } = {}) {
  if (args.includes("--zostaw-muzyke") || rolkaEf.usun_muzyke === false) return "nie";
  if (args.includes("--zawsze")) return "zawsze";
  const t = String(cfg.audio?.usun_muzyke ?? "auto");
  return ["auto", "zawsze", "nie"].includes(t) ? t : "auto";
}

/** Python ze środowiskiem, w którym jest Demucs (narzedzia/clearvoice-env), albo null. */
export function pythonDemucs(narzedzia = path.join(ROOT, "narzedzia")) {
  const env = path.join(narzedzia, "clearvoice-env");
  const py = path.join(env, IS_WIN ? "Scripts/python.exe" : "bin/python");
  if (!fs.existsSync(py)) return null;
  const sp = IS_WIN ? [path.join(env, "Lib", "site-packages")] : (() => { try { return fs.readdirSync(path.join(env, "lib")).map((d) => path.join(env, "lib", d, "site-packages")); } catch { return []; } })();
  return sp.some((d) => fs.existsSync(path.join(d, "demucs", "apply.py"))) ? py : null;
}

/** Rozdziela wejscie na ścieżki w katalog (glos.wav, rytm.wav, reszta.wav). Zwraca { ok, powod }. */
export function rozdzielNagranie(py, wejscie, katalog) {
  fs.mkdirSync(katalog, { recursive: true });
  const wav = path.join(os.tmpdir(), `dm_${process.pid}_${Date.now()}.wav`);
  const e = uruchom("ffmpeg", ["-v", "error", "-y", "-i", wejscie, "-vn", "-ac", "2", "-ar", "44100", wav], { cicho: true });
  const r = e.code === 0 ? uruchom(py, ["-X", "utf8", path.join(ROOT, "scripts", "rozdziel.py"), wav, katalog], { cicho: true, timeout: 30 * 60 * 1000 }) : e;
  fs.rmSync(wav, { force: true });
  const ok = r.code === 0 && ["glos", "rytm", "reszta"].every((n) => fs.existsSync(path.join(katalog, `${n}.wav`)));
  return { ok, powod: ok ? "" : (r.stderr || "").trim().split("\n").pop()?.slice(0, 160) || "błąd rozdzielania" };
}

/**
 * Muzyka z gabinetu dla jednego nagrania, z cache. src = oryginał (klucz cache), wejscie = plik do rozdzielenia
 * (oryginał albo po wycięciu ciszy), ustawienia = to, co zmienia wejście (np. próg ciszy).
 * Zwraca { usunieta, wykryta, glos (ścieżka wav albo null), wynik, zCache, powod }.
 */
export function muzykaZGabinetu({ py, tryb, src, wejscie, katalog, ustawienia = "" }) {
  if (tryb === "nie" || !py) return { usunieta: false, wykryta: false, glos: null, wynik: null, powod: tryb === "nie" ? "wyłączone" : "brak Demucs" };
  const st = fs.statSync(src);
  const klucz = `${st.size}:${Math.round(st.mtimeMs)}:${ustawienia}`;
  const plikWyniku = path.join(katalog, "wynik.json"), glos = path.join(katalog, "glos.wav");
  let wynik = null, zCache = false;
  try { const c = JSON.parse(fs.readFileSync(plikWyniku, "utf8")); if (c.klucz === klucz && fs.existsSync(glos)) { wynik = c.wynik; zCache = true; } } catch {}
  if (!wynik) {
    const r = rozdzielNagranie(py, wejscie, katalog);
    if (!r.ok) return { usunieta: false, wykryta: false, glos: null, wynik: null, powod: r.powod };
    const sciezka = (n) => dekoduj(path.join(katalog, `${n}.wav`));
    wynik = wykryjMuzyke({ glos: sciezka("glos"), rytm: sciezka("rytm"), reszta: sciezka("reszta") });
    // rytm i reszta potrzebne tylko do pomiaru; zostaje sam głos (cache)
    for (const n of ["rytm", "reszta"]) fs.rmSync(path.join(katalog, `${n}.wav`), { force: true });
    fs.writeFileSync(plikWyniku, JSON.stringify({ klucz, wynik }, null, 1) + "\n", "utf8");
  }
  const usunieta = tryb === "zawsze" || wynik.wykryta;
  return { usunieta, wykryta: wynik.wykryta, glos: usunieta ? glos : null, wynik, zCache, powod: wynik.powod };
}

/** Wpis do proxy/.obraz.json. */
export const wpisMuzyki = (m) => (m?.wynik ? { wykryta: m.wykryta, usunieta: m.usunieta, poziom: m.wynik.poziomMuzyki, mowa: m.wynik.mowa, powod: m.powod } : null);

// --- CLI: sam pomiar, bez zmiany proxy ---
if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const { znajdzProjekt, info, ok, uwaga } = await import("./lib.mjs");
  const args = process.argv.slice(2);
  const pos = args.filter((a) => !a.startsWith("--"));
  const proj = znajdzProjekt(pos[0]);
  const py = pythonDemucs();
  if (!py) { uwaga("Brak Demucs. Zainstaluj: npm run instaluj-demucs"); process.exit(1); }
  const RAW = path.join(proj, "raw");
  const pliki = pos[1] ? [path.basename(pos[1])] : fs.readdirSync(RAW).filter((n) => /\.(mp4|mov|m4v|webm|mkv|wav|mp3|m4a)$/i.test(n));
  const tryb = args.includes("--zawsze") ? "zawsze" : "auto";
  for (const n of pliki) {
    const src = path.join(RAW, n);
    const m = muzykaZGabinetu({ py, tryb, src, wejscie: src, katalog: path.join(proj, "audio", ".stemy", path.parse(n).name) });
    if (!m.wynik) { uwaga(`${n}: ${m.powod}`); continue; }
    const w = m.wynik;
    (m.wykryta ? uwaga : ok)(`${n}: ${m.wykryta ? "gra muzyka" : "bez muzyki"} (${m.powod}; muzyka ${w.poziomMuzyki} dBFS, mowa ${w.mowa ? w.poziomMowy + " dBFS" : "brak"}, pauzy z muzyką ${Math.round(w.udzial * 100)}%)`);
  }
  info("Usuwa ją npm run normalizuj (config.audio.usun_muzyke: auto | zawsze | nie).");
}
