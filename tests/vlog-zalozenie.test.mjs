import { test } from "node:test";
import assert from "node:assert/strict";
import { oznaczJakoVlog, RODZAJE_VLOGA } from "../scripts/vlog-naturalny-plan.mjs";

test("oznaczJakoVlog: znacznik vloga naturalnego, reszta rolki zostaje", () => {
  const r = { tytul: "Dzień w gabinecie", kategoria: "gabinet", ujecia: [{ src: "proxy/x.mp4" }] };
  const w = oznaczJakoVlog(r, { rodzaj: "lektor", dlugosc: 30, utworzono: "2026-12-05T10:00:00.000Z" });
  assert.equal(w.montaz, "naturalny");
  assert.equal(w.format, 12);
  assert.deepEqual(w.vlog, { rodzaj: "lektor", dlugosc_cel: 30, utworzono: "2026-12-05T10:00:00.000Z", naturalny: true });
  assert.equal(w.tytul, "Dzień w gabinecie");
  assert.deepEqual(w.ujecia, r.ujecia);
  assert.equal(r.vlog, undefined); // wejście bez zmian
});

test("oznaczJakoVlog: domyślnie auto i 45 s, długość w zakresie 15-90", () => {
  assert.equal(oznaczJakoVlog({}).vlog.rodzaj, "auto");
  assert.equal(oznaczJakoVlog({}).vlog.dlugosc_cel, 45);
  assert.equal(oznaczJakoVlog({}, { dlugosc: 5 }).vlog.dlugosc_cel, 15);
  assert.equal(oznaczJakoVlog({}, { dlugosc: 500 }).vlog.dlugosc_cel, 90);
  assert.deepEqual(RODZAJE_VLOGA, ["auto", "dzien", "lektor", "opowiesc"]);
});

test("oznaczJakoVlog: nieznany rodzaj to błąd", () => {
  assert.throws(() => oznaczJakoVlog({}, { rodzaj: "reklama" }), /rodzaj/i);
});
