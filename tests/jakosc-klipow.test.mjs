import test from "node:test";
import assert from "node:assert/strict";
import { ocenaProbki, czyMowa, najlepszeOkna, medianyDnia } from "../scripts/jakosc-klipow.mjs";

const med = { blur: 5, ruch: 3 };
const P = (o = {}) => ({ t: 0, blur: 5, y: 120, ruch: 3, M: -50, ...o });

test("ocenaProbki: wzór jak w vlog.mjs", () => {
  // nieostra: 1 - (15-5)/5*0.8 = -0.6; ruch 3/3=1 => +0.25
  assert.ok(Math.abs(ocenaProbki(P({ blur: 15 }), med) - (-0.35)) < 1e-9);
  // ciemna: 1 - (60-30)/60 = 0.5; +0.25
  assert.ok(Math.abs(ocenaProbki(P({ y: 30 }), med) - 0.75) < 1e-9);
  // umiarkowany ruch r=2 => 1 + 0.25; r=6 => 1 - min(0.8, 0.3)
  assert.ok(Math.abs(ocenaProbki(P({ ruch: 6 }), med) - 1.25) < 1e-9);
  assert.ok(Math.abs(ocenaProbki(P({ ruch: 18 }), med) - 0.7) < 1e-9);
});

test("medianyDnia: mediany i wartości domyślne", () => {
  assert.deepEqual(medianyDnia([]), { blur: 5, ruch: 3 });
  assert.deepEqual(medianyDnia([P({ blur: 1, ruch: 9 }), P({ blur: 7, ruch: 2 }), P({ blur: 4, ruch: 4 })]), { blur: 4, ruch: 4 });
});

test("czyMowa: 12 próbek -25 LUFS to mowa 3 s", () => {
  assert.deepEqual(czyMowa(Array.from({ length: 12 }, () => P({ M: -25 }))), { mowa: true, mowaS: 3 });
  assert.equal(czyMowa(Array.from({ length: 12 }, () => P({ M: -50 }))).mowa, false);
});

test("najlepszeOkna: nienachodzące okna 1,2-4 s, pierwsze w lepszym obszarze", () => {
  const pr = Array.from({ length: 40 }, (_, i) => P({ t: i * 0.25, y: 20 })); // ciemne
  for (let i = 4; i < 20; i++) pr[i] = P({ t: i * 0.25 }); // dobry obszar 1 s..5 s
  for (let i = 24; i < 32; i++) pr[i] = P({ t: i * 0.25, blur: 6 }); // słabszy dobry obszar
  const o = najlepszeOkna(pr, med);
  assert.ok(o.length >= 2 && o.length <= 3);
  assert.ok(o[0].od >= 1 && o[0].do <= 5);
  assert.ok(o[0].ocena >= o[1].ocena);
  for (const w of o) assert.ok(w.do - w.od >= 1.2 && w.do - w.od <= 4);
  const s = [...o].sort((a, b) => a.od - b.od);
  for (let i = 1; i < s.length; i++) assert.ok(s[i].od >= s[i - 1].do);
});

test("najlepszeOkna: krótki klip to jedno okno, za krótki to brak", () => {
  const kr = Array.from({ length: 8 }, (_, i) => P({ t: i * 0.25 }));
  assert.deepEqual(najlepszeOkna(kr, med).map((w) => [w.od, w.do]), [[0, 2]]);
  assert.deepEqual(najlepszeOkna(kr.slice(0, 4), med), []);
});
