// Osobne środowisko Pythona dla SAM 2 i SAM 3 (narzedzia/sam-env) z PyTorch dobranym do komputera:
//   Windows / Linux z kartą NVIDIA -> PyTorch CUDA (połowa precyzji, kilka-kilkanaście razy szybciej niż procesor),
//   Windows / Linux bez karty      -> PyTorch na procesor,
//   Mac z Apple Silicon (M1-M5)    -> zwykły PyTorch z MPS (karta graficzna Maca),
//   Mac z Intelem                  -> PyTorch 2.2.2 (ostatni na Intel Mac) + numpy < 2, Python 3.10-3.12;
//                                     brakujące API PyTorch 2.3 podstawia scripts/sam_urzadzenie.py.
// Główny Python (MediaPipe, OpenCV, YOLO) zostaje bez zmian: SAM liczy się w tym środowisku, reszta jak dotąd.
//   npm run instaluj-sam [-- --cpu] [--od-nowa] [--sprawdz]
//     --cpu      PyTorch bez CUDA nawet przy karcie NVIDIA
//     --od-nowa  usuwa narzedzia/sam-env i stawia od zera
//     --sprawdz  tylko test istniejącego środowiska (urządzenie, wersje, wagi)
// Pobiera ok. 2,5 GB (CUDA) / 0,3-0,8 GB (procesor, Mac). Wagi SAM 3 (narzedzia/sam3/sam3.pt) trzeba pobrać ręcznie
// (huggingface.co/facebook/sam3, dostęp po zgodzie Meta). Wagi SAM 2 tiny (narzedzia/sam2/sam2.1_t.pt, 78 MB, Apache-2.0)
// instalator pobiera sam z wydań Ultralytics, gdy ich brak (paczka ZIP nie zawiera narzedzia/).
import fs from "node:fs";
import path from "node:path";
import { ROOT, IS_WIN, blad, ok, info, uwaga, uruchom, SAM_ENV, pythonSamEnv, stanSam, sprawdzDlugoscSciezki } from "./lib.mjs";

const args = process.argv.slice(2);
const CPU = args.includes("--cpu"), OD_NOWA = args.includes("--od-nowa"), SPRAWDZ = args.includes("--sprawdz");
const ULTRALYTICS = "8.4.103"; // ta wersja jest przetestowana z SAM 3 (SAM3SemanticPredictor, SAM2VideoPredictor)
const CLIP_ZIP = "https://github.com/ultralytics/CLIP/archive/refs/heads/main.zip"; // tokenizer SAM 3, bez potrzeby gita
const SAM2_URL = "https://github.com/ultralytics/assets/releases/download/v8.3.0/sam2.1_t.pt";
const SAM2_PLIK = path.join(ROOT, "narzedzia", "sam2", "sam2.1_t.pt");

async function pobierzSam2() {
  if (fs.existsSync(SAM2_PLIK)) return;
  info("Pobieram wagi SAM 2 tiny (78 MB) …");
  const r = await fetch(SAM2_URL);
  if (!r.ok) { uwaga(`Nie udało się pobrać wag SAM 2 (${r.status}). Pobierz ręcznie: ${SAM2_URL} do narzedzia/sam2/`); return; }
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length < 30e6) { uwaga("Pobrany plik wag SAM 2 jest za mały, pomijam."); return; }
  fs.mkdirSync(path.dirname(SAM2_PLIK), { recursive: true });
  fs.writeFileSync(SAM2_PLIK + ".czesc", buf);
  fs.renameSync(SAM2_PLIK + ".czesc", SAM2_PLIK);
  ok("Wagi SAM 2 są (narzedzia/sam2/sam2.1_t.pt).");
}
const MAC = process.platform === "darwin", INTEL_MAC = MAC && process.arch === "x64";

function wersjaPy(cmd, pre = []) {
  const r = uruchom(cmd, [...pre, "-c", "import sys;print('%d.%d' % sys.version_info[:2])"], { cicho: true });
  if (r.code !== 0) return null;
  const [a, b] = r.stdout.trim().split(".").map(Number);
  return { cmd, pre, major: a, minor: b, tekst: `${a}.${b}` };
}

// Python, z którego powstanie środowisko. Intel Mac: PyTorch 2.2.2 ma koła tylko dla 3.8-3.12.
function znajdzPythona() {
  const zakres = INTEL_MAC ? [10, 12] : [10, 14];
  const kandydaci = IS_WIN
    ? [["py", ["-3.12"]], ["py", ["-3.11"]], ["python", []], ["py", ["-3"]]]
    : [["python3.12", []], ["python3.11", []], ["python3.10", []], ["python3.13", []], ["python3", []]];
  if (!INTEL_MAC && !IS_WIN) kandydaci.unshift(["python3", []]);
  for (const [c, pre] of kandydaci) {
    const v = wersjaPy(c, pre);
    if (v && v.major === 3 && v.minor >= zakres[0] && v.minor <= zakres[1]) return v;
  }
  return null;
}

function maNvidia() {
  if (MAC || CPU) return false;
  const r = uruchom("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader"], { cicho: true });
  return r.code === 0 && r.stdout.trim() ? r.stdout.trim().split(/\r?\n/)[0] : false;
}

function pip(py, lista, opis) {
  info(opis + " …");
  const r = uruchom(py, ["-m", "pip", "install", "--disable-pip-version-check", ...lista], { pokaz: true, timeout: 60 * 60 * 1000 });
  if (r.code !== 0) blad(`Instalacja się nie udała: ${opis}.`, "Sprawdź internet i uruchom jeszcze raz: npm run instaluj-sam (pobrane pakiety zostają w pamięci pip).");
}

function sprawdz() {
  const s = stanSam({ odswiez: true });
  if (!s.srodowisko) { uwaga("Nie ma środowiska narzedzia/sam-env. SAM liczy się w głównym Pythonie (procesor)."); return s; }
  if (!s.test) { uwaga("Środowisko jest, ale test się nie udał: " + (s.blad || "")); return s; }
  ok(`SAM liczy na: ${s.test.opis}${s.test.pamiec_gb ? ` (${s.test.pamiec_gb} GB)` : ""}, PyTorch ${s.test.torch}, Ultralytics ${s.test.ultralytics || "?"}`);
  if (!s.test.sam3) uwaga("SAM 3 nie ładuje się w tym środowisku: " + (s.test.blad || ""));
  if (!s.wagi_sam3) uwaga("Brak wag SAM 3: narzedzia/sam3/sam3.pt (huggingface.co/facebook/sam3, dostęp po zgodzie Meta). Bez nich działa tylko SAM 2 (klik w kadr).");
  else ok("Wagi SAM 3 są (narzedzia/sam3/sam3.pt).");
  if (!s.wagi_sam2) uwaga("Brak wag SAM 2: narzedzia/sam2/sam2.1_t.pt.");
  return s;
}

if (SPRAWDZ) { sprawdz(); process.exit(0); }

const py0 = znajdzPythona();
if (!py0) {
  blad(INTEL_MAC ? "Na Macu z Intelem potrzebny jest Python 3.10, 3.11 albo 3.12 (PyTorch nie ma wersji dla nowszego)." : "Nie znalazłem Pythona 3.10-3.14.",
    INTEL_MAC ? "brew install python@3.12   i uruchom jeszcze raz: npm run instaluj-sam" : IS_WIN ? "winget install Python.Python.3.12" : "brew install python@3.12");
}
info(`System: ${process.platform} ${process.arch}, Python ${py0.tekst} (${[py0.cmd, ...py0.pre].join(" ")})`);

const sciezka = sprawdzDlugoscSciezki(SAM_ENV);
if (sciezka.stan === "blad") blad(sciezka.tekst + " Instalacja PyTorch by się nie udała.", sciezka.rada);
if (sciezka.stan === "uwaga") uwaga(sciezka.tekst + " Może się nie udać. " + sciezka.rada);

if (OD_NOWA && fs.existsSync(SAM_ENV)) { info("Usuwam stare narzedzia/sam-env …"); fs.rmSync(SAM_ENV, { recursive: true, force: true }); }
if (!fs.existsSync(pythonSamEnv())) {
  info("Tworzę środowisko narzedzia/sam-env …");
  fs.mkdirSync(path.dirname(SAM_ENV), { recursive: true });
  const r = uruchom(py0.cmd, [...py0.pre, "-m", "venv", SAM_ENV], { pokaz: true });
  if (r.code !== 0 || !fs.existsSync(pythonSamEnv())) blad("Nie udało się utworzyć środowiska Pythona.", IS_WIN ? "Zainstaluj Pythona z python.org (z opcją venv)." : "brew install python@3.12");
}
const py = pythonSamEnv();
pip(py, ["--upgrade", "pip", "setuptools", "wheel"], "Aktualizuję pip");

const karta = maNvidia();
if (INTEL_MAC) {
  pip(py, ["torch==2.2.2", "torchvision==0.17.2", "numpy<2"], "PyTorch 2.2.2 dla Maca z Intelem (procesor)");
} else if (MAC) {
  pip(py, ["torch", "torchvision"], "PyTorch z obsługą karty Apple (MPS)");
} else if (karta) {
  info(`Karta NVIDIA: ${karta}`);
  pip(py, ["torch", "torchvision", "--index-url", "https://download.pytorch.org/whl/cu126"], "PyTorch z CUDA 12.6 (ok. 2,5 GB)");
} else {
  pip(py, ["torch", "torchvision", "--index-url", "https://download.pytorch.org/whl/cpu"], "PyTorch na procesor");
}
// numpy < 2 i starszy OpenCV na Intel Mac: PyTorch 2.2 jest zbudowany pod numpy 1.x, a OpenCV 4.11+ wymaga numpy 2.
const dodatki = INTEL_MAC ? ["numpy<2", "opencv-python<4.11"] : ["opencv-python"];
pip(py, [`ultralytics==${ULTRALYTICS}`, "timm", "safetensors", "ftfy", "regex", "tqdm", ...dodatki], "Ultralytics (SAM 2, SAM 3) i dodatki");
pip(py, ["--no-deps", CLIP_ZIP], "Tokenizer CLIP dla SAM 3");
await pobierzSam2();

const s = sprawdz();
// wersja środowiska: katalog modeli (scripts/modele.mjs, wpis sam-env) proponuje ponowną instalację, gdy wymaga nowszej
if (s.test?.sam3) fs.writeFileSync(path.join(SAM_ENV, ".wersja.json"), JSON.stringify({ wersja: 1, data: new Date().toISOString(), torch: s.test.torch }));
if (s.test?.sam3) ok("Gotowe. Skrypty obiekt, obiekty-auto i panel same używają tego środowiska.");
else process.exit(1);
