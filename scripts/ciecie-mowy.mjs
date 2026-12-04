// Wspólne cięcie mowy: wypełniacze, zająknięcia, pauzy, zdania i powtórzone podejścia.
// Czysty moduł, bez I/O. Używają go dopasuj-kwestie.mjs i montaż vloga.
const r3 = (x) => Math.round(x * 1000) / 1000;

// Liczebniki -> cyfry (teleprompter pisze „sześć tygodni”, transkrypcja daje „6 tygodni”).
const LICZBY = Object.fromEntries(Object.entries({
  1: "jeden jedna jedno jednego jednej", 2: "dwa dwie dwoch dwu dwoma", 3: "trzy trzech trzema", 4: "cztery czterech czterema",
  5: "piec pieciu piecioma", 6: "szesc szesciu szescioma", 7: "siedem siedmiu", 8: "osiem osmiu", 9: "dziewiec dziewieciu",
  10: "dziesiec dziesieciu", 12: "dwanascie dwunastu", 15: "pietnascie pietnastu", 20: "dwadziescia dwudziestu", 30: "trzydziesci trzydziestu",
  40: "czterdziesci", 50: "piecdziesiat", 60: "szescdziesiat", 100: "sto stu",
}).flatMap(([cyfra, slowa]) => slowa.split(" ").map((s) => [s, cyfra])));
export const norm = (t) => { const n = String(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ł/g, "l").replace(/[^a-z0-9]/g, ""); return LICZBY[n] || n; };
export const WYPELNIACZE = new Set(["yyy", "yy", "y", "eee", "ee", "e", "eem", "em", "mmm", "mm", "hmm", "hm", "yhm", "eh", "ehm", "aaa"]);

// Mikro-cięcia: z fragmentu wypadają „yyy”, powtórzone słowa (zająknięcie) i pauzy > `pauza` s.
// Zwraca [[od, do], ...]; pierwszy początek = od, ostatni koniec = do.
// Które słowa zostają: bez wypełniaczy i bez pierwszego z powtórzonej pary (zająknięcie).
const zostawSlowa = (slowa) => slowa.map((w, k) => !WYPELNIACZE.has(norm(w.text)) && !(k + 1 < slowa.length && norm(w.text) && norm(w.text) === norm(slowa[k + 1].text)));

export function segmentyMowy(slowa, { od, do: doo, pauza = 0.35 }) {
  const zostaw = zostawSlowa(slowa);
  const segmenty = [];
  let cur = null;
  slowa.forEach((w, k) => {
    if (!zostaw[k]) { cur = null; return; }
    const przerwa = cur && w.start - cur.ost.end > pauza;
    if (!cur || przerwa) { cur = { a: w, ost: w }; segmenty.push(cur); } else cur.ost = w;
  });
  const nastepne = (w) => slowa[slowa.indexOf(w) + 1];
  return segmenty.map((g, k) => [r3(k === 0 ? od : Math.max(g.a.start - 0.06, 0)), r3(k === segmenty.length - 1 ? doo : Math.min(g.ost.end + 0.08, (nastepne(g.ost)?.start ?? Infinity) - 0.01))])
    .reduce((acc, s) => { const p = acc[acc.length - 1]; if (p && s[0] - p[1] < 0.12) p[1] = s[1]; else acc.push(s); return acc; }, []);
}

// Dzieli słowa jednego nagrania na zdania: koniec na .?! albo przerwa > `pauza` s.
// `bezWypelniaczy` (montaż naturalny vloga): od/do = pierwsze i ostatnie zostające słowo
// (bez „yyy” i zająknięć na brzegach), zdania z samych wypełniaczy wypadają, a zdanie dostaje
// `przed` (koniec słowa przed pierwszym zostającym, 0 na starcie) i `po` (początek słowa po ostatnim
// zostającym; za ostatnim słowem nagrania `dl` albo null): granice na oddech przy brzegach ujęcia.
// Bez tej opcji wynik jest jak dawniej.
export function podzielNaZdania(slowa, { plik, prefiks = "Z", start = 1, pauza = 0.6, bezWypelniaczy = false, dl = null }) {
  const grupy = [];
  let cur = [];
  slowa.forEach((w, k) => {
    cur.push(w);
    const nast = slowa[k + 1];
    if (/[.?!]["”')]*$/.test(String(w.text).trim()) || !nast || nast.start - w.end > pauza) { grupy.push(cur); cur = []; }
  });
  if (bezWypelniaczy) {
    const zdania = [];
    for (const g of grupy) {
      const zostaw = zostawSlowa(g);
      const i0 = zostaw.indexOf(true), i1 = zostaw.lastIndexOf(true);
      if (i0 < 0) continue;
      const a = g[i0], b = g[i1];
      const od = a.start, doo = b.end;
      const segmenty = segmentyMowy(g, { od, do: doo, pauza: 0.5 });
      const ia = slowa.indexOf(a), ib = slowa.indexOf(b);
      zdania.push({
        id: `${prefiks}${start + zdania.length}`, plik, tekst: g.map((w) => w.text).join(" "), od: r3(od), do: r3(doo),
        segmenty, dl: r3(segmenty.reduce((s, x) => s + x[1] - x[0], 0)), slowa: g,
        przed: r3(ia > 0 ? slowa[ia - 1].end : 0), po: ib + 1 < slowa.length ? r3(slowa[ib + 1].start) : (Number.isFinite(dl) ? r3(dl) : null),
      });
    }
    return zdania;
  }
  return grupy.map((g, k) => {
    const od = g[0].start, doo = g[g.length - 1].end;
    const segmenty = segmentyMowy(g, { od, do: doo, pauza: 0.5 });
    return {
      id: `${prefiks}${start + k}`, plik, tekst: g.map((w) => w.text).join(" "), od: r3(od), do: r3(doo),
      segmenty, dl: r3(segmenty.reduce((a, s) => a + s[1] - s[0], 0)), slowa: g,
    };
  });
}

function lcsDl(A, B) {
  const d = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) d[i][j] = A[i - 1] === B[j - 1] ? d[i - 1][j - 1] + 1 : Math.max(d[i - 1][j], d[i][j - 1]);
  return d[A.length][B.length];
}
const bezWyp = (tekst) => String(tekst).split(/\s+/).map(norm).filter(Boolean);
const liczWyp = (tekst) => bezWyp(tekst).filter((t) => WYPELNIACZE.has(t)).length;

/**
 * Zdanie bardzo podobne do poprzedniego to kolejne podejście: zostaje późniejsze,
 * chyba że ma więcej wypełniaczy niż wcześniejsze.
 * Podobieństwo = LCS słów (po `norm`, bez wypełniaczy) / liczba słów KRÓTSZEGO zdania
 * (bez wypełniaczy); porównujemy tylko, gdy krótsze ma co najmniej 3 słowa; próg `prog` = 0,7.
 */
export function usunPowtorzenia(zdania, { prog = 0.7 } = {}) {
  const wynik = [], usuniete = [];
  for (const z of zdania) {
    const p = wynik[wynik.length - 1];
    if (p) {
      const A = bezWyp(p.tekst).filter((t) => !WYPELNIACZE.has(t)), B = bezWyp(z.tekst).filter((t) => !WYPELNIACZE.has(t));
      const dl = Math.min(A.length, B.length);
      if (dl >= 3 && lcsDl(A, B) / dl >= prog) {
        if (liczWyp(z.tekst) > liczWyp(p.tekst)) { usuniete.push({ id: z.id, zamiast: p.id, powod: "powtórzone podejście z większą liczbą wypełniaczy" }); continue; }
        wynik.pop();
        usuniete.push({ id: p.id, zamiast: z.id, powod: "powtórzone podejście, zostaje późniejsze" });
      }
    }
    wynik.push(z);
  }
  return { zdania: wynik, usuniete };
}
