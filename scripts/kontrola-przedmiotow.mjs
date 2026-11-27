// Kontrola przedmiotów po wgraniu: czy na nagraniu WIDAĆ przedmiot, którego wymaga materiał ze scenariusza
// (wkładka, pęseta, krem…). Druga część szybkiej kontroli nagrania (scripts/kontrola-nagrania.mjs): ta jest wolniejsza
// (SAM 3, na karcie ok. 20 s z wczytaniem modelu, na procesorze ok. 1-2 min), więc serwer panelu puszcza ją w tle po kolei,
// a panel i telefon dopytują o wynik. Zapis: kompozycja/kontrola-nagran.json -> [plik].przedmioty + uwagi.
//   node scripts/kontrola-przedmiotow.mjs <projekt> raw/M3_x.mp4 [--material M3]
// Przedmioty materiału: PRZEDMIOTY (katalog-funkcji.mjs) z tekstów o obrazie: opis, jak, nazwa pliku materiału oraz
// co widać i napis na ekranie w scenach, które go używają (mowa i teleprompter nie: o czym się mówi, nie musi być w kadrze). Bez takich słów = nic nie sprawdza.
// Klatki co 1 s (maks. 12) na karcie / co 2 s (maks. 4) na procesorze; widać = pewność >= 0,4 (jak w obiekty-auto).
// Wyłączasz: config.json -> sam.kontrola: false.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, znajdzProjekt, zapiszJSONAtomowo, wczytajConfig } from "./lib.mjs";
import { przedmiotZeSlowa } from "./katalog-funkcji.mjs";

const czytaj = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
export const PLIK_KONTROLI = (proj) => path.join(proj, "kompozycja", "kontrola-nagran.json");
const PROG = 0.4, MIN_S = 1.5;

/** Przedmioty, które materiał mid ma pokazać: [{ pojecie, nazwa }] (czysta funkcja na scenariusz.json). */
export function wymaganePrzedmioty(P, mid) {
  const m = (P?.materialy || []).find((x) => String(x?.id).toUpperCase() === String(mid || "").toUpperCase());
  if (!m) return [];
  // tylko teksty o OBRAZIE: przedmiot wymieniony w mowie nie musi być w kadrze (skan stopy, a w mowie „wkładka”)
  const teksty = [m.opis, m.jak, m.co, m.nazwa, m.nazwa_pliku];
  for (const s of P?.scenariusz || []) if (s && (s.material === m.id || s.przebitka === m.id)) teksty.push(s.co_widac, s.na_ekranie);
  const z = new Map();
  for (const slowo of teksty.filter(Boolean).join(" ").replace(/_/g, " ").split(/[^\p{L}]+/u)) {
    const p = przedmiotZeSlowa(slowo);
    if (p && !z.has(p.pojecie)) z.set(p.pojecie, { pojecie: p.pojecie, nazwa: p.nazwa });
  }
  return [...z.values()].slice(0, 4);
}

/** Czy w ogóle sprawdzać (szybko, bez Pythona): wagi SAM 3, config, przedmioty w materiale. */
export function czySprawdzac(proj, mid) {
  let cfg = {};
  try { cfg = wczytajConfig(); } catch {}
  if (cfg.sam?.kontrola === false) return [];
  if (!fs.existsSync(path.join(ROOT, "narzedzia", "sam3", "sam3.pt"))) return [];
  return wymaganePrzedmioty(czytaj(path.join(proj, "scenariusz.json")), mid);
}

/** Zapis wpisu kontroli (czyta plik tuż przed zapisem: szybka kontrola innego pliku mogła go właśnie zmienić). */
export function zapiszWpis(proj, plikRel, zmien) {
  const plik = PLIK_KONTROLI(proj), klucz = plikRel.replace(/\\/g, "/");
  const wszystkie = czytaj(plik, {}) || {};
  wszystkie[klucz] = zmien({ ...(wszystkie[klucz] || {}) });
  fs.mkdirSync(path.dirname(plik), { recursive: true });
  zapiszJSONAtomowo(plik, wszystkie);
  return wszystkie[klucz];
}

/** Czysta ocena mapy -> { widac: {nazwa: {klatki, z, s, max}}, uwagi: [...] }. */
export function ocenaPrzedmiotow(mapa, wymagane) {
  const widac = {}, uwagi = [];
  const krok = mapa?.krok || 1, n = mapa?.klatki?.length || 0;
  for (const { pojecie, nazwa } of wymagane) {
    const k = (mapa?.klatki || []).filter((x) => x.w.some((w) => w.p === pojecie && w.c >= PROG)).length;
    const max = Math.max(0, ...(mapa?.klatki || []).flatMap((x) => x.w.filter((w) => w.p === pojecie).map((w) => w.c)));
    widac[nazwa] = { klatki: k, z: n, s: Math.round(k * krok * 10) / 10, max: Math.round(max * 100) / 100 };
    if (!k) uwagi.push(`brak w kadrze (${nazwa}): pokaż przedmiot wyraźnie przez co najmniej 2 s, bliżej i bez zasłaniania ręką`);
    else if (n >= 3 && k * krok < MIN_S) uwagi.push(`krótko w kadrze (${nazwa}, ok. ${Math.max(1, Math.round(k * krok))} s): przytrzymaj przedmiot w kadrze co najmniej 2 s`);
  }
  return { widac, uwagi };
}

export async function kontrolaPrzedmiotow(proj, plikRel, mid) {
  const wymagane = czySprawdzac(proj, mid);
  if (!wymagane.length) return null;
  const { zbudujMape, wczytajMape } = await import("./mapa-przedmiotow.mjs");
  const nazwy = wymagane.map((w) => w.nazwa);
  zapiszWpis(proj, plikRel, (e) => ({ ...e, przedmioty: { stan: "w_trakcie", wymagane: nazwy, od: new Date().toISOString() } }));
  const t0 = Date.now();
  let w;
  try {
    w = zbudujMape(proj, { klip: plikRel, dodatkowe: wymagane.map((x) => x.pojecie), tylko: true, gestosc: { gpu: [1, 12], cpu: [2, 4] }, log: () => {} });
  } catch (e) { w = { pominieto: true, powod: e.message.slice(0, 200) }; }
  if (w.pominieto || w.bledy?.length) {
    return zapiszWpis(proj, plikRel, (e) => ({ ...e, przedmioty: { stan: "pominieto", wymagane: nazwy, powod: w.powod || w.bledy[0] } })).przedmioty;
  }
  const { widac, uwagi } = ocenaPrzedmiotow(wczytajMape(proj, plikRel), wymagane);
  const czas_s = Math.round((Date.now() - t0) / 100) / 10;
  return zapiszWpis(proj, plikRel, (e) => ({
    ...e,
    uwagi: [...(e.uwagi || []).filter((u) => !/^(brak w kadrze|krótko w kadrze) \(/.test(u)), ...uwagi],
    przedmioty: { stan: "gotowe", wymagane: nazwy, widac, uwagi, czas_s, urzadzenie: w.urzadzenie },
  })).przedmioty;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--material");
  const mid = i >= 0 ? args.splice(i, 2)[1] : null;
  try {
    const proj = znajdzProjekt(args[0]);
    const rel = String(args[1] || "").replace(/\\/g, "/");
    if (!rel || !fs.existsSync(path.join(proj, rel))) throw new Error("Podaj plik względem rolki, np. raw/M3_x.mp4.");
    const m = mid || path.basename(rel).match(/^(M\d+)[_.]/i)?.[1];
    if (!m) throw new Error("Nie wiem, który to materiał: podaj --material M3 albo nazwę pliku z prefiksem M<n>_.");
    const w = await kontrolaPrzedmiotow(proj, rel, m.toUpperCase());
    if (!w) console.log("· Materiał nie wymaga przedmiotów (albo kontrola wyłączona / brak wag SAM 3).");
    else if (w.stan === "pominieto") console.log(`· Kontrola przedmiotów pominięta: ${w.powod}`);
    else {
      for (const [n, x] of Object.entries(w.widac)) console.log(`${x.klatki ? "✓" : "!"} ${n}: widać w ${x.klatki} z ${x.z} klatek (ok. ${x.s} s, maks. ${Math.round(x.max * 100)}%)`);
      for (const u of w.uwagi) console.log(`! ${u}`);
      console.log(`  ${w.czas_s} s`);
    }
  } catch (e) {
    console.error("✗ BŁĄD: " + e.message);
    process.exitCode = 1;
  }
}
