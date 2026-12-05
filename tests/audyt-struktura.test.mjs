import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { proponowaneZmiany, czyLepszy, cofnijAudyt, stanAudytuAutopilota, podpisMontazuAutopilota, zmianyUjecWylaczone, ustawZmianyUjec,
  slowaDoStruktury, czasyUjecWRolce, opisOperacji } from "../scripts/audyt-autopilota.mjs";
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

test("słowa z .zloz.json (krotki) docierają do struktury: przycięcie mowy dociąga do słów", () => {
  // Tak zapisuje zloz.mjs: [tekst, start w rolce, koniec w rolce, plik, t0, t1]; stare krotki bez pliku są pomijane.
  const krotki = [["Cześć", 3.9, 4.2, "proxy/b.mp4", 0.9, 1.2], ["dziś", 5.0, 5.5, "proxy/b.mp4", 2.0, 2.5], ["obok", 0.1, 0.4, "proxy/a.mp4", 0.1, 0.4], ["stare", 1, 1.2]];
  const slowa = slowaDoStruktury(krotki);
  assert.deepEqual(slowa[0], { zr: "proxy/b.mp4", t0: 0.9, t1: 1.2 });
  assert.equal(slowa.length, 3);
  const r = rolka();
  r.ujecia[1] = wideo("b", 0, 3, { dzwiek: true });
  const w = proponowaneZmiany(r, audyt({ poprawki: [], struktura: [{ typ: "przytnij", ujecie: 2, od: 1.0, do: 2.2 }] }), {}, { ...opcje, slowa });
  assert.equal(w.struktura, true);
  assert.equal(w.r.ujecia[1].od, 0.85);
  assert.equal(w.r.ujecia[1].do, 2.58);
  assert.deepEqual(slowaDoStruktury(undefined), []);
});

test("zmiany ujęć wyłączone po cofnięciu: flaga z raportu i brak struktury w proponowaneZmiany", () => {
  assert.equal(zmianyUjecWylaczone({ bezZmianUjec: true }), true);
  assert.equal(zmianyUjecWylaczone({ bezZmianUjec: false }), false);
  assert.equal(zmianyUjecWylaczone({}), false);
  assert.equal(zmianyUjecWylaczone(null), false);
  const a = audyt({ poprawki: [{ typ: "glosnosc_muzyki", wartosc: 0.1 }], struktura: [{ typ: "przenies", ujecie: 2, na: 1 }] });
  const w = proponowaneZmiany(rolka(), a, {}, { ...opcje, bezStruktury: true });
  assert.equal(w.struktura, false);
  assert.deepEqual(w.odrzucone, []);
  assert.equal(w.r.ujecia[0].src, "proxy/a.mp4");
  assert.deepEqual(w.zmiany, ["Muzyka · poziom 0,1"]);
});

test("cofnijAudyt zapisuje bezZmianUjec w raporcie, ustawZmianyUjec(true) je zdejmuje", () => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "cof2-"));
  try {
    const komp = path.join(proj, "kompozycja");
    fs.mkdirSync(komp);
    const raport = path.join(komp, "audyt-autopilota.json");
    assert.throws(() => ustawZmianyUjec(proj, true), /Brak raportu/);
    fs.writeFileSync(path.join(komp, "rolka.json"), JSON.stringify({ ujecia: [{ src: "nowe" }] }));
    fs.writeFileSync(path.join(komp, "rolka.przed-audytem.json"), JSON.stringify({ ujecia: [{ src: "stare" }] }));
    fs.writeFileSync(raport, JSON.stringify({ kopia: true, rundy: [] }));
    cofnijAudyt(proj);
    assert.equal(JSON.parse(fs.readFileSync(raport, "utf8")).bezZmianUjec, true);
    ustawZmianyUjec(proj, true);
    assert.equal(JSON.parse(fs.readFileSync(raport, "utf8")).bezZmianUjec, undefined);
    ustawZmianyUjec(proj, false);
    assert.equal(JSON.parse(fs.readFileSync(raport, "utf8")).bezZmianUjec, true);
  } finally { fs.rmSync(proj, { recursive: true, force: true }); }
});

test("stanAudytuAutopilota: kopia tylko z raportu z kopia:true, gdy plik istnieje i montaż jest aktualny", () => {
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "stan-"));
  try {
    const komp = path.join(proj, "kompozycja");
    fs.mkdirSync(komp);
    fs.mkdirSync(path.join(proj, "render"));
    fs.writeFileSync(path.join(proj, "render", "r_v1_draft.mp4"), "x");
    fs.writeFileSync(path.join(komp, "rolka.json"), JSON.stringify({ ujecia: [] }));
    fs.writeFileSync(path.join(komp, "rolka.przed-audytem.json"), JSON.stringify({ ujecia: [] }));
    const zapisz = (r) => fs.writeFileSync(path.join(komp, "audyt-autopilota.json"), JSON.stringify(r));
    const podpis = podpisMontazuAutopilota(proj);
    zapisz({ plik: "render/r_v1_draft.mp4", podpis, kopia: true });
    assert.equal(stanAudytuAutopilota(proj).kopia, true);
    zapisz({ plik: "render/r_v1_draft.mp4", podpis: "inny", kopia: true });
    assert.equal(stanAudytuAutopilota(proj).aktualny, false);
    assert.equal(stanAudytuAutopilota(proj).kopia, false);
    zapisz({ plik: "render/r_v1_draft.mp4", podpis, kopia: false });
    assert.equal(stanAudytuAutopilota(proj).kopia, false);
    zapisz({ plik: "render/r_v1_draft.mp4", podpis });
    assert.equal(stanAudytuAutopilota(proj).kopia, false);
    zapisz({ plik: "render/r_v1_draft.mp4", podpis, kopia: true });
    fs.rmSync(path.join(komp, "rolka.przed-audytem.json"));
    assert.equal(stanAudytuAutopilota(proj).kopia, false);
  } finally { fs.rmSync(proj, { recursive: true, force: true }); }
});

test("czyLepszy ze strukturą: zgodność była, a po zmianie jej nie ma: odrzucone", () => {
  const nowy = wynik(90);
  nowy.zgodnosc = null;
  assert.equal(czyLepszy(wynik(70), nowy, { struktura: true }), false);
  const stary = wynik(70);
  stary.zgodnosc = null;
  assert.equal(czyLepszy(stary, nowy, { struktura: true }), true);
});

test("czasyUjecWRolce łączy kawałki ujęcia (pole rolka) w start i dur", () => {
  const m = czasyUjecWRolce([
    { i: 1, rolka: 0, start: 0, dur: 1.2 }, { i: 2, rolka: 0, start: 1.2, dur: 0.9333 },
    { i: 3, rolka: 1, start: 2.1333, dur: 2 }, { i: 4, rolka: "x", start: 0, dur: 1 },
  ]);
  assert.deepEqual(m.get(0), { start: 0, dur: 2.13 });
  assert.deepEqual(m.get(1), { start: 2.13, dur: 2 });
  assert.equal(m.size, 2);
  assert.equal(czasyUjecWRolce(undefined).size, 0);
});

test("opisOperacji pisze liczby z przecinkiem", () => {
  assert.equal(opisOperacji({ typ: "przytnij", ujecie: 2, od: 1.5, do: 2.8 }), "przytnij ujęcie 2 (1,5–2,8 s)");
  assert.equal(opisOperacji({ typ: "przyspiesz", ujecie: 3, tempo: 1.5 }), "przyspiesz ujęcie 3 ×1,5");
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

test("czyLepszy: nowe krytyczne albo ważne problemy dźwięku odrzucają zmianę", () => {
  const zDzwiekiem = (rec, obrazOcena, problemy) => { const w = wynik(rec, undefined, obrazOcena); w.dzwiek.problemy = problemy; return w; };
  const muzyka = { typ: "muzyka_glos", waga: "wazne", od: 1, do: 2 };
  const kosm = { typ: "skok_glosnosci", waga: "kosmetyka", od: 3, do: 3.4 };
  assert.equal(czyLepszy(zDzwiekiem(70, 80, []), zDzwiekiem(70, 90, [muzyka])), false);
  assert.equal(czyLepszy(zDzwiekiem(70, 80, [muzyka]), zDzwiekiem(70, 90, [muzyka])), true);
  assert.equal(czyLepszy(zDzwiekiem(70, 80, []), zDzwiekiem(70, 90, [kosm])), true);
  // bez odsłuchu po zmianie nie wiadomo, czy dźwięk się nie pogorszył
  assert.equal(czyLepszy(zDzwiekiem(70, 80, []), wynik(70, undefined, 90)), false);
  // stara wersja bez odsłuchu: dźwięk nie blokuje
  assert.equal(czyLepszy(wynik(70, undefined, 80), zDzwiekiem(70, 90, [muzyka])), true);
  // ze strukturą też
  assert.equal(czyLepszy(zDzwiekiem(70, 80, []), zDzwiekiem(80, 80, [muzyka]), { struktura: true }), false);
});
