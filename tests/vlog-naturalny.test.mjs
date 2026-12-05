import { test } from "node:test";
import assert from "node:assert/strict";
import { wykryjRodzaj, planBezAI, walidujPlan, dlugoscPlanu, SCHEMAT_PLANU, zlozRolke, przytnijTekst, tempoZMinimum } from "../scripts/vlog-naturalny-plan.mjs";

const zdanie = (id, dl, plik = "a.mp4") => ({ id, plik, tekst: id, od: 0, do: dl, segmenty: [[0, dl]], dl, slowa: [] });
const okno = (id, { min = 600, twarz = false, tempo = 1, dl = 5, ocena = 0.5, zrodlo_godziny = "telefon" } = {}) => ({
  id, src: `proxy/${id}.mp4`, od: 0, do: dl, opis: id, godzina: `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`,
  min, zrodlo_godziny, twarz, tempo_propozycja: tempo, ocena, zrodlo: "rolka",
});
const bloki = (plan, typ) => plan.bloki.filter((b) => b.typ === typ);

test("wykryjRodzaj", () => {
  assert.equal(wykryjRodzaj({ lektor: "audio/lektor.wav", nagraniaMowy: [] }).rodzaj, "lektor");
  assert.equal(wykryjRodzaj({ lektor: null, nagraniaMowy: [{ plik: "a", dl: 40, mowaS: 30 }] }).rodzaj, "opowiesc");
  assert.equal(wykryjRodzaj({ lektor: null, nagraniaMowy: [1, 2, 3].map((i) => ({ plik: `a${i}`, dl: 5, mowaS: 4 })) }).rodzaj, "dzien");
  assert.equal(wykryjRodzaj({ lektor: null, nagraniaMowy: [] }).rodzaj, "dzien");
  assert.equal(wykryjRodzaj({ lektor: null, nagraniaMowy: [{ plik: "a", dl: 40, mowaS: 10 }] }).rodzaj, "dzien");
  assert.ok(wykryjRodzaj({ lektor: null, nagraniaMowy: [] }).powod);
});

test("SCHEMAT_PLANU wymaga bloków", () => {
  assert.deepEqual(SCHEMAT_PLANU.required, ["bloki", "pominiete_zdania", "uzasadnienie"]);
});

test("planBezAI dzien: chwile w kolejności min", () => {
  const okna = [okno("P1", { min: 600 }), okno("P2", { min: 540 }), okno("P3", { min: 720 })];
  const p = planBezAI({ rodzaj: "dzien", zdania: [], okna, cel: 45 });
  assert.deepEqual(bloki(p, "chwila").map((b) => b.przebitka), ["P2", "P1", "P3"]);
  assert.equal(bloki(p, "mowa").length, 0);
});

test("planBezAI dzien: mowa z twarzą, chwile między blokami", () => {
  const zdania = [zdanie("Z1", 4, "a.mp4"), zdanie("Z2", 4, "a.mp4"), zdanie("Z3", 5, "b.mp4"), zdanie("Z4", 5, "c.mp4")];
  const okna = [okno("P1", { min: 540, ocena: 0.3 }), okno("P2", { min: 545, ocena: 0.9 }), okno("P3", { min: 700 })];
  const p = planBezAI({ rodzaj: "dzien", zdania, okna });
  assert.deepEqual(p.bloki.map((b) => b.typ), ["mowa", "chwila", "mowa", "chwila", "mowa"]);
  assert.ok(bloki(p, "mowa").every((b) => b.twarz === "cala"));
  assert.equal(p.bloki[1].przebitka, "P2");
  assert.equal(p.bloki[1].czas, 2);
});

test("planBezAI dzien: mieszane zrodlo_godziny, bez wyjątku", () => {
  const okna = [okno("P1", { min: 650, zrodlo_godziny: "plik" }), okno("P2", { min: 610, zrodlo_godziny: "telefon" })];
  const p = planBezAI({ rodzaj: "dzien", zdania: [], okna });
  assert.deepEqual(bloki(p, "chwila").map((b) => b.przebitka), ["P2", "P1"]);
});

test("planBezAI dzien: chronologicznie po min zdań", () => {
  const zdania = [{ ...zdanie("Z1", 5, "a.mp4"), min: 600 }, { ...zdanie("Z2", 5, "b.mp4"), min: 720 }];
  const okna = [okno("P1", { min: 800 }), okno("P2", { min: 540 }), okno("P3", { min: 650 })];
  const p = planBezAI({ rodzaj: "dzien", zdania, okna });
  assert.deepEqual(p.bloki.map((b) => b.przebitka || b.zdania[0]), ["P2", "Z1", "P3", "Z2", "P1"]);
});

test("planBezAI lektor: jeden blok brak, przebitki po kolei", () => {
  const zdania = [zdanie("Z1", 8), zdanie("Z2", 8), zdanie("Z3", 8)];
  const okna = [okno("P1", { min: 700 }), okno("P2", { min: 500 }), okno("P3", { min: 600 })];
  const p = planBezAI({ rodzaj: "lektor", zdania, okna });
  assert.equal(p.bloki.length, 1);
  assert.equal(p.bloki[0].twarz, "brak");
  assert.deepEqual(p.bloki[0].przebitki.map((x) => x.id), ["P2", "P3", "P1"]);
  assert.ok(p.bloki[0].przebitki.every((x) => zdania.some((z) => z.id === x.start_zdanie)));
});

test("planBezAI opowiesc: pierwszy blok poczatek, ostatnie zdanie z twarzą", () => {
  const zdania = [zdanie("Z1", 6), zdanie("Z2", 8), zdanie("Z3", 8), zdanie("Z4", 6)];
  const okna = [okno("P1", { min: 500 }), okno("P2", { min: 600 })];
  const p = planBezAI({ rodzaj: "opowiesc", zdania, okna });
  assert.equal(p.bloki[0].twarz, "poczatek");
  assert.equal(p.bloki.at(-1).twarz, "cala");
  assert.deepEqual(p.bloki.at(-1).zdania, ["Z4"]);
  assert.ok(p.bloki[0].przebitki.every((x) => x.start_zdanie !== "Z1"));
});

const kontekst = (o = {}) => ({ rodzaj: "dzien", zdania: [zdanie("Z1", 10), zdanie("Z2", 10)], okna: [okno("P1"), okno("P2"), okno("P3")], cel: 45, zgoda: "tak", ...o });
const mowa = (zdania, przebitki = [], twarz = "cala") => ({ typ: "mowa", zdania, twarz, przebitki });

test("walidujPlan: nieznane id przebitki usunięte", () => {
  const plan = { bloki: [mowa(["Z1"], [{ id: "PX", start_zdanie: "Z1", czas: 2 }, { id: "P1", start_zdanie: "Z1", czas: 2 }])], pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst());
  assert.deepEqual(w.plan.bloki[0].przebitki.map((p) => p.id), ["P1"]);
  assert.ok(w.poprawki.length);
});

test("walidujPlan: twarz bez zgody usunięta, ze zgodą zostaje", () => {
  const okna = [okno("P1", { twarz: true }), okno("P2")];
  const plan = { bloki: [mowa(["Z1"], [{ id: "P1", start_zdanie: "Z1", czas: 2 }])], pominiete_zdania: [], uzasadnienie: "" };
  assert.equal(walidujPlan(plan, kontekst({ okna, zgoda: "nie" })).plan.bloki[0].przebitki.length, 0);
  assert.equal(walidujPlan(plan, kontekst({ okna, zgoda: "nie dotyczy" })).plan.bloki[0].przebitki.length, 0);
  assert.equal(walidujPlan(plan, kontekst({ okna, zgoda: "tak" })).plan.bloki[0].przebitki.length, 1);
});

test("walidujPlan: to samo okno dwa razy, drugie usunięte", () => {
  const plan = {
    bloki: [mowa(["Z1"], [{ id: "P1", start_zdanie: "Z1", czas: 2 }]), { typ: "chwila", przebitka: "P1", czas: 2, dzwiek: true }, mowa(["Z2"])],
    pominiete_zdania: [], uzasadnienie: "",
  };
  const w = walidujPlan(plan, kontekst());
  assert.equal(w.plan.bloki.length, 2);
  assert.equal(bloki(w.plan, "chwila").length, 0);
});

test("walidujPlan: czasy przebitek", () => {
  const plan = { bloki: [mowa(["Z1"], [{ id: "P1", start_zdanie: "Z1", czas: 6 }, { id: "P2", start_zdanie: "Z1", czas: 0.5 }])], pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst({ okna: [okno("P1", { dl: 10 }), okno("P2", { dl: 10 }), okno("P3", { dl: 3 })] }));
  assert.equal(w.plan.bloki[0].przebitki[0].czas, 4);
  assert.equal(w.plan.bloki[0].przebitki[1].czas, 1.2);
  const plan2 = { bloki: [mowa(["Z1"], [{ id: "P3", start_zdanie: "Z1", czas: 4 }])], pominiete_zdania: [], uzasadnienie: "" };
  assert.equal(walidujPlan(plan2, kontekst({ okna: [okno("P3", { dl: 3 })] })).plan.bloki[0].przebitki[0].czas, 3);
});

test("walidujPlan: 5 tekstów -> 3", () => {
  const plan = { bloki: [mowa(["Z1"]), mowa(["Z2"]), ...[0, 1, 0, 1, 0].map((n, i) => ({ typ: "tekst", tekst: `t${i}`, przy_bloku: n }))], pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst());
  assert.equal(bloki(w.plan, "tekst").length, 3);
  assert.ok(bloki(w.plan, "tekst").every((t) => w.plan.bloki[t.przy_bloku]?.typ === "mowa"));
});

test("walidujPlan: przyspieszona chwila bez dźwięku", () => {
  const okna = [okno("P1", { tempo: 3, dl: 9 })];
  const plan = { bloki: [mowa(["Z1"]), { typ: "chwila", przebitka: "P1", czas: 2, dzwiek: true }], pominiete_zdania: [], uzasadnienie: "" };
  assert.equal(walidujPlan(plan, kontekst({ okna })).plan.bloki[1].dzwiek, false);
});

test("walidujPlan: za mało przebitek pod blok brak -> cala (nie lektor)", () => {
  const plan = { bloki: [mowa(["Z0"]), mowa(["Z1"], [{ id: "P1", start_zdanie: "Z1", czas: 4 }, { id: "P2", start_zdanie: "Z1", czas: 4 }], "brak")], pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst({ zdania: [zdanie("Z0", 5), zdanie("Z1", 40)], cel: 60 }));
  assert.equal(w.plan.bloki[1].twarz, "cala");
  assert.ok(w.poprawki.some((p) => /za mało przebitek/i.test(p)));
});

test("walidujPlan: pierwszy blok mowy w dzien dostaje twarz, lektor nie", () => {
  const plan = { bloki: [mowa(["Z1"], [{ id: "P1", start_zdanie: "Z1", czas: 4 }, { id: "P2", start_zdanie: "Z1", czas: 4 }, { id: "P3", start_zdanie: "Z1", czas: 4 }], "brak")], pominiete_zdania: [], uzasadnienie: "" };
  assert.equal(walidujPlan(plan, kontekst({ zdania: [zdanie("Z1", 10)] })).plan.bloki[0].twarz, "poczatek");
  assert.equal(walidujPlan(plan, kontekst({ rodzaj: "lektor", zdania: [zdanie("Z1", 10)] })).plan.bloki[0].twarz, "brak");
});

test("walidujPlan: za długi plan skrócony po zdaniach", () => {
  const zdania = Array.from({ length: 8 }, (_, i) => zdanie(`Z${i + 1}`, 10));
  const plan = { bloki: [mowa(zdania.map((z) => z.id))], pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst({ zdania, cel: 45 }));
  assert.ok(dlugoscPlanu(w.plan, { zdania }) <= 54);
  assert.deepEqual(w.plan.pominiete_zdania.sort(), ["Z6", "Z7", "Z8"]);
  assert.equal(w.plan.bloki[0].zdania.length, 5);
});

test("walidujPlan: błędy nie do naprawy", () => {
  const zle = mowa(["X1"]);
  const plan = { bloki: [zle, mowa(["X2"]), mowa(["X3"]), mowa(["Z1"])], pominiete_zdania: [], uzasadnienie: "" };
  assert.ok(walidujPlan(plan, kontekst()).bledy.length > 0);
  assert.ok(walidujPlan({ bloki: [], pominiete_zdania: [], uzasadnienie: "" }, kontekst()).bledy.length > 0);
  assert.equal(walidujPlan({ bloki: [mowa(["Z1"])], pominiete_zdania: [], uzasadnienie: "" }, kontekst()).bledy.length, 0);
});

test("dlugoscPlanu: mowa + chwile, tekst i przebitki nie dodają", () => {
  const zdania = [zdanie("Z1", 10), zdanie("Z2", 5)];
  const plan = { bloki: [mowa(["Z1", "Z2"], [{ id: "P1", start_zdanie: "Z1", czas: 3 }]), { typ: "chwila", przebitka: "P1", czas: 2, dzwiek: true }, { typ: "tekst", tekst: "x", przy_bloku: 0 }] };
  assert.equal(dlugoscPlanu(plan, { zdania, okna: [] }), 17);
});

test("walidujPlan: lektor z małym pokryciem zostaje brak, z poprawką", () => {
  const plan = { bloki: [mowa(["Z1"], [{ id: "P1", start_zdanie: "Z1", czas: 4 }], "brak")], pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst({ rodzaj: "lektor", zdania: [zdanie("Z1", 40)] }));
  assert.equal(w.plan.bloki[0].twarz, "brak");
  assert.ok(w.poprawki.some((p) => /za mało ujęć pod lektora/i.test(p)));
});

test("walidujPlan: same chwile 120 s skrócone do <= 54 s", () => {
  const okna = Array.from({ length: 30 }, (_, i) => okno(`P${i + 1}`, { dl: 10, ocena: i / 30 }));
  const plan = { bloki: okna.map((o) => ({ typ: "chwila", przebitka: o.id, czas: 4, dzwiek: true })), pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst({ okna, zdania: [] }));
  assert.ok(dlugoscPlanu(w.plan, { zdania: [] }) <= 54);
  assert.ok(w.poprawki.some((p) => /usunięto chwilę/.test(p)));
});

test("walidujPlan: chwile wypadają przed mową, najniższa ocena pierwsza", () => {
  const okna = Array.from({ length: 15 }, (_, i) => okno(`P${i + 1}`, { dl: 10, ocena: (i + 1) / 20 }));
  const plan = { bloki: [mowa(["Z1"]), ...okna.map((o) => ({ typ: "chwila", przebitka: o.id, czas: 4, dzwiek: true }))], pominiete_zdania: [], uzasadnienie: "" };
  const zdania = [zdanie("Z1", 10)];
  const w = walidujPlan(plan, kontekst({ okna, zdania }));
  assert.ok(dlugoscPlanu(w.plan, { zdania }) <= 54);
  assert.deepEqual(w.plan.bloki[0].zdania, ["Z1"]);
  assert.deepEqual(w.plan.pominiete_zdania, []);
  const zostaly = bloki(w.plan, "chwila").map((b) => b.przebitka);
  assert.ok(!zostaly.includes("P1") && zostaly.includes("P15"));
});

// --- zlozRolke ---
const zd2 = (id, plik, od, doo, segmenty, min) => ({ id, plik, tekst: id, od, do: doo, segmenty, dl: segmenty.reduce((a, [x, y]) => a + y - x, 0), slowa: [], min });
const zlozMowa = (extra = {}) => {
  const zdania = [zd2("Z1", "proxy/M1.mp4", 0, 2, [[0, 2]], 600), zd2("Z2", "proxy/M1.mp4", 3, 5, [[3, 5]], 600)];
  const okna = [okno("P1", { min: 600, dl: 6 })];
  const plan = { bloki: [{ typ: "mowa", zdania: ["Z1", "Z2"], twarz: "cala", przebitki: [{ id: "P1", start_zdanie: "Z2", czas: 1.5 }] }], pominiete_zdania: [], uzasadnienie: "" };
  return { rolka: { tytul: "T", znaczniki: [{ id: "x" }] }, rodzaj: "dzien", plan, zdania, okna, lektor: null, cel: 45, utworzono: "2026-12-04T00:00:00.000Z", ...extra };
};

test("zlozRolke: mowa z segmentami, przebitka start od zdania, pola zachowane", () => {
  const wej = zlozMowa({ rolka: { tytul: "T", znaczniki: [{ id: "x" }], efekty: { punch_in: true } } });
  const kopia = JSON.stringify(wej);
  const r = zlozRolke(wej);
  assert.equal(JSON.stringify(wej), kopia, "wejście bez zmian");
  assert.equal(r.montaz, "naturalny"); assert.equal(r.format, 12);
  assert.deepEqual(r.vlog, { rodzaj: "dzien", dlugosc_cel: 45, utworzono: "2026-12-04T00:00:00.000Z", naturalny: true });
  assert.equal(r.tytul, "T"); assert.deepEqual(r.znaczniki, [{ id: "x" }]);
  assert.equal(r.ujecia.length, 1);
  const u = r.ujecia[0];
  assert.deepEqual([u.src, u.od, u.do, u.dzwiek, u.glosnosc], ["proxy/M1.mp4", 0, 5, true, 1]);
  assert.deepEqual(u.segmenty, [[0, 2], [3, 5]]);
  assert.equal(u.przebitki[0].start, 2);
  assert.equal(u.przebitki[0].src, "proxy/P1.mp4");
  assert.deepEqual(r.napisy, { wlacz: true, zrodla: { "proxy/M1.mp4": "napisy/slowa/M1.json" } });
  assert.deepEqual(r.efekty, { punch_in: true, zapetlenie: true, wytnij_cisze: false, tlo_z_nagran: true });
});

test("zlozRolke: bez zajawki ze starej rolki (błysk na starcie to efekt reklamowy)", () => {
  const r = zlozRolke(zlozMowa({ rolka: { efekty: { zajawka: true, punch_in: true } } }));
  assert.equal(r.efekty.zajawka, false);
});

test("zlozRolke: twarz brak = przebitka od 0, poczatek = od końca pierwszego zdania", () => {
  const a = zlozMowa(); a.plan.bloki[0].twarz = "brak";
  assert.equal(zlozRolke(a).ujecia[0].przebitki[0].start, 0);
  const b = zlozMowa(); b.plan.bloki[0].twarz = "poczatek"; b.plan.bloki[0].przebitki[0].start_zdanie = "Z1";
  assert.equal(zlozRolke(b).ujecia[0].przebitki[0].start, 2);
});

test("zlozRolke: blok z dwóch plików = dwa ujęcia", () => {
  const w = zlozMowa();
  w.zdania[1] = zd2("Z2", "proxy/M2.mp4", 1, 4, [[1, 4]], 610);
  const r = zlozRolke(w);
  assert.equal(r.ujecia.length, 2);
  assert.equal(r.ujecia[1].src, "proxy/M2.mp4");
  assert.equal(r.ujecia[1].przebitki[0].start, 0);
  assert.equal(Object.keys(r.napisy.zrodla).length, 2);
});

test("zlozRolke: chwila z tempem, dzwiek_wczesniej na mowie po chwili, tekst, przenikanie", () => {
  const zdania = [zd2("Z1", "proxy/M1.mp4", 0, 3, [[0, 3]], 840)];
  const okna = [okno("P1", { min: 600, tempo: 3, dl: 9 })];
  const plan = { bloki: [
    { typ: "chwila", przebitka: "P1", czas: 2, dzwiek: true },
    { typ: "mowa", zdania: ["Z1"], twarz: "cala", przebitki: [] },
    { typ: "tekst", tekst: "Rano", przy_bloku: 1 },
  ], pominiete_zdania: [], uzasadnienie: "" };
  const r = zlozRolke({ rolka: {}, rodzaj: "dzien", plan, zdania, okna, cel: 30 });
  const [c, m] = r.ujecia;
  assert.equal(c.tempo, 3); assert.equal(c.dzwiek, false); assert.equal(c.glosnosc, 0.8);
  assert.equal(c.do - c.od, 2 * 3);
  assert.equal(m.dzwiek_wczesniej, 0.3);
  assert.equal(c.dzwiek_wczesniej, undefined);
  assert.equal(c.przejscie_po, "przenikanie");
  assert.deepEqual(r.sceny, [{ szablon: "tekst-natywny", start: 2.3, czas: 1.8, dane: { tekst: "Rano" } }]);
});

test("zlozRolke: przerwa 60 min = cięcie", () => {
  const zdania = [zd2("Z1", "proxy/M1.mp4", 0, 3, [[0, 3]], 660)];
  const plan = { bloki: [{ typ: "chwila", przebitka: "P1", czas: 2, dzwiek: true }, { typ: "mowa", zdania: ["Z1"], twarz: "cala", przebitki: [] }], pominiete_zdania: [], uzasadnienie: "" };
  assert.equal(zlozRolke({ rolka: {}, rodzaj: "dzien", plan, zdania, okna: [okno("P1", { min: 600 })], cel: 30 }).ujecia[0].przejscie_po, "ciecie");
});

const lektorWej = (przebitki, okna) => ({
  rolka: {}, rodzaj: "lektor", cel: 45, lektor: { src: "audio/lektor_ciety.wav", napisy: "napisy/lektor.json" }, okna,
  zdania: [zd2("Z1", "audio/lektor_ciety.wav", 0, 4, [[0, 4]]), zd2("Z2", "audio/lektor_ciety.wav", 4, 8, [[4, 8]])],
  plan: { bloki: [{ typ: "mowa", zdania: ["Z1", "Z2"], twarz: "brak", przebitki }], pominiete_zdania: [], uzasadnienie: "" },
});

test("zlozRolke lektor: voiceover, napisy, ujęcia cicho pod głosem", () => {
  const r = zlozRolke(lektorWej([{ id: "P1", start_zdanie: "Z1", czas: 4 }, { id: "P2", start_zdanie: "Z2", czas: 4 }], [okno("P1"), okno("P2")]));
  assert.deepEqual(r.voiceover, { src: "audio/lektor_ciety.wav", start: 0 });
  assert.deepEqual(r.napisy, { wlacz: true, plik: "napisy/lektor.json", zrodlo: "audio/lektor_ciety.wav" });
  assert.equal(r.ujecia.length, 2);
  for (const u of r.ujecia) { assert.equal(u.dzwiek, true); assert.equal(u.glosnosc, 0.15); assert.equal(u.stopklatka, undefined); }
});

test("zlozRolke lektor R9: przebitki rozciągnięte do okna, reszta luki = stopklatka", () => {
  // lektor 8 s, Z2 od 4; przebitki 2 + 2 s; okno P1 3 s, P2 2 s: P1 -> 3 s + stopklatka 1 (P2 od 4), P2 2 s + stopklatka 2 na końcu
  const r = zlozRolke(lektorWej([{ id: "P1", start_zdanie: "Z1", czas: 2 }, { id: "P2", start_zdanie: "Z2", czas: 2 }], [okno("P1", { dl: 3 }), okno("P2", { dl: 2 })]));
  const dur = (u) => u.do - u.od;
  assert.equal(dur(r.ujecia[0]), 3);
  assert.equal(dur(r.ujecia[1]), 2);
  assert.deepEqual(r.ujecia[0].stopklatka, { czas: 1 });
  assert.deepEqual(r.ujecia[1].stopklatka, { czas: 2 });
  const suma = r.ujecia.reduce((a, u) => a + dur(u) + (u.stopklatka?.czas || 0), 0);
  assert.equal(suma, 8);
});

test("zlozRolke lektor R9: gdy okna pokrywają całość, bez stopklatki", () => {
  const r = zlozRolke(lektorWej([{ id: "P1", start_zdanie: "Z1", czas: 2 }], [okno("P1", { dl: 10 })]));
  assert.equal(r.ujecia[0].do - r.ujecia[0].od, 8);
  assert.equal(r.ujecia[0].stopklatka, undefined);
});

test("zlozRolke lektor R11: pominięte zdanie nie przesuwa osi, pokrycie do końca lektora", () => {
  const w = lektorWej([{ id: "P1", start_zdanie: "Z1", czas: 3 }, { id: "P2", start_zdanie: "Z3", czas: 3 }], [okno("P1", { dl: 3 }), okno("P2", { dl: 3 })]);
  w.zdania = [0, 1, 2].map((i) => zd2(`Z${i + 1}`, "audio/lektor_ciety.wav", i * 3, i * 3 + 3, [[i * 3, i * 3 + 3]]));
  w.plan.bloki[0].zdania = ["Z1", "Z3"];
  const r = zlozRolke(w);
  // P1 (3 s) kończy się w 3, Z3 zaczyna się w 6: P1 rozciągnięte do max 3 (okno), luka zostaje do stopklatki na końcu
  const suma = r.ujecia.reduce((a, u) => a + (u.do - u.od) + (u.stopklatka?.czas || 0), 0);
  assert.equal(suma, 9);
  assert.equal(r.ujecia.length, 2);
  // P2 (Z3) startuje na osi w 6: przed nim P1 3 s + stopklatka 3 s
  assert.equal((r.ujecia[0].do - r.ujecia[0].od) + r.ujecia[0].stopklatka.czas, 6);
});

test("walidujPlan: lektor dłuższy niż cel nie traci zdań, jest poprawka", () => {
  const zdania = [zdanie("Z1", 30), zdanie("Z2", 30), zdanie("Z3", 30)];
  const plan = { bloki: [{ typ: "mowa", zdania: ["Z1", "Z2", "Z3"], twarz: "brak", przebitki: [] }], pominiete_zdania: [], uzasadnienie: "" };
  const { plan: p, poprawki } = walidujPlan(plan, { rodzaj: "lektor", zdania, okna: [], cel: 45 });
  assert.deepEqual(p.bloki[0].zdania, ["Z1", "Z2", "Z3"]);
  assert.deepEqual(p.pominiete_zdania, []);
  assert.ok(poprawki.some((x) => x.startsWith("Lektor dłuższy niż cel (90 s)")));
});

test("zlozRolke mowa: dwie przebitki na tym samym zdaniu idą po kolei", () => {
  const w = zlozMowa();
  w.zdania = [zd2("Z1", "proxy/M1.mp4", 0, 2, [[0, 2]], 600), zd2("Z2", "proxy/M1.mp4", 2, 11, [[2, 11]], 600)];
  w.okna = [okno("P1", { dl: 6 }), okno("P2", { dl: 6 })];
  w.plan.bloki[0].zdania = ["Z1", "Z2"]; w.plan.bloki[0].twarz = "poczatek";
  w.plan.bloki[0].przebitki = [{ id: "P1", start_zdanie: "Z2", czas: 3 }, { id: "P2", start_zdanie: "Z2", czas: 3 }];
  const pr = zlozRolke(w).ujecia[0].przebitki;
  assert.deepEqual(pr.map((x) => [x.start, x.czas]), [[2, 3], [5, 3]]);
});

test("zlozRolke mowa: przebitka za krótka reszta ujęcia odpada, dłuższa jest przycięta", () => {
  const w = zlozMowa();
  w.plan.bloki[0].przebitki = [{ id: "P1", start_zdanie: "Z2", czas: 3 }];
  const u = zlozRolke(w).ujecia[0];
  assert.equal(u.przebitki[0].czas, 2); // ujęcie ma 4 s, start 2
  w.plan.bloki[0].przebitki = [{ id: "P1", start_zdanie: "Z2", czas: 3 }, { id: "P2", start_zdanie: "Z2", czas: 3 }];
  w.okna.push(okno("P2"));
  assert.equal(zlozRolke(w).ujecia[0].przebitki.length, 1);
});

test("zlozRolke lektor: za długie przebitki skrócone do zdania.od, obraz = długość lektora", () => {
  const w = lektorWej([{ id: "P1", start_zdanie: "Z1", czas: 3 }, { id: "P2", start_zdanie: "Z2", czas: 3 }], [okno("P1"), okno("P2")]);
  w.zdania = [zd2("Z1", "audio/lektor_ciety.wav", 0, 2, [[0, 2]]), zd2("Z2", "audio/lektor_ciety.wav", 2, 4, [[2, 4]])];
  const r = zlozRolke(w);
  assert.deepEqual(r.ujecia.map((u) => u.do - u.od), [2, 2]);
  assert.equal(r.ujecia.reduce((a, u) => a + (u.do - u.od) + (u.stopklatka?.czas || 0), 0), 4);
});

// I1: lektor z małą liczbą przebitek: okna rosną w głąb klipu (do 6 s), nieużyte okna wchodzą w luki
const lektor20 = (przebitki, okna, extra = {}) => ({
  rolka: {}, rodzaj: "lektor", cel: 45, lektor: { src: "audio/lektor_ciety.wav", napisy: "napisy/lektor.json" }, okna,
  zdania: [zd2("Z1", "audio/lektor_ciety.wav", 0, 10, [[0, 10]]), zd2("Z2", "audio/lektor_ciety.wav", 10, 20, [[10, 20]])],
  plan: { bloki: [{ typ: "mowa", zdania: ["Z1", "Z2"], twarz: "brak", przebitki }], pominiete_zdania: [], uzasadnienie: "" }, ...extra,
});
const oknoK = (id, min, { src = `proxy/${id}.mp4`, od = 0, dl = 4, klip = 30, twarz = false } = {}) => ({ ...okno(id, { min, twarz }), src, od, do: od + dl, dl_klipu: klip });
const stopklatki = (r) => r.ujecia.reduce((a, u) => a + (u.stopklatka?.czas || 0), 0);
const sumaEkranu = (r) => r.ujecia.reduce((a, u) => a + (u.do - u.od) / (u.tempo || 1) + (u.stopklatka?.czas || 0), 0);

test("zlozRolke lektor I1: nieużyte okna w lukach, okna dłuższe w głąb klipu, bez długich stopklatek", () => {
  const okna = [oknoK("P1", 600), oknoK("P2", 700), oknoK("P3", 610, { klip: 4 }), oknoK("P4", 710, { klip: 4 }), oknoK("P5", 620, { twarz: true })];
  const r = zlozRolke(lektor20([{ id: "P1", start_zdanie: "Z1", czas: 4 }, { id: "P2", start_zdanie: "Z2", czas: 4 }], okna));
  const srcs = r.ujecia.map((u) => u.src);
  assert.ok(srcs.includes("proxy/P3.mp4") && srcs.includes("proxy/P4.mp4"), "nieużyte okna weszły w luki");
  assert.ok(!srcs.includes("proxy/P5.mp4"), "okno z twarzą bez zgody nie wchodzi");
  assert.equal(r.ujecia[0].do - r.ujecia[0].od, 6, "P1 rośnie w głąb klipu do 6 s");
  assert.ok(stopklatki(r) <= 1.5, `stopklatki ${stopklatki(r)}`);
  assert.ok(Math.abs(sumaEkranu(r) - 20) < 0.02);
});

test("zlozRolke lektor I1: okno z twarzą w luce tylko za zgodą; rozciąganie nie wchodzi na inne użyte okno klipu", () => {
  const okna = [oknoK("P1", 600, { src: "proxy/a.mp4", od: 0 }), oknoK("P2", 700, { src: "proxy/a.mp4", od: 5 }), oknoK("P5", 620, { twarz: true, klip: 4 })];
  const r = zlozRolke(lektor20([{ id: "P1", start_zdanie: "Z1", czas: 4 }, { id: "P2", start_zdanie: "Z2", czas: 4 }], okna, { zgoda: "tak" }));
  assert.equal(r.ujecia[0].src, "proxy/a.mp4");
  assert.equal(r.ujecia[0].do, 5, "P1 kończy się tam, gdzie zaczyna się P2 w tym samym klipie");
  assert.ok(r.ujecia.some((u) => u.src === "proxy/P5.mp4"), "za zgodą okno z twarzą może wypełnić lukę");
  assert.ok(Math.abs(sumaEkranu(r) - 20) < 0.02);
});

test("walidujPlan: zdania pominięte przez Claude nie dają poprawki o długości; w lektorze lista pusta", () => {
  const plan = { bloki: [mowa(["Z1"])], pominiete_zdania: ["Z2"], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst());
  assert.deepEqual(w.plan.pominiete_zdania, ["Z2"]);
  assert.ok(!w.poprawki.some((p) => /dłuższy/.test(p)), w.poprawki.join(" | "));
  const wl = walidujPlan({ bloki: [mowa(["Z1"], [], "brak")], pominiete_zdania: ["Z2"], uzasadnienie: "" }, kontekst({ rodzaj: "lektor" }));
  assert.deepEqual(wl.plan.pominiete_zdania, []);
});

// --- oddech mowy (I1) i wypełniacze na brzegach (I2) ---
const zdN = (id, od, doo, przed, po, segmenty = [[od, doo]]) => ({ ...zd2(id, "proxy/M1.mp4", od, doo, segmenty, 600), przed, po });
const mowaZ = (zdania) => zlozRolke({ rolka: {}, rodzaj: "dzien", cel: 45, okna: [], zdania,
  plan: { bloki: [{ typ: "mowa", zdania: zdania.map((z) => z.id), twarz: "cala", przebitki: [] }], pominiete_zdania: [], uzasadnienie: "" } }).ujecia;

test("oddech: pauza 0,3 s między sąsiednimi zdaniami zostaje cała, brzegi ujęcia z marginesem", () => {
  const [u] = mowaZ([zdN("Z1", 1.0, 1.7, 0, 2.0), zdN("Z2", 2.0, 2.7, 1.7, 10)]);
  assert.deepEqual(u.segmenty, [[0.94, 2.78]]);
  assert.deepEqual([u.od, u.do], [0.94, 2.78]);
});

test("oddech: pauza 0,9 s skrócona do ok. 0,25 s", () => {
  const [u] = mowaZ([zdN("Z1", 1.0, 1.7, 0, 2.6), zdN("Z2", 2.6, 3.3, 1.7, 10)]);
  assert.deepEqual(u.segmenty, [[0.94, 1.825], [2.475, 3.38]]);
  const zostalo = 0.125 + 0.125;
  assert.ok(Math.abs(u.segmenty[0][1] - 1.7 + (2.6 - u.segmenty[1][0]) - zostalo) < 1e-9);
});

test("oddech: margines nie wchodzi na sąsiednie słowo i nie wychodzi poza klip", () => {
  const [u] = mowaZ([zdN("Z1", 1.0, 1.7, 0.98, 1.75)]);
  assert.deepEqual(u.segmenty, [[0.98, 1.74]]);
  const [v] = mowaZ([zdN("Z1", 0.02, 4.95, 0, 5)]);
  assert.deepEqual(v.segmenty, [[0, 4.99]]);
});

test("oddech: zdania niesąsiednie (wycięte słowo między nimi) = dwa kawałki z marginesami", () => {
  // między Z1 a Z3 było „yyy” albo wycięte zdanie: Z1.po (2.2) != Z3.od
  const [u] = mowaZ([zdN("Z1", 1.0, 1.7, 0, 2.2), zdN("Z3", 3.0, 3.6, 2.8, 10)]);
  assert.deepEqual(u.segmenty, [[0.94, 1.78], [2.94, 3.68]]);
});

test("oddech: zdania z jednego pliku poza kolejnością nagrania nie giną przy łączeniu (N1)", () => {
  const [u] = mowaZ([zdN("Z3", 10, 12, 9, 13), zdN("Z1", 1, 3, 0, 4)]);
  assert.deepEqual(u.segmenty, [[9.94, 12.08], [0.94, 3.08]]);
});

test("jeden segment: od/do ujęcia = segment (nie zakres zdania z wypełniaczem)", () => {
  const [u] = mowaZ([zd2("Z1", "proxy/M1.mp4", 0.2, 2.8, [[0.2, 0.9]], 600)]);
  assert.deepEqual([u.od, u.do], [0.2, 0.9]);
  assert.deepEqual(u.segmenty, [[0.2, 0.9]]);
});

test("oddech: przebitka startuje od pierwszego słowa zdania na osi z marginesami", () => {
  const zdania = [zdN("Z1", 1.0, 1.7, 0, 2.6), zdN("Z2", 2.6, 4.6, 1.7, 10)];
  const r = zlozRolke({ rolka: {}, rodzaj: "dzien", cel: 45, okna: [okno("P1", { dl: 6 })], zdania,
    plan: { bloki: [{ typ: "mowa", zdania: ["Z1", "Z2"], twarz: "cala", przebitki: [{ id: "P1", start_zdanie: "Z2", czas: 1.5 }] }], pominiete_zdania: [], uzasadnienie: "" } });
  // Z1: 0.94..1.825 (0.885 s), potem Z2 od 2.475; jego pierwsze słowo (2.6) jest 0.125 s dalej
  assert.equal(r.ujecia[0].przebitki[0].start, 1.01);
});

// --- teksty na ekranie (M4) i minimum przebitki przy przyspieszeniu (M7) ---
test("walidujPlan: tekst na ekranie bez długich myślników i przycięty do 6 słów / 40 znaków", () => {
  const plan = { bloki: [mowa(["Z1"]), { typ: "tekst", tekst: "Rano kawa — potem pierwsza klientka i dużo pracy dziś", przy_bloku: 0 }], pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst());
  const t = bloki(w.plan, "tekst")[0].tekst;
  assert.ok(!t.includes("—"));
  assert.ok(t.split(" ").length <= 6 && t.length <= 40, t);
  assert.equal(t, "Rano kawa, potem pierwsza klientka i");
  assert.ok(w.poprawki.some((p) => p.startsWith("Tekst na ekranie skrócony")));
});

test("przytnijTekst: krótki tekst bez zmian", () => {
  assert.equal(przytnijTekst("Rano"), "Rano");
  assert.equal(przytnijTekst("  Dzień   w gabinecie "), "Dzień w gabinecie");
});

test("tempoZMinimum: krótkie okno nie przyspiesza poniżej 1,2 s na ekranie", () => {
  assert.equal(tempoZMinimum({ od: 0, do: 2.5 }, 3), 2);
  assert.equal(tempoZMinimum({ od: 0, do: 9 }, 3), 3);
  assert.equal(tempoZMinimum({ od: 0, do: 1.5 }, 2), 1);
  assert.equal(tempoZMinimum({ od: 0, do: 5 }, 1), 1);
});

test("walidujPlan: okno krótsze na ekranie niż 1,2 s odpada (chwila i przebitka)", () => {
  const okna = [okno("P1", { tempo: 3, dl: 2.5 }), okno("P2", { tempo: 3, dl: 2.5 })];
  const plan = { bloki: [mowa(["Z1"], [{ id: "P2", start_zdanie: "Z1", czas: 2 }]), { typ: "chwila", przebitka: "P1", czas: 2, dzwiek: false }], pominiete_zdania: [], uzasadnienie: "" };
  const w = walidujPlan(plan, kontekst({ okna }));
  assert.equal(bloki(w.plan, "chwila").length, 0);
  assert.equal(w.plan.bloki[0].przebitki.length, 0);
  assert.ok(w.poprawki.some((p) => /krócej niż 1.2 s/.test(p)), w.poprawki.join(" | "));
  const b = planBezAI({ rodzaj: "dzien", zdania: [], okna, cel: 30 });
  assert.equal(b.bloki.length, 0);
});
