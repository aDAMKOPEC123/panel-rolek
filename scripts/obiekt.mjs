// Wycinanie dowolnego obiektu w ujęciu (SAM 2, scripts/obiekt.py): klik w brew, paznokieć, pęsetę, urządzenie, dłoń.
//   npm run obiekt -- <projekt> proxy/<klip>.mp4 --x 540 --y 900 --t 1.2 [--od 0] [--do 5] [--id o1]
// Wynik: wyciete/<klip>__<id>.webm (obiekt z przezroczystym tłem) + kompozycja/obiekty/<id>.json (środek, pole, ramka
// w każdej klatce). Ok. 0,5 s na klatkę na CPU (5 s ujęcia = ok. 1,5 min). Klik w ŚRODEK obiektu, nie na krawędzi:
// przy cienkich rzeczach (pęseta, końcówka urządzenia) punkt na granicy dwóch części daje raz jedną, raz drugą.
// Użycie w rolka.json (ujęcie): "obiekty": [{ "id": "o1", "efekt": "reflektor|poswiata|tekst_za", "tekst": "...",
//   "tekst_y": 600, "start": s od początku ujęcia, "czas": s }], a ozdoby: "sledzenie": [{ "obiekt": "o1", "element": "kolko" }].
import fs from "node:fs";
import path from "node:path";
import { ROOT, blad, ok, info, uwaga, znajdzProjekt, uruchom, ffprobe, pythonSam } from "./lib.mjs";
import { przedmiotZeSlowa } from "./katalog-funkcji.mjs";

const args = process.argv.slice(2);
const flaga = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d; };
let X = Number(flaga("--x")), Y = Number(flaga("--y"));
const T = Number(flaga("--t", 0));
const TEKST = flaga("--tekst", null);
const OD = flaga("--od", null), DO = flaga("--do", null);
const id = String(flaga("--id", "o" + Date.now().toString(36))).replace(/[^\w-]/g, "");
const [pArg, plikArg] = args.filter((a) => !a.startsWith("--"));
const proj = znajdzProjekt(pArg);
if (!plikArg || ((!isFinite(X) || !isFinite(Y)) && !TEKST)) blad("Podaj klip i punkt albo słowo.", "npm run obiekt -- <projekt> proxy/M3.mp4 --x 540 --y 900 --t 1.2   albo   --tekst \"pęseta\" --t 1.2");
const src = path.join(proj, plikArg);
if (!fs.existsSync(src)) blad(`Nie ma pliku ${plikArg}.`, "Ścieżka względem folderu rolki.");

// SAM 3 (scripts/sam3_wskaz.py): obiekt wskazany słowem. SAM 3 rozumie angielskie pojęcia, więc częste nazwy z gabinetu tłumaczymy.
const SLOWNIK = {
  "pęseta": "tweezers", peseta: "tweezers", brew: "eyebrow", brwi: "eyebrow", "rzęsy": "eyelashes", rzesy: "eyelashes", oko: "eye", oczy: "eye",
  usta: "lips", twarz: "face", stopa: "foot", stopy: "foot", "paznokieć": "nail", paznokiec: "nail", paznokcie: "nail", "dłoń": "hand", dlon: "hand", "ręka": "hand", reka: "hand",
  "wkładka": "insole", wkladka: "insole", but: "shoe", buty: "shoe", "pędzel": "brush", pedzel: "brush", szczoteczka: "brush", grzebyk: "comb",
  "głowica": "handpiece", glowica: "handpiece", "urządzenie": "device", urzadzenie: "device", "słoiczek": "jar", sloiczek: "jar", butelka: "bottle",
  krem: "cream jar", serum: "serum bottle", "rękawiczka": "glove", rekawiczka: "glove", frezarka: "nail drill", pilnik: "nail file", lusterko: "mirror", telefon: "phone",
};
if ((!isFinite(X) || !isFinite(Y)) && TEKST) {
  const pojecie = SLOWNIK[TEKST.trim().toLowerCase()] || przedmiotZeSlowa(TEKST)?.pojecie || TEKST.trim();
  info(`SAM 3: szukam „${pojecie}” w ${T} s…`);
  const S = pythonSam();
  const w = uruchom(S.py, ["-X", "utf8", path.join(ROOT, "scripts", "sam3_wskaz.py"), src, String(T), pojecie], { cicho: true, env: S.env, timeout: 20 * 60 * 1000 });
  const urz = (w.stderr.match(/SAM3 urządzenie: (.+)/) || [])[1];
  if (urz) info(`SAM 3 liczy na: ${urz.trim()}`);
  let d = null;
  try { d = JSON.parse(w.stdout.trim().split(/\r?\n/).pop()); } catch {}
  if (!d) blad("SAM 3 nie zadziałał.", (w.stderr || w.stdout).trim().split("\n").slice(-2).join(" "));
  if (d.blad) blad(d.blad, "Bez SAM 3 podaj punkt: --x --y (albo w panelu „Wskaż obiekt” i klik w kadr).");
  const sk = 1080 / (d.szer || 1080);
  X = Math.round(d.x * sk); Y = Math.round(d.y * sk);
  ok(`SAM 3: „${pojecie}” w punkcie ${X}, ${Y} (pewność ${Math.round(d.pewnosc * 100)}%${d.ile > 1 ? `, wystąpień ${d.ile}: biorę najpewniejsze` : ""})`);
}
const m = ffprobe(src);
const od = Math.max(0, Number(OD ?? 0)), doo = Math.min(m.duration, Number(DO ?? m.duration));
const base = path.basename(plikArg).replace(/\.[^.]+$/, "");
const webm = path.join(proj, "wyciete", `${base}__${id}.webm`), js = path.join(proj, "kompozycja", "obiekty", `${id}.json`);
fs.mkdirSync(path.dirname(webm), { recursive: true });
fs.mkdirSync(path.dirname(js), { recursive: true });
info(`Obiekt ${id}: śledzę ${(doo - od).toFixed(1)} s${pythonSam().srodowisko ? "" : ` (ok. ${Math.ceil((doo - od) * 30 * 0.5 / 60)} min na procesorze)`} ...`);
const py = process.platform === "win32" ? "python" : "python3";
const SAM = pythonSam(); // SAM 2 w środowisku z kartą graficzną, gdy jest (npm run instaluj-sam)
const r = uruchom(SAM.py, ["-X", "utf8", path.join(ROOT, "scripts", "obiekt.py"), src, webm, js, "--x", String(X), "--y", String(Y), "--t", String(T), "--od", String(od), "--do", String(doo)], { cicho: true, env: SAM.env, timeout: 60 * 60 * 1000 });
const urz2 = (r.stderr.match(/SAM2 urządzenie: (.+)/) || [])[1];
if (urz2) info(`SAM 2 liczył na: ${urz2.trim()}`);
if (r.code !== 0) blad("Wycinanie obiektu się nie udało.", (r.stderr || r.stdout).trim().split("\n").slice(-3).join(" "));
const d = JSON.parse(fs.readFileSync(js, "utf8"));
d.src = plikArg; d.plik = path.relative(proj, webm).split(path.sep).join("/");
fs.writeFileSync(js, JSON.stringify(d));
// Kontury przedmiotu (scripts/kontur.py): obrys rysowany na żywo i przejście przez kształt przedmiotu.
const rk = uruchom(py, ["-X", "utf8", path.join(ROOT, "scripts", "kontur.py"), webm, js], { cicho: true, timeout: 10 * 60 * 1000 });
if (rk.code !== 0) uwaga("Kontur przedmiotu się nie policzył (obrys i przejście przez kształt nie zadziałają): " + (rk.stderr || "").trim().split("\n").pop());
const proc = Math.round(d.pokrycie * 100);
ok(`${d.plik}: obiekt w ${proc}% klatek (${d.klatki.length} klatek)`);
if (proc < 70) uwaga("Obiekt często ginie (zasłonięty, wyjechał z kadru). Efekt pokaże się tylko tam, gdzie jest. Spróbuj kliknąć w środek obiektu albo w innej chwili.");
const pola = d.klatki.filter((k) => k.ok).map((k) => k.pole);
if (pola.length && Math.max(...pola) > 0.35) uwaga("Maska zajmuje ponad 1/3 kadru: może złapała tło albo całą postać. Kliknij dokładniej w sam obiekt.");
