import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { analizujDzwiek, ocenaDzwieku, dekoduj, kontrolaDzwiekuPlikow, mowaWBloki } from "../scripts/kontrola-dzwieku.mjs";

const SR = 24000;
const db = (d) => 10 ** (d / 20);
// „mowa”: szum modulowany sylabami (4 Hz), poziom w dBFS RMS mniej więcej równy amp
function sygnal(sek, { amp = -20, od = 0, do: doo = sek, ziarno = 1, ton = 0 } = {}) {
  const x = new Float32Array(Math.round(sek * SR));
  let s = ziarno;
  const los = () => { s = (s * 16807) % 2147483647; return s / 2147483647 * 2 - 1; };
  for (let i = Math.round(od * SR); i < Math.min(x.length, Math.round(doo * SR)); i++) {
    const t = i / SR;
    const v = ton ? Math.sin(2 * Math.PI * ton * t) * Math.SQRT2 : los() * Math.sqrt(3) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)) / 0.8;
    x[i] = v * db(amp);
  }
  return x;
}
const suma = (...s) => { const x = new Float32Array(s[0].length); for (const y of s) for (let i = 0; i < x.length; i++) x[i] += y[i] || 0; return x; };
const typy = (w) => w.problemy.map((p) => `${p.typ}:${p.waga}`);

test("czysty dźwięk bez cięć i bez muzyki: brak problemów", () => {
  const g = sygnal(6, { amp: -20 });
  const w = analizujDzwiek({ miks: g, glos: g, sr: SR, ciecia: [2, 4], slowa: [["a", 0.5, 5.5]] });
  assert.deepEqual(w.problemy, []);
  assert.equal(w.zakres.glos, true);
  assert.equal(ocenaDzwieku(w.problemy), 100);
});

test("skok głośności na cięciu: 12 dB ważne, 7 dB kosmetyka, z ciszy na mowę nic", () => {
  const glosny = suma(sygnal(6, { amp: -30, do: 3 }), sygnal(6, { amp: -18, od: 3, ziarno: 7 }));
  assert.deepEqual(typy(analizujDzwiek({ miks: glosny, sr: SR, ciecia: [3] })), ["skok_glosnosci:wazne"]);
  const lekki = suma(sygnal(6, { amp: -25, do: 3 }), sygnal(6, { amp: -18, od: 3, ziarno: 7 }));
  assert.deepEqual(typy(analizujDzwiek({ miks: lekki, sr: SR, ciecia: [3] })), ["skok_glosnosci:kosmetyka"]);
  // przed cięciem pauza (-70 dBFS) -> to nie skok, zwykłe wejście słowa (a pauza 0,4 s to jeszcze nie dziura)
  const zPauzy = suma(sygnal(6, { amp: -20, do: 2.6 }), sygnal(6, { amp: -20, od: 3, ziarno: 7 }));
  assert.deepEqual(typy(analizujDzwiek({ miks: zPauzy, sr: SR, ciecia: [3] })), []);
});

test("trzask na cięciu: ostra nieciągłość w ±30 ms", () => {
  const x = sygnal(4, { amp: -26 });
  const n = Math.round(2 * SR);
  x[n] = 0.6; x[n + 1] = -0.6;
  const w = analizujDzwiek({ miks: x, sr: SR, ciecia: [2] });
  assert.deepEqual(typy(w), ["trzask:wazne"]);
  assert.ok(w.problemy[0].od <= 2 && w.problemy[0].do >= 2);
  // ten sam impuls daleko od cięcia nie jest sprawdzany
  assert.deepEqual(typy(analizujDzwiek({ miks: x, sr: SR, ciecia: [1] })), []);
});

test("cisza w środku rolki: 1,2 s ważne, krótka pauza i cisza na końcu pominięte", () => {
  const x = suma(sygnal(8, { amp: -20, do: 3 }), sygnal(8, { amp: -20, od: 4.2, do: 7.7, ziarno: 3 }));
  const w = analizujDzwiek({ miks: x, sr: SR });
  assert.deepEqual(typy(w), ["cisza:wazne"]);
  assert.ok(Math.abs(w.problemy[0].od - 3) < 0.15 && Math.abs(w.problemy[0].do - 4.2) < 0.15);
  const krotka = suma(sygnal(8, { amp: -20, do: 3 }), sygnal(8, { amp: -20, od: 3.5, do: 7.7, ziarno: 3 }));
  assert.deepEqual(typy(analizujDzwiek({ miks: krotka, sr: SR })), []);
});

test("muzyka zagłusza głos: -3 dB ważne, głośniejsza od mowy krytyczne, -12 dB w porządku", () => {
  const glos = sygnal(6, { amp: -20 });
  const slowa = [["raz", 1, 1.5], ["dwa", 1.6, 2.4], ["trzy", 2.5, 4.5]];
  const z = (amp) => analizujDzwiek({ miks: suma(glos, sygnal(6, { ton: 220, amp })), glos, sr: SR, slowa });
  assert.deepEqual(typy(z(-23)), ["muzyka_glos:wazne"]);
  const k = z(-16);
  assert.deepEqual(typy(k), ["muzyka_glos:krytyczne"]);
  assert.match(k.problemy[0].opis, /głośniejsza/);
  assert.ok(k.problemy[0].od >= 0.9 && k.problemy[0].do <= 4.6);
  assert.deepEqual(typy(z(-32)), []);
  // muzyka głośna tylko poza mową: nie zagłusza
  const poza = suma(glos.map((v, i) => (i < 1 * SR || i > 4.6 * SR ? 0 : v)), sygnal(6, { ton: 220, amp: -14, do: 0.9 }));
  assert.deepEqual(typy(analizujDzwiek({ miks: poza, glos: glos.map((v, i) => (i < 1 * SR || i > 4.6 * SR ? 0 : v)), sr: SR, slowa })).filter((t) => t.startsWith("muzyka")), []);
});

test("bez ścieżki głosu: test muzyki pominięty (zakres.glos false)", () => {
  const g = sygnal(6, { amp: -20 });
  const w = analizujDzwiek({ miks: suma(g, sygnal(6, { ton: 220, amp: -10 })), sr: SR, slowa: [["a", 1, 4]] });
  assert.equal(w.zakres.glos, false);
  assert.deepEqual(w.problemy.filter((p) => p.typ === "muzyka_glos"), []);
});

test("mowaWBloki łączy słowa z przerwą < 0,3 s", () => {
  assert.deepEqual(mowaWBloki([["a", 1, 1.4], ["b", 1.6, 2], ["c", 3, 3.5]]), [[1, 2], [3, 3.5]]);
});

test("problemy mają format kontroli obrazu, ocena 100 - 20/8/3", () => {
  const x = suma(sygnal(8, { amp: -30, do: 3 }), sygnal(8, { amp: -18, od: 3, ziarno: 7 }));
  const p = analizujDzwiek({ miks: x, sr: SR, ciecia: [3] }).problemy[0];
  for (const k of ["typ", "waga", "od", "do", "opis", "propozycja"]) assert.ok(p[k] != null && p[k] !== "", k);
  assert.equal(ocenaDzwieku([{ waga: "krytyczne" }, { waga: "wazne" }, { waga: "kosmetyka" }]), 69);
});

// --- na prawdziwych plikach (ffmpeg dekoduje WAV) ---
function zapiszWav(plik, x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767))), 44 + i * 2);
  fs.writeFileSync(plik, b);
}

test("pliki WAV: miks z za głośną muzyką i dziurą ciszy, głos osobno", () => {
  const kat = fs.mkdtempSync(path.join(os.tmpdir(), "kontrola-dzwieku-"));
  try {
    const glos = suma(sygnal(8, { amp: -20, do: 3 }), sygnal(8, { amp: -20, od: 4.5, do: 7.8, ziarno: 5 }));
    const muz = sygnal(8, { ton: 330, amp: -15, od: 5, do: 7 });
    zapiszWav(path.join(kat, "pelny.wav"), suma(glos, muz));
    zapiszWav(path.join(kat, "glos.wav"), glos);
    assert.equal(dekoduj(path.join(kat, "glos.wav")).length, 8 * SR);
    const w = kontrolaDzwiekuPlikow({ pelny: path.join(kat, "pelny.wav"), glos: path.join(kat, "glos.wav"),
      zloz: { ujecia: [{ start: 0, dur: 4.5 }, { start: 4.5, dur: 3.5 }], slowa: [["dzień", 0.5, 2.8], ["dobry", 4.6, 7.6]] } });
    assert.deepEqual(w.problemy.map((p) => p.typ).sort(), ["cisza", "muzyka_glos"]);
    assert.equal(w.zakres.glos, true);
    assert.ok(w.ocena < 100);
  } finally { fs.rmSync(kat, { recursive: true, force: true }); }
});

test("plik bez dźwięku: dekoduj zwraca null, kontrola nie zgłasza problemów", () => {
  assert.equal(dekoduj(path.join(os.tmpdir(), "nie-ma-takiego-pliku.wav")), null);
  const w = kontrolaDzwiekuPlikow({ pelny: path.join(os.tmpdir(), "nie-ma-takiego-pliku.wav") });
  assert.equal(w.zakres.audio, false);
  assert.deepEqual(w.problemy, []);
});

test("skok liczony tylko ze słów: pauza tuż za cięciem nie jest skokiem", () => {
  const x = suma(sygnal(6, { amp: -20, do: 3 }), sygnal(6, { amp: -20, od: 3.32, ziarno: 7 }));
  const slowa = [["jeden", 2, 2.98], ["dwa", 3.32, 4]];
  assert.deepEqual(typy(analizujDzwiek({ miks: x, sr: SR, ciecia: [3], slowa })), []);
  // prawdziwa różnica poziomu między podejściami: dalej wykryta
  const y = suma(sygnal(6, { amp: -20, do: 3 }), sygnal(6, { amp: -32, od: 3, ziarno: 7 }));
  assert.deepEqual(typy(analizujDzwiek({ miks: y, sr: SR, ciecia: [3], slowa: [["jeden", 2, 3], ["dwa", 3, 4]] })), ["skok_glosnosci:wazne"]);
});

test("słowo przecięte cięciem (cichy koniec słowa) nie daje skoku", () => {
  const x = suma(sygnal(6, { amp: -20, do: 3 }), sygnal(6, { amp: -36, od: 3, do: 3.5, ziarno: 7 }), sygnal(6, { amp: -20, od: 3.5, ziarno: 9 }));
  const slowa = [["mowa", 2, 2.7], ["potrzeb.", 2.7, 3.35], ["dalej", 3.5, 4.5]];
  assert.deepEqual(typy(analizujDzwiek({ miks: x, sr: SR, ciecia: [3], slowa })), []);
});
