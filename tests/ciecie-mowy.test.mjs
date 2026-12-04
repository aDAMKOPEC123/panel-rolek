import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { segmentyMowy, podzielNaZdania, usunPowtorzenia } from "../scripts/ciecie-mowy.mjs";
const S = (text, start, end) => ({ text, start, end });

test("segmentyMowy wycina yyy i pauzę > 0,35 s", () => {
  const w = [S("Dzień", 0, 0.4), S("yyy", 0.5, 0.9), S("dobry", 1.0, 1.4), S("wszystkim", 2.0, 2.6)];
  assert.deepEqual(segmentyMowy(w, { od: 0, do: 2.8 }), [[0, 0.48], [0.94, 1.48], [1.94, 2.8]]);
});
test("próg 0,5 s zostawia pauzę 0,45 s", () => {
  const w = [S("Raz", 0, 0.4), S("dwa", 0.85, 1.2)];
  assert.equal(segmentyMowy(w, { od: 0, do: 1.3, pauza: 0.5 }).length, 1);
});
test("zająknięcie jest jest: pierwsze wypada", () => {
  const w = [S("to", 0, 0.2), S("jest", 0.25, 0.45), S("jest", 0.9, 1.1), S("dobre", 1.15, 1.5)];
  assert.deepEqual(segmentyMowy(w, { od: 0, do: 1.6 }), [[0, 0.24], [0.84, 1.6]]);
});
test("podzielNaZdania tnie na kropce i długiej przerwie", () => {
  const w = [S("Cześć.", 0, 0.5), S("Dziś", 0.6, 0.9), S("sprzątam", 0.95, 1.5), S("rano", 2.3, 2.7)];
  const z = podzielNaZdania(w, { plik: "proxy/a.mp4" });
  assert.deepEqual(z.map((x) => x.tekst), ["Cześć.", "Dziś sprzątam", "rano"]);
  assert.deepEqual(z.map((x) => x.id), ["Z1", "Z2", "Z3"]);
});
test("podzielNaZdania bezWypelniaczy: yyy na początku i końcu poza od/do, granice sąsiednich słów", () => {
  const w = [S("Cześć.", 0.1, 0.4), S("yyy", 0.5, 1.2), S("dzisiaj", 1.3, 1.7), S("mam", 1.75, 2.0), S("brwi", 2.05, 2.35), S("eee", 2.4, 3.0)];
  const z = podzielNaZdania(w, { plik: "proxy/a.mp4", bezWypelniaczy: true, dl: 3.5 });
  assert.equal(z.length, 2);
  assert.deepEqual([z[1].od, z[1].do, z[1].przed, z[1].po], [1.3, 2.35, 1.2, 2.4]);
  assert.deepEqual(z[1].segmenty, [[1.3, 2.35]]);
  assert.deepEqual([z[0].przed, z[0].po], [0, 0.5]);
});
test("podzielNaZdania bezWypelniaczy: zdanie z samych wypełniaczy wypada, numeracja ciągła, po = dl na końcu nagrania", () => {
  const w = [S("Dzień", 0.2, 0.5), S("dobry.", 0.55, 0.9), S("yyy", 2.2, 2.8), S("Dziś", 4.0, 4.3), S("brwi.", 4.35, 4.8)];
  const z = podzielNaZdania(w, { plik: "proxy/a.mp4", bezWypelniaczy: true, dl: 5 });
  assert.deepEqual(z.map((x) => [x.id, x.od, x.do, x.po]), [["Z1", 0.2, 0.9, 2.2], ["Z2", 4, 4.8, 5]]);
});
test("podzielNaZdania bez opcji: jak dawniej (wypełniacze w od/do, brak przed/po)", () => {
  const w = [S("yyy", 0.5, 1.2), S("dzisiaj", 1.3, 1.7), S("eee", 1.8, 3.0)];
  const [z] = podzielNaZdania(w, { plik: "proxy/a.mp4" });
  assert.deepEqual([z.od, z.do, z.przed, z.po], [0.5, 3, undefined, undefined]);
});
test("powtórzone podejście: zostaje późniejsze", () => {
  const z = [{ id: "Z1", tekst: "dziś mam dziewięć klientek", slowa: [] }, { id: "Z2", tekst: "dziś mam dziewięć klientek przed świętami", slowa: [] }];
  const r = usunPowtorzenia(z);
  assert.deepEqual(r.zdania.map((x) => x.id), ["Z2"]);
  assert.equal(r.usuniete[0].id, "Z1");
});
test("późniejsze z większą liczbą yyy przegrywa", () => {
  const z = [{ id: "Z1", tekst: "mam dziś wolne", slowa: [] }, { id: "Z2", tekst: "mam yyy dziś yyy wolne", slowa: [] }];
  assert.deepEqual(usunPowtorzenia(z).zdania.map((x) => x.id), ["Z1"]);
});

// Regresja na prawdziwej rolce (dane są poza gitem; bez nich test się pomija).
const NAPISY = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "firmy", "beskidstudio", "01_PROJEKTY", "2026-11-21_podologia_wkladka-formowana-pod-twoja-stope", "napisy");
const maDane = fs.existsSync(path.join(NAPISY, "kwestie.json")) && fs.existsSync(path.join(NAPISY, "slowa"));
test("regresja: segmenty z kwestie.json zgadzają się z segmentyMowy", { skip: !maDane && "brak danych rolki" }, () => {
  const kw = JSON.parse(fs.readFileSync(path.join(NAPISY, "kwestie.json"), "utf8")).kwestie || [];
  const pliki = fs.readdirSync(path.join(NAPISY, "slowa")).filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(NAPISY, "slowa", f), "utf8")));
  let sprawdzone = 0;
  for (const k of kw) {
    const b = k.wybrane;
    if (!b || b.od == null || !b.powiedziane) continue;
    const W = pliki.map((p) => p.filter((w) => w.start >= b.od - 1e-6 && w.end <= b.do + 1e-6)).find((o) => o.map((w) => w.text).join(" ") === b.powiedziane);
    if (!W) continue;
    const seg = segmentyMowy(W, { od: b.od, do: b.do });
    // dopasuj-kwestie zapisuje segmenty tylko, gdy jest ich więcej niż jeden
    if (b.segmenty) assert.deepEqual(seg, b.segmenty, `kwestia ${k.material}#${k.nr}`);
    else assert.equal(seg.length, 1, `kwestia ${k.material}#${k.nr}`);
    sprawdzone++;
  }
  assert.ok(sprawdzone > 0, "żadna kwestia nie dała się porównać");
});
