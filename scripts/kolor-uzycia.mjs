// Zbieranie użyć klipów wideo z rolki dla `kolor.mjs` (czysta logika, testowalna).
// Ujęcia: zakres od..do. Przebitki ujęcia: zakres od..od+czas*tempo.
import path from "node:path";

const bazowa = (s) => String(s).replace(/_kolor\.mp4$/, ".mp4");

/**
 * @param rolka   zawartość rolka.json
 * @param opcje   { tylko: string[]|null, wzor: string|null, istnieje: (relPath)=>boolean, rozsz: RegExp }
 * @returns Map<plik, {plik, zakresy:[[od,do|null]]}>
 * Gdy `tylko` podane: mierzone są tylko te klipy oraz wzór (wzór jest tylko mierzony, korekta dotyczy `tylko`).
 */
export function uzyciaKlipow(rolka, { tylko = null, wzor = null, istnieje = () => true, rozsz = /\.(mp4|mov|m4v|webm)$/i } = {}) {
  const dozwolone = tylko ? new Set([...tylko.map(bazowa), ...(wzor ? [bazowa(wzor)] : [])].map((s) => path.posix.normalize(s.replace(/\\/g, "/")))) : null;
  const uzycia = new Map();
  const dodaj = (src, od, do_) => {
    if (!src || !rozsz.test(src)) return;
    const baza = bazowa(src);
    const rel = istnieje(baza) ? baza : src;
    if (!istnieje(rel)) return;
    const k = path.posix.normalize(rel.replace(/\\/g, "/"));
    if (dozwolone && !dozwolone.has(k)) return;
    const e = uzycia.get(k) || { plik: k, zakresy: [] };
    e.zakresy.push([od, do_]);
    uzycia.set(k, e);
  };
  for (const u of rolka.ujecia || []) {
    dodaj(u.src, Number(u.od || 0), u.do != null ? Number(u.do) : null);
    for (const p of u.przebitki || []) {
      const od = Number(p.od || 0);
      dodaj(p.src, od, od + Number(p.czas || 0) * (Number(p.tempo) || 1));
    }
  }
  return uzycia;
}
