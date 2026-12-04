// Dźwięk ujęć w montażu naturalnym (zloz.mjs, rolka.json -> montaz: "naturalny"):
// - kawalkiDzwieku: które kawałki nagrań grają i kiedy (z J-cut jak w zloz), źródło prawdy dla emisji dźwięku ujęć,
// - komendaSciezki: jedna ścieżka wav z wyciszeniami 25 ms na brzegach kawałków (zapas, gdy zabraknie wyciszeń HyperFrames),
// - wybierzCiszeTla + komendaTla + tloZNagran: ciągłe tło pomieszczenia z najcichszych miejsc własnych nagrań rolki.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { uruchom, ffprobe } from "./lib.mjs";
import { glosnoscMomentary } from "./jakosc-klipow.mjs";

const r3 = (x) => Math.round(x * 1000) / 1000;

// uj: ujęcia z zloz ({src, start, dur, od, tempo, dzwiek, glosnosc, wczesniej}). J-cut liczony jak dotąd w zloz:
// w = min(wczesniej, od, poprzednie.dur - 0,1), działa od 0,02 s.
export function kawalkiDzwieku(uj) {
  const out = [];
  uj.forEach((u, n) => {
    if (!u.dzwiek || u.tempo !== 1) return;
    const w0 = n > 0 ? Math.min(Number(u.wczesniej) || 0, Number(u.od) || 0, uj[n - 1].dur - 0.1) : 0;
    const w = w0 > 0.02 ? w0 : 0;
    out.push({ src: u.src, od: r3((Number(u.od) || 0) - w), start: r3(u.start - w), dur: r3(u.dur + w), vol: Number(u.glosnosc ?? 1) });
  });
  return out;
}

// Argumenty ffmpeg: każdy kawałek przycięty na wejściu, wyciszony na brzegach, ustawiony w czasie i zmiksowany bez normalizacji.
export function komendaSciezki(kawalki, { wyjscie, dlugosc, fade = 0.025 }) {
  const a = ["-y", "-v", "error"];
  const fil = [];
  kawalki.forEach((k, i) => {
    a.push("-ss", String(k.od), "-t", String(k.dur), "-i", k.src);
    const f = Math.min(fade, k.dur / 2);
    fil.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=${f},afade=t=out:st=${r3(k.dur - f)}:d=${f},volume=${k.vol},adelay=${Math.round(k.start * 1000)}:all=1[a${i}]`);
  });
  fil.push(`${kawalki.map((_, i) => `[a${i}]`).join("")}amix=inputs=${kawalki.length}:normalize=0,apad[out]`);
  a.push("-filter_complex", fil.join(";"), "-map", "[out]", "-t", String(dlugosc), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", wyjscie);
  return a;
}

// pomiary: [{src, M: [{t, M}]}] (momentary LUFS co ok. 0,1 s). Ciche odcinki (prog > M > -70: cyfrowa cisza to wyciszony
// mikrofon, nie pomieszczenie) od 1 s, najdłuższe pierwsze, łącznie do `max` s. Poniżej `min` s zwraca to, co jest, jeśli to
// co najmniej 2 s, inaczej [].
export function wybierzCiszeTla(pomiary, { prog = -40, min = 6, max = 10 } = {}) {
  const odc = [];
  for (const p of pomiary || []) {
    let bieg = null;
    const zamknij = () => { if (bieg && bieg.do - bieg.od >= 1 - 1e-9) odc.push(bieg); bieg = null; };
    for (const s of p.M || []) {
      // pierwsze 0,4 s: okno momentary jeszcze niepełne
      const cicho = s.t >= 0.4 && s.M < prog && s.M > -70;
      if (cicho && bieg && s.t - bieg.do <= 0.25) bieg.do = s.t;
      else if (cicho) { zamknij(); bieg = { src: p.src, od: s.t, do: s.t }; }
      else zamknij();
    }
    zamknij();
  }
  odc.sort((x, y) => (y.do - y.od) - (x.do - x.od));
  const wynik = [];
  let suma = 0;
  for (const o of odc) {
    const zostalo = max - suma;
    if (zostalo < 1 - 1e-9) break;
    const dl = Math.min(o.do - o.od, zostalo);
    wynik.push({ src: o.src, od: r3(o.od), do: r3(o.od + dl) });
    suma += dl;
  }
  if (suma < min && suma < 2 - 1e-9) return [];
  return wynik;
}

// Argumenty ffmpeg tła: fragmenty sklejone acrossfade, szew pętli ukryty (koniec przechodzi w początek), aloop do długości
// rolki, wyrównanie do -32 LUFS, krótkie wejście i wyjście.
export function komendaTla(fragmenty, { wyjscie, dlugosc, xf = 0.5 }) {
  const a = ["-y", "-v", "error"];
  const fil = [];
  let L = 0;
  fragmenty.forEach((f, i) => {
    const dl = r3(f.do - f.od);
    a.push("-ss", String(f.od), "-t", String(dl), "-i", f.src);
    fil.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS[f${i}]`);
    L += dl - (i ? xf : 0);
  });
  let cur = "f0";
  for (let i = 1; i < fragmenty.length; i++) { fil.push(`[${cur}][f${i}]acrossfade=d=${xf}[c${i}]`); cur = `c${i}`; }
  const d = r3(Math.min(xf, L / 4));
  fil.push(`[${cur}]asplit[sa][sb]`, `[sa]atrim=0:${d},asetpts=PTS-STARTPTS[pa]`, `[sb]atrim=start=${d},asetpts=PTS-STARTPTS[pb]`);
  const probki = Math.round((L - d) * 48000);
  fil.push(`[pb][pa]acrossfade=d=${d},aloop=loop=-1:size=${probki},atrim=duration=${dlugosc},loudnorm=I=-32:TP=-2:LRA=7,aresample=48000,asetpts=N/SR/TB,afade=t=in:d=0.3,afade=t=out:st=${r3(Math.max(0, dlugosc - 0.3))}:d=0.3,apad[out]`);
  a.push("-filter_complex", fil.join(";"), "-map", "[out]", "-t", String(dlugosc), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", wyjscie);
  return a;
}

// Pomiar głośności nagrań z pamięcią w `cachePlik` (klucz: ścieżka, rozmiar, data zmiany).
function pomiaryNagran(pliki, cachePlik) {
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cachePlik, "utf8")); } catch {}
  let zmiana = false;
  const out = [];
  for (const plik of pliki) {
    const st = fs.statSync(plik);
    const klucz = `${path.resolve(plik)}|${st.size}|${Math.round(st.mtimeMs)}`;
    if (!cache[klucz]) {
      cache[klucz] = ffprobe(plik).hasAudio ? glosnoscMomentary(plik).map((s) => ({ t: r3(s.t), M: Math.round(s.M * 10) / 10 })) : [];
      zmiana = true;
    }
    out.push({ src: plik, M: cache[klucz] });
  }
  if (zmiana) { fs.mkdirSync(path.dirname(cachePlik), { recursive: true }); fs.writeFileSync(cachePlik, JSON.stringify(cache)); }
  return out;
}

// Tło z nagrań: pliki = pełne ścieżki nagrań ujęć. Zwraca pełną ścieżkę wav w katalogAssets albo null (za mało ciszy).
export function tloZNagran({ pliki, katalogAssets, cachePlik, dlugosc }) {
  const fragmenty = wybierzCiszeTla(pomiaryNagran([...new Set(pliki)], cachePlik));
  if (!fragmenty.length) return { plik: null, fragmenty };
  const md5 = crypto.createHash("md5").update(JSON.stringify({ fragmenty, dlugosc: r3(dlugosc), w: 3 })).digest("hex").slice(0, 10);
  const plik = path.join(katalogAssets, `tlo_z_nagran_${md5}.wav`);
  if (!fs.existsSync(plik)) {
    fs.mkdirSync(katalogAssets, { recursive: true });
    // stare wersje tła (inne fragmenty albo długość rolki) nie są już potrzebne
    for (const f of fs.readdirSync(katalogAssets)) if (/^tlo_z_nagran_[0-9a-f]+\.wav$/.test(f)) fs.rmSync(path.join(katalogAssets, f), { force: true });
    const r = uruchom("ffmpeg", komendaTla(fragmenty, { wyjscie: plik, dlugosc: r3(dlugosc) }), { cicho: true, timeout: 5 * 60 * 1000 });
    if (r.code !== 0) { try { fs.rmSync(plik, { force: true }); } catch {} throw new Error(r.stderr.slice(-300)); }
  }
  return { plik, fragmenty };
}
