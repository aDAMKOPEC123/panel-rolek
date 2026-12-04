// Vlog naturalny: czysty moduł (bez I/O). Rodzaj vloga, plan bez AI, walidacja planu od Claude.
// Złożenie rolka.json (zlozRolke) dochodzi w kolejnym zadaniu.

/**
 * @typedef {{id:string, plik:string, tekst:string, od:number, do:number, segmenty:number[][], dl:number, slowa:any[], min?:number}} Zdanie
 *   `min` (opcjonalne) = minuta doby nagrania, z którego pochodzi zdanie (godzina pliku mowy).
 * @typedef {{id:string, src:string, od:number, do:number, opis:string, godzina:string, min:number,
 *   zrodlo_godziny:"telefon"|"plik", twarz:boolean, tempo_propozycja:1|2|3|4, ocena:number, zrodlo:"rolka"}} Okno
 *   Okno ma w źródle długość `do - od`; na ekranie `(do - od) / tempo_propozycja`.
 * @typedef {{id:string, start_zdanie:string, czas:number}} Przebitka
 * @typedef {{typ:"mowa", zdania:string[], twarz:"cala"|"poczatek"|"brak", przebitki:Przebitka[]}
 *   | {typ:"chwila", przebitka:string, czas:number, dzwiek:boolean}
 *   | {typ:"tekst", tekst:string, przy_bloku:number}} Blok
 *   `przy_bloku` = indeks (od 0) w tablicy `bloki`.
 * @typedef {{bloki:Blok[], pominiete_zdania:string[], uzasadnienie:string}} Plan
 */

export const PRZEBITKA_MIN = 1.2;
export const PRZEBITKA_MAX = 4;
export const CHWILA_CZAS = 2;
export const MAX_TEKSTOW = 3;
export const POKRYCIE_MIN = 0.6;
export const NADMIAR = 1.2;

const r2 = (x) => Math.round(x * 100) / 100;
const klamra = (x, a, b) => Math.max(a, Math.min(b, x));
const dlOkna = (o) => (o.do - o.od) / (o.tempo_propozycja > 1 ? o.tempo_propozycja : 1);

/** Rodzaj vloga: lektor -> lektor; jedno długie gadane nagranie -> opowiesc; inaczej dzien. */
export function wykryjRodzaj({ lektor, nagraniaMowy }) {
  if (lektor) return { rodzaj: "lektor", powod: "jest nagranie lektora" };
  const dlugie = (nagraniaMowy || []).find((n) => n.dl >= 30 && n.mowaS / n.dl >= 0.6);
  if (dlugie) return { rodzaj: "opowiesc", powod: `jedno długie nagranie z mową (${Math.round(dlugie.dl)} s, mowa ${Math.round((dlugie.mowaS / dlugie.dl) * 100)}%)` };
  return { rodzaj: "dzien", powod: "wiele krótkich nagrań w ciągu dnia" };
}

export const SCHEMAT_PLANU = {
  type: "object",
  properties: {
    bloki: {
      type: "array",
      items: {
        type: "object",
        properties: {
          typ: { type: "string", enum: ["mowa", "chwila", "tekst"] },
          zdania: { type: "array", items: { type: "string" } },
          twarz: { type: "string", enum: ["cala", "poczatek", "brak"] },
          przebitki: {
            type: "array",
            items: {
              type: "object",
              properties: { id: { type: "string" }, start_zdanie: { type: "string" }, czas: { type: "number" } },
              required: ["id", "start_zdanie", "czas"],
            },
          },
          przebitka: { type: "string" },
          czas: { type: "number" },
          dzwiek: { type: "boolean" },
          tekst: { type: "string" },
          przy_bloku: { type: "integer" },
        },
        required: ["typ"],
      },
    },
    pominiete_zdania: { type: "array", items: { type: "string" } },
    uzasadnienie: { type: "string" },
  },
  required: ["bloki", "pominiete_zdania", "uzasadnienie"],
};

/** Długość planu w sekundach: mowa = suma `dl` zdań, chwila = czas, tekst = 0, przebitki nic nie dodają. */
export function dlugoscPlanu(plan, { zdania }) {
  const zd = new Map(zdania.map((z) => [z.id, z]));
  let suma = 0;
  for (const b of plan.bloki || []) {
    if (b.typ === "mowa") suma += (b.zdania || []).reduce((a, id) => a + (zd.get(id)?.dl || 0), 0);
    else if (b.typ === "chwila") suma += b.czas || 0;
  }
  return r2(suma);
}

const poMin = (a, b) => a.min - b.min || String(a.id).localeCompare(String(b.id), "pl", { numeric: true });
const dlZdan = (zdania) => zdania.reduce((a, z) => a + z.dl, 0);

function chwilaZOkna(o) {
  return { typ: "chwila", przebitka: o.id, czas: r2(klamra(CHWILA_CZAS, Math.min(PRZEBITKA_MIN, dlOkna(o)), Math.min(PRZEBITKA_MAX, dlOkna(o)))), dzwiek: !(o.tempo_propozycja > 1) };
}

// Równo rozkłada okna (w kolejności czasu) pod zdaniami o łącznej długości `L`.
function przebitkiRowno(okna, zdania, { od = 0, L, maxN }) {
  if (!okna.length || !zdania.length || L <= 0) return [];
  const n = Math.max(1, Math.min(okna.length, maxN ?? Math.round(L / 3)));
  // wybór n okien równo rozłożonych w czasie
  const wybrane = n >= okna.length ? okna : Array.from({ length: n }, (_, i) => okna[Math.floor(((i + 0.5) * okna.length) / n)]);
  const krok = L / wybrane.length;
  // początki zdań na osi bloku
  const poczatki = []; let t = 0;
  for (const z of zdania) { poczatki.push([t, z.id]); t += z.dl; }
  const zdaniePrzy = (x) => { let id = poczatki[0][1]; for (const [s, zid] of poczatki) if (s <= x + 1e-6) id = zid; return id; };
  return wybrane.map((o, i) => ({
    id: o.id,
    start_zdanie: zdaniePrzy(od + i * krok),
    czas: r2(klamra(krok, Math.min(PRZEBITKA_MIN, dlOkna(o)), Math.min(PRZEBITKA_MAX, dlOkna(o)))),
  }));
}

/** Plan bez AI (--bez-ai albo błąd Claude). Okna z twarzą są pomijane (brak informacji o zgodzie). */
export function planBezAI({ rodzaj, zdania, okna, cel = 45 }) {
  const wolne = [...okna].filter((o) => !o.twarz).sort(poMin);
  const bloki = [];
  let uzasadnienie = "";

  if (rodzaj === "lektor") {
    if (zdania.length) {
      bloki.push({ typ: "mowa", zdania: zdania.map((z) => z.id), twarz: "brak", przebitki: przebitkiRowno(wolne, zdania, { L: dlZdan(zdania) }) });
    }
    uzasadnienie = "Plan bez AI: lektor pod przebitkami po kolei w czasie.";
  } else if (rodzaj === "opowiesc") {
    if (zdania.length === 1) {
      bloki.push({ typ: "mowa", zdania: [zdania[0].id], twarz: "poczatek", przebitki: [] });
    } else if (zdania.length > 1) {
      const A = zdania.slice(0, -1), B = zdania[zdania.length - 1];
      const L = dlZdan(A);
      const reszta = A.slice(1);
      const przebitki = przebitkiRowno(wolne, reszta, { od: 0, L: dlZdan(reszta), maxN: Math.floor(dlZdan(reszta) / 3) });
      bloki.push({ typ: "mowa", zdania: A.map((z) => z.id), twarz: "poczatek", przebitki: L > 0 ? przebitki : [] });
      bloki.push({ typ: "mowa", zdania: [B.id], twarz: "cala", przebitki: [] });
    }
    uzasadnienie = "Plan bez AI: twarz na początku i przy ostatnim zdaniu, przebitki po kolei w czasie.";
  } else {
    // dzien: bloki mowy per nagranie (kolejność nagrań), między nimi chwile z okien po godzinie
    const grupy = [];
    for (const z of zdania) {
      const g = grupy[grupy.length - 1];
      if (g && g.plik === z.plik) g.zdania.push(z); else grupy.push({ plik: z.plik, zdania: [z] });
    }
    if (!grupy.length) {
      let lacznie = 0;
      for (const o of wolne) {
        if (lacznie >= cel) break;
        const b = chwilaZOkna(o); bloki.push(b); lacznie += b.czas;
      }
    } else if (grupy.every((g) => Number.isFinite(g.zdania[0].min))) {
      // chronologicznie: blok mowy ma min pierwszego zdania; okna trafiają do przedziału między blokami
      grupy.sort((a, b) => a.zdania[0].min - b.zdania[0].min);
      const przedzialy = Array.from({ length: grupy.length + 1 }, () => []);
      for (const o of wolne) przedzialy[grupy.filter((g) => g.zdania[0].min <= o.min).length].push(o);
      przedzialy.forEach((p, i) => {
        if (p.length) bloki.push(chwilaZOkna(p.reduce((a, b) => (b.ocena > a.ocena ? b : a))));
        if (i < grupy.length) bloki.push({ typ: "mowa", zdania: grupy[i].zdania.map((z) => z.id), twarz: "cala", przebitki: [] });
      });
    } else {
      const luk = grupy.length - 1;
      const kubelki = Array.from({ length: luk }, () => []);
      wolne.forEach((o, i) => { if (luk) kubelki[Math.min(luk - 1, Math.floor((i * luk) / wolne.length))].push(o); });
      grupy.forEach((g, i) => {
        bloki.push({ typ: "mowa", zdania: g.zdania.map((z) => z.id), twarz: "cala", przebitki: [] });
        if (i < luk && kubelki[i].length) {
          const najlepsze = kubelki[i].reduce((a, b) => (b.ocena > a.ocena ? b : a));
          bloki.push(chwilaZOkna(najlepsze));
        }
      });
    }
    uzasadnienie = "Plan bez AI: wypowiedzi z twarzą, między nimi chwile po godzinie.";
  }
  return { bloki, pominiete_zdania: [], uzasadnienie };
}

/**
 * Sprawdza i naprawia plan od Claude. Zwraca plan po poprawkach, listę poprawek (po polsku)
 * i błędy nie do naprawy (nieznane id zdań w > 50% bloków albo brak bloków).
 */
export function walidujPlan(planWej, { rodzaj, zdania, okna, cel = 45, zgoda = "nie dotyczy" }) {
  const plan = JSON.parse(JSON.stringify(planWej || {}));
  plan.bloki = Array.isArray(plan.bloki) ? plan.bloki : [];
  plan.pominiete_zdania = Array.isArray(plan.pominiete_zdania) ? plan.pominiete_zdania : [];
  plan.uzasadnienie = plan.uzasadnienie || "";
  const poprawki = [], bledy = [];
  const zd = new Map(zdania.map((z) => [z.id, z]));
  const ok = new Map(okna.map((o) => [o.id, o]));

  if (!plan.bloki.length) return { plan, poprawki, bledy: ["Plan nie ma żadnych bloków."] };

  const zle = plan.bloki.filter((b) => b.typ === "mowa" && (b.zdania || []).some((id) => !zd.has(id))).length;
  if (zle / plan.bloki.length > 0.5) bledy.push(`Nieznane id zdań w ${zle} z ${plan.bloki.length} bloków.`);

  // 1. Nieznane zdania i okna, powtórzone okna, twarz bez zgody, czasy przebitek.
  const uzyte = new Set();
  const nowe = [];
  const teksty = []; // {b, cel: blok, do którego tekst należy (obiekt) albo null}
  const poStarym = new Map(); // stary indeks -> obiekt bloku (bez tekstów)
  const wezOkno = (id, gdzie) => {
    const o = ok.get(id);
    if (!o) { poprawki.push(`Usunięto przebitkę ${id} (${gdzie}): nie ma takiego okna.`); return null; }
    if (uzyte.has(id)) { poprawki.push(`Usunięto powtórzone użycie okna ${id} (${gdzie}).`); return null; }
    if (o.twarz && zgoda !== "tak") { poprawki.push(`Usunięto okno ${id} (${gdzie}): twarz bez zgody na wizerunek.`); return null; }
    uzyte.add(id);
    return o;
  };
  const popraw = (czas, o, id) => {
    let c = Number(czas);
    if (!Number.isFinite(c)) c = CHWILA_CZAS;
    const poczatkowy = c;
    c = klamra(c, PRZEBITKA_MIN, PRZEBITKA_MAX);
    c = Math.min(c, dlOkna(o));
    c = r2(c);
    if (Math.abs(c - poczatkowy) > 0.005) poprawki.push(`Czas przebitki ${id}: ${r2(poczatkowy)} s -> ${c} s.`);
    return c;
  };

  plan.bloki.forEach((b, i) => {
    if (b.typ === "mowa") {
      const znane = (b.zdania || []).filter((id) => zd.has(id));
      if (znane.length !== (b.zdania || []).length) poprawki.push(`Usunięto nieznane zdania z bloku ${i + 1}.`);
      if (!znane.length) { poprawki.push(`Usunięto pusty blok mowy ${i + 1}.`); return; }
      b.zdania = znane;
      b.twarz = ["cala", "poczatek", "brak"].includes(b.twarz) ? b.twarz : "cala";
      const przeb = [];
      for (const p of b.przebitki || []) {
        const o = wezOkno(p.id, `blok ${i + 1}`);
        if (!o) continue;
        przeb.push({ id: p.id, start_zdanie: znane.includes(p.start_zdanie) ? p.start_zdanie : znane[0], czas: popraw(p.czas, o, p.id) });
      }
      b.przebitki = przeb;
    } else if (b.typ === "chwila") {
      const o = wezOkno(b.przebitka, `blok ${i + 1}`);
      if (!o) { poprawki.push(`Usunięto chwilę ${i + 1}.`); return; }
      b.czas = popraw(b.czas, o, b.przebitka);
      if (o.tempo_propozycja > 1 && b.dzwiek !== false) { b.dzwiek = false; poprawki.push(`Chwila ${b.przebitka} jest przyspieszona: bez dźwięku.`); }
      if (typeof b.dzwiek !== "boolean") b.dzwiek = !(o.tempo_propozycja > 1);
    } else if (b.typ === "tekst") {
      teksty.push(b);
      return;
    } else { poprawki.push(`Usunięto blok ${i + 1} nieznanego typu.`); return; }
    poStarym.set(i, b);
    nowe.push(b);
  });
  // blok, przy którym stoi tekst (obiekt, żeby przetrwał usuwanie bloków)
  const cele = new Map(teksty.map((t) => [t, poStarym.get(t.przy_bloku) || null]));
  plan.bloki = nowe;

  // 3. W dzien i opowiesc pierwszy blok mowy z twarzą.
  if (rodzaj !== "lektor") {
    const pierwszy = plan.bloki.find((b) => b.typ === "mowa");
    if (pierwszy && pierwszy.twarz === "brak") { pierwszy.twarz = "poczatek"; poprawki.push("Pierwszy blok mowy bez twarzy: ustawiono twarz na początku."); }
  }

  // 4. Za długi plan: najpierw wypadają chwile (od najniższej oceny okna), potem ostatnie zdania mowy.
  const limit = cel * NADMIAR;
  while (dlugoscPlanu(plan, { zdania }) > limit + 1e-6) {
    let idx = -1;
    plan.bloki.forEach((b, i) => {
      if (b.typ !== "chwila") return;
      if (idx < 0 || (ok.get(b.przebitka)?.ocena ?? 0) <= (ok.get(plan.bloki[idx].przebitka)?.ocena ?? 0)) idx = i;
    });
    if (idx < 0) break;
    const [b] = plan.bloki.splice(idx, 1);
    poprawki.push(`Plan dłuższy niż ${r2(limit)} s: usunięto chwilę ${b.przebitka}.`);
  }
  while (dlugoscPlanu(plan, { zdania }) > limit + 1e-6) {
    let idx = -1;
    for (let i = plan.bloki.length - 1; i >= 0; i--) if (plan.bloki[i].typ === "mowa") { idx = i; break; }
    if (idx < 0) break;
    const b = plan.bloki[idx];
    const odciete = b.zdania.pop();
    plan.pominiete_zdania.push(odciete);
    b.przebitki = b.przebitki.filter((p) => b.zdania.includes(p.start_zdanie));
    if (!b.zdania.length) {
      plan.bloki.splice(idx, 1);
    }
  }
  if (plan.pominiete_zdania.length) {
    plan.pominiete_zdania = [...new Set(plan.pominiete_zdania)];
    poprawki.push(`Plan dłuższy niż ${r2(limit)} s: pominięto zdania ${plan.pominiete_zdania.join(", ")}.`);
  }

  // 5. Blok "brak" musi mieć przebitki na >= 60% długości, inaczej wraca twarz.
  plan.bloki.forEach((b, i) => {
    if (b.typ !== "mowa" || b.twarz !== "brak") return;
    const L = b.zdania.reduce((a, id) => a + (zd.get(id)?.dl || 0), 0);
    const pokrycie = b.przebitki.reduce((a, p) => a + p.czas, 0);
    if (L > 0 && pokrycie / L < POKRYCIE_MIN && rodzaj === "lektor") {
      poprawki.push(`Za mało ujęć pod lektora w bloku ${i + 1} (${Math.round((pokrycie / L) * 100)}% długości).`);
    } else if (L > 0 && pokrycie / L < POKRYCIE_MIN) {
      b.twarz = "cala";
      poprawki.push(`Za mało przebitek w bloku ${i + 1} (${Math.round((pokrycie / L) * 100)}% długości): twarz na całym bloku.`);
    }
  });

  // 6. Teksty na końcu listy: maks. 3, każdy wskazuje istniejący blok (indeks od 0).
  if (teksty.length > MAX_TEKSTOW) poprawki.push(`Za dużo tekstów na ekranie: zostały pierwsze ${MAX_TEKSTOW}.`);
  const ostatni = plan.bloki.length - 1;
  for (const t of teksty.slice(0, MAX_TEKSTOW)) {
    const idx = plan.bloki.indexOf(cele.get(t));
    t.przy_bloku = idx >= 0 ? idx : Math.max(0, Math.min(ostatni, Number.isInteger(t.przy_bloku) ? t.przy_bloku : 0));
    if (ostatni >= 0) plan.bloki.push(t);
  }

  if (!plan.bloki.length && !bledy.length) bledy.push("Po poprawkach plan nie ma żadnych bloków.");
  return { plan, poprawki, bledy };
}
