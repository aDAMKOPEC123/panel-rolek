// Krzywa prędkości ujęcia (jak „speed curves” w Edits): płynne przyspieszanie i zwalnianie w obrębie jednego ujęcia,
// np. szybko przez przygotowanie i zwolnienie na odsłonięciu efektu. HyperFrames zna tylko stałe tempo klipu,
// więc zloz generuje z ffmpeg osobny klip (setpts z całki 1/tempo po odcinkach 0,2 s, potem fps 30), bez dźwięku.
// Cache: kompozycja/krzywe/<skrót>.mp4 + .json (mapa czasu: źródło -> wynik).
// rolka.json, ujęcie: "krzywa": "efekt" | "rozped" | "hamowanie" | [[t, tempo], ...] (t = sekundy od "od" w źródle,
// tempo 0,5-4, liniowo między punktami). Zwolnienie poniżej 1 powtarza klatki: do mocnego slow motion użyj npm run zwolnij.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { uruchom, ffprobe } from "./lib.mjs";

const KROK = 0.2;
const zakres = (v) => Math.min(4, Math.max(0.5, Number(v) || 1));

// Gotowe krzywe w funkcji długości L fragmentu źródła.
export const KRZYWE = {
  efekt: (L) => [[0, 1], [Math.min(0.5, L * 0.15), 2.5], [Math.max(0.6, L - 1.4), 2.5], [Math.max(0.8, L - 0.7), 0.7], [L, 0.7]],
  rozped: (L) => [[0, 1], [L * 0.35, 3], [L, 3]],
  hamowanie: (L) => [[0, 3], [L * 0.65, 3], [L, 1]],
};

export function punktyKrzywej(krzywa, L) {
  const p = typeof krzywa === "string" ? KRZYWE[krzywa]?.(L) : Array.isArray(krzywa) ? krzywa : null;
  if (!p?.length) throw new Error(`Nieznana krzywa „${krzywa}”. Dostępne: ${Object.keys(KRZYWE).join(", ")} albo [[t, tempo], ...].`);
  return p.map(([t, v]) => [Math.min(L, Math.max(0, Number(t) || 0)), zakres(v)]).sort((a, b) => a[0] - b[0]);
}

export function tempoW(punkty, t) {
  if (t <= punkty[0][0]) return punkty[0][1];
  for (let i = 1; i < punkty.length; i++) {
    const [t0, v0] = punkty[i - 1], [t1, v1] = punkty[i];
    if (t <= t1) return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
  }
  return punkty[punkty.length - 1][1];
}

/** Odcinki źródła ze stałym tempem i ich początek w czasie wyniku. Czysta funkcja (testy, mapa czasu). */
export function odcinki(punkty, L) {
  const wynik = [];
  let wy = 0;
  for (let a = 0; a < L - 1e-6; a += KROK) {
    const b = Math.min(L, a + KROK), s = tempoW(punkty, (a + b) / 2);
    wynik.push({ a: +a.toFixed(3), b: +b.toFixed(3), s: +s.toFixed(3), wy: +wy.toFixed(4) });
    wy += (b - a) / s;
  }
  return { odcinki: wynik, dlugosc: +wy.toFixed(3) };
}

/** Generuje klip z krzywą (albo bierze z cache). Zwraca { src (względem projektu), dlugosc, mapa }. */
export function klipZKrzywa(proj, u, fps = 30) {
  const pelne = path.isAbsolute(u.src) ? u.src : path.join(proj, u.src);
  const st = fs.statSync(pelne);
  const od = Number(u.od || 0);
  const koniec = Math.min(u.do != null ? Number(u.do) : Infinity, ffprobe(pelne).duration || Infinity);
  const L = Math.max(0.4, koniec - od);
  if (!Number.isFinite(L)) throw new Error("krzywa wymaga pól od i do ujęcia");
  const punkty = punktyKrzywej(u.krzywa, L);
  const { odcinki: o, dlugosc } = odcinki(punkty, L);
  const klucz = crypto.createHash("md5").update(JSON.stringify([u.src, st.size, st.mtimeMs, od, L, punkty, fps])).digest("hex").slice(0, 12);
  const rel = `kompozycja/krzywe/${path.parse(u.src).name}_${klucz}.mp4`;
  const dst = path.join(proj, rel);
  const mapa = o.map((x) => [+(od + x.a).toFixed(3), x.wy]);
  if (!fs.existsSync(dst)) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    // czas wyniku = suma (T - a) / s po odcinkach; zagnieżdżone if od końca
    let e = `${o.at(-1).wy}+(T-${o.at(-1).a})/${o.at(-1).s}`;
    for (let i = o.length - 2; i >= 0; i--) e = `if(lt(T,${o[i].b}),${o[i].wy}+(T-${o[i].a})/${o[i].s},${e})`;
    const vf = `trim=start=${od}:end=${od + L},setpts=PTS-STARTPTS,setpts='(${e})/TB',fps=${fps},format=yuv420p`;
    const tmp = dst.replace(/\.mp4$/, ".tmp.mp4");
    const r = uruchom("ffmpeg", ["-v", "error", "-y", "-i", pelne, "-an", "-vf", vf, "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-g", String(fps), "-movflags", "+faststart", tmp], { cicho: true, timeout: 10 * 60 * 1000 });
    if (r.code !== 0) { fs.rmSync(tmp, { force: true }); throw new Error("ffmpeg (krzywa prędkości): " + r.stderr.slice(-400)); }
    fs.renameSync(tmp, dst);
    fs.writeFileSync(dst.replace(/\.mp4$/, ".json"), JSON.stringify({ src: u.src, od, do: od + L, krzywa: u.krzywa, punkty, dlugosc, mapa }, null, 1) + "\n");
  }
  return { src: rel, dlugosc, mapa };
}
