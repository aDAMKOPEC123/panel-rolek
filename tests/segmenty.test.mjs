import { test } from "node:test";
import assert from "node:assert/strict";
import { rozlozSegmenty } from "../scripts/segmenty.mjs";

const baza = { src: "proxy/a.mp4", segmenty: [[0, 1], [1.5, 2.5], [3, 4]] };
const skale = (w) => w.map((x) => x.skala);

test("reklamowy: naprzemienne przybliżenie 1.08", () => {
  assert.deepEqual(skale(rozlozSegmenty([baza], { naturalny: false })), [1, 1.08, 1]);
});
test("naturalny: bez przybliżeń", () => {
  assert.deepEqual(skale(rozlozSegmenty([baza], { naturalny: true })), [1, 1, 1]);
});
test("jawna skala zostaje w obu trybach", () => {
  for (const naturalny of [false, true]) {
    assert.deepEqual(skale(rozlozSegmenty([{ ...baza, skala: 1.2 }], { naturalny })), [1.2, 1.2, 1.2]);
  }
});
test("dzwiek_wczesniej tylko na pierwszym kawałku", () => {
  for (const naturalny of [false, true]) {
    const w = rozlozSegmenty([{ ...baza, dzwiek_wczesniej: 0.3 }], { naturalny });
    assert.deepEqual(w.map((x) => x.dzwiek_wczesniej), [0.3, undefined, undefined]);
  }
});
test("grupa, przejscie_po i przebitki jak dotąd", () => {
  const w = rozlozSegmenty([{ src: "x.mp4" }, { ...baza, przejscie_po: "zoom", przebitki: [1] }], { naturalny: false });
  assert.equal(w.length, 4);
  assert.deepEqual(w.slice(1).map((x) => x.grupa), [1, 1, 1]);
  assert.deepEqual(w.slice(1).map((x) => x.przejscie_po), ["ciecie", "ciecie", "zoom"]);
  assert.deepEqual(w.slice(1).map((x) => x.przebitki), [[1], undefined, undefined]);
});
test("ujęcie bez segmentów bez zmian", () => {
  const u = { src: "a.mp4", od: 1, dzwiek_wczesniej: 0.2 };
  assert.deepEqual(rozlozSegmenty([u], { naturalny: true }), [{ ...u, grupa: 0 }]);
});
