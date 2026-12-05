// Demucs htdemucs (MIT) do rozdzielania dźwięku na ścieżki (scripts/rozdziel.py, rozdziel-dzwiek.mjs):
//   instaluje się do istniejącego środowiska narzedzia/clearvoice-env, bo PyTorch już tam jest (bez drugiego 0,5 GB).
//   Pakiety z plikiem ograniczeń: PyTorch, numpy i scipy zostają w wersjach z clearvoice-env, nic się nie podmienia.
//   Na koniec test: 3 s tonu z rytmem -> rozdziel.py (za pierwszym razem pobiera model ok. 80 MB do narzedzia/demucs).
//   npm run instaluj-demucs [-- --sprawdz]
// Po npm run instaluj-clearvoice -- --od-nowa trzeba to uruchomić jeszcze raz (środowisko stawia się od zera).
// ROLKI_NARZEDZIA = inny folder zamiast narzedzia/ (testy; rozdziel.py czyta tę samą zmienną).
import fs from "node:fs";
import path from "node:path";
import { ROOT, IS_WIN, blad, ok, info, uwaga, uruchom } from "./lib.mjs";

const SPRAWDZ = process.argv.includes("--sprawdz");
export const WERSJA_DEMUCS = 1; // podbij razem z wpisem demucs w scripts/modele.mjs, gdy zmieni się zestaw pakietów
const N = process.env.ROLKI_NARZEDZIA || path.join(ROOT, "narzedzia");
const ENV = path.join(N, "clearvoice-env");
const PY = path.join(ENV, IS_WIN ? "Scripts/python.exe" : "bin/python");
// wersje ze środowiska autora (Windows, Python 3.12, 2026-12-05)
const PAKIETY = ["demucs==4.0.1", "dora-search==0.1.13", "julius==0.2.8", "lameenc==1.9.0", "openunmix==1.3.0",
  "omegaconf==2.4.0", "retrying==1.4.2", "submitit==1.5.4", "treetable==0.2.6"];

function sprawdz() {
  if (!fs.existsSync(PY)) { uwaga("Nie ma środowiska clearvoice-env. Najpierw: npm run instaluj-clearvoice"); return false; }
  const kat = path.join(ENV, ".test-demucs");
  fs.rmSync(kat, { recursive: true, force: true });
  fs.mkdirSync(kat, { recursive: true });
  const wej = path.join(kat, "wej.wav");
  const gen = `import numpy as np, soundfile as sf, sys
sr = 44100; t = np.arange(sr * 3) / sr
ton = 0.2 * np.sin(2 * np.pi * 440 * t) + 0.3 * np.sin(2 * np.pi * 60 * t) * (np.mod(t, 0.5) < 0.1)
sf.write(sys.argv[1], np.stack([ton, ton], 1).astype("float32"), sr, subtype="PCM_16")`;
  let r = uruchom(PY, ["-c", gen, wej], { cicho: true });
  if (r.code !== 0) { uwaga("Środowisko jest, ale nie działa numpy/soundfile: " + r.stderr.trim().split(/\r?\n/).pop()); return false; }
  info("Test rozdzielania (za pierwszym razem pobiera model ok. 80 MB) …");
  const t0 = Date.now();
  r = uruchom(PY, ["-X", "utf8", path.join(ROOT, "scripts", "rozdziel.py"), wej, kat], { env: { ROLKI_NARZEDZIA: N }, timeout: 30 * 60 * 1000 });
  const jest = ["glos", "rytm", "reszta"].every((n) => fs.existsSync(path.join(kat, `${n}.wav`)));
  fs.rmSync(kat, { recursive: true, force: true });
  if (r.code !== 0 || !jest) { uwaga("Test rozdzielania się nie udał: " + (r.stderr || r.stdout).trim().split(/\r?\n/).slice(-3).join(" | ")); return false; }
  ok(`Rozdzielanie dźwięku działa (${((Date.now() - t0) / 1000).toFixed(0)} s).`);
  return true;
}

if (SPRAWDZ) process.exit(sprawdz() ? 0 : 1);
if (!fs.existsSync(PY)) blad("Demucs instaluje się do środowiska odszumiania głosu, a tego jeszcze nie ma.", "npm run instaluj-clearvoice   potem jeszcze raz: npm run instaluj-demucs");

// ograniczenia: to, co już jest w środowisku (PyTorch, numpy, scipy...), zostaje w tej samej wersji
const fr = uruchom(PY, ["-m", "pip", "freeze", "--disable-pip-version-check"], { cicho: true });
const ogr = path.join(ENV, ".ograniczenia-demucs.txt");
fs.writeFileSync(ogr, fr.stdout.split(/\r?\n/).filter((l) => /^[A-Za-z0-9_.-]+==/.test(l)).join("\n") + "\n");
info("Demucs i dodatki …");
const r = uruchom(PY, ["-m", "pip", "install", "--disable-pip-version-check", "-c", ogr, ...PAKIETY], { pokaz: true, timeout: 60 * 60 * 1000 });
fs.rmSync(ogr, { force: true });
if (r.code !== 0) blad("Instalacja Demucs się nie udała.", "Sprawdź internet i uruchom jeszcze raz: npm run instaluj-demucs");
if (!sprawdz()) process.exit(1);
fs.writeFileSync(path.join(ENV, ".demucs.json"), JSON.stringify({ wersja: WERSJA_DEMUCS, data: new Date().toISOString() }));
ok("Gotowe. npm run normalizuj sam usuwa muzykę, która grała w gabinecie w czasie nagrania (config.audio.usun_muzyke).");
