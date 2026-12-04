// Czysty głos: łańcuch filtrów i odszumianie AI (ClearerVoice). Wspólne dla normalizuj.mjs (mowa w klipach) i lektor.mjs.
import fs from "node:fs";
import path from "node:path";
import { ROOT, IS_WIN, uruchom } from "./lib.mjs";

// Łańcuch głosu: dudnienie i trzaski mikrofonu < 80 Hz, szum tła gabinetu, syknięcia s/sz/cz, wyrównanie dynamiki.
export const GLOS = "highpass=f=80,afftdn=nr=10:nf=-40:tn=1,deesser=i=0.3,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=160:makeup=1.5";
// Po odszumianiu AI szum jest już usunięty, więc łańcuch bez afftdn.
export const GLOS_AI = "highpass=f=80,deesser=i=0.3,acompressor=threshold=-22dB:ratio=2.5:attack=8:release=160:makeup=1.5";

/**
 * Python środowiska ClearerVoice (narzedzia/clearvoice-env) albo null.
 * Wyłączasz: --bez-ai-glosu (bezAi), config audio.odszumianie: "ffmpeg", efekty.odszumianie_ai: false.
 */
export function pythonOdszumiania({ args = [], cfg = {}, rolkaEf = {} } = {}) {
  if (args.includes("--bez-ai-glosu") || cfg.audio?.odszumianie === "ffmpeg" || rolkaEf.odszumianie_ai === false) return null;
  const py = path.join(ROOT, "narzedzia", "clearvoice-env", IS_WIN ? "Scripts/python.exe" : "bin/python");
  return fs.existsSync(py) ? py : null;
}

/**
 * Odszumianie AI jednego pliku: wejście -> wav mono 48 kHz (wavIn) -> scripts/odszum.py -> wavOut.
 * Zwraca { ok, wavIn, wavOut, powod }; wavIn i wavOut sprząta wołający.
 */
export function odszumAI(py, wejscie, wavIn, wavOut) {
  const e = uruchom("ffmpeg", ["-v", "error", "-y", "-i", wejscie, "-vn", "-ac", "1", "-ar", "48000", wavIn], { cicho: true });
  const r = e.code === 0 ? uruchom(py, ["-X", "utf8", path.join(ROOT, "scripts", "odszum.py"), wavIn, wavOut], { cicho: true, timeout: 30 * 60 * 1000 }) : e;
  const ok = r.code === 0 && fs.existsSync(wavOut);
  return { ok, wavIn, wavOut, powod: ok ? "" : (r.stderr || "").trim().split("\n").pop()?.slice(0, 160) };
}
