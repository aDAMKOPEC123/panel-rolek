// Czyste reguły lektora vloga (bez dostępu do dysku), wydzielone z panel/server.mjs, żeby dało się je testować.

// audio/lektor.<rozszerzenie> (bieżący plik), nazwa z datą nie pasuje (lektor.poprzedni-... ma myślnik)
export const NAZWA_LEKTORA = /^lektor\.([a-z0-9]+)$/i;
// kopia poprzedniego: lektor.poprzedni-RRRRMMDD-HHMMSS[-N].<rozszerzenie>
export const NAZWA_KOPII = /^lektor\.poprzedni-\d{8}-\d{6}(-\d+)?\.[a-z0-9]+$/i;

// Czy zadanie w tle to trwający skrypt `lektor` tego projektu w tej firmie.
export function czyZadanieLektora(z, projekt, firma) {
  if (!z || z.koniec || z.firma !== firma || !/^lektor\s/.test(z.opis || "")) return false;
  return z.projekt === projekt || z.opis === `lektor ${projekt}`;
}

// Które kopie skasować: zostaje `ile` najnowszych (mtime, przy remisie nazwa malejąco). pliki = [{ n, t }]
export function kopieDoUsuniecia(pliki, ile = 5) {
  return pliki.filter((k) => NAZWA_KOPII.test(k.n))
    .sort((x, y) => y.t - x.t || (y.n > x.n ? 1 : -1))
    .slice(ile).map((k) => k.n);
}

// Rozszerzenie nagrania audio rozpoznane po początku pliku (min. 12 bajtów) albo null.
export function rozszerzenieAudio(b) {
  if (b.length < 12) return null;
  if (b.readUInt32BE(0) === 0x1a45dfa3) return "webm";
  if (b.toString("latin1", 0, 4) === "OggS") return "ogg";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WAVE") return "wav";
  if (b.toString("latin1", 4, 8) === "ftyp") return "m4a";
  if (b.toString("latin1", 0, 4) === "caff") return "caf"; // dyktafon iPhone'a
  if (b.toString("latin1", 0, 4) === "fLaC") return "flac";
  if (b.toString("latin1", 0, 5) === "#!AMR") return "amr"; // dyktafon Androida
  if (b.toString("latin1", 0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "mp3";
  return null;
}
