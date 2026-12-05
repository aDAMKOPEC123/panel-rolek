// Kontrola dźwięku po renderze: odsłuch gotowej rolki, zanim trafi na Instagram.
//   npm run kontrola-dzwieku -- <projekt> [--znaczniki]
// Szuka: skoków głośności i trzasków na cięciach (kompozycja/.zloz.json -> ujecia), muzyki zagłuszającej głos w czasie
// słów (.zloz.json -> slowa) i dziur ciszy w środku rolki. Rozdział głos / muzyka: kontrola obrazu renderuje „czystą”
// wersję tylko z głosem (bez muzyki, sfx, foley, tła, ambientu); energia muzyki = energia miksu − energia głosu.
// Zwykle uruchamia ją kontrola obrazu (oba rendery już są). Samodzielnie: najnowszy plik z render/ albo final/, bez
// rozdziału głos / muzyka (zakres.glos: false, test muzyki pominięty).
// Wynik: kompozycja/kontrola-dzwieku.json {data, ocena, zakres, problemy[{typ, waga, od, do, opis, propozycja}]}.
// --znaczniki: problemy jako znaczniki w rolka.json (autor "kontrola"), razem z problemami z kontroli obrazu.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { uruchom, znacznikiKontroli } from "./lib.mjs";

export const SR = 24000;
const pl = (x) => String(Math.round(x * 10) / 10).replace(".", ",");
const r2 = (x) => Math.round(x * 100) / 100;
const dB = (moc) => 10 * Math.log10(moc + 1e-18);

// Progi (docs/MONTAZ.md > Kontrola dźwięku po renderze)
export const PROGI = {
  okno: 0.4, // s, pomiar przed i po cięciu
  aktywny: -40, // dBFS: obie strony cięcia głośniejsze, inaczej to wejście słowa z pauzy, nie skok
  mowaMin: 0.25, // s mowy po każdej stronie cięcia (krótkie ciche słowo to nie skok)
  skokKosmetyka: 6, skokWazne: 10, // dB
  trzaskOkno: 0.03, trzaskMin: 0.25, trzaskRazy: 3, // skok próbki > 0,25 i > 3× 99. percentyl otoczenia 0,5 s
  glosMin: -45, // dBFS: okno mowy, w którym głos w ogóle słychać
  muzykaZapas: 6, muzykaMin: 0.8, // muzyka bliżej niż 6 dB od głosu przez ≥ 0,8 s
  cisza: -50, ciszaMin: 0.8, ciszaStart: 0.3, ciszaKoniec: 0.5,
};

export const WAGI_PUNKTY = { krytyczne: 20, wazne: 8, kosmetyka: 3 };
export const PROPOZYCJA = {
  skok_glosnosci: "Wyrównaj głośność sąsiednich ujęć (glosnosc ujęcia w rolka.json albo ponowne npm run normalizuj) albo przesuń cięcie na pauzę.",
  trzask: "Przesuń cięcie o kilka klatek na ciszę między słowami; trzask to urwana fala dźwięku na granicy ujęć.",
  muzyka_glos: "Ścisz muzykę (muzyka.glosnosc) albo włącz efekty.wycisz_muzyke, żeby cichła pod głosem.",
  cisza: "Wypełnij dziurę: przytnij pauzę, przesuń ujęcie albo podłóż muzykę lub dźwięk otoczenia (efekty.ambient).",
};

/** Średnia moc (kwadrat próbki) w [a, b) sekund. */
function moc(x, sr, a, b) {
  const i0 = Math.max(0, Math.round(a * sr)), i1 = Math.min(x.length, Math.round(b * sr));
  if (i1 <= i0) return 0;
  let s = 0;
  for (let i = i0; i < i1; i++) s += x[i] * x[i];
  return s / (i1 - i0);
}
const percentyl = (arr, p) => { if (!arr.length) return 0; const s = Float64Array.from(arr).sort(); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

/** Słowa [tekst, start, koniec] -> bloki mowy [od, do], łączone przy przerwie < 0,3 s. */
export function mowaWBloki(slowa = []) {
  const bloki = [];
  const lista = slowa.map((w) => (Array.isArray(w) ? [Number(w[1]), Number(w[2] ?? w[1] + 0.3)] : [Number(w.start), Number(w.end ?? w.start + 0.3)]))
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a).sort((p, q) => p[0] - q[0]);
  for (const [a, b] of lista) {
    const ost = bloki[bloki.length - 1];
    if (ost && a - ost[1] < 0.3) ost[1] = Math.max(ost[1], b); else bloki.push([a, b]);
  }
  return bloki;
}

function slowaWOknie(slowa, od, doo) {
  const t = slowa.filter((w) => Array.isArray(w) && w[1] < doo && (w[2] ?? w[1]) > od).map((w) => String(w[0]));
  return t.length ? `„${t.slice(0, 5).join(" ")}${t.length > 5 ? "…" : ""}”` : "";
}

/**
 * Analiza dźwięku rolki. miks i glos: Float32Array mono (glos może być null: bez testu muzyki).
 * ciecia: sekundy rolki. slowa: [tekst, start, koniec] jak w .zloz.json.
 */
export function analizujDzwiek({ miks, glos = null, sr = SR, ciecia = [], slowa = [] }) {
  const P = PROGI, D = miks.length / sr, problemy = [];
  const dodaj = (typ, waga, od, doo, opis) => problemy.push({ typ, waga, od: r2(Math.max(0, od)), do: r2(Math.min(D, doo)), opis, propozycja: PROPOZYCJA[typ] });

  // --- cięcia: skok głośności i trzask ---
  const cc = [...new Set(ciecia.map(Number).filter((t) => Number.isFinite(t) && t > P.okno && t < D - P.okno).map(r2))].sort((a, b) => a - b);
  // pojedyncze słowa (bez sklejania), żeby pauzy między nimi nie wchodziły do pomiaru
  const bloki = slowa.filter(Array.isArray).map((w) => [Number(w[1]), Number(w[2] ?? w[1] + 0.3)]).filter(([x, y]) => y > x);
  // Głośność strony cięcia: gdy obok cięcia jest mowa, tylko z pojedynczych słów (pauza i wygasający koniec słowa to nie
  // skok). Słowo przecięte cięciem pomijane (czasy słów są przybliżone). null = za mało mowy, żeby porównać.
  const strona = (a, b, t) => {
    const blisko = bloki.filter(([x, y]) => x < t + 0.6 && y > t - 0.6);
    if (!blisko.length) return { db: dB(moc(miks, sr, a, b)), mowa: false };
    let s = 0, dl = 0;
    for (const [x, y] of blisko) {
      if (x < t - 0.02 && y > t + 0.02) continue;
      const o = Math.max(a, x), k = Math.min(b, y);
      if (k > o) { s += moc(miks, sr, o, k) * (k - o); dl += k - o; }
    }
    return dl >= P.mowaMin ? { db: dB(s / dl), mowa: true } : null;
  };
  for (const t of cc) {
    const sp = strona(t - P.okno, t, t), sn = strona(t, t + P.okno, t);
    // za mało słów po którejś stronie (np. mowa tylko przed cięciem): różnica głośności jest naturalna
    const porownaj = sp && sn && sp.mowa === sn.mowa;
    const przed = sp?.db ?? -Infinity, po = sn?.db ?? -Infinity;
    const roznica = Math.abs(po - przed);
    if (porownaj && przed > P.aktywny && po > P.aktywny && roznica >= P.skokKosmetyka) {
      dodaj("skok_glosnosci", roznica >= P.skokWazne ? "wazne" : "kosmetyka", t - 0.2, t + 0.2,
        `Głośność skacze o ${Math.round(roznica)} dB na cięciu (po cięciu ${po > przed ? "głośniej" : "ciszej"})`);
    }
    // trzask: największy skok próbki tuż przy cięciu na tle otoczenia
    const n0 = Math.max(1, Math.round((t - P.trzaskOkno) * sr)), n1 = Math.min(miks.length, Math.round((t + P.trzaskOkno) * sr));
    let maks = 0, gdzie = t;
    for (let i = n0; i < n1; i++) { const d = Math.abs(miks[i] - miks[i - 1]); if (d > maks) { maks = d; gdzie = i / sr; } }
    const otoczenie = [];
    for (let i = Math.max(1, Math.round((t - 0.5) * sr)); i < Math.min(miks.length, Math.round((t + 0.5) * sr)); i++) {
      if (i >= n0 && i < n1) continue;
      otoczenie.push(Math.abs(miks[i] - miks[i - 1]));
    }
    if (maks > P.trzaskMin && maks > P.trzaskRazy * percentyl(otoczenie, 0.99)) {
      dodaj("trzask", "wazne", gdzie - 0.1, gdzie + 0.1, `Trzask na cięciu ${pl(t)} s (urwana fala dźwięku)`);
    }
  }

  // --- cisza w środku rolki (ramki 0,1 s) ---
  const R = 0.1, ramek = Math.floor(D / R);
  let od = null;
  const zamknij = (k) => {
    if (od == null) return;
    const a = Math.max(od * R, P.ciszaStart), b = Math.min(k * R, D - P.ciszaKoniec);
    if (b - a >= P.ciszaMin - 1e-6) dodaj("cisza", "wazne", a, b, `Cisza przez ${pl(b - a)} s w środku rolki (widz myśli, że film się zawiesił)`);
    od = null;
  };
  for (let k = 0; k < ramek; k++) {
    if (dB(moc(miks, sr, k * R, (k + 1) * R)) < P.cisza) { if (od == null) od = k; } else zamknij(k);
  }
  zamknij(ramek);

  // --- muzyka zagłusza głos (tylko gdy jest osobna ścieżka głosu) ---
  if (glos) {
    for (const [a, b] of mowaWBloki(slowa)) {
      const okna = [];
      const krok = 0.2, kon = Math.min(b, D);
      for (let t = a; t < kon - 1e-6; t += krok) {
        const t1 = Math.min(t + P.okno, Math.max(kon, a + P.okno), D);
        const mv = moc(glos, sr, t, t1), mm = moc(miks, sr, t, t1);
        if (dB(mv) < P.glosMin) { okna.push(null); continue; }
        const roznica = dB(Math.max(mm - mv, 0)) - dB(mv); // muzyka względem głosu, dB
        okna.push({ t, t1, roznica, zle: roznica >= -P.muzykaZapas });
      }
      let bieg = [];
      const sprawdz = () => {
        if (bieg.length && bieg[bieg.length - 1].t1 - bieg[0].t >= P.muzykaMin - 1e-6) {
          const med = percentyl(bieg.map((o) => o.roznica), 0.5);
          const o0 = bieg[0].t, o1 = Math.min(bieg[bieg.length - 1].t1, b);
          const s = slowaWOknie(slowa, o0, o1);
          dodaj("muzyka_glos", med > 0 ? "krytyczne" : "wazne", o0, o1, med > 0
            ? `Muzyka głośniejsza od głosu o ${Math.round(med)} dB${s ? ` przy ${s}` : ""}, słów nie da się zrozumieć`
            : `Muzyka zagłusza głos: tylko ${Math.round(-med)} dB ciszej niż mowa${s ? ` przy ${s}` : ""}`);
        }
        bieg = [];
      };
      for (const o of okna) { if (o?.zle) bieg.push(o); else sprawdz(); }
      sprawdz();
    }
  }
  problemy.sort((p, q) => p.od - q.od);
  return { problemy, zakres: { audio: true, glos: !!glos } };
}

export const ocenaDzwieku = (problemy) => Math.max(0, 100 - problemy.reduce((s, p) => s + (WAGI_PUNKTY[p.waga] ?? 5), 0));

/** Plik audio / wideo -> Float32Array mono (24 kHz) albo null, gdy nie ma dźwięku. */
export function dekoduj(plik, sr = SR) {
  if (!plik || !fs.existsSync(plik)) return null;
  const r = uruchom("ffmpeg", ["-v", "error", "-i", plik, "-vn", "-ac", "1", "-ar", String(sr), "-f", "f32le", "-"], { cicho: true, kodowanie: "buffer", timeout: 5 * 60 * 1000 });
  if (r.code !== 0 || !r.stdout.length) return null;
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length - (b.length % 4)));
}

/** Kontrola na plikach: pelny = miks, glos = render tylko z głosem (opcjonalnie), zloz = .zloz.json. */
export function kontrolaDzwiekuPlikow({ pelny, glos = null, zloz = null }) {
  const miks = dekoduj(pelny);
  const data = new Date().toISOString();
  if (!miks) return { data, ocena: 100, zakres: { audio: false, glos: false }, problemy: [] };
  let g = null;
  if (glos && fs.existsSync(glos)) {
    // czysty render bez żadnego głosu nie ma ścieżki dźwięku: głos = cisza
    g = dekoduj(glos) || new Float32Array(miks.length);
    if (g.length < miks.length) { const t = new Float32Array(miks.length); t.set(g); g = t; }
  }
  const ciecia = (zloz?.ujecia || []).map((u) => Number(u.start)).filter((t) => t > 0);
  const { problemy, zakres } = analizujDzwiek({ miks, glos: g, ciecia, slowa: zloz?.slowa || [] });
  return { data, ocena: ocenaDzwieku(problemy), zakres, problemy };
}

/** Linia raportu w konsoli, jak w kontroli obrazu. */
export const liniaProblemu = (p) => `${{ krytyczne: "✗", wazne: "!", kosmetyka: "·" }[p.waga] || "!"} ${pl(p.od)}-${pl(p.do)} s: ${p.opis}`;

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const { blad, ok, info, uwaga, znajdzProjekt, katalogProbyMontazu } = await import("./lib.mjs");
  const args = process.argv.slice(2);
  const proj = znajdzProjekt(args.find((a) => !a.startsWith("--")));
  const komp = katalogProbyMontazu(proj, args) || path.join(proj, "kompozycja");
  const czytaj = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
  const pliki = ["render", "final"].flatMap((k) => {
    const kat = path.join(proj, k);
    return fs.existsSync(kat) ? fs.readdirSync(kat).filter((n) => /\.mp4$/i.test(n)).map((n) => path.join(kat, n)) : [];
  }).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  if (!pliki.length) blad("Brak gotowego renderu rolki.", "Najpierw zrób wersję roboczą (npm run render) albo uruchom kontrolę obrazu, która sprawdza też dźwięk z rozdziałem głos / muzyka.");
  info(`Odsłuch: ${path.relative(proj, pliki[0])} (bez osobnej ścieżki głosu: test muzyki pod głosem tylko w kontroli obrazu)`);
  const plikZloz = path.join(komp, ".zloz.json");
  if (fs.existsSync(plikZloz) && fs.statSync(plikZloz).mtimeMs > fs.statSync(pliki[0]).mtimeMs + 1000) {
    uwaga("Rolka była składana po tym renderze: czasy cięć i słów mogą nie pasować. Zrób nową wersję roboczą albo kontrolę obrazu.");
  }
  const wynik = kontrolaDzwiekuPlikow({ pelny: pliki[0], zloz: czytaj(path.join(komp, ".zloz.json")) });
  fs.writeFileSync(path.join(komp, "kontrola-dzwieku.json"), JSON.stringify(wynik, null, 2));
  if (args.includes("--znaczniki")) {
    const RJ = path.join(komp, "rolka.json"), rolka = czytaj(RJ, {});
    const obraz = czytaj(path.join(komp, "kontrola-obrazu.json"), { problemy: [] }).problemy || [];
    const stare = rolka.znaczniki || [];
    rolka.znaczniki = znacznikiKontroli(stare, [...obraz, ...wynik.problemy].sort((a, b) => a.od - b.od));
    fs.writeFileSync(RJ, JSON.stringify(rolka, null, 2));
  }
  for (const p of wynik.problemy) console.log(liniaProblemu(p));
  if (!wynik.zakres.audio) info("Rolka nie ma dźwięku.");
  ok(`Kontrola dźwięku: ${wynik.ocena}/100 · ${wynik.problemy.length} problemów · kompozycja/kontrola-dzwieku.json`);
}
