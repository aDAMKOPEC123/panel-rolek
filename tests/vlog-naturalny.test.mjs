import { test } from "node:test";
import assert from "node:assert/strict";
import { wykryjRodzaj, planBezAI, walidujPlan, dlugoscPlanu, SCHEMAT_PLANU } from "../scripts/vlog-naturalny-plan.mjs";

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
