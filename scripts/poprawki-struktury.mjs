// Poprawki struktury montażu: przycinanie, przyspieszanie, usuwanie i przestawianie ujęć w rolka.json.
// Czyste funkcje (bez dostępu do plików): sprawdzają operacje z recenzji audytu, wykonują je na kopii
// i przesuwają sceny oraz znaczniki, które mają czas od początku rolki. Opis: docs/MONTAZ.md > Poprawki struktury.
import { rozlozSegmenty } from "./segmenty.mjs";
import { czyNaturalny, PRZEJSCIA_NATURALNE } from "./montaz-naturalny.mjs";
import { stylMontazu } from "./style-montazu.mjs";
import { punktyKrzywej, odcinki } from "./krzywa-tempa.mjs";

// Przejścia z zakładką: następne ujęcie wchodzi wcześniej o tyle sekund (oba widać naraz). Używa też zloz.mjs.
export const ZAKLADKA_PRZEJSC = { przenikanie: 0.3, fala: 0.45, ostrosc: 0.4, przez_postac: 0.6, przez_przedmiot: 0.6 };

const WIDEO = /\.(mp4|mov|m4v|mkv|webm|avi|3gp|hevc)$/i;
const OBRAZ = /\.(jpe?g|png|webp|heic)$/i;
const MAKS_OPERACJI = 4;
const MIN_NA_EKRANIE = 0.6;
const TEMPO_MIN = 1.5;
const TEMPO_MAX = 3;
const MIN_SEGMENT = 0.1;

const r3 = (x) => Math.round(x * 1000) / 1000;
const liczba = (x) => (typeof x === "number" ? x : (x === null || x === undefined || x === "" ? NaN : Number(x)));
const przecinek = (x, d = 1) => x.toFixed(d).replace(".", ",");
const tempoUj = (u) => Math.min(8, Math.max(0.25, Number(u.tempo) || 1));

const czyWideo = (u) => !!u?.src && WIDEO.test(u.src) && !OBRAZ.test(u.src);
// Mikro-cięcia działają w zloz dopiero od dwóch poprawnych kawałków (scripts/segmenty.mjs).
const segmentyUj = (u) => (Array.isArray(u?.segmenty) ? u.segmenty.filter((x) => Array.isArray(x) && Number(x[1]) > Number(x[0])) : []);
const maSegmenty = (u) => !!u?.src && segmentyUj(u).length >= 2;
// Styl montażu z "dzwiekUjec" (np. makro-asmr) daje dźwięk ujęciom bez pola "dzwiek", jak w zloz.mjs.
const dzwiekZeStylu = (rolka) => !!stylMontazu(rolka?.montaz)?.dzwiekUjec && !rolka?.voiceover?.src;

export function trybStruktury(rolka) {
  if (rolka?.voiceover?.src || !Array.isArray(rolka?.ujecia) || !rolka.ujecia.length) return "brak";
  if (rolka.montaz === "naturalny" || rolka.vlog?.naturalny) return "przycinanie";
  return "pelny";
}

// Koniec ujęcia w czasie pliku: znana długość pliku tylko ogranicza "do"; bez "do" i bez znanej długości NaN.
function koniecPliku(u, doo, dlugoscPliku) {
  const dl = Number(dlugoscPliku(u.src));
  return doo != null ? (Number.isFinite(dl) ? Math.min(Number(doo), dl) : Number(doo)) : (Number.isFinite(dl) ? dl : NaN);
}

// Czas ujęć na osi rolki, tak samo jak w zloz.mjs: mikro-cięcia (segmenty), stopklatka po ujęciu, krzywa prędkości,
// tempo, zakładka przejścia (w montażu naturalnym przejścia spoza listy naturalnych to cięcia) i wyrównanie do klatki.
// Wynik ma jeden wpis na ujęcie z listy (kawałki i stopklatka liczą się do swojego ujęcia).
export function osUjec(ujecia, { dlugoscPliku = () => Infinity, fps = 30, naturalny = false } = {}) {
  const naKlatke = (x) => Math.round(x * fps) / fps;
  const lista = (ujecia || []).map((u) => (naturalny && u.przejscie_po && !PRZEJSCIA_NATURALNE.includes(u.przejscie_po) ? { ...u, przejscie_po: "ciecie" } : u));
  const kawalki = rozlozSegmenty(lista, { naturalny });
  for (let i = kawalki.length - 1; i >= 0; i--) {
    const u = kawalki[i];
    if (!u.stopklatka || !czyWideo(u)) continue;
    kawalki.splice(i + 1, 0, { czas: Math.min(3, Math.max(0.3, Number(u.stopklatka.czas) || 0.8)), przejscie_po: u.przejscie_po, grupa: u.grupa });
    kawalki[i] = { ...u, przejscie_po: "ciecie" };
  }
  const os = [];
  let t = 0;
  kawalki.forEach((u, i) => {
    const prev = kawalki[i - 1];
    const zk = prev ? ZAKLADKA_PRZEJSC[prev.przejscie_po] : undefined;
    const zakladka = prev && zk ? Math.min(zk, os[i - 1].dur * 0.5) : 0;
    let czas;
    if (czyWideo(u)) {
      const od = Number(u.od || 0);
      const doo = koniecPliku(u, u.do, dlugoscPliku);
      czas = Math.max(0, (doo - od) / tempoUj(u));
      if (u.krzywa) {
        // Krzywa: zloz gra wygenerowany klip w tempie 1 (scripts/krzywa-tempa.mjs). Nieznana krzywa = stałe tempo.
        const L = Math.max(0.4, doo - od);
        if (!Number.isFinite(L)) czas = NaN;
        else { try { czas = odcinki(punktyKrzywej(u.krzywa, L), L).dlugosc; } catch { /* stałe tempo */ } }
      }
    } else czas = Number(u.czas || 2);
    const start = naKlatke(Math.max(0, t - zakladka));
    const dur = naKlatke(czas);
    os.push({ start, dur, end: r3(start + dur), grupa: u.grupa });
    t = start + dur;
  });
  return (ujecia || []).map((_, g) => {
    const cz = os.filter((o) => o.grupa === g);
    if (cz.length === 1) return { start: cz[0].start, dur: cz[0].dur, end: cz[0].end };
    const start = cz[0].start, end = cz[cz.length - 1].end;
    return { start, dur: r3(end - start), end };
  });
}

// Granice cięcia nie mogą wypaść w środku słowa: początek cofamy tuż przed słowo, koniec za słowo.
export function dociagnijDoSlow(od, doo, slowa, { min, max }) {
  let o = od;
  let d = doo;
  for (const s of slowa || []) {
    if (od > s.t0 && od < s.t1) { o = s.t0 - 0.05; break; }
  }
  for (const s of slowa || []) {
    if (doo > s.t0 && doo < s.t1) { d = s.t1 + 0.08; break; }
  }
  const przytnij = (x) => Math.min(max, Math.max(min, x));
  return { od: r3(przytnij(o)), do: r3(przytnij(d)) };
}

export function zastosujStrukture(rolka, operacje, { slowa = [], dlugoscPliku = () => Infinity, fps = 30 } = {}) {
  const wejscie = structuredClone(rolka);
  const odrzucone = [];
  const zmiany = [];
  // Montaż naturalny zloz rozpoznaje tak samo (montaz: "naturalny"); wtedy część przejść to cięcia.
  const opcje = { dlugoscPliku, fps, naturalny: czyNaturalny(rolka) && !stylMontazu(rolka?.montaz) };
  const mowaStylu = dzwiekZeStylu(rolka);
  const zMowa = (u) => u?.dzwiek === true || !!u?.kwestia || (mowaStylu && u?.dzwiek == null);
  const odrzuc = (operacja, powod) => odrzucone.push({ operacja, powod });
  const lista = Array.isArray(operacje) ? operacje : [];
  const wszystkieOdrzucone = (powod) => ({ r: wejscie, zmiany: [], odrzucone: lista.map((operacja) => ({ operacja, powod })) });

  const tryb = trybStruktury(rolka);
  if (tryb === "brak") return wszystkieOdrzucone("w tej rolce nie zmieniam struktury ujęć (lektor albo brak ujęć)");

  const r = structuredClone(rolka);
  const stareUj = rolka.ujecia;
  const staraOs = osUjec(stareUj, opcje);
  const ent = r.ujecia.map((u, i) => {
    const od = Number(u.od || 0);
    const doo = czyWideo(u) ? koniecPliku(u, u.do, dlugoscPliku) : NaN;
    return { u, orig: i, od0: od, do0: doo, usuniete: false, przeniesione: false };
  });
  // Czas wideo ujęcia na ekranie; z mikro-cięciami to suma kawałków (jak w zloz.mjs).
  const naEkranie = (u) => {
    if (maSegmenty(u)) return segmentyUj(u).reduce((a, [s0, s1]) => a + (koniecPliku(u, s1, dlugoscPliku) - Number(s0)), 0) / tempoUj(u);
    return (koniecPliku(u, u.do, dlugoscPliku) - Number(u.od || 0)) / tempoUj(u);
  };

  const przyjete = []; // { faza, op, numer }
  const opisy = []; // { faza, tekst }
  const doPrzeniesienia = new Map(); // operacja -> wpis ujęcia
  lista.forEach((op, idx) => {
    if (idx >= MAKS_OPERACJI) return odrzuc(op, `za dużo operacji w jednej rundzie (najwyżej ${MAKS_OPERACJI})`);
    if (!op || typeof op !== "object") return odrzuc(op, "operacja nie jest obiektem");
    const typ = op.typ;
    if (!["przytnij", "przyspiesz", "przenies", "usun"].includes(typ)) return odrzuc(op, `nieznany typ operacji „${typ}”`);
    if (tryb === "przycinanie" && (typ === "przenies" || typ === "usun")) return odrzuc(op, "w montażu naturalnym tylko przycinam i przyspieszam, nie zmieniam kolejności ani nie usuwam");
    const n = liczba(op.ujecie);
    if (!Number.isInteger(n) || n < 1 || n > ent.length) return odrzuc(op, `ujęcie ${op.ujecie} nie istnieje (ujęć jest ${ent.length})`);
    const e = ent[n - 1];
    if (e.usuniete) return odrzuc(op, `ujęcie ${n} jest już usunięte wcześniejszą operacją`);
    if (e.przeniesione) return odrzuc(op, `ujęcie ${n} jest już przeniesione wcześniejszą operacją`);
    const u = e.u;
    if (e.zmienione) return odrzuc(op, `ujęcie ${n} jest już zmienione wcześniejszą operacją`);
    if (czyWideo(u) && !Number.isFinite(e.do0)) return odrzuc(op, `nie znam długości nagrania ${u.src}`);
    if ((typ === "przytnij" || typ === "przyspiesz") && czyWideo(u) && u.krzywa) {
      return odrzuc(op, `ujęcie ${n} ma krzywą prędkości, nie ${typ === "przytnij" ? "przycinam" : "przyspieszam"} go`);
    }

    if (typ === "przytnij") {
      if (!czyWideo(u)) return odrzuc(op, `ujęcie ${n} nie jest wideo, nie da się go przyciąć`);
      const od = liczba(op.od);
      const doo = liczba(op.do);
      if (!Number.isFinite(od) || !Number.isFinite(doo)) return odrzuc(op, "brak poprawnych czasów od i do");
      if (od < e.od0 || doo > e.do0) return odrzuc(op, `czasy wychodzą poza pierwotne ujęcie (${przecinek(e.od0)} do ${przecinek(e.do0)} s)`);
      if (od >= doo) return odrzuc(op, "początek musi być przed końcem");
      let nowe = { od, do: doo };
      if (zMowa(u)) {
        const sl = (slowa || []).filter((s) => s.zr === u.src);
        nowe = dociagnijDoSlow(od, doo, sl, { min: e.od0, max: e.do0 });
      }
      const probka = { ...u, od: nowe.od, do: nowe.do };
      if (maSegmenty(u)) {
        // Mikro-cięcia: zostają kawałki w nowym zakresie (krótsze niż 0,1 s wypadają).
        const seg = segmentyUj(u).map(([a, b]) => [r3(Math.max(Number(a), nowe.od)), r3(Math.min(Number(b), nowe.do))]).filter(([a, b]) => b - a >= MIN_SEGMENT);
        if (!seg.length) return odrzuc(op, `w nowym zakresie ujęcia ${n} nie zostaje żaden fragment mowy`);
        if (seg.length === 1) { probka.od = seg[0][0]; probka.do = seg[0][1]; delete probka.segmenty; }
        else probka.segmenty = seg;
      }
      const dur = naEkranie(probka);
      if (!(dur >= MIN_NA_EKRANIE)) return odrzuc(op, `ujęcie ${n} miałoby ${przecinek(Math.max(0, dur))} s, a najkrótsze dozwolone to ${przecinek(MIN_NA_EKRANIE)} s`);
      u.od = probka.od;
      u.do = probka.do;
      if (maSegmenty(u)) {
        if (probka.segmenty) u.segmenty = probka.segmenty;
        else delete u.segmenty;
      }
      e.zmienione = true;
      opisy.push({ faza: 0, tekst: `Ujęcie ${n} skrócone do ${przecinek(dur)} s` });
      przyjete.push(op);
    } else if (typ === "przyspiesz") {
      if (!czyWideo(u)) return odrzuc(op, `ujęcie ${n} nie jest wideo, nie da się go przyspieszyć`);
      if (zMowa(u)) return odrzuc(op, `ujęcie ${n} ma mowę, nie przyspieszam go`);
      const tempo = liczba(op.tempo);
      if (!Number.isFinite(tempo) || tempo < TEMPO_MIN || tempo > TEMPO_MAX) return odrzuc(op, `tempo musi być od ${przecinek(TEMPO_MIN)} do ${TEMPO_MAX}`);
      const dur = naEkranie({ ...u, tempo });
      if (!(dur >= MIN_NA_EKRANIE)) return odrzuc(op, `ujęcie ${n} miałoby ${przecinek(Math.max(0, dur))} s, a najkrótsze dozwolone to ${przecinek(MIN_NA_EKRANIE)} s`);
      u.tempo = tempo;
      e.zmienione = true;
      opisy.push({ faza: 0, tekst: `Ujęcie ${n} przyspieszone ×${String(tempo).replace(".", ",")}` });
      przyjete.push(op);
    } else if (typ === "usun") {
      if (u.przejscie_recznie === true) return odrzuc(op, `ujęcie ${n} ma przejście ustawione ręcznie, nie ruszam go`);
      if (u.kwestia && !ent.some((x) => x !== e && !x.usuniete && x.u.kwestia === u.kwestia)) return odrzuc(op, `ujęcie ${n} to jedyne z kwestią ${u.kwestia}`);
      e.usuniete = true;
      opisy.push({ faza: 1, tekst: `Ujęcie ${n} usunięte` });
      przyjete.push(op);
    } else {
      if (u.przejscie_recznie === true) return odrzuc(op, `ujęcie ${n} ma przejście ustawione ręcznie, nie ruszam go`);
      const na = liczba(op.na);
      if (!Number.isInteger(na) || na < 1) return odrzuc(op, "pozycja docelowa musi być liczbą całkowitą od 1");
      e.przeniesione = true;
      przyjete.push(op);
      doPrzeniesienia.set(op, e);
    }
  });

  // Wykonanie: usunięcia, potem przenoszenie (pozycja liczona po usunięciach).
  const robocza = ent.filter((x) => !x.usuniete);
  for (const [op, e] of doPrzeniesienia) {
    const z = robocza.indexOf(e);
    const na = Math.min(liczba(op.na), robocza.length);
    if (z === na - 1) {
      przyjete.splice(przyjete.indexOf(op), 1);
      odrzuc(op, `ujęcie ${e.orig + 1} już jest na tej pozycji`);
      continue;
    }
    robocza.splice(z, 1);
    robocza.splice(na - 1, 0, e);
    opisy.push({ faza: 2, tekst: na === 1 ? `Ujęcie ${e.orig + 1} przeniesione na początek` : `Ujęcie ${e.orig + 1} przeniesione na pozycję ${na}` });
  }

  if (!przyjete.length) return { r: wejscie, zmiany: [], odrzucone };

  r.ujecia = robocza.map((x) => x.u);
  const nowaOs = osUjec(r.ujecia, opcje);

  const suma = (os) => os.reduce((a, b) => a + b.dur, 0);
  const nieznane = [...staraOs, ...nowaOs].findIndex((o) => !Number.isFinite(o.dur));
  if (nieznane !== -1) {
    const lista2 = nieznane < staraOs.length ? stareUj : r.ujecia;
    const src = lista2[nieznane < staraOs.length ? nieznane : nieznane - staraOs.length]?.src;
    for (const op of przyjete) odrzuc(op, `nie znam długości nagrania ${src}`);
    return { r: wejscie, zmiany: [], odrzucone };
  }
  if (suma(nowaOs) < Math.max(7, 0.6 * suma(staraOs))) {
    for (const op of przyjete) odrzuc(op, "rolka byłaby za krótka");
    return { r: wejscie, zmiany: [], odrzucone };
  }

  przesunCzasy(r, ent, robocza, staraOs, nowaOs);

  opisy.sort((a, b) => a.faza - b.faza);
  for (const o of opisy) zmiany.push(o.tekst);
  return { r, zmiany, odrzucone };
}

function przesunCzasy(r, ent, robocza, staraOs, nowaOs) {
  if (!staraOs.length || !nowaOs.length) return;
  const staryKoniec = staraOs[staraOs.length - 1].end;
  const nowyKoniec = nowaOs[nowaOs.length - 1].end;
  const nowyIndeks = new Map(robocza.map((x, i) => [x.orig, i]));

  const przesun = (s, czas) => {
    if (!(s > 0.05)) return s;
    // Po końcu ujęć (np. CTA doklejone na końcu): o tyle, o ile zmienił się koniec.
    if (s >= staryKoniec - 1e-9) return r3(Math.max(0, s + (nowyKoniec - staryKoniec)));
    // Zaczyna się przed końcem, kończy w ostatnich 0,3 s albo później: przypięte do nowego końca.
    if (czas > 0 && s + czas >= staryKoniec - 0.3) return r3(Math.max(0, nowyKoniec - czas));
    let i = 0;
    for (let k = 0; k < staraOs.length; k++) if (staraOs[k].start <= s + 1e-9) i = k;
    if (nowyIndeks.has(i)) {
      const ni = nowyIndeks.get(i);
      const odstep = Math.min(Math.max(0, s - staraOs[i].start), nowaOs[ni].dur);
      return r3(nowaOs[ni].start + odstep);
    }
    // Ujęcie usunięte: element ląduje na starcie następnego pozostającego.
    for (let k = i + 1; k < staraOs.length; k++) {
      if (nowyIndeks.has(k)) return r3(nowaOs[nowyIndeks.get(k)].start);
    }
    return r3(Math.max(0, czas > 0 ? nowyKoniec - czas : nowyKoniec));
  };

  for (const s of r.sceny || []) {
    if (typeof s?.start !== "number") continue;
    s.start = przesun(s.start, Number(s.czas) > 0 ? Number(s.czas) : 0);
  }
  for (const z of r.znaczniki || []) {
    if (typeof z?.t !== "number") continue;
    z.t = przesun(z.t, 0);
  }
  // Okno napisów (napisy.od / napisy.do w czasie rolki, 0 albo brak = bez ograniczenia).
  for (const k of ["od", "do"]) {
    const v = r.napisy?.[k];
    if (typeof v === "number" && v > 0) r.napisy[k] = przesun(v, 0);
  }
}
