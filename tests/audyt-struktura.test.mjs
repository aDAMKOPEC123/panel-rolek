import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { proponowaneZmiany, czyLepszy, cofnijAudyt } from "../scripts/audyt-autopilota.mjs";
import { zgodnoscProjektu } from "../scripts/zgodnosc-scenariusza.mjs";

const wideo = (src, od, doo, extra = {}) => ({ src: `proxy/${src}.mp4`, od, do: doo, ...extra });
const rolka = (extra = {}) => ({
  ujecia: [wideo("a", 0, 3), wideo("b", 0, 3), wideo("c", 0, 3), wideo("d", 0, 3)],
  sceny: [], znaczniki: [], muzyka: { src: "audio/m.mp3", glosnosc: 0.3 }, ...extra,
});
const audyt = (recenzja) => ({
  obraz: { problemy: [] }, dzwiek: { lufs: -14, cel: -14, maAudio: true }, recenzja,
});
const opcje = { dlugoscPliku: () => 100 };

test("proponowaneZmiany: struktura i poprawka globalna razem", () => {
  const a = audyt({ poprawki: [{ typ: "glosnosc_muzyki", wartosc: 0.1 }], struktura: [{ typ: "przenies", ujecie: 2, na: 1 }] });
  const w = proponowaneZmiany(rolka(), a, {}, opcje);
  assert.equal(w.struktura, true);
  assert.equal(w.zmiany.length, 2);
  assert.ok(w.zmiany.some((z) => z.includes("Muzyka")));
  assert.ok(w.zmiany.some((z) => z.includes("przeniesione")));
  assert.equal(w.r.ujecia[0].src, "proxy/b.mp4");
  assert.equal(w.r.muzyka.glosnosc, 0.1);
});

test("proponowaneZmiany: rolka z lektorem odrzuca strukturę", () => {
  const a = audyt({ poprawki: [], struktura: [{ typ: "przenies", ujecie: 2, na: 1 }] });
  const w = proponowaneZmiany(rolka({ voiceover: { src: "audio/l.wav" } }), a, {}, opcje);
  assert.equal(w.struktura, false);
  assert.equal(w.odrzucone.length, 1);
  assert.equal(w.r.ujecia[0].src, "proxy/a.mp4");
});

test("proponowaneZmiany: bez recenzji nie ma struktury", () => {
  const w = proponowaneZmiany(rolka(), audyt(null), {}, opcje);
  assert.equal(w.struktura, false);
  assert.deepEqual(w.odrzucone, []);
});

const wynik = (recOcena, zg = { krytyczne: 0, wazne: 0 }, obrazOcena = 80) => ({
  obraz: { ocena: obrazOcena, problemy: [], zakres: { twarze: true, hyperframes: true } },
  dzwiek: { lufs: -14, cel: -14, maAudio: true, truePeak: -3 },
  recenzja: recOcena == null ? null : { ocena: recOcena },
  zgodnosc: zg,
});

test("czyLepszy ze strukturą: wymaga +5 w recenzji", () => {
  assert.equal(czyLepszy(wynik(70), wynik(74), { struktura: true }), false);
  assert.equal(czyLepszy(wynik(70), wynik(75), { struktura: true }), true);
});

test("czyLepszy ze strukturą: nowy brak ważny w zgodności blokuje", () => {
  assert.equal(czyLepszy(wynik(70), wynik(80, { krytyczne: 0, wazne: 1 }), { struktura: true }), false);
  assert.equal(czyLepszy(wynik(70, { krytyczne: 0, wazne: 1 }), wynik(80, { krytyczne: 0, wazne: 1 }), { struktura: true }), true);
});

test("czyLepszy ze strukturą: brak recenzji odrzuca", () => {
  assert.equal(czyLepszy(wynik(null), wynik(90), { struktura: true }), false);
  assert.equal(czyLepszy(wynik(70), wynik(null), { struktura: true }), false);
});

test("czyLepszy bez struktury działa jak dotąd", () => {
  assert.equal(czyLepszy(wynik(null, undefined, 80), wynik(null, undefined, 85)), true);
  assert.equal(czyLepszy(wynik(null, undefined, 85), wynik(null, undefined, 80)), false);
});

test("cofnijAudyt przywraca kopię i ją usuwa, bez kopii rzuca błąd", () => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "cof-"));
  try {
    const komp = path.join(proj, "kompozycja");
    fs.mkdirSync(komp);
    assert.throws(() => cofnijAudyt(proj), /Brak kopii sprzed poprawek recenzentki\./);
    fs.writeFileSync(path.join(komp, "rolka.json"), JSON.stringify({ ujecia: [{ src: "nowe" }] }));
    fs.writeFileSync(path.join(komp, "rolka.przed-audytem.json"), JSON.stringify({ ujecia: [{ src: "stare" }] }));
    cofnijAudyt(proj);
    assert.equal(JSON.parse(fs.readFileSync(path.join(komp, "rolka.json"), "utf8")).ujecia[0].src, "stare");
    assert.equal(fs.existsSync(path.join(komp, "rolka.przed-audytem.json")), false);
  } finally { fs.rmSync(proj, { recursive: true, force: true }); }
});

test("zgodnoscProjektu z podaną rolką ignoruje plik rolka.json", () => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "zg-"));
  try {
    fs.mkdirSync(path.join(proj, "kompozycja"));
    fs.mkdirSync(path.join(proj, "raw"));
    fs.writeFileSync(path.join(proj, "scenariusz.json"), JSON.stringify({ scenariusz: [{ od: 0, do: 5, mowisz: "Cześć", co_widac: "twarz" }] }));
    fs.writeFileSync(path.join(proj, "kompozycja", "rolka.json"), JSON.stringify({ ujecia: [] }));
    const z0 = zgodnoscProjektu(proj);
    const rolkaPodana = { ujecia: [{ src: "proxy/a.mp4", od: 0, do: 5 }, { src: "proxy/b.mp4", od: 0, do: 3 }] };
    const z1 = zgodnoscProjektu(proj, { rolka: rolkaPodana, dlugosc: 5 });
    assert.ok(z0 && z1);
    assert.notDeepEqual(z0.testy, z1.testy);
    assert.ok(z1.testy.some((t) => t.opis.includes("5.0 s")), "używa podanej długości");
  } finally { fs.rmSync(proj, { recursive: true, force: true }); }
});
