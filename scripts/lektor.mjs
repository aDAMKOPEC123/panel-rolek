// Ucięty lektor: nagrany głos -> czysty -> bez pauz i „yyy” + napisy z czasami po cięciu.
//   npm run lektor -- <projekt> [plik] [--pauza 0.5] [--bez-ai-glosu] [--surowy-dzwiek]
// plik (domyślnie audio/lektor.*, rolka.voiceover.src albo proxy/L1_*; webm/opus, m4a, wav albo wideo):
//   audio/lektor_czysty.wav  czysty głos jak w normalizuj (odszumianie AI albo filtry ffmpeg), -14 LUFS
//   napisy/slowa/lektor_czysty.json  transkrypcja czystego głosu
//   audio/lektor_ciety.wav   kawałki mowy sklejone, 25 ms wyciszenia na krawędziach każdego
//   napisy/lektor_ciety.json  słowa z czasami przeliczonymi na ucięte audio
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { ROOT, blad, ok, info, uwaga, szary, wczytajConfig, znajdzProjekt, ffprobe, uruchom, wymagaj, IS_WIN } from "./lib.mjs";
import { segmentyMowy } from "./ciecie-mowy.mjs";
import { GLOS, GLOS_AI, pythonOdszumiania, odszumAI } from "./czysty-glos.mjs";
import { przeliczSlowa, znajdzLektora, zakresLektora } from "./lektor-czasy.mjs";

const cfg = wczytajConfig();
const args = process.argv.slice(2);
const flaga = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d; };
const PAUZA = Number(flaga("--pauza", 0.5));
const pos = args.filter((a) => !a.startsWith("--"));
const proj = znajdzProjekt(pos[0]);
const LUFS = Number(cfg.audio?.lufs_cel ?? -14);
const FADE = 0.025;
const rolkaEf = (() => { try { return JSON.parse(fs.readFileSync(path.join(proj, "kompozycja", "rolka.json"), "utf8")).efekty || {}; } catch { return {}; } })();
const czystyGlos = !args.includes("--surowy-dzwiek") && rolkaEf.czysty_glos !== false;
const r3 = (x) => Math.round(x * 1000) / 1000;

wymagaj("ffmpeg", IS_WIN ? "winget install Gyan.FFmpeg" : "brew install ffmpeg");

const rel = pos[1] ? pos[1].replace(/\\/g, "/") : znajdzLektora(proj);
if (!rel) blad("Nie znalazłam nagrania lektora.", "Nagraj lektora w panelu albo wrzuć plik jako audio/lektor.webm (lub .m4a/.wav). Można też podać plik: npm run lektor -- <projekt> <plik>");
const src = path.resolve(proj, rel);
if (!fs.existsSync(src)) blad(`Nie ma pliku ${rel}.`, "Podaj ścieżkę względem folderu rolki, np. audio/lektor.webm");
if (!ffprobe(src).hasAudio) blad(`${rel} nie ma ścieżki audio.`, "Wybierz plik, w którym ktoś mówi.");

const ff = (argv, opis) => {
  const r = uruchom("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...argv], { cicho: true });
  if (r.code !== 0) blad(`ffmpeg: ${opis}\n${r.stderr.slice(-1200)}`, "Sprawdź, czy plik się odtwarza.");
};
const pomiar = (plik, pre = "") => {
  const r = uruchom("ffmpeg", ["-hide_banner", "-nostats", "-i", plik, "-vn", "-af", `${pre}loudnorm=I=${LUFS}:TP=-1.5:LRA=11:print_format=json`, "-f", "null", "-"], { cicho: true });
  const m = r.stderr.match(/\{[^{}]*"input_i"[^{}]*\}/);
  if (!m) return null;
  const j = JSON.parse(m[0]);
  return isFinite(Number(j.input_i)) && Number(j.input_i) >= -42 ? j : null;
};

fs.mkdirSync(path.join(proj, "audio"), { recursive: true });
fs.mkdirSync(path.join(proj, "napisy", "slowa"), { recursive: true });
const tmp = [];

// --- 1. czysty głos (ten sam łańcuch co normalizuj dla mowy) ---
const czysty = path.join(proj, "audio", "lektor_czysty.wav");
const surowy = path.join(os.tmpdir(), `lektor_in_${Date.now()}.wav`);
tmp.push(surowy);
ff(["-i", src, "-vn", "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", surowy], `${rel} (audio)`);
const dlSurowy = ffprobe(surowy).duration;
const ln0 = pomiar(surowy);
if (!ln0) uwaga("Nagranie jest bardzo ciche albo bez mowy, zostawiam je bez czyszczenia i normalizacji głośności.");
let audioWe = surowy, audioAI = false;
const py = pythonOdszumiania({ args, cfg, rolkaEf });
if (ln0 && czystyGlos && py) {
  info(szary("Odszumianie AI (to chwilę trwa)..."));
  const wavIn = path.join(os.tmpdir(), `cv_in_${Date.now()}_lektor.wav`), wavOut = wavIn.replace("cv_in_", "cv_out_");
  tmp.push(wavIn, wavOut);
  const r = odszumAI(py, surowy, wavIn, wavOut);
  if (r.ok) { audioWe = wavOut; audioAI = true; }
  else uwaga(`Odszumianie AI nie wyszło (${r.powod}), czyszczę filtrami ffmpeg.`);
}
const glos = ln0 && czystyGlos ? (audioAI ? GLOS_AI : GLOS) + "," : "";
const ln = ln0 ? (glos ? pomiar(audioWe, glos) || ln0 : ln0) : null;
const af = ln
  ? `${glos}loudnorm=I=${LUFS}:TP=-1.5:LRA=11:measured_I=${ln.input_i}:measured_TP=${ln.input_tp}:measured_LRA=${ln.input_lra}:measured_thresh=${ln.input_thresh}:offset=${ln.target_offset}:linear=true,aresample=48000`
  : "aresample=48000";
ff(["-i", audioWe, "-af", af, "-ac", "1", "-c:a", "pcm_s16le", czysty], "czysty głos");
ok(`audio/lektor_czysty.wav  (${dlSurowy.toFixed(1)} s${ln ? `, ${LUFS} LUFS` : ""}${glos ? (audioAI ? ", czysty głos (AI)" : ", czysty głos") : ""})`);

// --- 2. transkrypcja czystego głosu ---
const jsonSlowa = "napisy/slowa/lektor_czysty.json";
info(szary("Transkrypcja lektora..."));
const tr = uruchom(process.execPath, [path.join(ROOT, "scripts", "transkrybuj.mjs"), proj, "audio/lektor_czysty.wav", "--do", jsonSlowa], { pokaz: true, timeout: 60 * 60 * 1000 });
if (tr.code !== 0) blad("Transkrypcja lektora nie wyszła.", "Sprawdź log powyżej (czy w nagraniu słychać mowę?).");
let slowa = [];
try { slowa = JSON.parse(fs.readFileSync(path.join(proj, jsonSlowa), "utf8")); } catch {}
if (!Array.isArray(slowa)) slowa = slowa.words || [];
if (!slowa.length) blad("Transkrypcja lektora jest pusta.", "Czy w nagraniu słychać mowę?");

// --- 3. cięcie: pauzy > PAUZA, „yyy”, zająknięcia ---
const dl = ffprobe(czysty).duration;
const zakres = zakresLektora(slowa, dl);
const segmenty = segmentyMowy(slowa, { od: zakres.od, do: zakres.do, pauza: PAUZA });
const filtry = segmenty.map(([a, b], i) => {
  const d = b - a, f = Math.min(FADE, d / 2);
  return `[0:a]atrim=start=${a}:end=${b},asetpts=PTS-STARTPTS,afade=t=in:d=${f},afade=t=out:st=${r3(d - f)}:d=${f}[s${i}]`;
});
const graf = `${filtry.join(";")};${segmenty.map((_, i) => `[s${i}]`).join("")}concat=n=${segmenty.length}:v=0:a=1[o]`;
const skrypt = path.join(os.tmpdir(), `lektor_graf_${Date.now()}.txt`);
tmp.push(skrypt);
fs.writeFileSync(skrypt, graf, "utf8");
const ciety = path.join(proj, "audio", "lektor_ciety.wav");
ff(["-i", czysty, "-/filter_complex", skrypt, "-map", "[o]", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", ciety], "cięcie lektora");

// --- 4. napisy z czasami po cięciu ---
const noweSlowa = przeliczSlowa(slowa, segmenty);
fs.writeFileSync(path.join(proj, "napisy", "lektor_ciety.json"), JSON.stringify(noweSlowa, null, 1) + "\n", "utf8");
for (const t of tmp) fs.rmSync(t, { force: true });

const dlPo = ffprobe(ciety).duration;
ok(`audio/lektor_ciety.wav  ${dl.toFixed(1)} s -> ${dlPo.toFixed(1)} s (wycięto ${(dl - dlPo).toFixed(1)} s, ${segmenty.length} kawałków)`);
ok(`napisy/lektor_ciety.json  (${noweSlowa.length} z ${slowa.length} słów)`);
