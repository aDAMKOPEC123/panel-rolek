// Usuwanie przedmiotu z kadru (butelka, kabel, chusteczki, opakowanie): klik w przedmiot, SAM 2 śledzi go przez ujęcie,
// LaMa zamalowuje puste miejsce tłem (scripts/obiekt.py --tylko-maski + scripts/usun_przedmiot.py).
//   npm run usun-przedmiot -- <projekt> proxy/<klip>.mp4 --x 540 --y 900 --t 1.2 [--od 0] [--do 5] [--id p1]
//                             [--metoda auto|plansza|klatki] [--podmien]
// Ujęcie ze statywu: jedna zamalowana „plansza” wklejana w każdą klatkę (bez migotania). Kamera z ręki: każda klatka
// osobno (może lekko migotać, ostrzeżenie). Bez modelu LaMa (narzedzia/lama, panel > Modele AI) zamalowuje OpenCV.
// Wynik: proxy/<klip>_bez_<id>.mp4 (dźwięk bez zmian) + proxy/<klip>_bez_<id>.json.
// --podmien: ujęcia i przebitki z tym klipem w rolka.json przechodzą na nowy plik (czas się nie zmienia).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, IS_WIN, blad, ok, info, uwaga, znajdzProjekt, uruchom, ffprobe, pythonSam } from "./lib.mjs";

/** Podmienia src w ujęciach i przebitkach rolka.json. Zwraca liczbę podmian. */
export function podmienZrodlo(rolka, z, na) {
  let n = 0;
  for (const u of rolka.ujecia || []) {
    if (u.src === z) { u.src = na; n++; }
    for (const pb of Array.isArray(u.przebitki) ? u.przebitki : []) if (pb?.src === z) { pb.src = na; n++; }
  }
  return n;
}

/** Ostrzeżenia po usunięciu przedmiotu (wynik usun_przedmiot.py + pokrycie maski SAM). */
export function uwagiUsuwania(w, pokrycie) {
  const u = [];
  if (w.metoda === "klatki") u.push("Kamera była w ruchu: każda klatka zamalowana osobno, tło może lekko migotać. Sprawdź podgląd, najlepiej działa ujęcie ze statywu.");
  if (w.model === "opencv") u.push("Bez modelu LaMa zamalowałam prostym filtrem (przy większych rzeczach zostaje rozmyta plama). Pobierz „Usuwanie przedmiotów (LaMa)” w panelu > Modele AI.");
  if (pokrycie < 0.7) u.push(`Przedmiot złapany tylko w ${Math.round(pokrycie * 100)}% klatek (zasłonięty, wyjechał z kadru). Tam, gdzie zgubiony, zostaje widoczny. Kliknij w środek przedmiotu albo w innej chwili.`);
  return u;
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const args = process.argv.slice(2);
  const flaga = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d; };
  const X = Number(flaga("--x")), Y = Number(flaga("--y")), T = Number(flaga("--t", 0));
  const OD = flaga("--od", null), DO = flaga("--do", null);
  const METODA = flaga("--metoda", "auto");
  const id = String(flaga("--id", "p" + Date.now().toString(36))).replace(/[^\w-]/g, "");
  const podmien = args.includes("--podmien");
  const [pArg, plikArg] = args.filter((a) => !a.startsWith("--"));
  const proj = znajdzProjekt(pArg);
  if (!plikArg || !isFinite(X) || !isFinite(Y)) blad("Podaj klip i punkt na przedmiocie.", "npm run usun-przedmiot -- <projekt> proxy/M3.mp4 --x 540 --y 900 --t 1.2");
  if (!["auto", "plansza", "klatki"].includes(METODA)) blad(`Nieznana metoda ${METODA}.`, "auto, plansza (statyw) albo klatki (kamera z ręki)");
  const src = path.join(proj, plikArg);
  if (!fs.existsSync(src)) blad(`Nie ma pliku ${plikArg}.`, "Ścieżka względem folderu rolki, np. proxy/IMG_0002.mp4");
  const m = ffprobe(src);
  const od = Math.max(0, Number(OD ?? 0)), doo = Math.min(m.duration, Number(DO ?? m.duration));
  const base = path.parse(plikArg).name;
  const outRel = path.join(path.dirname(plikArg), `${base}_bez_${id}.mp4`).split(path.sep).join("/");
  const out = path.join(proj, outRel);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "usun-"));
  try {
    const SAM = pythonSam();
    info(`Przedmiot ${id}: śledzę ${(doo - od).toFixed(1)} s${SAM.srodowisko ? "" : ` (ok. ${Math.ceil((doo - od) * 30 * 0.5 / 60)} min na procesorze)`} ...`);
    const npz = path.join(tmp, "maski.npz"), mj = path.join(tmp, "maski.json");
    let r = uruchom(SAM.py, ["-X", "utf8", path.join(ROOT, "scripts", "obiekt.py"), src, npz, mj, "--tylko-maski", "--x", String(X), "--y", String(Y), "--t", String(T), "--od", String(od), "--do", String(doo)], { cicho: true, env: SAM.env, timeout: 60 * 60 * 1000 });
    if (r.code !== 0 || !fs.existsSync(npz)) blad("Śledzenie przedmiotu się nie udało.", (r.stderr || r.stdout).trim().split("\n").slice(-3).join(" "));
    const pokrycie = JSON.parse(fs.readFileSync(mj, "utf8")).pokrycie;
    if (pokrycie === 0) blad("SAM 2 nie znalazł przedmiotu w tym punkcie.", "Kliknij w środek przedmiotu, w chwili, gdy dobrze go widać.");
    info("Zamalowuję tło ...");
    const bezDzw = path.join(tmp, "obraz.mp4"), wj = path.join(tmp, "wynik.json");
    r = uruchom(IS_WIN ? "python" : "python3", ["-X", "utf8", path.join(ROOT, "scripts", "usun_przedmiot.py"), src, npz, bezDzw, wj, "--metoda", METODA], { cicho: true, timeout: 3 * 60 * 60 * 1000 });
    if (r.code !== 0 || !fs.existsSync(bezDzw)) blad("Zamalowanie się nie udało.", (r.stderr || r.stdout).trim().split("\n").slice(-3).join(" "));
    const w = JSON.parse(fs.readFileSync(wj, "utf8"));
    // dźwięk 1:1 z oryginału
    const f = uruchom("ffmpeg", ["-hide_banner", "-v", "error", "-y", "-i", bezDzw, "-i", src, "-map", "0:v:0", "-map", "1:a:0?", "-c", "copy", "-shortest", "-movflags", "+faststart", out], { cicho: true });
    if (f.code !== 0) blad("Składanie z dźwiękiem się nie udało.", f.stderr.slice(-300));
    const opis = { zrodlo: plikArg, id, klik: { x: X, y: Y, t: T }, od, do: doo, pokrycie, ...w, data: new Date().toISOString() };
    fs.writeFileSync(out.replace(/\.mp4$/, ".json"), JSON.stringify(opis, null, 1) + "\n", "utf8");
    ok(`${outRel}: przedmiot usunięty w ${w.zamalowane} klatkach (${w.metoda === "plansza" ? "statyw, jedna plansza tła" : "kamera z ręki, klatka po klatce"}, ${w.model === "lama" ? "LaMa" : "OpenCV"})`);
    for (const u of uwagiUsuwania(w, pokrycie)) uwaga(u);
    if (podmien) {
      const rj = path.join(proj, "kompozycja", "rolka.json");
      if (!fs.existsSync(rj)) uwaga("Brak rolka.json, nic nie podmieniam.");
      else {
        const rolka = JSON.parse(fs.readFileSync(rj, "utf8"));
        const n = podmienZrodlo(rolka, plikArg, outRel);
        fs.writeFileSync(rj, JSON.stringify(rolka, null, 2) + "\n", "utf8");
        ok(`Podmieniono w rolka.json: ${n}`);
      }
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
