import { test } from "node:test";
import assert from "node:assert/strict";
import { kawalkiDzwieku, komendaSciezki, wybierzCiszeTla, komendaTla } from "../scripts/dzwiek-ujec.mjs";

const uj = (o) => ({ src: "assets/proxy/a.mp4", start: 0, dur: 2, od: 1, tempo: 1, dzwiek: true, glosnosc: 1, wczesniej: 0, ...o });

test("kawalkiDzwieku pomija ujęcie z tempo 2 i bez dźwięku", () => {
  const k = kawalkiDzwieku([uj({}), uj({ start: 2, tempo: 2 }), uj({ start: 4, dzwiek: false })]);
  assert.equal(k.length, 1);
  assert.deepEqual(k[0], { src: "assets/proxy/a.mp4", od: 1, start: 0, dur: 2, vol: 1 });
});

test("kawalkiDzwieku: J-cut 0,3 przesuwa start i od o 0,3, wydłuża dur", () => {
  const k = kawalkiDzwieku([uj({}), uj({ start: 2, od: 5, wczesniej: 0.3, glosnosc: 0.8 })]);
  assert.deepEqual(k[1], { src: "assets/proxy/a.mp4", od: 4.7, start: 1.7, dur: 2.3, vol: 0.8 });
});

test("kawalkiDzwieku: J-cut ograniczony przez od i poprzednie ujęcie, pierwsze bez J-cut", () => {
  const k = kawalkiDzwieku([uj({ wczesniej: 0.5 }), uj({ start: 2, od: 0.1, wczesniej: 0.5 })]);
  assert.equal(k[0].start, 0);
  assert.equal(k[1].start, 1.9);
  assert.equal(k[1].od, 0);
});

test("komendaSciezki: wyciszenia 25 ms, opóźnienie i miks", () => {
  const a = komendaSciezki([{ src: "a.mp4", od: 0, start: 0, dur: 1.5, vol: 1 }, { src: "b.mp4", od: 2, start: 1.5, dur: 1, vol: 0.5 }], { wyjscie: "x.wav", dlugosc: 3 });
  const s = a.join(" ");
  assert.match(s, /afade=t=in:d=0\.025/);
  assert.match(s, /afade=t=out:st=1\.475:d=0\.025/);
  assert.match(s, /adelay=1500:all=1/);
  assert.match(s, /amix=inputs=2:normalize=0/);
  assert.match(s, /apad/);
  assert.deepEqual(a.slice(-1), ["x.wav"]);
  assert.ok(a.includes("-ss") && a.includes("48000"));
});

const seria = (odcinki, koniec = 30) => {
  // próbki co 0,1 s: cisza (-50) w podanych odcinkach, mowa (-20) poza nimi
  const M = [];
  for (let t = 0; t <= koniec + 1e-9; t += 0.1) {
    const tt = Math.round(t * 10) / 10;
    M.push({ t: tt, M: odcinki.some(([a, b]) => tt >= a && tt <= b) ? -50 : -20 });
  }
  return M;
};

test("wybierzCiszeTla: najdłuższe ciche odcinki pierwsze, łącznie do 10 s", () => {
  const f = wybierzCiszeTla([{ src: "a.mp4", M: seria([[1, 3], [5, 12], [20, 24]]) }, { src: "b.mp4", M: seria([[2, 2.5]]) }]);
  assert.equal(f[0].src, "a.mp4");
  assert.equal(f[0].od, 5);
  assert.equal(f[0].do, 12);
  const suma = f.reduce((s, x) => s + x.do - x.od, 0);
  assert.ok(Math.abs(suma - 10) < 1e-6, `suma ${suma}`);
  assert.equal(f[1].od, 20);
  assert.ok(!f.some((x) => x.src === "b.mp4"), "odcinek krótszy niż 1 s pominięty");
});

test("wybierzCiszeTla: 1,5 s ciszy to za mało -> []", () => {
  assert.deepEqual(wybierzCiszeTla([{ src: "a.mp4", M: seria([[4, 5.5]]) }]), []);
});

test("wybierzCiszeTla: mniej niż min, ale ≥ 2 s -> zwraca to, co jest", () => {
  const f = wybierzCiszeTla([{ src: "a.mp4", M: seria([[4, 6.5]]) }]);
  assert.equal(f.length, 1);
  assert.ok(Math.abs(f[0].do - f[0].od - 2.5) < 1e-6);
});

test("wybierzCiszeTla: cyfrowa cisza (wyciszony mikrofon) to nie tło", () => {
  const M = seria([]).map((p) => ({ ...p, M: p.t >= 2 && p.t <= 9 ? -120 : -20 }));
  assert.deepEqual(wybierzCiszeTla([{ src: "a.mp4", M }]), []);
});

test("komendaTla: sklejenie acrossfade, aloop, loudnorm -32", () => {
  const s = komendaTla([{ src: "a.mp4", od: 5, do: 12 }, { src: "b.mp4", od: 1, do: 3 }], { wyjscie: "t.wav", dlugosc: 40 }).join(" ");
  assert.match(s, /acrossfade=d=0\.5/);
  assert.match(s, /aloop=loop=-1/);
  assert.match(s, /loudnorm=I=-32/);
  assert.match(s, /atrim=duration=40/);
});
