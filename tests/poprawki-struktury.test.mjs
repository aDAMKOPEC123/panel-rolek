import { test } from "node:test";
import assert from "node:assert/strict";
import { ZAKLADKA_PRZEJSC, trybStruktury, osUjec, dociagnijDoSlow, zastosujStrukture } from "../scripts/poprawki-struktury.mjs";

const wideo = (src, od, doo, extra = {}) => ({ src: `proxy/${src}.mp4`, od, do: doo, ...extra });
const rolka = (ujecia, extra = {}) => ({ ujecia, sceny: [], znaczniki: [], ...extra });
// Cztery ujęcia po 3 s (razem 12 s).
const czteryUjecia = () => [wideo("a", 0, 3), wideo("b", 0, 3), wideo("c", 0, 3), wideo("d", 0, 3)];
const pliki = () => 100;

test("ZAKLADKA_PRZEJSC ma wartości jak w zloz.mjs", () => {
  assert.deepEqual(ZAKLADKA_PRZEJSC, { przenikanie: 0.3, fala: 0.45, ostrosc: 0.4, przez_postac: 0.6, przez_przedmiot: 0.6 });
});

test("osUjec: cięcie bez zakładki, przenikanie cofa start o 0,3 s", () => {
  const ciecie = osUjec([wideo("a", 0, 3), wideo("b", 0, 2)]);
  assert.equal(ciecie[1].start, ciecie[0].end);
  const przen = osUjec([wideo("a", 0, 3, { przejscie_po: "przenikanie" }), wideo("b", 0, 2)]);
  assert.ok(Math.abs(przen[1].start - (przen[0].end - 0.3)) < 0.04);
});

test("osUjec: ujęcie bez do liczy się z dlugoscPliku, tempo skraca, zdjęcie bierze czas", () => {
  const os = osUjec([{ src: "proxy/a.mp4", od: 1 }, { src: "proxy/b.mp4", od: 0, do: 4, tempo: 2 }, { src: "foto.jpg", czas: 1.5 }, { czas: 1 }], { dlugoscPliku: () => 5 });
  assert.equal(os[0].dur, 4);
  assert.equal(os[1].dur, 2);
  assert.equal(os[2].dur, 1.5);
  assert.equal(os[3].dur, 1);
});

test("trybStruktury: voiceover brak, naturalny przycinanie, zwykła pelny", () => {
  const u = czteryUjecia();
  assert.equal(trybStruktury(rolka(u, { voiceover: { src: "audio/v.wav" } })), "brak");
  assert.equal(trybStruktury(rolka(u, { montaz: "naturalny" })), "przycinanie");
  assert.equal(trybStruktury(rolka(u, { vlog: { naturalny: true } })), "przycinanie");
  assert.equal(trybStruktury(rolka(u)), "pelny");
  assert.equal(trybStruktury(rolka([])), "brak");
});

test("dociagnijDoSlow cofa początek przed słowo i przesuwa koniec za słowo w granicach", () => {
  const w = dociagnijDoSlow(1.0, 3.0, [{ t0: 0.9, t1: 1.2 }, { t0: 2.8, t1: 3.3 }], { min: 0.5, max: 3.2 });
  assert.deepEqual(w, { od: 0.85, do: 3.2 });
});

test("przytnij ujęcia wideo bez mowy zmienia od/do i opisuje z przecinkiem", () => {
  const { r, zmiany, odrzucone } = zastosujStrukture(rolka(czteryUjecia()), [{ typ: "przytnij", ujecie: 3, od: 0.5, do: 2.4 }], { dlugoscPliku: pliki });
  assert.equal(r.ujecia[2].od, 0.5);
  assert.equal(r.ujecia[2].do, 2.4);
  assert.deepEqual(zmiany, ["Ujęcie 3 skrócone do 1,9 s"]);
  assert.equal(odrzucone.length, 0);
});

test("przytnij poza pierwotnymi granicami jest odrzucone", () => {
  const wej = rolka(czteryUjecia());
  const { r, odrzucone } = zastosujStrukture(wej, [{ typ: "przytnij", ujecie: 1, od: 0, do: 3.5 }, { typ: "przytnij", ujecie: 2, od: 2, do: 1 }], { dlugoscPliku: pliki });
  assert.equal(odrzucone.length, 2);
  assert.deepEqual(r, wej);
});

test("przytnij ujęcia z dzwiek:true dociąga do słów", () => {
  const u = czteryUjecia();
  u[1] = wideo("b", 0, 3, { dzwiek: true });
  const slowa = [{ zr: "proxy/b.mp4", t0: 0.9, t1: 1.2 }, { zr: "proxy/b.mp4", t0: 2.0, t1: 2.5 }, { zr: "proxy/a.mp4", t0: 1.9, t1: 2.2 }];
  const { r, zmiany } = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 2, od: 1.0, do: 2.2 }], { slowa, dlugoscPliku: pliki });
  assert.equal(r.ujecia[1].od, 0.85);
  assert.equal(r.ujecia[1].do, 2.58);
  assert.equal(zmiany.length, 1);
});

test("przytnij poniżej 0,6 s na ekranie jest odrzucone, a zdjęcie nie jest wideo", () => {
  const u = czteryUjecia();
  u[3] = { src: "foto.jpg", czas: 2 };
  const { odrzucone } = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 1, od: 1, do: 1.4 }, { typ: "przytnij", ujecie: 4, od: 0, do: 1 }, { typ: "przyspiesz", ujecie: 4, tempo: 2 }], { dlugoscPliku: pliki });
  assert.equal(odrzucone.length, 3);
});

test("przyspiesz ujęcia z mową odrzucone, tempo 2 na cichym przyjęte", () => {
  const u = czteryUjecia();
  u[0] = wideo("a", 0, 3, { dzwiek: true });
  u[1] = wideo("b", 0, 3, { kwestia: "M1.1" });
  const { r, zmiany, odrzucone } = zastosujStrukture(rolka(u), [
    { typ: "przyspiesz", ujecie: 1, tempo: 2 },
    { typ: "przyspiesz", ujecie: 2, tempo: 2 },
    { typ: "przyspiesz", ujecie: 3, tempo: 2 },
    { typ: "przyspiesz", ujecie: 4, tempo: 5 },
  ], { dlugoscPliku: pliki });
  assert.equal(r.ujecia[2].tempo, 2);
  assert.deepEqual(zmiany, ["Ujęcie 3 przyspieszone ×2"]);
  assert.equal(odrzucone.length, 3);
});

test("usun: jedyna kwestia odrzucona, powtórzona w innym ujęciu usunięta", () => {
  const u = czteryUjecia();
  u[0] = wideo("a", 0, 3, { kwestia: "M1.1" });
  u[1] = wideo("b", 0, 3, { kwestia: "M1.2" });
  u[2] = wideo("c", 0, 3, { kwestia: "M1.2" });
  const a = zastosujStrukture(rolka(u), [{ typ: "usun", ujecie: 1 }], { dlugoscPliku: pliki });
  assert.equal(a.odrzucone.length, 1);
  assert.equal(a.r.ujecia.length, 4);
  const b = zastosujStrukture(rolka(u), [{ typ: "usun", ujecie: 2 }], { dlugoscPliku: pliki });
  assert.equal(b.odrzucone.length, 0);
  assert.equal(b.r.ujecia.length, 3);
  assert.deepEqual(b.zmiany, ["Ujęcie 2 usunięte"]);
  // Obie kopie kwestii naraz: druga zostałaby jedyną, więc odrzucona.
  const c = zastosujStrukture(rolka(u), [{ typ: "usun", ujecie: 2 }, { typ: "usun", ujecie: 3 }], { dlugoscPliku: pliki });
  assert.equal(c.r.ujecia.length, 3);
  assert.equal(c.odrzucone.length, 1);
});

test("przenies 3 na 1 daje kolejność 3,1,2, przejscie_recznie odrzuca", () => {
  const u = [wideo("a", 0, 3), wideo("b", 0, 3), wideo("c", 0, 3)];
  const { r, zmiany } = zastosujStrukture(rolka(u), [{ typ: "przenies", ujecie: 3, na: 1 }], { dlugoscPliku: pliki });
  assert.deepEqual(r.ujecia.map((x) => x.src), ["proxy/c.mp4", "proxy/a.mp4", "proxy/b.mp4"]);
  assert.deepEqual(zmiany, ["Ujęcie 3 przeniesione na początek"]);
  const r2 = zastosujStrukture(rolka([wideo("a", 0, 3), wideo("b", 0, 3, { przejscie_recznie: true }), wideo("c", 0, 3)]), [{ typ: "przenies", ujecie: 2, na: 1 }, { typ: "usun", ujecie: 2 }], { dlugoscPliku: pliki });
  assert.equal(r2.odrzucone.length, 2);
  assert.equal(r2.r.ujecia.length, 3);
});

test("przenies na pozycję większą niż długość idzie na koniec", () => {
  const { r, zmiany } = zastosujStrukture(rolka(czteryUjecia()), [{ typ: "przenies", ujecie: 1, na: 9 }], { dlugoscPliku: pliki });
  assert.equal(r.ujecia[3].src, "proxy/a.mp4");
  assert.deepEqual(zmiany, ["Ujęcie 1 przeniesione na pozycję 4"]);
});

test("tryb przycinanie: przenies i usun odrzucone, przytnij przechodzi", () => {
  const { r, odrzucone, zmiany } = zastosujStrukture(rolka(czteryUjecia(), { montaz: "naturalny" }), [
    { typ: "przenies", ujecie: 3, na: 1 },
    { typ: "usun", ujecie: 2 },
    { typ: "przytnij", ujecie: 1, od: 0, do: 2 },
  ], { dlugoscPliku: pliki });
  assert.equal(odrzucone.length, 2);
  assert.equal(r.ujecia.length, 4);
  assert.equal(r.ujecia[0].do, 2);
  assert.equal(zmiany.length, 1);
});

test("tryb brak: wszystkie odrzucone", () => {
  const wej = rolka(czteryUjecia(), { voiceover: { src: "audio/v.wav" } });
  const { r, odrzucone } = zastosujStrukture(wej, [{ typ: "usun", ujecie: 1 }, { typ: "przytnij", ujecie: 2, od: 0, do: 2 }], { dlugoscPliku: pliki });
  assert.equal(odrzucone.length, 2);
  assert.deepEqual(r, wej);
});

test("pięć operacji: piąta odrzucona; przytnij 2 + usun 2: druga odrzucona; numer 9 i 1.5 odrzucone", () => {
  const u = [wideo("a", 0, 5), wideo("b", 0, 5), wideo("c", 0, 5), wideo("d", 0, 5), wideo("e", 0, 5)];
  const pieC = zastosujStrukture(rolka(u), [1, 2, 3, 4, 5].map((n) => ({ typ: "przytnij", ujecie: n, od: 0, do: 4 })), { dlugoscPliku: pliki });
  assert.equal(pieC.odrzucone.length, 1);
  assert.equal(pieC.odrzucone[0].operacja.ujecie, 5);
  const dwa = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 2, od: 0, do: 4 }, { typ: "usun", ujecie: 2 }], { dlugoscPliku: pliki });
  assert.equal(dwa.odrzucone.length, 1);
  assert.equal(dwa.odrzucone[0].operacja.typ, "usun");
  const zle = zastosujStrukture(rolka(u), [{ typ: "usun", ujecie: 9 }, { typ: "usun", ujecie: 1.5 }, { typ: "usun", ujecie: -1 }, { typ: "usun", ujecie: 1 }], { dlugoscPliku: pliki });
  assert.equal(zle.odrzucone.length, 3);
  assert.equal(zle.r.ujecia.length, 4);
  const dwaPrzenies = zastosujStrukture(rolka(u), [{ typ: "przenies", ujecie: 3, na: 1 }, { typ: "przenies", ujecie: 3, na: 2 }], { dlugoscPliku: pliki });
  assert.equal(dwaPrzenies.odrzucone.length, 1);
});

test("zbyt duże cięcie: rolka zostaje bez zmian, wszystkie operacje odrzucone", () => {
  const wej = rolka(czteryUjecia());
  const { r, zmiany, odrzucone } = zastosujStrukture(wej, [{ typ: "usun", ujecie: 1 }, { typ: "usun", ujecie: 2 }], { dlugoscPliku: pliki });
  assert.deepEqual(r, wej);
  assert.equal(zmiany.length, 0);
  assert.equal(odrzucone.length, 2);
  assert.match(odrzucone[0].powod, /za krótka/);
});

test("przesuwanie: scena na 0 zostaje, CTA na końcu na nowym końcu", () => {
  const u = [wideo("a", 0, 4), wideo("b", 0, 4), wideo("c", 0, 4), wideo("d", 0, 4)];
  const wej = rolka(u, { sceny: [{ szablon: "hook", start: 0, czas: 2 }, { szablon: "cta", start: 13.5, czas: 2.5 }] });
  const { r } = zastosujStrukture(wej, [{ typ: "przytnij", ujecie: 4, od: 0, do: 2 }], { dlugoscPliku: pliki });
  assert.equal(r.sceny[0].start, 0);
  assert.ok(Math.abs(r.sceny[1].start - (14 - 2.5)) < 0.05);
});

test("przesuwanie: scena w środku ujęcia 3 idzie za ujęciem na początek", () => {
  const u = [wideo("a", 0, 3), wideo("b", 0, 3), wideo("c", 0, 3), wideo("d", 0, 3)];
  const wej = rolka(u, { sceny: [{ szablon: "napis", start: 7, czas: 1 }] });
  const { r } = zastosujStrukture(wej, [{ typ: "przenies", ujecie: 3, na: 1 }], { dlugoscPliku: pliki });
  assert.equal(r.sceny[0].start, 1);
});

test("przesuwanie: znacznik w usuniętym ujęciu ląduje na starcie następnego", () => {
  const u = [wideo("a", 0, 4), wideo("b", 0, 4), wideo("c", 0, 4), wideo("d", 0, 4)];
  const wej = rolka(u, { znaczniki: [{ id: "z1", t: 5 }, { id: "z2", t: 13 }] });
  const { r } = zastosujStrukture(wej, [{ typ: "usun", ujecie: 2 }], { dlugoscPliku: pliki });
  assert.equal(r.znaczniki[0].t, 4);
  assert.equal(r.znaczniki[1].t, 9);
});

test("druga operacja na tym samym ujęciu jest odrzucona (przytnij x2, przytnij+przyspiesz)", () => {
  const a = zastosujStrukture(rolka(czteryUjecia()), [{ typ: "przytnij", ujecie: 2, od: 0, do: 2.5 }, { typ: "przytnij", ujecie: 2, od: 0, do: 2 }], { dlugoscPliku: pliki });
  assert.equal(a.zmiany.length, 1);
  assert.equal(a.odrzucone.length, 1);
  assert.equal(a.r.ujecia[1].do, 2.5);
  const b = zastosujStrukture(rolka(czteryUjecia()), [{ typ: "przytnij", ujecie: 2, od: 0, do: 2.5 }, { typ: "przyspiesz", ujecie: 2, tempo: 2 }], { dlugoscPliku: pliki });
  assert.equal(b.zmiany.length, 1);
  assert.equal(b.odrzucone.length, 1);
  assert.equal(b.r.ujecia[1].tempo, undefined);
  const c = zastosujStrukture(rolka(czteryUjecia()), [{ typ: "przyspiesz", ujecie: 2, tempo: 2 }, { typ: "przyspiesz", ujecie: 2, tempo: 3 }], { dlugoscPliku: pliki });
  assert.equal(c.odrzucone.length, 1);
  assert.equal(c.r.ujecia[1].tempo, 2);
});

test("nieznana długość nagrania (NaN, ujęcie bez do): wszystko odrzucone", () => {
  const u = czteryUjecia();
  u[2] = { src: "proxy/c.mp4", od: 0 };
  const wej = rolka(u);
  const { r, odrzucone } = zastosujStrukture(wej, [{ typ: "przytnij", ujecie: 1, od: 0, do: 2 }], { dlugoscPliku: () => NaN });
  assert.deepEqual(r, wej);
  assert.equal(odrzucone.length, 1);
  assert.match(odrzucone[0].powod, /nie znam długości nagrania proxy\/c\.mp4/);
});

test("przytnij ujęcia bez do liczy z dlugoscPliku", () => {
  const u = czteryUjecia();
  u[0] = { src: "proxy/a.mp4", od: 0 };
  const { r, odrzucone } = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 1, od: 1, do: 4 }, { typ: "przytnij", ujecie: 2, od: 0, do: 2 }], { dlugoscPliku: (s) => (s === "proxy/a.mp4" ? 5 : 100) });
  assert.equal(odrzucone.length, 0);
  assert.equal(r.ujecia[0].od, 1);
  assert.equal(r.ujecia[0].do, 4);
  const za = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 1, od: 1, do: 6 }], { dlugoscPliku: (s) => (s === "proxy/a.mp4" ? 5 : 100) });
  assert.equal(za.odrzucone.length, 1);
});

test("przenies i usun działają na zdjęciu", () => {
  const u = [wideo("a", 0, 3), { src: "foto.jpg", czas: 2 }, wideo("c", 0, 3), wideo("d", 0, 3)];
  const a = zastosujStrukture(rolka(u), [{ typ: "przenies", ujecie: 2, na: 1 }], { dlugoscPliku: pliki });
  assert.equal(a.odrzucone.length, 0);
  assert.equal(a.r.ujecia[0].src, "foto.jpg");
  const b = zastosujStrukture(rolka(u), [{ typ: "usun", ujecie: 2 }], { dlugoscPliku: pliki });
  assert.equal(b.odrzucone.length, 0);
  assert.equal(b.r.ujecia.length, 3);
});

test("osUjec: ujęcie z mikro-cięciami trwa tyle, ile suma kawałków (jak w zloz)", () => {
  const os = osUjec([wideo("a", 0, 6, { segmenty: [[0, 1.5], [2, 3.5], [4, 6]], przejscie_po: "przenikanie" }), wideo("b", 0, 2)]);
  assert.equal(os[0].dur, 5);
  assert.ok(Math.abs(os[1].start - (5 - 0.3)) < 0.04);
  // Jeden kawałek zloz pomija: liczy się od-do.
  assert.equal(osUjec([wideo("a", 0, 6, { segmenty: [[0, 1.5]] })])[0].dur, 6);
});

test("przytnij ujęcia z mikro-cięciami przycina kawałki i oś się zgadza", () => {
  const u = czteryUjecia();
  u[0] = wideo("a", 0, 6, { segmenty: [[0, 1.5], [2, 3.5], [4, 6]] });
  const { r, zmiany, odrzucone } = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 1, od: 1, do: 5 }], { dlugoscPliku: pliki });
  assert.equal(odrzucone.length, 0);
  assert.deepEqual(r.ujecia[0].segmenty, [[1, 1.5], [2, 3.5], [4, 5]]);
  assert.equal(r.ujecia[0].od, 1);
  assert.equal(r.ujecia[0].do, 5);
  assert.deepEqual(zmiany, ["Ujęcie 1 skrócone do 3,0 s"]);
  assert.equal(osUjec(r.ujecia)[0].dur, 3);
  // Zostaje jeden kawałek: staje się zwykłym od-do.
  const jeden = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 1, od: 2, do: 3.45 }], { dlugoscPliku: pliki });
  assert.equal(jeden.r.ujecia[0].segmenty, undefined);
  assert.equal(jeden.r.ujecia[0].od, 2);
  assert.equal(jeden.r.ujecia[0].do, 3.45);
  // Nic nie zostaje (krótsze niż 0,1 s wypadają): odrzucone.
  const nic = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 1, od: 1.45, do: 1.95 }], { dlugoscPliku: pliki });
  assert.equal(nic.odrzucone.length, 1);
  assert.match(nic.odrzucone[0].powod, /nie zostaje żaden fragment/);
});

test("osUjec: stopklatka po ujęciu wydłuża je o swój czas (0,3-3 s)", () => {
  const os = osUjec([wideo("a", 0, 3, { stopklatka: { czas: 1 } }), wideo("b", 0, 2)]);
  assert.equal(os[0].dur, 4);
  assert.equal(os[1].start, 4);
  assert.equal(osUjec([wideo("a", 0, 3, { stopklatka: { czas: 9 } })])[0].dur, 6);
  assert.equal(osUjec([wideo("a", 0, 3, { stopklatka: {} })])[0].dur, 3.8);
});

test("osUjec: krzywa prędkości liczy długość wygenerowanego klipu", () => {
  const os = osUjec([wideo("a", 0, 4, { krzywa: [[0, 2], [4, 2]] })]);
  assert.equal(os[0].dur, 2);
});

test("przytnij i przyspiesz ujęcia z krzywą są odrzucone", () => {
  const u = czteryUjecia();
  u[1] = wideo("b", 0, 3, { krzywa: "efekt" });
  const { odrzucone, zmiany } = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 2, od: 0, do: 2 }, { typ: "przyspiesz", ujecie: 2, tempo: 2 }], { dlugoscPliku: pliki });
  assert.equal(zmiany.length, 0);
  assert.equal(odrzucone.length, 2);
  assert.match(odrzucone[0].powod, /krzywą prędkości, nie przycinam/);
  assert.match(odrzucone[1].powod, /krzywą prędkości, nie przyspieszam/);
});

test("osUjec: w montażu naturalnym przejście spoza naturalnych nie ma zakładki", () => {
  const u = [wideo("a", 0, 3, { przejscie_po: "fala" }), wideo("b", 0, 3, { przejscie_po: "przenikanie" }), wideo("c", 0, 3)];
  const nat = osUjec(u, { naturalny: true });
  assert.equal(nat[1].start, 3);
  assert.ok(Math.abs(nat[2].start - (6 - 0.3)) < 0.04);
  const rekl = osUjec(u);
  assert.ok(Math.abs(rekl[1].start - (3 - 0.45)) < 0.04);
});

test("przyspiesz: styl z dźwiękiem ujęć (makro-asmr) traktuje ujęcie bez pola dzwiek jak mowę", () => {
  const u = czteryUjecia();
  u[1] = wideo("b", 0, 3, { dzwiek: false });
  const { odrzucone, r } = zastosujStrukture(rolka(u, { montaz: "makro-asmr" }), [{ typ: "przyspiesz", ujecie: 1, tempo: 2 }, { typ: "przyspiesz", ujecie: 2, tempo: 2 }], { dlugoscPliku: pliki });
  assert.equal(odrzucone.length, 1);
  assert.equal(odrzucone[0].operacja.ujecie, 1);
  assert.match(odrzucone[0].powod, /ma mowę/);
  assert.equal(r.ujecia[1].tempo, 2);
});

test("operacja na ujęciu o nieznanej długości: powód bez NaN", () => {
  const u = czteryUjecia();
  u[2] = { src: "proxy/c.mp4", od: 0 };
  const { odrzucone } = zastosujStrukture(rolka(u), [{ typ: "przytnij", ujecie: 3, od: 0, do: 2 }, { typ: "przyspiesz", ujecie: 3, tempo: 2 }], { dlugoscPliku: () => NaN });
  assert.equal(odrzucone.length, 2);
  for (const o of odrzucone) {
    assert.equal(o.powod, "nie znam długości nagrania proxy/c.mp4");
    assert.doesNotMatch(o.powod, /NaN/);
  }
});

test("numer spoza listy: powód mówi, ile jest ujęć", () => {
  const { odrzucone } = zastosujStrukture(rolka(czteryUjecia()), [{ typ: "usun", ujecie: 9 }], { dlugoscPliku: pliki });
  assert.equal(odrzucone[0].powod, "ujęcie 9 nie istnieje (ujęć jest 4)");
});

test("przesuwanie: scena po końcu ujęć idzie o zmianę końca, scena kończąca się w ostatnich 0,3 s przypięta", () => {
  const u = [wideo("a", 0, 4), wideo("b", 0, 4), wideo("c", 0, 4), wideo("d", 0, 4)];
  const wej = rolka(u, { sceny: [{ szablon: "cta", start: 16, czas: 2 }, { szablon: "napis", start: 15, czas: 0.9 }], znaczniki: [{ t: 17 }] });
  const { r } = zastosujStrukture(wej, [{ typ: "przytnij", ujecie: 4, od: 0, do: 2 }], { dlugoscPliku: pliki });
  assert.equal(r.sceny[0].start, 14);
  assert.equal(r.sceny[1].start, 13.1);
  assert.equal(r.znaczniki[0].t, 15);
});

test("przesuwanie: okno napisów (od/do) idzie za ujęciami", () => {
  const u = [wideo("a", 0, 4), wideo("b", 0, 4), wideo("c", 0, 4), wideo("d", 0, 4)];
  const wej = rolka(u, { napisy: { plik: "napisy/t.json", od: 5, do: 15 } });
  const { r } = zastosujStrukture(wej, [{ typ: "przytnij", ujecie: 1, od: 0, do: 3 }, { typ: "przytnij", ujecie: 4, od: 0, do: 2 }], { dlugoscPliku: pliki });
  assert.equal(r.napisy.od, 4);
  assert.equal(r.napisy.do, 13);
  const bez = zastosujStrukture(rolka(u, { napisy: { od: 0 } }), [{ typ: "przytnij", ujecie: 1, od: 0, do: 3 }], { dlugoscPliku: pliki });
  assert.equal(bez.r.napisy.od, 0);
  assert.equal(bez.r.napisy.do, undefined);
});

test("wejście nie jest modyfikowane", () => {
  const wej = rolka(czteryUjecia(), { sceny: [{ start: 6, czas: 1 }], znaczniki: [{ t: 5 }] });
  const przed = structuredClone(wej);
  const ops = [{ typ: "przytnij", ujecie: 1, od: 0.5, do: 2.5 }, { typ: "przenies", ujecie: 4, na: 1 }, { typ: "usun", ujecie: 3 }, { typ: "przyspiesz", ujecie: 2, tempo: 2 }];
  const opsPrzed = structuredClone(ops);
  zastosujStrukture(wej, ops, { dlugoscPliku: pliki });
  assert.deepEqual(wej, przed);
  assert.deepEqual(ops, opsPrzed);
});
