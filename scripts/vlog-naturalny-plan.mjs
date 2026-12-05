// Vlog naturalny: czysty moduł (bez I/O). Rodzaj vloga, plan bez AI, walidacja planu od Claude.
// Złożenie rolka.json (zlozRolke).

/**
 * @typedef {{id:string, plik:string, tekst:string, od:number, do:number, segmenty:number[][], dl:number, slowa:any[], min?:number}} Zdanie
 *   `min` (opcjonalne) = minuta doby nagrania, z którego pochodzi zdanie (godzina pliku mowy).
 * @typedef {{id:string, src:string, od:number, do:number, opis:string, godzina:string, min:number,
 *   zrodlo_godziny:"telefon"|"plik", twarz:boolean, tempo_propozycja:1|2|3|4, ocena:number, zrodlo:"rolka"}} Okno
 *   Okno ma w źródle długość `do - od`; na ekranie `(do - od) / tempo_propozycja`.
 *   Opcjonalnie `dl_klipu` (długość całego klipu, s): w lektorze przebitka może rosnąć w głąb klipu.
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
export const RODZAJE_VLOGA = ["auto", "dzien", "lektor", "opowiesc"];

// Rolka założona od razu jako vlog (nowa-rolka --vlog, panel „Vlog z dnia”): znacznik przed ułożeniem,
// żeby panel i telefon wiedziały, że to vlog naturalny. zlozRolke nadpisuje go po ułożeniu.
export function oznaczJakoVlog(rolka = {}, { rodzaj = "auto", dlugosc = 45, utworzono } = {}) {
  if (!RODZAJE_VLOGA.includes(rodzaj)) throw new Error(`Nieznany rodzaj vloga „${rodzaj}”. Dostępne: ${RODZAJE_VLOGA.join(", ")}.`);
  const cel = Math.min(90, Math.max(15, Number(dlugosc) || 45));
  return { ...rolka, montaz: "naturalny", format: 12, vlog: { rodzaj, dlugosc_cel: cel, utworzono: utworzono || new Date().toISOString(), naturalny: true } };
}

const r2 = (x) => Math.round(x * 100) / 100;
const klamra = (x, a, b) => Math.max(a, Math.min(b, x));
const dlOkna = (o) => (o.do - o.od) / (o.tempo_propozycja > 1 ? o.tempo_propozycja : 1);

export const TEKST_MAX_SLOW = 6;
export const TEKST_MAX_ZNAKOW = 40;
/** Tekst na ekranie: bez długich myślników (zamiast nich przecinek), maks. TEKST_MAX_SLOW słów i TEKST_MAX_ZNAKOW znaków (cięcie na słowie). */
export function przytnijTekst(tekst) {
  const slowa = String(tekst ?? "").replace(/\s*—\s*/g, ", ").replace(/^[,\s]+|[,\s]+$/g, "").split(/\s+/).filter(Boolean).slice(0, TEKST_MAX_SLOW);
  while (slowa.length > 1 && slowa.join(" ").length > TEKST_MAX_ZNAKOW) slowa.pop();
  return slowa.join(" ").slice(0, TEKST_MAX_ZNAKOW).replace(/[,;:\s]+$/, "");
}

/** Tempo okna obniżone tak, żeby na ekranie trwało co najmniej PRZEBITKA_MIN s (krótkie okno nie przyspiesza za mocno). */
export function tempoZMinimum(o, tempo) {
  const t = tempo > 1 ? Math.round(tempo) : 1;
  return Math.max(1, Math.min(t, Math.floor((o.do - o.od) / PRZEBITKA_MIN + 1e-9)));
}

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
  const wolne = [...okna].filter((o) => !o.twarz && dlOkna(o) >= PRZEBITKA_MIN - 1e-6).sort(poMin);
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
    if (dlOkna(o) < PRZEBITKA_MIN - 1e-6) { poprawki.push(`Usunięto okno ${id} (${gdzie}): na ekranie trwałoby krócej niż ${PRZEBITKA_MIN} s.`); return null; }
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
  if (rodzaj === "lektor" && dlugoscPlanu(plan, { zdania }) > limit + 1e-6) {
    // głos lektora gra w całości: nie ucinamy zdań, tylko ostrzegamy
    poprawki.push(`Lektor dłuższy niż cel (${dlugoscPlanu(plan, { zdania })} s).`);
  }
  // w lektorze głos gra w całości (R11): nic nie jest pominięte, choćby Claude tak napisał
  if (rodzaj === "lektor") plan.pominiete_zdania = [];
  const odcieteTu = [];
  while (rodzaj !== "lektor" && dlugoscPlanu(plan, { zdania }) > limit + 1e-6) {
    let idx = -1;
    for (let i = plan.bloki.length - 1; i >= 0; i--) if (plan.bloki[i].typ === "mowa") { idx = i; break; }
    if (idx < 0) break;
    const b = plan.bloki[idx];
    const odciete = b.zdania.pop();
    plan.pominiete_zdania.push(odciete);
    odcieteTu.push(odciete);
    b.przebitki = b.przebitki.filter((p) => b.zdania.includes(p.start_zdanie));
    if (!b.zdania.length) {
      plan.bloki.splice(idx, 1);
    }
  }
  plan.pominiete_zdania = [...new Set(plan.pominiete_zdania)];
  if (odcieteTu.length) poprawki.push(`Plan dłuższy niż ${r2(limit)} s: pominięto zdania ${odcieteTu.join(", ")}.`);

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
    const przed = String(t.tekst ?? "");
    t.tekst = przytnijTekst(przed);
    if (t.tekst !== przed.trim().replace(/\s+/g, " ")) poprawki.push(`Tekst na ekranie skrócony: „${t.tekst}”.`);
    if (!t.tekst) continue;
    const idx = plan.bloki.indexOf(cele.get(t));
    t.przy_bloku = idx >= 0 ? idx : Math.max(0, Math.min(ostatni, Number.isInteger(t.przy_bloku) ? t.przy_bloku : 0));
    if (ostatni >= 0) plan.bloki.push(t);
  }

  if (!plan.bloki.length && !bledy.length) bledy.push("Po poprawkach plan nie ma żadnych bloków.");
  return { plan, poprawki, bledy };
}

// ---------------------------------------------------------------------------
// Składanie rolka.json z planu
// ---------------------------------------------------------------------------

export const PRZERWA_PRZENIKANIE_MIN = 90;
const dlSeg = (segmenty) => segmenty.reduce((a, [od, doo]) => a + (doo - od), 0);
const nazwaBazowa = (p) => String(p).split(/[\\/]/).pop().replace(/\.[^.]+$/, "");

// Przebitka jako wpis `przebitki` ujęcia (czas rolki, `czas` = na ekranie).
const wpisPrzebitki = (o, start, czas) => ({
  src: o.src, od: o.od, start: r2(start), czas: r2(czas), ...(o.tempo_propozycja > 1 ? { tempo: o.tempo_propozycja } : {}),
});

// Oddech mowy (spec: pauza wycinana dopiero > 0,5 s, zostaje ok. 0,25 s).
export const PAUZA_ZOSTAJE = 0.5;
export const ODDECH_POL = 0.125; // dłuższa pauza między zdaniami: tyle po końcu i tyle przed początkiem
export const MARGINES_OD = 0.06, MARGINES_DO = 0.08; // brzegi ujęcia, jak w dopasuj-kwestie (segmentyMowy)
const r3 = (x) => Math.round(x * 1000) / 1000;

// Czas na osi sklejonych segmentów dla chwili `t` w pliku.
const osSegmentow = (segmenty, t) => segmenty.reduce((a, [od, doo]) => a + Math.max(0, Math.min(t, doo) - od), 0);

/**
 * Segmenty jednego ujęcia z ciągu zdań tego samego pliku.
 * Zdania sąsiednie w nagraniu (między nimi nie ma żadnego słowa: `poprzednie.po === zdanie.od`):
 * pauza <= PAUZA_ZOSTAJE zostaje cała, dłuższa skraca się do 2 x ODDECH_POL.
 * Brzegi ujęcia i cięcia między zdaniami niesąsiednimi dostają MARGINES_OD / MARGINES_DO,
 * ale nie dalej niż sąsiednie słowo (`przed`, `po` - 0,01) i nie poza klip (0, `po` = długość klipu).
 * Zdania bez `przed`/`po` (stary format) nie dostają marginesów.
 */
export function segmentySerii(zdania) {
  // a = początek pierwszego kawałka zdania, b = koniec ostatniego (bez marginesów)
  const pocz = (z, a) => r3(Math.min(a, Math.max(a - MARGINES_OD, z.przed ?? a, 0)));
  const kon = (z, b) => r3(Math.max(b, Math.min(b + MARGINES_DO, z.po == null ? (z.przed == null ? b : Infinity) : z.po - 0.01)));
  const segs = [];
  let p = null, pKoniec = 0;
  for (const z of zdania) {
    const zs = (z.segmenty || []).map((x) => [...x]);
    if (!zs.length) continue;
    const zKoniec = zs[zs.length - 1][1];
    if (!p) zs[0][0] = pocz(z, zs[0][0]);
    else if (p.po != null && Math.abs(p.po - zs[0][0]) < 1e-6) {
      if (zs[0][0] - pKoniec <= PAUZA_ZOSTAJE + 1e-6) { segs[segs.length - 1][1] = zs[0][1]; zs.shift(); }
      else { segs[segs.length - 1][1] = r3(pKoniec + ODDECH_POL); zs[0][0] = r3(zs[0][0] - ODDECH_POL); }
    } else { segs[segs.length - 1][1] = kon(p, pKoniec); zs[0][0] = pocz(z, zs[0][0]); }
    segs.push(...zs);
    p = z; pKoniec = zKoniec;
  }
  if (p) segs[segs.length - 1][1] = kon(p, pKoniec);
  // nachodzące kawałki (np. to samo zdanie dwa razy) łączymy, ale tylko do przodu (s[0] >= q[0]);
  // zdanie ustawione przed poprzednim w nagraniu (kolejność planu, np. zajawka) zostaje osobnym kawałkiem
  return segs.reduce((acc, s) => { const q = acc[acc.length - 1]; if (q && s[0] >= q[0] - 1e-6 && s[0] <= q[1] + 1e-6) q[1] = Math.max(q[1], s[1]); else acc.push(s); return acc; }, []);
}

// Blok mowy (nie lektor): kolejne ujęcia, po jednym na ciąg zdań z tego samego pliku.
function ujeciaMowy(b, zd, ok) {
  const zdania = b.zdania.map((id) => zd.get(id)).filter(Boolean);
  const serie = [];
  for (const z of zdania) {
    const s = serie[serie.length - 1];
    if (s && s.plik === z.plik) s.zdania.push(z); else serie.push({ plik: z.plik, zdania: [z] });
  }
  const ujecia = serie.map((s) => {
    const segmenty = segmentySerii(s.zdania);
    return {
      src: s.plik, od: segmenty[0]?.[0] ?? s.zdania[0].od, do: segmenty[segmenty.length - 1]?.[1] ?? s.zdania[s.zdania.length - 1].do, segmenty,
      dzwiek: true, glosnosc: 1, przebitki: [], _dl: dlSeg(segmenty), _s: s,
    };
  });
  // miejsce zdania na osi ujęcia = gdzie w sklejonych segmentach wypada jego pierwsze słowo
  const gdzie = (idZdania) => {
    for (const u of ujecia) {
      const z = u._s.zdania.find((x) => x.id === idZdania);
      if (z) return { u, off: osSegmentow(u.segmenty, z.od) };
    }
    return null;
  };
  const pierwszeKoniec = ujecia.length ? osSegmentow(ujecia[0].segmenty, ujecia[0]._s.zdania[0].do) : 0;
  const kandydaci = [];
  (b.przebitki || []).forEach((p, i) => {
    const o = ok.get(p.id);
    const g = gdzie(p.start_zdanie) || (ujecia[0] ? { u: ujecia[0], off: 0 } : null);
    if (!o || !g) return;
    let { u, off } = g;
    if (b.twarz === "brak" && i === 0) { u = ujecia[0]; off = 0; }
    else if (b.twarz === "poczatek" && u === ujecia[0]) off = Math.max(off, pierwszeKoniec);
    kandydaci.push({ o, u, off, czas: p.czas, i });
  });
  // w jednym ujęciu przebitki idą po kolei: start = max(zdanie, koniec poprzedniej), przycięte do końca ujęcia
  for (const u of ujecia) {
    let koniec = 0;
    for (const k of kandydaci.filter((x) => x.u === u).sort((a, c) => a.off - c.off || a.i - c.i)) {
      const start = Math.max(k.off, koniec);
      const czas = Math.min(k.czas, u._dl - start);
      if (czas < PRZEBITKA_MIN - 1e-6) continue;
      u.przebitki.push(wpisPrzebitki(k.o, start, czas));
      koniec = start + czas;
    }
  }
  for (const u of ujecia) { delete u._dl; delete u._s; }
  return ujecia;
}

// Lektor: obraz = przebitki po kolei na osi uciętego lektora, całość pokrywa długość lektora (R9).
// Gdy okno zna długość klipu (`dl_klipu`), przebitka może rosnąć w głąb klipu do LEKTOR_PRZEBITKA_MAX s
// (nie wchodząc na inne użyte okno tego klipu). Luki >= PRZEBITKA_MIN wypełniają nieużyte okna
// (bez twarzy, chyba że jest zgoda), najbliższe godziną. Dopiero reszta to stopklatka.
export const LEKTOR_PRZEBITKA_MAX = 6;
const tempoOkna = (o) => (o.tempo_propozycja > 1 ? o.tempo_propozycja : 1);
function ujeciaLektora(plan, zd, ok, { okna = [], zgoda = "nie dotyczy" } = {}) {
  // głos gra cały ucięty lektor: oś = czasy lektora (zdanie.od), pokrycie = do końca ostatniego zdania
  const L = Math.max(0, ...[...zd.values()].map((z) => z.do));
  const pozycje = [];
  for (const b of plan.bloki) {
    if (b.typ !== "mowa") continue;
    for (const p of b.przebitki || []) {
      const o = ok.get(p.id);
      if (!o) continue;
      pozycje.push({ o, s: zd.get(p.start_zdanie)?.od ?? 0, d: Math.min(p.czas, dlOkna(o)) });
    }
  }
  pozycje.sort((a, c) => a.s - c.s);
  // początki na osi lektora: zdanie.od; przebitki na tym samym zdaniu idą jedna za drugą; obraz zaczyna się w 0
  pozycje.forEach((x, i) => {
    const prev = pozycje[i - 1];
    if (i === 0) x.b = 0;
    else x.b = x.s > prev.s + 0.01 && x.s > prev.b + 0.01 ? x.s : prev.b + prev.d;
  });
  for (let i = pozycje.length - 1; i >= 0; i--) if (pozycje[i].b >= L - 0.01 && i > 0) pozycje.splice(i, 1);
  // maks. czas na ekranie: okno albo dalej w głąb klipu, do najbliższego innego użytego okna tego klipu
  const maks = (o) => {
    if (!Number.isFinite(o.dl_klipu)) return dlOkna(o);
    const granica = Math.min(o.dl_klipu, ...pozycje.filter((x) => x.o !== o && x.o.src === o.src && x.o.od > o.od).map((x) => x.o.od));
    return Math.max(dlOkna(o), Math.min(LEKTOR_PRZEBITKA_MAX, (granica - o.od) / tempoOkna(o)));
  };
  // każda przebitka wypełnia przedział do następnej (ostatnia do końca lektora): skrócona, rozciągnięta, reszta = luka
  pozycje.forEach((x, i) => {
    const span = (i + 1 < pozycje.length ? pozycje[i + 1].b : L) - x.b;
    x.d = Math.min(x.d, span);
    x.d += Math.max(0, Math.min(span - x.d, maks(x.o) - x.d));
    x.hold = span - x.d;
  });
  // luki: nieużyte okna, których materiał nie nachodzi na fragment klipu już pokazany
  const pula = okna.filter((o) => !pozycje.some((x) => x.o === o) && (!o.twarz || zgoda === "tak") && dlOkna(o) >= PRZEBITKA_MIN - 1e-6);
  const zajete = (o) => pozycje.some((x) => x.o.src === o.src && Math.min(o.do, x.o.od + x.d * tempoOkna(x.o)) - Math.max(o.od, x.o.od) > 0.01);
  for (let i = 0; i < pozycje.length; i++) {
    const x = pozycje[i];
    if (x.hold < PRZEBITKA_MIN - 1e-6) continue;
    const kand = pula.filter((o) => !zajete(o));
    if (!kand.length) continue;
    const y = kand.reduce((a, c) => (Math.abs(c.min - x.o.min) < Math.abs(a.min - x.o.min) ? c : a));
    pula.splice(pula.indexOf(y), 1);
    const nowa = { o: y, b: x.b + x.d, d: 0 };
    pozycje.splice(i + 1, 0, nowa);
    nowa.d = Math.min(x.hold, maks(y));
    nowa.hold = x.hold - nowa.d;
    x.hold = 0; // dalsza luka należy do nowej pozycji (następny obrót pętli)
  }
  const ujecia = pozycje.map((x) => {
    const tempo = tempoOkna(x.o);
    return {
      src: x.o.src, od: x.o.od, do: r2(x.o.od + x.d * tempo),
      ...(tempo > 1 ? { tempo, dzwiek: false } : { dzwiek: true, glosnosc: 0.15 }),
    };
  });
  pozycje.forEach((x, i) => { if (x.hold > 0.01) ujecia[i].stopklatka = { czas: r2(x.hold) }; });
  return ujecia;
}

/**
 * Plan -> nowy rolka.json (bez I/O, nie zmienia wejścia).
 * `lektor` = {src, napisy} albo null; zdania lektora leżą na osi uciętego lektora (ich `dl` składa się na oś).
 * `zgoda` (wynik zgodaNaWizerunek): w lektorze luki wypełniają tylko okna bez twarzy, chyba że "tak".
 */
export function zlozRolke({ rolka = {}, rodzaj, plan, zdania, okna, lektor = null, cel, utworzono, zgoda = "nie dotyczy" }) {
  const zd = new Map(zdania.map((z) => [z.id, z]));
  const ok = new Map(okna.map((o) => [o.id, o]));
  const wyjscie = structuredClone(rolka || {});
  const blokiCzasowe = plan.bloki.filter((b) => b.typ !== "tekst");
  const tekst = plan.bloki.filter((b) => b.typ === "tekst");
  const poczatkiBlokow = new Map(); // blok -> {start, min}
  let ujecia = [];
  const sceny = [];
  const zrodla = {};

  if (rodzaj === "lektor" && lektor) {
    ujecia = ujeciaLektora(plan, zd, ok, { okna, zgoda });
    let t = 0;
    for (const b of plan.bloki) {
      if (b.typ !== "mowa") continue;
      poczatkiBlokow.set(b, { start: zd.get(b.zdania[0])?.od ?? t });
      t = zd.get(b.zdania[b.zdania.length - 1])?.do ?? t;
    }
  } else {
    let t = 0, poprzedniaChwila = false;
    blokiCzasowe.forEach((b, i) => {
      let grupa = [];
      let dl = 0, min = null;
      if (b.typ === "mowa") {
        grupa = ujeciaMowy(b, zd, ok);
        dl = b.zdania.reduce((a, id) => a + (zd.get(id)?.dl || 0), 0);
        min = zd.get(b.zdania[0])?.min;
        if (poprzedniaChwila && grupa.length) grupa[0].dzwiek_wczesniej = 0.3;
        for (const u of grupa) zrodla[u.src] = `napisy/slowa/${nazwaBazowa(u.src)}.json`;
      } else {
        const o = ok.get(b.przebitka);
        if (o) {
          const tempo = o.tempo_propozycja > 1 ? o.tempo_propozycja : 1;
          grupa = [{
            src: o.src, od: o.od, do: r2(o.od + b.czas * tempo),
            dzwiek: tempo > 1 ? false : b.dzwiek !== false, glosnosc: 0.8, ...(tempo > 1 ? { tempo } : {}),
          }];
          dl = b.czas; min = o.min;
        }
      }
      poczatkiBlokow.set(b, { start: t, min });
      t += dl;
      poprzedniaChwila = b.typ === "chwila" && grupa.length > 0;
      if (grupa.length) grupa[grupa.length - 1]._blok = i;
      ujecia.push(...grupa);
    });
    // przejścia: cięcie, przy dużej przerwie godzin przenikanie
    ujecia.forEach((u, i) => {
      if (i === ujecia.length - 1) { delete u._blok; return; }
      u.przejscie_po = "ciecie";
      if (u._blok !== undefined) {
        const a = poczatkiBlokow.get(blokiCzasowe[u._blok]);
        const nast = blokiCzasowe.slice(u._blok + 1).map((b) => poczatkiBlokow.get(b)).find(Boolean);
        if (Number.isFinite(a?.min) && Number.isFinite(nast?.min) && nast.min - a.min > PRZERWA_PRZENIKANIE_MIN) u.przejscie_po = "przenikanie";
      }
      delete u._blok;
    });
  }
  if (rodzaj === "lektor" && lektor) ujecia.forEach((u, i) => { if (i < ujecia.length - 1) u.przejscie_po = "ciecie"; });

  for (const t of tekst) {
    const b = blokiCzasowe[t.przy_bloku];
    const start = (poczatkiBlokow.get(b)?.start ?? 0) + 0.3;
    sceny.push({ szablon: "tekst-natywny", start: r2(start), czas: 1.8, dane: { tekst: t.tekst } });
  }

  wyjscie.montaz = "naturalny";
  wyjscie.format = 12;
  wyjscie.vlog = { rodzaj, dlugosc_cel: cel, utworzono: utworzono || new Date().toISOString(), naturalny: true };
  wyjscie.ujecia = ujecia;
  wyjscie.sceny = sceny;
  if (rodzaj === "lektor" && lektor) {
    wyjscie.voiceover = { src: lektor.src, start: 0 };
    wyjscie.napisy = { wlacz: true, plik: lektor.napisy, zrodlo: lektor.src };
  } else {
    delete wyjscie.voiceover;
    wyjscie.napisy = { wlacz: true, zrodla };
  }
  // zajawka (błysk z efektem na starcie) to efekt reklamowy, którego montaż naturalny sam nie wyłącza
  wyjscie.efekty = { ...(wyjscie.efekty || {}), zapetlenie: true, wytnij_cisze: false, tlo_z_nagran: true };
  if (wyjscie.efekty.zajawka) wyjscie.efekty.zajawka = false;
  return wyjscie;
}

// ---------------------------------------------------------------------------
// Po zapisie rolka.json: które klipy stabilizować i co wyrównać kolorem
// ---------------------------------------------------------------------------

/**
 * Poruszone okna użyte w montażu: `ruch` > `prog` × mediana dnia i > `minRuch` (jak „poruszony” w vlog.mjs).
 * Zwraca klipy (src) od najmocniej poruszonego: `stabilizuj` (maks. `max`) i `pominiete` (ponad limit).
 */
export function doStabilizacji(okna, uzyte, medRuch, { prog = 6, max = 3, minRuch = 12 } = {}) {
  const srcs = [...new Set(okna.filter((o) => uzyte.has(o.id) && o.ruch > prog * medRuch && o.ruch > minRuch).sort((a, b) => b.ruch - a.ruch).map((o) => o.src))];
  return { stabilizuj: srcs.slice(0, max), pominiete: srcs.slice(max) };
}

/**
 * Kolor dnia: wzór = pierwsze nagranie z mową (lista `mowy` w kolejności godzin, {src, jasnosc}) z jasnością ≥ `jasnoscMin`,
 * które jest ujęciem w rolce; `tylko` = ujęcia i przebitki, które NIE są nagraniami z mową (te zostają bez zmian nazwy,
 * bo trzymają je napisy i cache). Brak wzoru = null (kolor pominięty).
 */
export function celeKoloru(rolka, mowy, { jasnoscMin = 45 } = {}) {
  const ujecia = rolka?.ujecia || [];
  const mowa = new Set(mowy.map((m) => m.src));
  const wzor = mowy.find((m) => m.jasnosc >= jasnoscMin && ujecia.some((u) => u.src === m.src))?.src || null;
  const tylko = [...new Set(ujecia.flatMap((u) => [u.src, ...(u.przebitki || []).map((p) => p.src)]).filter((s) => s && !mowa.has(s)))];
  return { wzor, tylko };
}
