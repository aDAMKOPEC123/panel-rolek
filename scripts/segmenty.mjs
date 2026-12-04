// Mikro-cięcia: ujęcie z "segmenty": [[od, do], ...] (np. kwestia bez "yyy" i pauz z dopasuj-kwestie) rozkłada się
// na kilka ujęć z tego samego pliku. W montażu reklamowym skok maskuje zmiana kadru (100% / 108%), jak z dwóch kamer;
// w naturalnym kadr zostaje bez zmian. Dźwięk wcześniej (J-cut) dotyczy tylko pierwszego kawałka.
export function rozlozSegmenty(ujecia, { naturalny = false } = {}) {
  const wynik = [];
  (ujecia || []).forEach((u, g) => {
    const seg = Array.isArray(u.segmenty) ? u.segmenty.filter((x) => Array.isArray(x) && Number(x[1]) > Number(x[0])) : [];
    if (seg.length < 2 || !u.src) { wynik.push({ ...u, grupa: g }); return; }
    seg.forEach(([a, b], k) => wynik.push({ ...u, od: Number(a), do: Number(b), segmenty: undefined, przejscie_po: k === seg.length - 1 ? u.przejscie_po : "ciecie", skala: u.skala ?? (naturalny ? 1 : (k % 2 ? 1.08 : 1)), dzwiek_wczesniej: k === 0 ? u.dzwiek_wczesniej : undefined, przebitki: k === 0 ? u.przebitki : undefined, sledzenie: k === 0 ? u.sledzenie : undefined, obiekty: k === 0 ? u.obiekty : undefined, napisy_na: k === 0 ? u.napisy_na : undefined, zoom_na: k === 0 ? u.zoom_na : undefined, stopklatka: k === seg.length - 1 ? u.stopklatka : undefined, grupa: g }));
  });
  return wynik;
}
