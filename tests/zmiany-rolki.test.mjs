import { test } from "node:test";
import assert from "node:assert/strict";
import { roznicaRolki } from "../scripts/zmiany-rolki.mjs";

const baza = () => ({ efekty: { zajawka: false }, ujecia: [{ src: "a.mp4", od: 0, do: 2 }, { src: "b.mp4", od: 1, do: 4 }], sceny: [{ szablon: "hook-tytul" }] });

test("włączony efekt daje wpis", () => {
  const po = baza(); po.efekty.operator = true;
  assert.deepEqual(roznicaRolki(baza(), po), [{ pole: "efekty.operator", ujecie: null, opis: "Operator kamery włączony" }]);
});

test("efekt włączony już przed zadaniem nie daje wpisu", () => {
  const przed = baza(); przed.efekty.operator = true;
  const po = baza(); po.efekty.operator = true;
  assert.deepEqual(roznicaRolki(przed, po), []);
});

test("nowe pola ujęcia dają wpis z numerem ujęcia", () => {
  const po = baza();
  po.ujecia[1].obiekty = [{ id: "o1", efekt: "obrys" }];
  po.ujecia[1].zoom_na = { przedmiot: "wkładka" };
  po.ujecia[0].krzywa = "efekt";
  const w = roznicaRolki(baza(), po);
  assert.ok(w.some((x) => x.pole === "obiekty" && x.ujecie === 2 && /przedmio/i.test(x.opis)));
  assert.ok(w.some((x) => x.pole === "zoom_na" && x.ujecie === 2));
  assert.ok(w.some((x) => x.pole === "krzywa" && x.ujecie === 1));
});

test("nowa scena daje wpis z szablonem", () => {
  const po = baza(); po.sceny.push({ szablon: "przed-po" });
  assert.deepEqual(roznicaRolki(baza(), po), [{ pole: "sceny", ujecie: null, opis: "Nowa scena: przed-po" }]);
});

test("zmiana samych czasów nie daje wpisu", () => {
  const po = baza(); po.ujecia[0].od = 0.3; po.ujecia[1].do = 3.5;
  assert.deepEqual(roznicaRolki(baza(), po), []);
});

test("brak rolki przed: wszystko traktowane jako nowe, bez wyjątku", () => {
  assert.ok(Array.isArray(roznicaRolki(null, baza())));
});
