// Kalibracja oceny (kalibracja.mjs), tematy z popytu i dźwignie zasięgu (popyt.mjs), krotność w banku hooków.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

globalThis.__ROLKI_RZUCAJ = true;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rolki-popyt-"));
process.env.ROLKI_FIRMY_DIR = path.join(tmp, "firmy");
const { kalibruj, spearman, kalibracjaDlaClaude, MIN_DO_WAG } = await import("../scripts/kalibracja.mjs");
const { ostrzezeniePopytu, uzupelnijSlowaLokalne, wskazowkiPublikacji, zwyciezcy, popytDoPromptu } = await import("../scripts/popyt.mjs");
const { krotnosc } = await import("../scripts/bank-hookow.mjs");

function rolka(dir, nazwa, { laczna, wysylka, zapis, wysw, przew3s = 50, pom = 50 }) {
  const p = path.join(dir, nazwa);
  fs.mkdirSync(path.join(p, "final"), { recursive: true });
  fs.writeFileSync(path.join(p, "recenzja.json"), JSON.stringify({ laczna, twarda: laczna, recenzja: { wynik: laczna, hook: laczna, dynamika: 70, wysylka: wysylka * 10 }, wysylka: { ocena: wysylka }, zapis: { ocena: zapis }, przewidywanie: { zostaje_po_3s: przew3s, do_konca: 20 } }));
  fs.writeFileSync(path.join(p, "final", "wyniki.json"), JSON.stringify({ wyswietlenia: String(wysw), zasieg: String(wysw), pominiecia: String(pom), wyslania: String(Math.round(wysw / 100)), zapisy: String(Math.round(wysw / 200)) }));
}

test("spearman: zgodne rangi = 1, odwrotne = -1, za mało danych = null", () => {
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(spearman([1, 2, 3, 4], [40, 30, 20, 10]), -1);
  assert.equal(spearman([1, 2], [1, 2]), null);
  assert.equal(spearman([1, null, 3, 4], [1, 5, 3, 4]), 1);
});

test("kalibracja łączy recenzję z wynikami, liczy progi, cel i błąd przewidywania", () => {
  const dir = path.join(tmp, "proj1");
  rolka(dir, "a", { laczna: 55, wysylka: 3, zapis: 4, wysw: 1200, przew3s: 60, pom: 70 });
  rolka(dir, "b", { laczna: 70, wysylka: 5, zapis: 5, wysw: 4000, przew3s: 55, pom: 55 });
  rolka(dir, "c", { laczna: 80, wysylka: 7, zapis: 6, wysw: 12000, przew3s: 50, pom: 45 });
  rolka(dir, "d", { laczna: 88, wysylka: 9, zapis: 8, wysw: 30000, przew3s: 50, pom: 40 });
  rolka(dir, "e", { laczna: 90, wysylka: 8, zapis: 7, wysw: 15000, przew3s: 52, pom: 42 });
  fs.mkdirSync(path.join(dir, "bez-wynikow"), { recursive: true }); // pomijana
  const K = kalibruj({ katalogi: [dir], cel: 10000, zapisz: false });
  assert.equal(K.rolek, 5);
  assert.equal(K.trafione, 60);
  assert.equal(K.korelacje.laczna.wyswietlenia, 0.9);
  assert.equal(K.korelacje.wysylka.n, 5);
  assert.ok(K.korelacje.wysylka.wyswietlenia > 0.8);
  const p85 = K.progi.find((p) => p.nazwa === "85+");
  assert.deepEqual([p85.n, p85.trafione], [2, 100]);
  assert.equal(K.progCelu, 85);
  assert.deepEqual([K.blad3s.n, K.blad3s.sredni, K.blad3s.opis], [5, 4, "recenzentka trafia"]); // 60-30, 55-45, 50-55, 50-60, 52-58
  assert.equal(K.wagiAktywne, false, `wagi dopiero od ${MIN_DO_WAG} rolek`);
  assert.equal(K.wagi.twarda, 0.6);
  assert.match(kalibracjaDlaClaude(K), /10\s000.*60%/s);
  assert.match(kalibracjaDlaClaude(K), /od 85/);
});

test("kalibracja: od 8 rolek wagi przesuwają się w stronę tego, co działa", () => {
  const dir = path.join(tmp, "proj2");
  for (let i = 0; i < 10; i++) rolka(dir, "r" + i, { laczna: 60 + i, wysylka: 1 + (i % 9), zapis: 5, wysw: 1000 * (i + 1) });
  const K = kalibruj({ katalogi: [dir], cel: 10000, zapisz: false });
  assert.equal(K.wagiAktywne, true);
  assert.ok(Math.abs(K.wagi.twarda + K.wagi.recenzja - 1) < 0.02);
  assert.notDeepEqual(K.wagi, K.wagiDomyslne);
});

test("krotność: outlier z researchu względem średniej konta", () => {
  assert.equal(krotnosc("120 tys.", "8 tys."), 15);
  assert.equal(krotnosc("9000", "10 tys."), 0.9);
  assert.equal(krotnosc("120 tys.", ""), null);
});

test("ostrzeżenie, gdy żadna rolka tygodnia nie ma tematu z popytem", () => {
  const dni = [{ typ_publikacji: "rolka", zrodlo_tematu: "pomysł" }, { typ_publikacji: "rolka", zrodlo_tematu: "okazja lub pora roku" }, { typ_publikacji: "post", zrodlo_tematu: "pytanie klientki" }];
  assert.match(ostrzezeniePopytu(dni), /popytem/);
  assert.equal(ostrzezeniePopytu([...dni, { zrodlo_tematu: "seria ze zwycięzcy" }]), null);
  assert.equal(ostrzezeniePopytu([{ zrodlo_tematu: "pomysł", pytanie_klientki: "Czy henna boli?" }]), null);
  assert.equal(ostrzezeniePopytu([]), null);
});

test("słowa lokalne dostają miasto, wskazówki publikacji mają test B i pierwszą godzinę", () => {
  assert.equal(uzupelnijSlowaLokalne({ slowa_lokalne: "laminacja brwi" }, "Bielsko-Biała"), "laminacja brwi Bielsko-Biała");
  assert.equal(uzupelnijSlowaLokalne({ slowa_lokalne: "henna Bielsko-Biała" }, "Bielsko-Biała"), "henna Bielsko-Biała");
  const w = wskazowkiPublikacji({ typ_publikacji: "rolka", slowa_lokalne: "henna", komu_wysle: "siostra" }, "Kraków").join("\n");
  assert.match(w, /henna Kraków/);
  assert.match(w, /Trial Reels/);
  assert.match(w, /Pierwsza godzina/);
  assert.doesNotMatch(wskazowkiPublikacji({ typ_publikacji: "post" }, "").join("\n"), /Trial/);
});

test("seria ze zwycięzcy: rolki ponad cel trafiają do promptu planu", () => {
  const dir = path.join(tmp, "proj1");
  const Z = zwyciezcy({ katalogi: [dir], cel: 10000 });
  assert.deepEqual(Z.map((z) => z.nazwa), ["d", "e", "c"]);
  const t = popytDoPromptu({ K: kalibruj({ katalogi: [dir], cel: 10000, zapisz: false }), Z, miasto: "Kraków" });
  assert.match(t, /SERIA ZE ZWYCIĘZCY/);
  assert.match(t, /laminacja brwi Kraków/);
  assert.match(t, /zrodlo_tematu/);
});
