// Szybka kontrola jednego wgranego nagrania względem materiału ze scenariusza (lokalnie, bez Claude, kilka sekund):
// pion, długość względem planu, jasność, przepalenia, ostrość, dźwięk przy mowie. Wynik wraca w odpowiedzi wgrywania
// (panel i telefon), więc prowadząca może dograć ujęcie, zanim klientka wyjdzie. Zapis: kompozycja/kontrola-nagran.json.
// Asynchronicznie (spawn), żeby serwer panelu nie stał w czasie pomiaru.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { ROOT, IS_WIN, zapiszJSONAtomowo } from "./lib.mjs";

const PROGI = { ciemne: 60, przepalone: 8, nieostre: 12, krotsze: 0.7 };
const ZDJ = /\.(jpe?g|png|webp|heic)$/i;

function proces(cmd, args, timeout = 120_000) {
  return new Promise((ok) => {
    let out = "", err = "";
    const p = spawn(cmd, args, { windowsHide: true });
    const t = setTimeout(() => p.kill(), timeout);
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => { clearTimeout(t); ok({ code: -1, out, err: err + e.message }); });
    p.on("close", (code) => { clearTimeout(t); ok({ code, out, err }); });
  });
}

// "4 s", "3-5 s", "ok. 6 s" -> najmniejsza liczba sekund z planu
export function planowanyCzas(czas) {
  const m = String(czas ?? "").replace(",", ".").match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** Czysta ocena miar -> uwagi po polsku (do testów i do panelu). */
export function uwagiNagrania({ pion, dlugosc, jasnosc, przepalenia, ostrosc, maAudio, zdjecie }, material = {}) {
  const u = [];
  if (pion === false) u.push("nagranie jest poziome: rolka jest pionowa, obraz zostanie mocno przycięty (lepiej nagrać w pionie)");
  const plan = planowanyCzas(material.czas);
  if (!zdjecie && plan && dlugosc && dlugosc < plan * PROGI.krotsze) u.push(`za krótkie: ${dlugosc.toFixed(1)} s, w planie ${plan} s (nagraj z zapasem przed i po akcji)`);
  if (jasnosc != null && jasnosc < PROGI.ciemne) u.push("za ciemne: dołóż światła (okno, lampa) albo podejdź bliżej źródła");
  if (przepalenia != null && przepalenia > PROGI.przepalone) u.push("przepalone jasne miejsca: odsuń lampę albo zmniejsz jasność w aparacie");
  if (ostrosc != null && ostrosc < PROGI.nieostre) u.push("nieostre albo poruszone: oprzyj telefon i stuknij w ekran na detalu");
  if (!zdjecie && material.typ === "mowa" && maAudio === false) u.push("brak dźwięku, a to nagranie z mową: sprawdź mikrofon");
  return u;
}

export async function kontrolaNagrania(proj, plikRel, material = {}) {
  const plik = path.join(proj, plikRel);
  const zdjecie = ZDJ.test(plik);
  const miary = { zdjecie };
  const pr = await proces("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height:stream_side_data=rotation", "-of", "json", plik], 30_000);
  try {
    const j = JSON.parse(pr.out);
    const v = j.streams?.find((s) => s.codec_type === "video");
    const rot = Math.abs(Number(v?.side_data_list?.find((d) => d.rotation != null)?.rotation || 0)) % 180 === 90;
    if (v?.width && v?.height) miary.pion = rot ? v.width > v.height : v.height > v.width;
    miary.dlugosc = Number(j.format?.duration) || null;
    miary.maAudio = j.streams?.some((s) => s.codec_type === "audio") ?? null;
  } catch {}
  const kat = fs.mkdtempSync(path.join(os.tmpdir(), "kontrola-nagrania-"));
  try {
    const r = await proces(IS_WIN ? "python" : "python3", ["-X", "utf8", path.join(ROOT, "scripts", "rozpoznaj_klatki.py"), kat, plik]);
    const m = JSON.parse(r.out.trim().split(/\r?\n/).pop() || "[]")[0];
    if (m) Object.assign(miary, { jasnosc: m.jasnosc, przepalenia: m.przepalenia, ostrosc: m.ostrosc, ...(miary.pion == null && m.pion != null ? { pion: m.pion } : {}) });
  } catch {} finally { fs.rmSync(kat, { recursive: true, force: true }); }
  const wynik = { data: new Date().toISOString(), material: material.id || null, miary, uwagi: uwagiNagrania(miary, material) };
  const zapis = path.join(proj, "kompozycja", "kontrola-nagran.json");
  let wszystkie = {};
  try { wszystkie = JSON.parse(fs.readFileSync(zapis, "utf8")); } catch {}
  wszystkie[plikRel.replace(/\\/g, "/")] = wynik;
  fs.mkdirSync(path.dirname(zapis), { recursive: true });
  zapiszJSONAtomowo(zapis, wszystkie);
  return wynik;
}
