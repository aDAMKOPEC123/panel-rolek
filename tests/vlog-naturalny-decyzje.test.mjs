// Reguły decyzji vloga naturalnego wyjęte z komendy (I3): rytm, twarz, mowa, stabilizacja, kolor.
import test from "node:test";
import assert from "node:assert/strict";
import { zakresyRytmu, tempoOkna, twarzWOknie, twarzOkna, mowaPotwierdzona } from "../scripts/jakosc-klipow.mjs";
import { doStabilizacji, celeKoloru } from "../scripts/vlog-naturalny-plan.mjs";

test("zakresyRytmu: jak akcja.mjs (próg 0,55, scalanie ≤ 1 s, ±1 s, przycięte do [od, do])", () => {
  const rytm = [[1, 0.6], [1.5, 0.7], [2, 0.3], [2.5, 0.8], [6, 0.9], [9, 0.6]];
  assert.deepEqual(zakresyRytmu(rytm, { od: 0, do: 9.5 }), [[0, 3.5], [5, 7], [8, 9.5]]);
  // akcja: próbki tylko w [od+0,5, do-1,5], zakres przycięty do tego przedziału
  assert.deepEqual(zakresyRytmu(rytm, { od: 0.5, do: 6.5 }), [[0.5, 3.5], [5, 6.5]]);
  // zakresy bliżej niż 0,6 s scalone
  assert.deepEqual(zakresyRytmu([[1, 0.6], [3.4, 0.6]], { od: 0, do: 10 }), [[0, 4.4]]);
  assert.deepEqual(zakresyRytmu(undefined, { od: 0, do: 5 }), []);
});

test("tempoOkna: rytm ≥ 2,5 s w oknie -> 2 (zakres 2,5-4 s) albo 3 (dłuższy)", () => {
  assert.equal(tempoOkna({ od: 0, do: 4 }, [[0, 3]]), 2);
  assert.equal(tempoOkna({ od: 0, do: 4 }, [[0, 10]]), 3);
  assert.equal(tempoOkna({ od: 0, do: 4 }, [[3, 10]]), 1, "w oknie tylko 1 s rytmu");
  assert.equal(tempoOkna({ od: 0, do: 4 }, [[0, 2]]), 1, "zakres krótszy niż 2,5 s");
  assert.equal(tempoOkna({ od: 0, do: 2 }, [[0, 6]]), 3, "krótkie okno całe w długim rytmie");
  assert.equal(tempoOkna({ od: 0, do: 4 }, []), 1);
});

const mapa = (klatki) => ({ w: 1000, h: 1000, klatki });
const duza = (t) => ({ t, ok: true, box: [0, 0, 300, 300] }); // 9% kadru
const mala = (t) => ({ t, ok: true, box: [0, 0, 100, 100] }); // 1%

test("twarzWOknie: ≥ 4% kadru w ≥ 30% klatek okna", () => {
  assert.equal(twarzWOknie(mapa([duza(0), duza(1), mala(2), { t: 3, ok: false }]), 0, 3), true);
  assert.equal(twarzWOknie(mapa([duza(0), mala(1), mala(2), { t: 3, ok: false }]), 0, 3), false, "25%");
  assert.equal(twarzWOknie(mapa([duza(10)]), 0, 3), false, "poza oknem");
  assert.equal(twarzWOknie(mapa([]), 0, 3), false);
});

test("twarzOkna I2: bez mapy i bez opinii Claude, a bez zgody = możliwa twarz (fail closed)", () => {
  const m = mapa([mala(0), mala(1)]);
  assert.deepEqual(twarzOkna({ mapa: m, od: 0, do: 2, zgoda: "nie" }), { twarz: false, nieznana: false });
  assert.deepEqual(twarzOkna({ mapa: null, od: 0, do: 2, zgoda: "nie" }), { twarz: true, nieznana: true });
  assert.deepEqual(twarzOkna({ mapa: null, od: 0, do: 2, zgoda: "nie dotyczy" }), { twarz: true, nieznana: true });
  assert.deepEqual(twarzOkna({ mapa: null, werdykt: false, od: 0, do: 2, zgoda: "nie" }), { twarz: false, nieznana: false });
  assert.deepEqual(twarzOkna({ mapa: null, werdykt: true, od: 0, do: 2, zgoda: "nie" }), { twarz: true, nieznana: false });
  assert.deepEqual(twarzOkna({ mapa: m, werdykt: true, od: 0, do: 2, zgoda: "nie" }), { twarz: true, nieznana: false });
  // za zgodą nieznana twarz nie blokuje okna
  assert.deepEqual(twarzOkna({ mapa: null, od: 0, do: 2, zgoda: "tak" }), { twarz: false, nieznana: true });
});

test("mowaPotwierdzona: ≥ 3 słowa i ≥ 1,2 słowa/s (mianownik: dłuższy z rozpiętości słów i czasu mowy)", () => {
  const sl = (n, krok = 0.4) => Array.from({ length: n }, (_, i) => ({ text: "a", start: i * krok, end: i * krok + 0.3 }));
  assert.equal(mowaPotwierdzona(sl(10), { mowaS: 4 }).mowa, true);
  assert.equal(mowaPotwierdzona(sl(3), { mowaS: 14 }).mowa, false, "3 słowa w 14 s mowy");
  assert.equal(mowaPotwierdzona(sl(2), { mowaS: 1 }).mowa, false);
  assert.equal(mowaPotwierdzona([], { mowaS: 4 }).mowa, false);
  assert.ok(mowaPotwierdzona(sl(3), { mowaS: 14 }).powod);
});

test("doStabilizacji: użyte okna z ruchem > 6 × mediana i > 12, maks. 3 klipy, najmocniejsze najpierw", () => {
  const ok = (id, src, ruch) => ({ id, src, ruch });
  const okna = [ok("P1", "a", 40), ok("P2", "b", 50), ok("P3", "c", 30), ok("P4", "d", 60), ok("P5", "a", 45), ok("P6", "e", 70), ok("P7", "f", 10)];
  const w = doStabilizacji(okna, new Set(["P1", "P2", "P3", "P4", "P5", "P7"]), 2);
  assert.deepEqual(w.stabilizuj, ["d", "b", "a"]);
  assert.deepEqual(w.pominiete, ["c"]);
  assert.deepEqual(doStabilizacji([ok("P1", "a", 5)], new Set(["P1"]), 0).stabilizuj, [], "próg bezwzględny przy medianie 0");
});

test("celeKoloru: wzór = pierwsze jasne nagranie z mową w montażu; nagrania z mową nigdy w --tylko", () => {
  const rolka = { ujecia: [
    { src: "proxy/M0.mp4", przebitki: [{ src: "proxy/M1.mp4" }] },
    { src: "proxy/M1.mp4", przebitki: [{ src: "proxy/P1_stab.mp4" }] },
    { src: "proxy/C1.mp4" },
    { src: "proxy/P1_stab.mp4" },
  ] };
  const mowy = [{ src: "proxy/M0.mp4", jasnosc: 20 }, { src: "proxy/M1.mp4", jasnosc: 120 }, { src: "proxy/M9.mp4", jasnosc: 120 }];
  const c = celeKoloru(rolka, mowy);
  assert.equal(c.wzor, "proxy/M1.mp4");
  assert.deepEqual(c.tylko, ["proxy/P1_stab.mp4", "proxy/C1.mp4"]);
  for (const m of mowy) assert.ok(!c.tylko.includes(m.src));
  assert.equal(celeKoloru(rolka, [{ src: "proxy/M0.mp4", jasnosc: 20 }]).wzor, null, "tylko ciemne nagrania z mową");
  assert.equal(celeKoloru({ ujecia: [{ src: "proxy/C1.mp4" }] }, []).wzor, null);
});
