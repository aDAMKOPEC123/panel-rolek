// Osobne środowisko Pythona dla odszumiania głosu AI (ClearerVoice MossFormer2_SE_48K, scripts/odszum.py):
//   narzedzia/clearvoice-env. Osobne, bo zwykła instalacja ClearerVoice obniża numpy do 1.x i dokłada drugi
//   OpenCV (opencv-python 4.10), co psuje MediaPipe w głównym Pythonie. Główny Python zostaje bez zmian.
//   Windows / Linux          -> PyTorch na procesor (download.pytorch.org/whl/cpu; odszumianie nie potrzebuje karty,
//                               a wersja CUDA to 2,5 GB więcej),
//   Mac z Apple Silicon      -> zwykły PyTorch z PyPI,
//   Mac z Intelem            -> PyTorch 2.2.2 (ostatni na Intel Mac), Python 3.10-3.12.
// Wersje pakietów = środowisko autora z 2026-11-27 (PINY). Na Macu, gdy któraś wersja nie ma koła dla tej platformy,
// instalator powtarza instalację bez tych przypięć (zostają tylko przypięcia samego ClearerVoice i numpy < 2).
// Na koniec test: krótki zaszumiony wav 48 kHz -> scripts/odszum.py (przy pierwszym razie pobiera model 212 MB
// do narzedzia/clearvoice/checkpoints) i zapis narzedzia/clearvoice-env/.wersja.json.
//   npm run instaluj-clearvoice [-- --od-nowa] [--sprawdz]
//     --od-nowa  usuwa narzedzia/clearvoice-env i stawia od zera
//     --sprawdz  tylko test istniejącego środowiska
// ROLKI_NARZEDZIA = inny folder zamiast narzedzia/ (testy; odszum.py czyta tę samą zmienną).
import fs from "node:fs";
import path from "node:path";
import { ROOT, IS_WIN, blad, ok, info, uwaga, uruchom, sprawdzDlugoscSciezki } from "./lib.mjs";

const args = process.argv.slice(2);
const OD_NOWA = args.includes("--od-nowa"), SPRAWDZ = args.includes("--sprawdz");
const WERSJA = 1; // podbij razem z wpisem clearvoice w scripts/modele.mjs, gdy zmieni się zestaw pakietów
const N = process.env.ROLKI_NARZEDZIA || path.join(ROOT, "narzedzia");
const ENV = path.join(N, "clearvoice-env");
const PY = path.join(ENV, IS_WIN ? "Scripts/python.exe" : "bin/python");
const MAC = process.platform === "darwin", INTEL_MAC = MAC && process.arch === "x64";
const CLEARVOICE = "clearvoice==0.1.2";

// pip freeze z narzedzia/clearvoice-env autora (Windows, Python 3.12, 2026-11-27), bez rodziny torch i pakietów tylko-Windows
const PINY = `anyio==4.16.0 audioread==3.1.0 beautifulsoup4==4.15.0 certifi==2026.11.20 cffi==2.1.1 charset-normalizer==3.5.3
click==8.5.1 cloudpickle==3.1.3 decorator==5.3.2 einops==0.8.2 filelock==4.2.4 fsspec==2026.9.0 gdown==6.5.2 h11==0.16.0
hf-xet==1.8.0 httpcore2==2.16.2 httpx2==2.16.2 huggingface_hub==2.5.0 idna==3.20 Jinja2==3.1.6 joblib==1.6.0 lazy-loader==0.6
librosa==0.10.2.post1 llvmlite==0.50.0 MarkupSafe==3.0.3 mpmath==1.3.0 msgpack==1.2.4 narwhals==2.29.0 networkx==3.7
numba==0.68.1 numpy==1.26.4 opencv-python==4.10.0.84 packaging==26.4 pillow==13.0.0 platformdirs==4.14.8 pooch==1.9.0
pycparser==3.12 pydub==0.25.1 PySocks==1.7.1 python_speech_features==0.6 PyYAML==6.0.4 requests==2.34.2
rotary-embedding-torch==0.8.3 scenedetect==0.6.6 scikit-learn==1.9.1 scipy==1.17.1 soundfile==0.12.1 soupsieve==4.1.3
soxr==1.1.0 sympy==1.14.0 threadpoolctl==3.8.0 torchinfo==1.8.0 tqdm==4.70.1 truststore==0.10.5 typing_extensions==4.16.0
urllib3==2.8.0 yamlargparse==1.31.1`.split(/\s+/);
// PyTorch: Windows/Linux i Apple Silicon jak u autora, Intel Mac ostatnie wydanie z kołami x86_64
const TORCH = INTEL_MAC ? ["torch==2.2.2", "torchvision==0.17.2", "torchaudio==2.2.2"]
  : ["torch==2.15.0", "torchvision==0.29.2", "torchaudio==2.11.1"];

function wersjaPy(cmd, pre = []) {
  const r = uruchom(cmd, [...pre, "-c", "import sys;print('%d.%d' % sys.version_info[:2])"], { cicho: true });
  if (r.code !== 0) return null;
  const [a, b] = r.stdout.trim().split(".").map(Number);
  return { cmd, pre, major: a, minor: b, tekst: `${a}.${b}` };
}

// numpy 1.26.4 (wymóg ClearerVoice: numpy < 2) ma koła dla Pythona 3.9-3.12, więc wszędzie 3.10-3.12
function znajdzPythona() {
  const kandydaci = IS_WIN
    ? [["py", ["-3.12"]], ["py", ["-3.11"]], ["py", ["-3.10"]], ["python", []]]
    : [["python3.12", []], ["python3.11", []], ["python3.10", []], ["python3", []]];
  for (const [c, pre] of kandydaci) {
    const v = wersjaPy(c, pre);
    if (v && v.major === 3 && v.minor >= 10 && v.minor <= 12) return v;
  }
  return null;
}

function pip(lista, opis, { wymagane = true } = {}) {
  info(opis + " …");
  const r = uruchom(PY, ["-m", "pip", "install", "--disable-pip-version-check", ...lista], { pokaz: true, timeout: 60 * 60 * 1000 });
  if (r.code !== 0 && wymagane) blad(`Instalacja się nie udała: ${opis}.`, "Sprawdź internet i uruchom jeszcze raz: npm run instaluj-clearvoice (pobrane pakiety zostają w pamięci pip).");
  return r.code === 0;
}

/** Test: zaszumiony ton 48 kHz (1,5 s) -> odszum.py -> plik wynikowy o tej samej długości. */
function sprawdz() {
  if (!fs.existsSync(PY)) { uwaga(`Nie ma środowiska ${path.relative(ROOT, ENV) || ENV}. Normalizacja czyści głos filtrami FFmpeg.`); return null; }
  const kat = path.join(ENV, ".test");
  fs.mkdirSync(kat, { recursive: true });
  const wej = path.join(kat, "wej.wav"), wyj = path.join(kat, "wyj.wav");
  fs.rmSync(wyj, { force: true });
  const gen = `import numpy as np, soundfile as sf, sys
sr = 48000; t = np.arange(int(sr * 1.5)) / sr
glos = 0.3 * np.sin(2 * np.pi * 220 * t) * (0.5 + 0.5 * np.sin(2 * np.pi * 3 * t))
szum = 0.05 * np.random.default_rng(1).standard_normal(len(t))
sf.write(sys.argv[1], (glos + szum).astype("float32"), sr, subtype="PCM_16")`;
  let r = uruchom(PY, ["-c", gen, wej], { cicho: true });
  if (r.code !== 0) { uwaga("Środowisko jest, ale nie działa numpy/soundfile: " + r.stderr.trim().split(/\r?\n/).pop()); return null; }
  info("Test odszumiania (za pierwszym razem pobiera model ok. 212 MB) …");
  const t0 = Date.now();
  r = uruchom(PY, [path.join(ROOT, "scripts", "odszum.py"), wej, wyj], { env: { ROLKI_NARZEDZIA: N }, timeout: 30 * 60 * 1000 });
  if (r.code !== 0 || !fs.existsSync(wyj)) {
    uwaga("Test odszumiania się nie udał: " + (r.stderr || r.stdout).trim().split(/\r?\n/).slice(-3).join(" | "));
    return null;
  }
  r = uruchom(PY, ["-c", "import soundfile as sf, sys, torch, numpy, clearvoice\ni = sf.info(sys.argv[1])\nprint(i.samplerate, round(i.duration, 2), torch.__version__, numpy.__version__)", wyj], { cicho: true });
  const [sr, dlug, torch, numpy] = r.stdout.trim().split(" ");
  fs.rmSync(kat, { recursive: true, force: true });
  if (sr !== "48000" || Math.abs(Number(dlug) - 1.5) > 0.1) { uwaga(`Wynik testu ma złe parametry (${sr} Hz, ${dlug} s).`); return null; }
  ok(`Odszumianie AI działa (${((Date.now() - t0) / 1000).toFixed(0)} s), PyTorch ${torch}, numpy ${numpy}.`);
  return { torch, numpy };
}

if (SPRAWDZ) process.exit(sprawdz() ? 0 : 1);

const py0 = znajdzPythona();
if (!py0) {
  blad("Odszumianie AI potrzebuje Pythona 3.10, 3.11 albo 3.12 (ClearerVoice wymaga numpy 1.x, które nie ma wersji dla nowszego Pythona).",
    IS_WIN ? "winget install Python.Python.3.12   i uruchom jeszcze raz: npm run instaluj-clearvoice" : "brew install python@3.12   i uruchom jeszcze raz: npm run instaluj-clearvoice");
}
info(`System: ${process.platform} ${process.arch}, Python ${py0.tekst} (${[py0.cmd, ...py0.pre].join(" ")})`);

const sciezka = sprawdzDlugoscSciezki(ENV);
if (sciezka.stan === "blad") blad(sciezka.tekst + " Instalacja PyTorch by się nie udała.", sciezka.rada);
if (sciezka.stan === "uwaga") uwaga(sciezka.tekst + " Może się nie udać. " + sciezka.rada);

if (OD_NOWA && fs.existsSync(ENV)) { info(`Usuwam stare ${ENV} …`); fs.rmSync(ENV, { recursive: true, force: true }); }
if (!fs.existsSync(PY)) {
  info(`Tworzę środowisko ${ENV} …`);
  fs.mkdirSync(N, { recursive: true });
  const r = uruchom(py0.cmd, [...py0.pre, "-m", "venv", ENV], { pokaz: true });
  if (r.code !== 0 || !fs.existsSync(PY)) blad("Nie udało się utworzyć środowiska Pythona.", IS_WIN ? "Zainstaluj Pythona z python.org (z opcją venv)." : "brew install python@3.12");
}
pip(["--upgrade", "pip", "setuptools", "wheel"], "Aktualizuję pip");

const indeks = MAC ? [] : ["--index-url", "https://download.pytorch.org/whl/cpu"];
if (!pip([...TORCH, ...indeks], `PyTorch ${TORCH[0].split("==")[1]} na procesor`, { wymagane: !MAC })) {
  pip(INTEL_MAC ? TORCH : ["torch", "torchvision", "torchaudio"], "PyTorch (najnowszy dla tego Maca)");
}

// przypięcia jako plik ograniczeń (-c): instalują się tylko te pakiety, których ClearerVoice naprawdę potrzebuje
const ogr = path.join(ENV, ".ograniczenia.txt");
fs.writeFileSync(ogr, PINY.join("\n") + "\n");
const torchJuz = ["torch", "torchvision", "torchaudio"]; // bez ponownego rozwiązywania PyTorch z PyPI
if (!pip(["-c", ogr, CLEARVOICE, ...torchJuz], "ClearerVoice i dodatki (wersje jak u autora)", { wymagane: !MAC })) {
  uwaga("Część przypiętych wersji nie ma wersji dla tego Maca, instaluję bez przypięć (zostaje numpy < 2).");
  pip([CLEARVOICE, "numpy<2", ...torchJuz], "ClearerVoice i dodatki");
}
fs.rmSync(ogr, { force: true });

const s = sprawdz();
if (!s) process.exit(1);
fs.writeFileSync(path.join(ENV, ".wersja.json"), JSON.stringify({ wersja: WERSJA, data: new Date().toISOString(), torch: s.torch, numpy: s.numpy, python: py0.tekst }));
ok("Gotowe. npm run normalizuj sam używa tego środowiska do czyszczenia głosu.");
