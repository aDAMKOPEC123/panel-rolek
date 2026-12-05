// Katalog modeli AI i programów z folderu narzedzia/ (paczka i repozytorium ich nie zawierają) + pobieranie.
//   npm run modele [-- --stan [--json] | --pobierz <id> [<id>...] | --brakujace]
// Każdy wpis: skąd pobrać (oficjalne źródło, wersja przypięta), skrót SHA-256, rozmiar, licencja, do czego służy.
// Pobieranie: do pliku .czesc z wznawianiem (Range), skrót liczony w locie, podmiana dopiero po zgodnym skrócie.
// Archiwa (RIFE, Real-ESRGAN): rozpakowanie wbudowanym tar (Windows 10+: System32\tar.exe, Mac: /usr/bin/tar)
// i skopiowanie tylko potrzebnych plików. Postęp: linie „█ Pobieranie 37%” (pasek zadania w panelu). Zapis zainstalowanych wersji: narzedzia/.modele.json (nowa wersja w katalogu
// = stan „nowsza”, panel proponuje pobranie). Nowy model = dopisz wpis w MODELE; panel i kreator pokażą go same.
// Dostęp: "publiczny" (przycisk Pobierz), "zgoda" (SAM 3: tylko instrukcja), "sam" (pobiera się przy pierwszym użyciu),
// "srodowisko" (osobne środowisko Pythona: komenda do skopiowania, panel nic nie instaluje sam).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const N = process.env.ROLKI_NARZEDZIA || path.join(ROOT, "narzedzia"); // ROLKI_NARZEDZIA: inny folder (testy)
const REJESTR = path.join(N, ".modele.json");
const PLATFORMA = process.platform === "win32" ? "win" : process.platform === "darwin" ? "mac" : "linux";
const IS_WIN = process.platform === "win32";

/** Katalog. pliki: { "*" | win | mac: [...] }; plik: { url, sha256, rozmiar, cel } albo archiwum: { url, sha256, rozmiar, wypakuj: [[ścieżka w archiwum, cel]], wykonywalne }. */
export const MODELE = [
  { id: "twarz", nazwa: "Mapa twarzy (MediaPipe Face Landmarker)", po_co: "brwi, rzęsy, proporcje, kadr na twarz, przed/po, kontrola obrazu", licencja: "Apache-2.0", dostep: "publiczny", wersja: "float16/1",
    sprawdz: ["mediapipe/face_landmarker.task"],
    pliki: { "*": [{ url: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task", sha256: "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff", rozmiar: 3758596, cel: "mediapipe/face_landmarker.task" }] } },
  { id: "dlonie", nazwa: "Gesty dłoni (MediaPipe Hand Landmarker)", po_co: "gesty: machnięcie, pstryk, wskazanie palcem", licencja: "Apache-2.0", dostep: "publiczny", wersja: "float16/1",
    sprawdz: ["mediapipe/hand_landmarker.task"],
    pliki: { "*": [{ url: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task", sha256: "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1", rozmiar: 7819105, cel: "mediapipe/hand_landmarker.task" }] } },
  { id: "glebia", nazwa: "Głębia zdjęcia (Depth Anything V2 Small)", po_co: "scena „Zdjęcie 3D”", licencja: "Apache-2.0", dostep: "publiczny", wersja: "onnx-community@4472b73",
    sprawdz: ["glebia/depth_anything_v2_small.onnx"],
    pliki: { "*": [{ url: "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model.onnx", sha256: "afb6a5c28f3b6bf1618c6e43f02073ef9dfdc70e937502d51603e57b0a1df10c", rozmiar: 99060839, cel: "glebia/depth_anything_v2_small.onnx" }] } },
  { id: "lama", nazwa: "Usuwanie przedmiotów (LaMa)", po_co: "zamalowanie tła po usuniętym przedmiocie (bez niego: prostszy filtr OpenCV)", licencja: "Apache-2.0", dostep: "publiczny", wersja: "Carve/LaMa-ONNX@c3c0c9e",
    sprawdz: ["lama/lama_fp32.onnx"],
    pliki: { "*": [{ url: "https://huggingface.co/Carve/LaMa-ONNX/resolve/c3c0c9e468934d62e79c329e35d82dd09ff8c444/lama_fp32.onnx", sha256: "1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6", rozmiar: 208044816, cel: "lama/lama_fp32.onnx" }] } },
  { id: "sam2", nazwa: "Wycinanie obiektów (SAM 2.1 tiny)", po_co: "obiekt: obrys, reflektor, aureola, przejście przez przedmiot", licencja: "Apache-2.0", dostep: "publiczny", wersja: "ultralytics-assets v8.3.0",
    sprawdz: ["sam2/sam2.1_t.pt"],
    pliki: { "*": [{ url: "https://github.com/ultralytics/assets/releases/download/v8.3.0/sam2.1_t.pt", sha256: "3c1e81ca9b037dd39d70a014ddb9a813d6c4c4e12555420db7eaff31689bd4e3", rozmiar: 78105722, cel: "sam2/sam2.1_t.pt" }] } },
  { id: "yolo", nazwa: "Postać w ruchu (YOLO11 pose)", po_co: "AI dobór przejść (postać wychodzi, machnięcie)", licencja: "AGPL-3.0", dostep: "publiczny", wersja: "ultralytics-assets v8.3.0",
    sprawdz: ["yolo/yolo11n-pose.pt"],
    pliki: { "*": [{ url: "https://github.com/ultralytics/assets/releases/download/v8.3.0/yolo11n-pose.pt", sha256: "869e83fcdffdc7371fa4e34cd8e51c838cc729571d1635e5141e3075e9319dc0", rozmiar: 6255593, cel: "yolo/yolo11n-pose.pt" }] } },
  { id: "realesrgan", nazwa: "Ulepszanie obrazu (Real-ESRGAN ncnn)", po_co: "„Ulepsz jakość”, final w 4K", licencja: "BSD-3-Clause", dostep: "publiczny", wersja: "v0.2.5.0",
    sprawdz: [IS_WIN ? "realesrgan/realesrgan-ncnn-vulkan.exe" : "realesrgan/realesrgan-ncnn-vulkan", "realesrgan/models/realesrgan-x4plus.bin"],
    pliki: {
      win: [{ url: "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip", sha256: "abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d", rozmiar: 45474481,
        wypakuj: [["realesrgan-ncnn-vulkan.exe", "realesrgan/realesrgan-ncnn-vulkan.exe"], ["vcomp140.dll", "realesrgan/vcomp140.dll"], ["vcomp140d.dll", "realesrgan/vcomp140d.dll"], ["models/", "realesrgan/models/"]] }],
      mac: [{ url: "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-macos.zip", sha256: "e0ad05580abfeb25f8d8fb55aaf7bedf552c375b5b4d9bd3c8d59764d2cc333a", rozmiar: 51817124,
        wypakuj: [["realesrgan-ncnn-vulkan", "realesrgan/realesrgan-ncnn-vulkan"], ["models/", "realesrgan/models/"]], wykonywalne: ["realesrgan/realesrgan-ncnn-vulkan"] }],
    } },
  { id: "rife", nazwa: "Płynne slow motion (RIFE ncnn, model 4.6)", po_co: "npm run zwolnij (bez niego: prostsza metoda FFmpeg)", licencja: "MIT", dostep: "publiczny", wersja: "20221029",
    sprawdz: [IS_WIN ? "rife/rife-ncnn-vulkan.exe" : "rife/rife-ncnn-vulkan", "rife/rife-v4.6/flownet.bin"], uwaga: "archiwum ma ok. 430 MB (wszystkie modele RIFE), zostaje tylko potrzebny model",
    pliki: {
      win: [{ url: "https://github.com/nihui/rife-ncnn-vulkan/releases/download/20221029/rife-ncnn-vulkan-20221029-windows.zip", sha256: "d8e4d772d26cd8006ef0ad0bc82eb191b53c68677d1ae2f42506d74cbbbea606", rozmiar: 431540241,
        wypakuj: [["rife-ncnn-vulkan-20221029-windows/rife-ncnn-vulkan.exe", "rife/rife-ncnn-vulkan.exe"], ["rife-ncnn-vulkan-20221029-windows/vcomp140.dll", "rife/vcomp140.dll"], ["rife-ncnn-vulkan-20221029-windows/LICENSE", "rife/LICENSE"], ["rife-ncnn-vulkan-20221029-windows/rife-v4.6/", "rife/rife-v4.6/"]] }],
      mac: [{ url: "https://github.com/nihui/rife-ncnn-vulkan/releases/download/20221029/rife-ncnn-vulkan-20221029-macos.zip", sha256: "4a63a1f3c9c715773c57d2ee51df1b315ed20cd6c63103e45c483ecc4400b595", rozmiar: 436537917,
        wypakuj: [["rife-ncnn-vulkan-20221029-macos/rife-ncnn-vulkan", "rife/rife-ncnn-vulkan"], ["rife-ncnn-vulkan-20221029-macos/LICENSE", "rife/LICENSE"], ["rife-ncnn-vulkan-20221029-macos/rife-v4.6/", "rife/rife-v4.6/"]], wykonywalne: ["rife/rife-ncnn-vulkan"] }],
    } },
  { id: "sam3", nazwa: "Przedmioty słowem (SAM 3)", po_co: "mapa przedmiotów, wyróżnianie przedmiotów, kamera na przedmiot, kontrola przedmiotów", licencja: "SAM License (Meta)", dostep: "zgoda", wersja: "facebook/sam3", rozmiar: 3450062241,
    sprawdz: ["sam3/sam3.pt"],
    instrukcja: ["Załóż darmowe konto na huggingface.co i zaloguj się.", "Wejdź na huggingface.co/facebook/sam3 i zaakceptuj warunki Meta (dostęp przychodzi zwykle od razu, czasem po kilku godzinach).", "W zakładce „Files and versions” pobierz plik sam3.pt (3,45 GB).", "Utwórz folder narzedzia/sam3 w folderze panelu i wrzuć tam sam3.pt.", "Potem w terminalu, w folderze panelu: npm run instaluj-sam (środowisko z kartą graficzną)."] },
  { id: "sam-env", nazwa: "Środowisko SAM (PyTorch dobrany do komputera)", po_co: "SAM 2 i SAM 3 na karcie NVIDIA / Apple Silicon", licencja: "BSD (PyTorch), AGPL-3.0 (Ultralytics)", dostep: "srodowisko", wersja: 1,
    komenda: "npm run instaluj-sam" },
  { id: "clearvoice", nazwa: "Odszumianie głosu AI (ClearerVoice)", po_co: "czysty głos przy normalizacji (bez niego: filtry FFmpeg)", licencja: "Apache-2.0", dostep: "srodowisko", wersja: 1,
    sprawdz: [IS_WIN ? "clearvoice-env/Scripts/python.exe" : "clearvoice-env/bin/python"], komenda: "npm run instaluj-clearvoice", uwaga: "ok. 0,5 GB (PyTorch na procesor) + model 212 MB, który instalator pobiera przy teście" },
  { id: "demucs", nazwa: "Rozdzielanie dźwięku (Demucs)", po_co: "usuwa muzykę, która grała w gabinecie w czasie nagrania (zostaje głos)", licencja: "MIT", dostep: "srodowisko", wersja: 1,
    sprawdz: [], komenda: "npm run instaluj-demucs", uwaga: "do środowiska odszumiania (najpierw ClearerVoice), pakiety kilka MB + model ok. 80 MB" },
  { id: "siglip2", nazwa: "Wyszukiwarka kadrów (SigLIP 2)", po_co: "„znajdź ujęcie” opisem, dopasowanie ujęć do scen", licencja: "Apache-2.0", dostep: "sam", wersja: "auto",
    sprawdz: ["siglip2"], uwaga: "pobiera się sama przy pierwszym wyszukiwaniu (ok. 400 MB)" },
];

const czytaj = (p, d) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const rejestr = () => czytaj(REJESTR, {}) || {};
const MB = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2).replace(".", ",")} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
const plikiPlatformy = (m) => m.pliki?.[PLATFORMA] || m.pliki?.["*"] || null;

/** Stan wszystkich modeli: [{ id, nazwa, po_co, licencja, dostep, stan: jest|brak|nowsza|niedostepny, rozmiar, rozmiarTxt, komenda, instrukcja, uwaga }]. */
export function stanModeli() {
  const rej = rejestr();
  return MODELE.map((m) => {
    const pl = plikiPlatformy(m);
    const rozmiar = m.rozmiar || (pl ? pl.reduce((s, p) => s + (p.rozmiar || 0), 0) : 0);
    let stan;
    if (m.id === "sam-env" || m.id === "clearvoice") {
      // środowiska Pythona: wersję zapisuje instalator (scripts/instaluj-sam.mjs, instaluj-clearvoice.mjs) w .wersja.json
      const env = m.id === "sam-env" ? "sam-env" : "clearvoice-env";
      const plik = path.join(N, env, IS_WIN ? "Scripts/python.exe" : "bin/python");
      const wer = Number(czytaj(path.join(N, env, ".wersja.json"), {})?.wersja || (fs.existsSync(plik) ? 1 : 0));
      stan = !fs.existsSync(plik) ? "brak" : wer < m.wersja ? "nowsza" : "jest";
    } else if (m.id === "demucs") {
      // pakiet w clearvoice-env (scripts/instaluj-demucs.mjs zapisuje wersję w .demucs.json)
      const env = path.join(N, "clearvoice-env");
      const sp = IS_WIN ? [path.join(env, "Lib", "site-packages")] : (() => { try { return fs.readdirSync(path.join(env, "lib")).map((d) => path.join(env, "lib", d, "site-packages")); } catch { return []; } })();
      const jest = sp.some((d) => fs.existsSync(path.join(d, "demucs", "apply.py")));
      const wer = Number(czytaj(path.join(env, ".demucs.json"), {})?.wersja || (jest ? 1 : 0));
      stan = !jest ? "brak" : wer < m.wersja ? "nowsza" : "jest";
    } else {
      const jest = (m.sprawdz || []).every((s) => fs.existsSync(path.join(N, s)));
      if (!jest) stan = m.dostep === "publiczny" && !pl ? "niedostepny" : "brak";
      else stan = rej[m.id] && String(rej[m.id].wersja) !== String(m.wersja) ? "nowsza" : "jest";
    }
    return { id: m.id, nazwa: m.nazwa, po_co: m.po_co, licencja: m.licencja, dostep: m.dostep, wersja: m.wersja, stan, rozmiar, rozmiarTxt: rozmiar ? MB(rozmiar) : "",
      komenda: m.komenda ?? null, instrukcja: m.instrukcja || null, uwaga: m.uwaga || null, zainstalowano: rej[m.id]?.data || null };
  });
}

function tarExe() {
  if (IS_WIN) return path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
  return "/usr/bin/tar";
}

/** Pobiera url do celu z wznawianiem i skrótem; postep(ile, razem). */
async function pobierzPlik(url, cel, sha256, rozmiar, postep = () => {}) {
  fs.mkdirSync(path.dirname(cel), { recursive: true });
  const czesc = cel + ".czesc";
  const hash = crypto.createHash("sha256");
  let ma = 0;
  if (fs.existsSync(czesc)) {
    ma = fs.statSync(czesc).size;
    if (rozmiar && ma > rozmiar) { fs.rmSync(czesc); ma = 0; }
    else if (ma) await new Promise((ok, zle) => fs.createReadStream(czesc).on("data", (d) => hash.update(d)).on("end", ok).on("error", zle));
  }
  if (!rozmiar || ma < rozmiar) {
    const r = await fetch(url, { headers: ma ? { Range: `bytes=${ma}-` } : {}, redirect: "follow" });
    if (!(r.status === 200 || r.status === 206)) throw new Error(`serwer odpowiedział ${r.status} (${url})`);
    if (ma && r.status === 200) { fs.rmSync(czesc, { force: true }); return pobierzPlik(url, cel, sha256, rozmiar, postep); } // serwer bez wznawiania: od nowa
    const out = fs.createWriteStream(czesc, { flags: ma ? "a" : "w" });
    let ile = ma;
    for await (const kawalek of r.body) {
      hash.update(kawalek);
      ile += kawalek.length;
      if (!out.write(kawalek)) await new Promise((ok) => out.once("drain", ok));
      postep(ile, rozmiar);
    }
    await new Promise((ok, zle) => out.end((e) => (e ? zle(e) : ok())));
  }
  const skrot = hash.digest("hex");
  if (sha256 && skrot !== sha256) { fs.rmSync(czesc, { force: true }); throw new Error("pobrany plik ma inny skrót niż w katalogu (uszkodzony albo podmieniony), usunięty"); }
  fs.renameSync(czesc, cel);
}

/** Pobiera i instaluje model id. log(tekst) dostaje linie postępu („POSTEP 37”). */
export async function pobierzModel(id, log = console.log) {
  const m = MODELE.find((x) => x.id === id);
  if (!m) throw new Error(`Nie ma modelu „${id}”.`);
  if (m.dostep === "zgoda") throw new Error(`${m.nazwa} wymaga zgody autora modelu. Zrób to ręcznie:\n- ${m.instrukcja.join("\n- ")}`);
  if (m.dostep === "srodowisko") throw new Error(m.komenda ? `To środowisko instaluje komenda: ${m.komenda}` : `${m.nazwa}: ${m.uwaga}`);
  if (m.dostep === "sam") throw new Error(`${m.nazwa} ${m.uwaga}.`);
  const pl = plikiPlatformy(m);
  if (!pl) throw new Error(`${m.nazwa} nie ma wersji dla tego systemu.`);
  const razem = pl.reduce((s, p) => s + p.rozmiar, 0);
  let gotowe = 0, ostatni = -1;
  const postep = (ile) => { const p = Math.floor(((gotowe + ile) / razem) * 100); if (p !== ostatni) { ostatni = p; log(`█ Pobieranie ${p}%`); } };
  for (const p of pl) {
    if (!p.wypakuj) {
      log(`Pobieram ${path.basename(p.cel)} (${MB(p.rozmiar)}) …`);
      await pobierzPlik(p.url, path.join(N, p.cel), p.sha256, p.rozmiar, postep);
    } else {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `model-${id}-`));
      const zip = path.join(N, ".pobrane", path.basename(new URL(p.url).pathname));
      try {
        log(`Pobieram ${path.basename(zip)} (${MB(p.rozmiar)}) …`);
        await pobierzPlik(p.url, zip, p.sha256, p.rozmiar, postep);
        log("Rozpakowuję …");
        const r = spawnSync(tarExe(), ["-xf", zip, "-C", tmp], { encoding: "utf8" });
        if (r.status !== 0) throw new Error("rozpakowanie się nie udało: " + (r.stderr || r.error?.message || "").slice(-200));
        for (const [z, c] of p.wypakuj) {
          const zr = path.join(tmp, z), cel = path.join(N, c);
          if (!fs.existsSync(zr)) throw new Error(`w archiwum brakuje ${z}`);
          fs.mkdirSync(path.dirname(cel), { recursive: true });
          fs.cpSync(zr, cel, { recursive: true, force: true });
        }
        for (const w of p.wykonywalne || []) if (!IS_WIN) fs.chmodSync(path.join(N, w), 0o755);
        fs.rmSync(zip, { force: true });
      } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    }
    gotowe += p.rozmiar;
  }
  const rej = rejestr();
  rej[id] = { wersja: m.wersja, data: new Date().toISOString() };
  fs.mkdirSync(N, { recursive: true });
  fs.writeFileSync(REJESTR, JSON.stringify(rej, null, 2));
  log(`✓ ${m.nazwa}: gotowe.`);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const a = process.argv.slice(2);
  try {
    if (a.includes("--pobierz") || a.includes("--brakujace")) {
      const ids = a.includes("--brakujace")
        ? stanModeli().filter((m) => m.dostep === "publiczny" && m.stan !== "jest").map((m) => m.id)
        : a.filter((x) => !x.startsWith("--"));
      if (!ids.length) console.log("· Nic do pobrania.");
      for (const id of ids) await pobierzModel(id);
    } else {
      const S = stanModeli();
      if (a.includes("--json")) console.log(JSON.stringify(S));
      else for (const m of S) console.log(`${{ jest: "✓", brak: "·", nowsza: "↑", niedostepny: "×" }[m.stan]} ${m.id.padEnd(11)} ${m.nazwa}${m.rozmiarTxt ? ` (${m.rozmiarTxt})` : ""}${m.stan === "nowsza" ? " · jest nowsza wersja" : ""}${m.stan === "brak" && m.dostep !== "publiczny" ? ` · ${m.komenda || (m.instrukcja ? "wymaga zgody, instrukcja w panelu" : m.uwaga || "")}` : ""}`);
    }
  } catch (e) {
    console.error("✗ BŁĄD: " + e.message);
    process.exitCode = 1;
  }
}
