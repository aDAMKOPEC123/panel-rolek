import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stanPodpowiedzi } from "../scripts/stan-podpowiedzi.mjs";
import { podpowiedziRolki } from "../scripts/podpowiedzi.mjs";

function rolkaTymczasowa() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "podpowiedzi-"));
  fs.mkdirSync(path.join(d, "raw")); fs.mkdirSync(path.join(d, "kompozycja"));
  fs.writeFileSync(path.join(d, "raw", "M1_mowa.mov"), "x");
  fs.writeFileSync(path.join(d, "brief.md"), "# Brief\n\n- tytuł roboczy: Test\n- twarz klientki w kadrze: nie\n");
  fs.writeFileSync(path.join(d, "kompozycja", "rolka.json"), JSON.stringify({ ujecia: [{ src: "proxy/M1_mowa.mp4", od: 0, do: 3, dzwiek: true }], sceny: [], efekty: {} }));
  return d;
}

test("stan z plików: rolka, nagrania, brak raportów bez wyjątku", () => {
  const d = rolkaTymczasowa();
  try {
    const s = stanPodpowiedzi(d, { trwaZadanie: false });
    assert.equal(s.rolka.ujecia.length, 1);
    assert.deepEqual(s.pliki.raw, ["M1_mowa.mov"]);
    assert.equal(s.zloz, null);
    assert.equal(s.maMape, false);
    assert.ok(Array.isArray(s.modele));
    const w = podpowiedziRolki(s);
    assert.ok(w.mozesz.some((p) => p.funkcja === "operator"));
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

test("zmiany Claude: ostatnie wpisy spłaszczone do listy", () => {
  const d = rolkaTymczasowa();
  try {
    fs.writeFileSync(path.join(d, "kompozycja", "zmiany-claude.json"), JSON.stringify([{ zadanie: "a", zmiany: [{ pole: "efekty.operator", ujecie: null, opis: "Operator kamery włączony" }] }]));
    assert.deepEqual(stanPodpowiedzi(d).zmianyClaude, [{ pole: "efekty.operator", ujecie: null, opis: "Operator kamery włączony" }]);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});

const WKLADKA = path.resolve("01_PROJEKTY/2026-11-21_podologia_wkladka-formowana-pod-twoja-stope");
test("prawdziwa rolka z wkładką: kamera i obiekt w ujęciu 4", { skip: !fs.existsSync(WKLADKA) && "brak rolki z wkładką na tym komputerze" }, () => {
  const w = podpowiedziRolki(stanPodpowiedzi(WKLADKA));
  assert.ok(w.mozesz.some((p) => p.funkcja === "kamera_na_przedmiot" && p.gdzie.ujecie === 4), "kamera na ujęciu 4");
  assert.ok(w.mozesz.some((p) => p.funkcja === "obiekt" && p.gdzie.ujecie === 4), "obiekt na ujęciu 4");
  assert.ok(!w.mozesz.some((p) => p.funkcja === "obiekt" && [3, 9].includes(p.gdzie.ujecie)), "ujęcia z obiektami bez podpowiedzi");
});

test("plan montażu: narzędzia z decyzją pomiń trafiają do stanu", () => {
  const d = rolkaTymczasowa();
  try {
    fs.writeFileSync(path.join(d, "kompozycja", "plan-montazu.json"), JSON.stringify({ narzedzia: [{ id: "obiekt", decyzja: "pomin" }, { id: "operator", decyzja: "uzyj" }] }));
    assert.deepEqual(stanPodpowiedzi(d).planPominiete, ["obiekt"]);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
