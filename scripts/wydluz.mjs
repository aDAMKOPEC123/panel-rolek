// Wydłużanie ujęcia o 1-2 s (gdy brakuje materiału pod lektora, pod przejście albo do końca zdania).
//   npm run wydluz -- <projekt> proxy/<klip>.mp4 [--o 1.5] [--metoda auto|rife|stop] [--podmien]
// Spokojna końcówka (mało ruchu w ostatniej sekundzie): RIFE płynnie zwalnia ostatni kawałek ujęcia (scripts/zwolnij.mjs,
// sufiks _dl). Dużo ruchu: ostatnia klatka zatrzymuje się z powolnym najazdem 4% (jak ruch kamery na zdjęciu).
// Wynik: proxy/<klip>_dl.mp4 (+ _dl.json). Dźwięk: oryginał, w dołożonym kawałku cisza (zwykle i tak gra muzyka).
// --podmien: ujęcia z tym klipem w rolka.json przechodzą na wersję _dl; ujęcie, które kończyło się na końcu klipu
// (albo nie miało "do"), kończy się teraz na końcu wydłużonego.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, blad, ok, info, uwaga, znajdzProjekt, uruchom, ffprobe } from "./lib.mjs";

export const PROG_RUCHU = 3; // średnia różnica klatek (0-255, miniatura 108x192) w ostatniej sekundzie: poniżej = spokojnie
export const ZAKRES = [0.3, 3]; // s wydłużenia

/** Średnia bezwzględna różnica kolejnych klatek (szare miniatury jako Uint8Array tej samej długości). */
export function ruchKlatek(klatki) {
  if (klatki.length < 2) return 0;
  let s = 0, n = 0;
  for (let k = 1; k < klatki.length; k++) {
    const a = klatki[k - 1], b = klatki[k];
    for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
    n += a.length;
  }
  return s / n;
}

/** Parametry zwolnienia końcówki dla RIFE: siła 3 (do 2 s wydłużenia) albo 4, kawałek końca do 1 s. */
export function planRife(dlugosc, o) {
  const K = o <= 2 ? 3 : 4;
  const L = Math.min(1, o / (K - 1), dlugosc * 0.5);
  return { K, od: +(dlugosc - L).toFixed(3), do: +dlugosc.toFixed(3), rampa: +Math.min(0.25, Math.max(0, dlugosc - L - 0.05)).toFixed(3) };
}

/** Podmiana w rolka.json po wydłużeniu zatrzymaniem: src, a "do" na koniec nowego klipu, gdy ujęcie szło do końca. */
export function podmienWydluzenie(rolka, z, na, dlugosc, nowa) {
  let n = 0;
  for (const u of rolka.ujecia || []) {
    if (u.src !== z) continue;
    u.src = na; n++;
    if (u.do == null || Number(u.do) >= dlugosc - 0.05) u.do = +nowa.toFixed(3);
  }
  return n;
}

/** Szare miniatury ostatniej sekundy klipu. */
function klatkiKonca(src, dlugosc) {
  const w = 108, h = 192;
  const r = uruchom("ffmpeg", ["-v", "error", "-ss", String(Math.max(0, dlugosc - 1)), "-i", src, "-vf", `scale=${w}:${h},format=gray`, "-f", "rawvideo", "-"], { cicho: true, kodowanie: "buffer" });
  const b = r.stdout || Buffer.alloc(0), kl = [];
  for (let i = 0; i + w * h <= b.length; i += w * h) kl.push(new Uint8Array(b.buffer, b.byteOffset + i, w * h));
  return kl;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const flaga = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d; };
  const O = Math.min(ZAKRES[1], Math.max(ZAKRES[0], Number(flaga("--o", 1.5)) || 1.5));
  const METODA = flaga("--metoda", "auto");
  const podmien = args.includes("--podmien");
  const [pArg, plikArg] = args.filter((a) => !a.startsWith("--"));
  const proj = znajdzProjekt(pArg);
  if (!plikArg) blad("Podaj klip.", "npm run wydluz -- <projekt> proxy/M3.mp4 --o 1.5");
  if (!["auto", "rife", "stop"].includes(METODA)) blad(`Nieznana metoda ${METODA}.`, "auto, rife (płynne zwolnienie) albo stop (zatrzymanie z najazdem)");
  const src = path.join(proj, plikArg);
  if (!fs.existsSync(src)) blad(`Nie ma pliku ${plikArg}.`, "Ścieżka względem folderu rolki, np. proxy/IMG_0002.mp4");
  const m = ffprobe(src);
  if (!m.hasVideo || m.duration < 0.5) blad("To nie jest ujęcie wideo (albo ma mniej niż 0,5 s).");
  const ruch = ruchKlatek(klatkiKonca(src, m.duration));
  const metoda = METODA === "auto" ? (ruch < PROG_RUCHU ? "rife" : "stop") : METODA;
  const base = path.parse(plikArg).name.replace(/_dl$/, "");
  const outRel = path.join(path.dirname(plikArg), `${base}_dl.mp4`).split(path.sep).join("/");
  const out = path.join(proj, outRel);
  info(`Wydłużam ${plikArg} o ${O} s: ${metoda === "rife" ? "płynne zwolnienie końcówki (RIFE)" : "zatrzymanie ostatniej klatki z powolnym najazdem"} (ruch na końcu ${ruch.toFixed(1)}).`);
  if (metoda === "rife") {
    const p = planRife(m.duration, O);
    const r = uruchom(process.execPath, [path.join(ROOT, "scripts", "zwolnij.mjs"), proj, plikArg, "--od", String(p.od), "--do", String(p.do), "--sila", String(p.K), "--rampa", String(p.rampa), "--sufiks", "dl", ...(podmien ? ["--podmien"] : [])], { pokaz: true, timeout: 60 * 60 * 1000 });
    if (r.code !== 0) blad("Wydłużenie przez RIFE się nie udało.", "Spróbuj --metoda stop.");
  } else {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wydluz-"));
    try {
      const kl = path.join(tmp, "kl.png"), stop = path.join(tmp, "stop.mp4"), list = path.join(tmp, "lista.txt"), zrodlo = path.join(tmp, "zrodlo.mp4");
      const ff = (a, opis) => { const r = uruchom("ffmpeg", ["-hide_banner", "-v", "error", "-y", ...a], { cicho: true }); if (r.code !== 0) blad(`${opis} się nie udało.`, r.stderr.slice(-400)); };
      ff(["-sseof", "-0.2", "-i", src, "-update", "1", "-q:v", "1", kl], "Ostatnia klatka");
      const N = Math.round(O * 30);
      // najazd 4% na 2x powiększonej klatce (mniej drgań zoompan), potem z powrotem do 1080x1920
      ff(["-loop", "1", "-i", kl, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-filter_complex",
        `[0]scale=2160:3840:flags=lanczos,zoompan=z='1+0.04*on/${N}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${N}:s=1080x1920:fps=30,format=yuv420p[v]`,
        "-map", "[v]", "-map", "1:a", "-frames:v", String(N), "-t", (N / 30).toFixed(3), "-c:v", "libx264", "-crf", "17", "-g", "30", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", stop], "Zatrzymanie z najazdem");
      ff(["-i", src, ...(m.hasAudio ? [] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]), "-map", "0:v:0", "-map", m.hasAudio ? "0:a:0" : "1:a", "-shortest", "-r", "30", "-c:v", "libx264", "-crf", "17", "-g", "30", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", zrodlo], "Przygotowanie klipu");
      fs.writeFileSync(list, `file '${zrodlo.replace(/\\/g, "/")}'\nfile '${stop.replace(/\\/g, "/")}'\n`);
      ff(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", out], "Sklejanie");
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    const nowa = ffprobe(out).duration;
    fs.writeFileSync(out.replace(/\.mp4$/, ".json"), JSON.stringify({ zrodlo: plikArg, metoda, o: O, ruch: +ruch.toFixed(2), dlugosc: +m.duration.toFixed(3), nowa: +nowa.toFixed(3) }) + "\n");
    ok(`${outRel} (${m.duration.toFixed(1)} s -> ${nowa.toFixed(1)} s, zatrzymanie z najazdem)`);
    if (podmien) {
      const rj = path.join(proj, "kompozycja", "rolka.json");
      if (!fs.existsSync(rj)) uwaga("Brak rolka.json, nic nie podmieniam.");
      else {
        const rolka = JSON.parse(fs.readFileSync(rj, "utf8"));
        const n = podmienWydluzenie(rolka, plikArg, outRel, m.duration, nowa);
        fs.writeFileSync(rj, JSON.stringify(rolka, null, 2) + "\n", "utf8");
        ok(`Podmieniono w rolka.json: ${n}`);
      }
    }
  }
}
