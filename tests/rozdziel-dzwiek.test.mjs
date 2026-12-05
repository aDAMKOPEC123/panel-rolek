import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { wykryjMuzyke, trybUsuwania, muzykaZGabinetu, oknaDb, wpisMuzyki, PROGI_MUZYKI } from "../scripts/rozdziel-dzwiek.mjs";

const SR = 8000;
const amp = (db) => Math.SQRT2 * 10 ** (db / 20); // sinus o tej amplitudzie ma RMS = db dBFS
/** Sygnał z odcinków [sekundy, dBFS] (sinus 200 Hz; -120 = cisza). */
function sygnal(odcinki, f = 200) {
  const n = Math.round(odcinki.reduce((s, [d]) => s + d, 0) * SR), a = new Float32Array(n);
  let i = 0;
  for (const [d, db] of odcinki) for (let k = 0; k < Math.round(d * SR); k++, i++) a[i] = db <= -120 ? 0 : amp(db) * Math.sin((2 * Math.PI * f * i) / SR);
  return a;
}
// mowa: 1,2 s słów, 0,8 s pauzy, 5 razy (10 s)
const MOWA = Array.from({ length: 5 }, () => [[1.2, -18], [0.8, -120]]).flat();
const stale = (db, s = 10) => sygnal([[s, db]], 330);

test("oknaDb mierzy RMS w oknach 0,4 s", () => {
  const w = oknaDb(sygnal([[0.4, -20], [0.4, -40]]), SR);
  assert.equal(w.length, 2);
  assert.ok(Math.abs(w[0] + 20) < 0.5 && Math.abs(w[1] + 40) < 0.5, JSON.stringify(w));
});

test("mowa z muzyką w przerwach między słowami: wykryta", () => {
  const w = wykryjMuzyke({ glos: sygnal(MOWA), rytm: stale(-40), reszta: stale(-36), sr: SR });
  assert.equal(w.wykryta, true);
  assert.equal(w.mowa, true);
  assert.ok(w.pauzy >= 3 && w.udzial >= PROGI_MUZYKI.udzialPauz);
  assert.match(w.powod, /przerwach/);
});

test("mowa w cichym gabinecie: bez muzyki", () => {
  const w = wykryjMuzyke({ glos: sygnal(MOWA), rytm: stale(-75), reszta: stale(-58), sr: SR });
  assert.equal(w.wykryta, false);
});

test("muzyka dużo cichsza niż mowa (ponad 25 dB pod nią): nie ruszamy", () => {
  const glos = sygnal(Array.from({ length: 5 }, () => [[1.2, -8], [0.8, -120]]).flat());
  const w = wykryjMuzyke({ glos, rytm: stale(-90), reszta: stale(-40), sr: SR });
  assert.equal(w.wykryta, false);
});

test("mowa bez przerw z głośną muzyką pod spodem: wykryta (wszystkie okna)", () => {
  const w = wykryjMuzyke({ glos: stale(-18), rytm: stale(-30), reszta: stale(-30), sr: SR });
  assert.equal(w.wykryta, true);
  assert.equal(w.pauzy, 0);
  assert.match(w.powod, /pod mową/);
});

test("b-roll bez mowy: głośna „reszta” bez rytmu zostaje (dźwięk zabiegu), z rytmem to muzyka", () => {
  const cicho = sygnal([[10, -120]]);
  const frez = wykryjMuzyke({ glos: cicho, rytm: stale(-70), reszta: stale(-30), sr: SR });
  assert.equal(frez.wykryta, false);
  assert.match(frez.powod, /zabiegu/);
  const muz = wykryjMuzyke({ glos: cicho, rytm: stale(-30), reszta: stale(-32), sr: SR });
  assert.equal(muz.wykryta, true);
  assert.equal(muz.mowa, false);
});

test("pusty sygnał: bez muzyki", () => {
  const w = wykryjMuzyke({ glos: new Float32Array(0), rytm: new Float32Array(0), reszta: new Float32Array(0), sr: SR });
  assert.equal(w.wykryta, false);
});

test("trybUsuwania: flaga, rolka i config", () => {
  assert.equal(trybUsuwania(), "auto");
  assert.equal(trybUsuwania({ cfg: { audio: { usun_muzyke: "zawsze" } } }), "zawsze");
  assert.equal(trybUsuwania({ cfg: { audio: { usun_muzyke: "nie" } } }), "nie");
  assert.equal(trybUsuwania({ cfg: { audio: { usun_muzyke: "cos" } } }), "auto");
  assert.equal(trybUsuwania({ cfg: { audio: { usun_muzyke: "zawsze" } }, rolkaEf: { usun_muzyke: false } }), "nie");
  assert.equal(trybUsuwania({ args: ["--zostaw-muzyke"] }), "nie");
});

test("muzykaZGabinetu: wyłączone albo bez Demucs nic nie robi", () => {
  assert.equal(muzykaZGabinetu({ py: "x", tryb: "nie", src: "a", wejscie: "a", katalog: "b" }).usunieta, false);
  assert.equal(muzykaZGabinetu({ py: null, tryb: "auto", src: "a", wejscie: "a", katalog: "b" }).powod, "brak Demucs");
});

test("muzykaZGabinetu: wynik z cache bez uruchamiania modelu, zmiana pliku = nowy pomiar", () => {
  const kat = fs.mkdtempSync(path.join(os.tmpdir(), "stemy-"));
  const src = path.join(kat, "klip.mov");
  fs.writeFileSync(src, "x");
  const st = fs.statSync(src);
  const katalog = path.join(kat, "stemy");
  fs.mkdirSync(katalog);
  fs.writeFileSync(path.join(katalog, "glos.wav"), "wav");
  const wynik = { wykryta: true, mowa: true, poziomMowy: -20, poziomMuzyki: -38, rytm: -50, pauzy: 10, udzial: 1, powod: "muzyka w przerwach między słowami" };
  fs.writeFileSync(path.join(katalog, "wynik.json"), JSON.stringify({ klucz: `${st.size}:${Math.round(st.mtimeMs)}:`, wynik }));
  const py = path.join(kat, "nie-ma-pythona");
  const m = muzykaZGabinetu({ py, tryb: "auto", src, wejscie: src, katalog });
  assert.equal(m.zCache, true);
  assert.equal(m.usunieta, true);
  assert.equal(m.glos, path.join(katalog, "glos.wav"));
  assert.deepEqual(wpisMuzyki(m), { wykryta: true, usunieta: true, poziom: -38, mowa: true, powod: wynik.powod });
  // inne ustawienia wycinania ciszy: cache nie pasuje, próba uruchomienia modelu (tu brak Pythona = błąd)
  const m2 = muzykaZGabinetu({ py, tryb: "auto", src, wejscie: src, katalog, ustawienia: "cisza -32dB 0.25s" });
  assert.equal(m2.usunieta, false);
  assert.equal(m2.wynik, null);
  fs.rmSync(kat, { recursive: true, force: true });
});
