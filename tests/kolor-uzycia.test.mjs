import test from "node:test";
import assert from "node:assert/strict";
import { uzyciaKlipow } from "../scripts/kolor-uzycia.mjs";

const rolka = { ujecia: [
  { src: "proxy/mowa.mp4", od: 1, do: 5, przebitki: [{ src: "proxy/b.mp4", od: 2, start: 1, czas: 1.5, tempo: 2 }] },
  { src: "proxy/b_kolor.mp4", od: 0, do: 3 },
  { src: "proxy/plansza.png" },
] };

test("bez --tylko: ujęcia i przebitki, zakres przebitki to od..od+czas*tempo", () => {
  const u = uzyciaKlipow(rolka);
  assert.deepEqual([...u.keys()].sort(), ["proxy/b.mp4", "proxy/mowa.mp4"]);
  assert.deepEqual(u.get("proxy/b.mp4").zakresy, [[2, 5], [0, 3]]);
});

test("--tylko: tylko wskazane klipy, mowa pominięta", () => {
  const u = uzyciaKlipow(rolka, { tylko: ["proxy/b.mp4"] });
  assert.deepEqual([...u.keys()], ["proxy/b.mp4"]);
});

test("--tylko + wzór: wzór też jest mierzony", () => {
  const u = uzyciaKlipow(rolka, { tylko: ["proxy/b.mp4"], wzor: "proxy/mowa.mp4" });
  assert.deepEqual([...u.keys()].sort(), ["proxy/b.mp4", "proxy/mowa.mp4"]);
});
