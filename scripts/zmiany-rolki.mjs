// Ślad „co dodał Claude”: różnica rolka.json przed i po zadaniu Claude (panel/server.mjs, claudeZadanie).
// Czysty moduł. Liczy tylko to, co prowadząca rozpozna jako narzędzie (efekty, pola ujęć, sceny); same czasy nie.
// Ujęcia dopasowane po pliku źródłowym (kolejne wystąpienia tego samego pliku po kolei), żeby przestawienie nie dawało szumu.
//   roznicaRolki(przed, po) -> [{ pole, ujecie (1-based) | null, opis }]

const EFEKTY = {
  operator: "Operator kamery włączony", zajawka: "Zajawka efektu na start", bodziec: "Bodźce co kilka sekund", punch_in: "Zbliżenia na mocnych słowach",
  emoji: "Emoji", dzwieki: "Dźwięki przejść", wycisz_muzyke: "Muzyka cichnie pod głosem", pasek_postepu: "Pasek postępu",
  zapetlenie: "Zapętlenie końca z początkiem", rozmycie_ruchu: "Rozmycie ruchu", ambient: "Szum gabinetu w tle", wytnij_cisze: "Wycięte pauzy w mowie",
};
const POLA_UJECIA = {
  obiekty: () => "Efekt na przedmiocie", zoom_na: (v) => `Najazd${v?.przedmiot ? ` na ${v.przedmiot}` : v?.twarz ? " na twarz" : ""}`,
  kadr: (v) => `Stały kadr${v?.przedmiot ? ` na ${v.przedmiot}` : v?.twarz ? " na twarz" : ""}`, krzywa: () => "Krzywa prędkości",
  sledzenie: () => "Ozdoba jadąca za szczegółem", przebitki: () => "Przebitka nad głosem", napisy_na: () => "Napis na przedmiocie",
  stopklatka: () => "Stopklatka", foley: () => "Dźwięki zabiegu", operator_na: (v) => `Kamera prowadzi ${v}`,
};
const ile = (v) => (Array.isArray(v) ? v.length : v ? 1 : 0);

function dopasujUjecia(przed, po) {
  const wolne = new Map();
  (przed || []).forEach((u) => { const k = u?.src || u?.kolor || "?"; wolne.set(k, [...(wolne.get(k) || []), u]); });
  return (po || []).map((u) => { const l = wolne.get(u?.src || u?.kolor || "?"); return l?.length ? l.shift() : null; });
}

export function roznicaRolki(przed, po) {
  const A = przed || {}, B = po || {}, out = [];
  for (const [k, opis] of Object.entries(EFEKTY)) if (B.efekty?.[k] === true && A.efekty?.[k] !== true) out.push({ pole: `efekty.${k}`, ujecie: null, opis });
  if (B.montaz === "naturalny" && A.montaz !== "naturalny") out.push({ pole: "montaz", ujecie: null, opis: "Montaż naturalny, jak u vlogerki" });
  const para = dopasujUjecia(A.ujecia, B.ujecia);
  (B.ujecia || []).forEach((u, i) => {
    const s = para[i] || {};
    for (const [pole, opis] of Object.entries(POLA_UJECIA)) if (ile(u?.[pole]) > ile(s[pole])) out.push({ pole, ujecie: i + 1, opis: opis(u[pole]) });
    const prz = u?.przejscie_po;
    if (prz && prz !== "ciecie" && prz !== s.przejscie_po) out.push({ pole: "przejscie_po", ujecie: i + 1, opis: `Przejście: ${prz}` });
  });
  const szablony = (l) => (l || []).reduce((m, x) => m.set(x?.szablon, (m.get(x?.szablon) || 0) + 1), new Map());
  const sa = szablony(A.sceny), sb = szablony(B.sceny);
  for (const [sz, n] of sb) for (let k = sa.get(sz) || 0; k < n; k++) out.push({ pole: "sceny", ujecie: null, opis: `Nowa scena: ${sz}` });
  return out;
}
