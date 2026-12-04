import test from "node:test";
import assert from "node:assert/strict";
import { NAZWA_LEKTORA, NAZWA_KOPII, czyZadanieLektora, kopieDoUsuniecia, rozszerzenieAudio } from "../panel/lektor-pliki.mjs";

const zad = (extra = {}) => ({ opis: "lektor 2026-12-04_x", projekt: "2026-12-04_x", firma: "f1", koniec: false, ...extra });

test("czyZadanieLektora: trwające zadanie lektor tego projektu i tej firmy", () => {
  assert.equal(czyZadanieLektora(zad(), "2026-12-04_x", "f1"), true);
  assert.equal(czyZadanieLektora(zad({ projekt: null }), "2026-12-04_x", "f1"), true, "dopasowanie po opisie, gdy brak pola projekt");
});
test("czyZadanieLektora: nie dotyka innych projektów, firm, skryptów ani zakończonych", () => {
  assert.equal(czyZadanieLektora(zad(), "2026-12-04_inny", "f1"), false);
  assert.equal(czyZadanieLektora(zad({ projekt: null }), "2026-12-04_inny", "f1"), false);
  assert.equal(czyZadanieLektora(zad(), "2026-12-04_x", "f2"), false);
  assert.equal(czyZadanieLektora(zad({ koniec: true }), "2026-12-04_x", "f1"), false);
  assert.equal(czyZadanieLektora(zad({ opis: "lektor-czasy 2026-12-04_x" }), "2026-12-04_x", "f1"), false);
  assert.equal(czyZadanieLektora(zad({ opis: "render 2026-12-04_x" }), "2026-12-04_x", "f1"), false);
  assert.equal(czyZadanieLektora(null, "x", "f1"), false);
});

test("nazwy plików: lektor.<ext> to bieżący plik, kopie z datą nie", () => {
  assert.ok(NAZWA_LEKTORA.test("lektor.webm") && NAZWA_LEKTORA.test("lektor.M4A"));
  assert.ok(!NAZWA_LEKTORA.test("lektor.poprzedni-20261204-130106.caf"));
  assert.ok(!NAZWA_LEKTORA.test("lektor_ciety.wav") && !NAZWA_LEKTORA.test("lektorxwav"));
  assert.ok(NAZWA_KOPII.test("lektor.poprzedni-20261204-130106.caf") && NAZWA_KOPII.test("lektor.poprzedni-20261204-130109-2.m4a"));
  assert.ok(!NAZWA_KOPII.test("lektor.webm") && !NAZWA_KOPII.test("lektor.poprzedni.wav") && !NAZWA_KOPII.test("lektorxpoprzedni-20261204-130106.caf"));
});

test("kopieDoUsuniecia: zostaje 5 najnowszych, reszta plików nietknięta", () => {
  const pliki = [
    ...Array.from({ length: 7 }, (_, i) => ({ n: `lektor.poprzedni-20261204-13010${i}.webm`, t: 1000 + i })),
    { n: "lektor.webm", t: 1 }, { n: "lektor.poprzedni.wav", t: 2 }, { n: "lektor_ciety.wav", t: 3 },
  ];
  const del = kopieDoUsuniecia(pliki, 5);
  assert.deepEqual(del.sort(), ["lektor.poprzedni-20261204-130100.webm", "lektor.poprzedni-20261204-130101.webm"]);
  assert.deepEqual(kopieDoUsuniecia(pliki.slice(0, 5), 5), []);
});

test("rozszerzenieAudio: webm, m4a, caf, flac, amr, mp3, wav, ogg; tekst to null", () => {
  const b = (s, dl = 16) => Buffer.concat([Buffer.from(s, "latin1"), Buffer.alloc(dl)]).subarray(0, dl);
  assert.equal(rozszerzenieAudio(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])), "webm");
  assert.equal(rozszerzenieAudio(Buffer.concat([Buffer.alloc(4), Buffer.from("ftypM4A ", "latin1"), Buffer.alloc(4)])), "m4a");
  assert.equal(rozszerzenieAudio(b("caff")), "caf");
  assert.equal(rozszerzenieAudio(b("fLaC")), "flac");
  assert.equal(rozszerzenieAudio(b("#!AMR\n")), "amr");
  assert.equal(rozszerzenieAudio(b("ID3")), "mp3");
  assert.equal(rozszerzenieAudio(b("OggS")), "ogg");
  assert.equal(rozszerzenieAudio(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WAVE"), Buffer.alloc(4)])), "wav");
  assert.equal(rozszerzenieAudio(b("nie audio, zwykly tekst")), null);
  assert.equal(rozszerzenieAudio(b("caff", 8)), null);
});

test("server.mjs używa wspólnych reguł lektora, bez własnych wyrażeń regularnych na nazwy lektor.*", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../panel/server.mjs", import.meta.url), "utf8");
  assert.match(src, /czyZadanieLektora\(z, projekt, FIRMA\)/);
  assert.match(src, /kopieDoUsuniecia\(kopie, 5\)/);
  assert.match(src, /n\.match\(NAZWA_LEKTORA\)/);
  assert.doesNotMatch(src, /\/\^lektor[.\s]/);
});
