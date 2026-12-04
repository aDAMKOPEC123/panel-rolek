// Wspólne pomiary jakości klipów (vlog i vlog naturalny): godzina nagrania, próbki obrazu i dźwięku,
// ocena próbki na tle dnia, wykrywanie mowy, wybór najlepszych okien.
import fs from "node:fs";
import { uruchom, ffprobe } from "./lib.mjs";

const sr = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
const r3 = (x) => Math.round(x * 1000) / 1000;

export function godzinaNagrania(plik) {
  const r = uruchom("ffprobe", ["-v", "error", "-show_entries", "format_tags:stream_tags", "-of", "json", plik], { cicho: true });
  let tagi = {};
  try { const j = JSON.parse(r.stdout); tagi = { ...(j.streams || []).reduce((a, s) => ({ ...a, ...(s.tags || {}) }), {}), ...(j.format?.tags || {}) }; } catch {}
  // iPhone: com.apple.quicktime.creationdate ma czas lokalny z przesunięciem (najlepsze); creation_time jest w UTC.
  const apple = tagi["com.apple.quicktime.creationdate"];
  if (apple) { const m = apple.match(/(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})/); if (m) return { data: m[1], min: Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 60, zrodlo: "telefon" }; }
  const ct = tagi.creation_time;
  if (ct && !/^1970|^1904/.test(ct)) { const d = new Date(ct); return { data: d.toISOString().slice(0, 10), min: d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60, zrodlo: "telefon" }; }
  const d = fs.statSync(plik).mtime;
  return { data: d.toISOString().slice(0, 10), min: d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60, zrodlo: "plik" };
}

function seria(plik, vf, klucze) {
  const r = uruchom("ffmpeg", ["-hide_banner", "-nostats", "-i", plik, "-an", "-vf", vf + ",metadata=print:file=-", "-f", "null", "-"], { cicho: true, timeout: 10 * 60 * 1000 });
  const out = [];
  let cur = null;
  for (const l of r.stdout.split(/\r?\n/)) {
    const t = l.match(/pts_time:([\d.]+)/);
    if (t) { cur = { t: Number(t[1]) }; out.push(cur); continue; }
    for (const [k, nazwa] of klucze) if (cur && l.startsWith(k + "=")) cur[nazwa] = Number(l.slice(k.length + 1));
  }
  return out;
}

// Głośność momentary (LUFS) w czasie (nie to samo co lib.mjs glosnosc: całkowita).
export function glosnoscMomentary(plik) {
  const r = uruchom("ffmpeg", ["-hide_banner", "-nostats", "-i", plik, "-vn", "-af", "ebur128=metadata=1,ametadata=print:key=lavfi.r128.M:file=-", "-f", "null", "-"], { cicho: true, timeout: 10 * 60 * 1000 });
  const out = []; let t = null;
  for (const l of r.stdout.split(/\r?\n/)) { const a = l.match(/pts_time:([\d.]+)/); if (a) t = Number(a[1]); const b = l.match(/lavfi\.r128\.M=(-?[\d.]+)/); if (b && t != null) out.push({ t, M: Number(b[1]) }); }
  return out;
}

// Próbki co `krok` s: {t, blur, y (jasność), ruch, M (głośność momentary LUFS)}.
export function probkiKlipu(plik, { krok = 0.25 } = {}) {
  const m = ffprobe(plik);
  const obraz = seria(plik, `fps=${1 / krok},scale=270:480,blurdetect=block_width=32:block_height=32,signalstats`, [["lavfi.blur", "blur"], ["lavfi.signalstats.YAVG", "y"]]);
  const ruch = seria(plik, `fps=${1 / krok},scale=180:320,tblend=all_mode=difference,signalstats`, [["lavfi.signalstats.YAVG", "d"]]);
  const glos = m.hasAudio ? glosnoscMomentary(plik) : [];
  return obraz.map((o, i) => {
    const d = ruch[i]?.d ?? 0;
    const g = glos.filter((x) => x.t >= o.t && x.t < o.t + krok).map((x) => x.M);
    return { t: o.t, blur: o.blur ?? 5, y: o.y ?? 120, ruch: d, M: g.length ? Math.max(...g) : -120 };
  });
}

// Progi względne: nieostrość i ruch oceniamy na tle całego dnia (telefony różnią się skalą).
export function medianyDnia(probki) {
  const m = (klucz, dom) => (probki.length ? [...probki].sort((a, b) => a[klucz] - b[klucz])[probki.length >> 1][klucz] : dom);
  return { blur: m("blur", 5), ruch: m("ruch", 3) };
}

export function ocenaProbki(p, med) {
  let s = 1;
  s -= Math.max(0, (p.blur - med.blur) / Math.max(1, med.blur)) * 0.8; // nieostrość
  if (p.y < 60) s -= (60 - p.y) / 60; // ciemno
  if (p.y > 225) s -= 0.4; // przepalone
  const r = p.ruch / Math.max(1, med.ruch);
  s += r > 0.3 && r < 2.5 ? 0.25 : 0; // trochę ruchu = życie w kadrze
  if (r > 4) s -= Math.min(0.8, (r - 4) * 0.15); // szarpanie / machanie telefonem
  return s;
}

// Mowa: większość próbek głośna (> -30 LUFS momentary) przez co najmniej 2 s.
export function czyMowa(probki, krok = 0.25) {
  const glosne = probki.map((p) => p.M > -30);
  let najdl = { a: 0, b: 0 }, a = null;
  glosne.forEach((g, i) => { if (g && a == null) a = i; if ((!g || i === glosne.length - 1) && a != null) { const b = g ? i : i - 1; if (b - a > najdl.b - najdl.a) najdl = { a, b }; a = null; } });
  const mowaS = (najdl.b - najdl.a + 1) * krok;
  return { mowa: mowaS >= 2 && glosne.filter(Boolean).length / glosne.length > 0.45, mowaS };
}

// Do `ile` nienachodzących okien o długości `max` (krótszy klip: całość, byle ≥ `min`), od najlepszego.
export function najlepszeOkna(probki, med, { ile = 3, min = 1.2, max = 4, krok = 0.25 } = {}) {
  const n = Math.min(Math.max(1, Math.round(max / krok)), probki.length);
  if (!probki.length || n * krok < min - 1e-9) return [];
  const oceny = probki.map((p) => ocenaProbki(p, med));
  const kand = [];
  for (let i = 0; i + n <= probki.length; i++) kand.push({ i, s: sr(oceny.slice(i, i + n)) });
  const wynik = [];
  const zajete = [];
  for (const c of [...kand].sort((x, y) => y.s - x.s || x.i - y.i)) {
    if (wynik.length >= ile) break;
    if (zajete.some((i) => Math.abs(i - c.i) < n)) continue;
    zajete.push(c.i);
    const od = r3(probki[c.i].t);
    wynik.push({ od, do: r3(od + n * krok), ocena: Math.round(c.s * 100) / 100 });
  }
  return wynik;
}
