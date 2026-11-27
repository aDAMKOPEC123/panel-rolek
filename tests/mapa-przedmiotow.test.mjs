import { test } from "node:test";
import assert from "node:assert/strict";
import { odcinki } from "../scripts/mapa-przedmiotow.mjs";

test("odcinki mają pole: mediana udziału ramki w kadrze", () => {
  const mapa = { krok: 0.5, pojecia: ["insole"], klatki: [
    { t: 0, w: [{ p: "insole", c: 0.9, pole: 0.01 }] },
    { t: 0.5, w: [{ p: "insole", c: 0.8, pole: 0.03 }] },
    { t: 1, w: [{ p: "insole", c: 0.7, pole: 0.02 }] },
  ] };
  const [o] = odcinki(mapa);
  assert.equal(o.nazwa, "wkładka");
  assert.equal(o.pole, 0.02);
});
