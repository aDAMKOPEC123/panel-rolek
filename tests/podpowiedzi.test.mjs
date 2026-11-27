import { test } from "node:test";
import assert from "node:assert/strict";
import { podpowiedziRolki, zastosujZmiany, pustyKrok } from "../scripts/podpowiedzi.mjs";

const MODELE_OK = ["sam2", "sam3", "dlonie"].map((id) => ({ id, stan: "jest", nazwa: id, rozmiarTxt: "1 MB" }));

// Rolka: 1) mowa do kamery 0-3 s, 2) nagrzewanie wkładki 3-6 s (wkładka mała w kadrze, mówię „wkładka” w 4 s),
// 3) długi zabieg bez mowy 6-14 s (źródło 0-8 s).
function stan(zmiana = {}) {
  const s = {
    projekt: "2026-11-27_podologia_test",
    rolka: {
      tytul: "Wkładka", montaz: undefined, efekty: {},
      ujecia: [
        { src: "proxy/M1_mowa.mp4", od: 0, do: 3, dzwiek: true, kwestia: "M1.1" },
        { src: "proxy/M4_grzanie.mp4", od: 1, do: 4 },
        { src: "proxy/M5_zabieg.mp4", od: 0, do: 8 },
      ],
      sceny: [],
    },
    zloz: {
      slowa: [["Dziś", 0.2, 0.5], ["wkładka", 4.0, 4.4], ["idzie", 4.4, 4.7]],
      ujecia: [
        { i: 1, rolka: 0, typ: "wideo", src: "proxy/M1_mowa.mp4", start: 0, dur: 3, od: 0, tempo: 1 },
        { i: 2, rolka: 1, typ: "wideo", src: "proxy/M4_grzanie.mp4", start: 3, dur: 3, od: 1, tempo: 1 },
        { i: 3, rolka: 2, typ: "wideo", src: "proxy/M5_zabieg.mp4", start: 6, dur: 8, od: 0, tempo: 1 },
      ],
    },
    przedmioty: { klipy: { "proxy/M4_grzanie.mp4": { odcinki: [{ pojecie: "insole", nazwa: "wkładka", od: 0.5, do: 4.5, max: 0.9, pole: 0.02 }] } } },
    maMape: true, maKarte: true,
    raporty: { obiektyAuto: null, gestyAuto: null },
    rozpoznanie: null, scenariusz: null, modele: MODELE_OK, zmianyClaude: [],
    pliki: { raw: ["M1_mowa.mov"], render: [], final: [] }, pola: {}, rolkaZmiana: null, trwaZadanie: false,
  };
  return typeof zmiana === "function" ? (zmiana(s), s) : Object.assign(s, zmiana);
}
const znajdz = (w, f) => w.mozesz.filter((x) => x.funkcja === f);

test("obiekt w chwili słowa: ujęcie 2, skrypt obiekty-auto tylko dla niego", () => {
  const [p] = znajdz(podpowiedziRolki(stan()), "obiekt");
  assert.ok(p, "brak podpowiedzi obiekt");
  assert.deepEqual(p.gdzie, { ujecie: 2, t: 4 });
  assert.equal(p.id, "obiekt:2:4.0");
  assert.deepEqual(p.akcja.kroki[0], { typ: "skrypt", skrypt: "obiekty-auto", args: ["--zapisz", "--ujecie", "2"] });
  assert.match(p.dlaczego, /wkładk/);
});

test("obiekt: ujęcie z obiektem już nie dostaje podpowiedzi", () => {
  const w = podpowiedziRolki(stan((s) => { s.rolka.ujecia[1].obiekty = [{ id: "o1", efekt: "obrys" }]; }));
  assert.equal(znajdz(w, "obiekt").length, 0);
});

test("kamera dla małego przedmiotu w chwili słowa: najazd od słowa", () => {
  const w = podpowiedziRolki(stan());
  const p = znajdz(w, "kamera_na_przedmiot");
  assert.equal(p.length, 1);
  assert.equal(p[0].id, "kamera_na_przedmiot:2:4.0");
  assert.deepEqual(p[0].akcja.kroki[0], { typ: "rolka", zmiany: [{ sciezka: ["ujecia", 1, "zoom_na"], wartosc: { przedmiot: "wkładka", start: 1 } }] });
  assert.match(p[0].dlaczego, /mało miejsca/);
});

test("kamera: przedmiot, o którym nikt nie mówi, nie dostaje podpowiedzi", () => {
  const w = podpowiedziRolki(stan((s) => { s.zloz.slowa = [["Dziś", 0.2, 0.5]]; }));
  assert.equal(znajdz(w, "kamera_na_przedmiot").length, 0);
});

test("kamera: duży przedmiot (pole >= 0.04) nie dostaje podpowiedzi", () => {
  const w = podpowiedziRolki(stan((s) => { s.przedmioty.klipy["proxy/M4_grzanie.mp4"].odcinki[0].pole = 0.2; }));
  assert.equal(znajdz(w, "kamera_na_przedmiot").length, 0);
});

test("operator przy mowie: jedna podpowiedź włączająca efekt", () => {
  const p = znajdz(podpowiedziRolki(stan()), "operator");
  assert.equal(p.length, 1);
  assert.equal(p[0].id, "operator:-:-");
  assert.deepEqual(p[0].akcja.kroki[0].zmiany, [{ sciezka: ["efekty", "operator"], wartosc: true }]);
  const w2 = podpowiedziRolki(stan((s) => { s.rolka.efekty.operator = true; }));
  assert.equal(znajdz(w2, "operator").length, 0);
});

test("krzywa dla długiego zabiegu bez mowy", () => {
  const [p] = znajdz(podpowiedziRolki(stan()), "krzywa");
  assert.ok(p);
  assert.equal(p.gdzie.ujecie, 3);
  assert.deepEqual(p.akcja.kroki[0].zmiany, [{ sciezka: ["ujecia", 2, "krzywa"], wartosc: "efekt" }]);
});

test("montaż naturalny: bez obiektu, tekstu za postacią i gestów", () => {
  const w = podpowiedziRolki(stan((s) => {
    s.rolka.montaz = "naturalny";
    s.raporty.gestyAuto = { przejscia: [{ typ: "whip", ujecie: 1, t: 2.8, kierunek: "lewo", powod: "machnięcie" }] };
  }));
  for (const f of ["obiekt", "tekst_za_postacia", "gest"]) assert.equal(znajdz(w, f).length, 0, f);
});

test("brak modelu: obiekt z polem wymaga zamiast działania", () => {
  const w = podpowiedziRolki(stan({ modele: MODELE_OK.map((m) => (m.id === "sam2" ? { ...m, stan: "brak" } : m)) }));
  const [p] = znajdz(w, "obiekt");
  assert.equal(p.wymaga.model, "sam2");
});

test("pominięte podpowiedzi nie wracają", () => {
  const w = podpowiedziRolki(stan(), { pominiete: ["operator:-:-"] });
  assert.equal(znajdz(w, "operator").length, 0);
});

test("bez złożenia: brak wyjątku i brak podpowiedzi zależnych od słów", () => {
  const w = podpowiedziRolki(stan({ zloz: null }));
  assert.equal(znajdz(w, "obiekt").length, 0);
  assert.ok(Array.isArray(w.mozesz));
});

test("brak mapy przy przedmiocie w mowie: podpowiedź sprawdzenia nagrań", () => {
  const w = podpowiedziRolki(stan({ maMape: false, przedmioty: null }));
  const [p] = znajdz(w, "mapa_przedmiotow");
  assert.equal(p.id, "mapa_przedmiotow:-:-");
  assert.deepEqual(p.akcja.kroki[0], { typ: "skrypt", skrypt: "mapa-przedmiotow", args: [] });
  assert.equal(znajdz(w, "obiekt").length, 0);
});

test("gest z raportu na ujęciu bez ręcznego przejścia", () => {
  const w = podpowiedziRolki(stan((s) => { s.raporty.gestyAuto = { przejscia: [{ typ: "whip", ujecie: 1, t: 2.8, kierunek: "lewo", powod: "machnięcie dłonią w lewo" }] }; }));
  const [p] = znajdz(w, "gest");
  assert.equal(p.id, "gest:1:2.8");
  assert.deepEqual(p.akcja.kroki[0], { typ: "skrypt", skrypt: "gesty-auto", args: ["--zapisz", "--ujecie", "1"] });
  const w2 = podpowiedziRolki(stan((s) => { s.rolka.ujecia[0].przejscie_recznie = true; s.raporty.gestyAuto = { przejscia: [{ typ: "whip", ujecie: 1, t: 2.8 }] }; }));
  assert.equal(znajdz(w2, "gest").length, 0);
});

test("tekst za postacią: dwa kroki, wycięcie i scena z hookiem", () => {
  const w = podpowiedziRolki(stan({ scenariusz: { hooki: [{ tekst: "Cały dzień *na nogach*?", wybrany: true }] } }));
  const [p] = znajdz(w, "tekst_za_postacia");
  assert.equal(p.akcja.kroki.length, 2);
  assert.deepEqual(p.akcja.kroki[0], { typ: "skrypt", skrypt: "wytnij-tlo", args: ["proxy/M1_mowa.mp4"] });
  assert.equal(p.akcja.kroki[1].zmiany[0].dopisz.dane.tekst, "Cały dzień *na nogach*?");
});

test("przed i po z rozpoznania: scena przed-po z dopiskiem", () => {
  const w = podpowiedziRolki(stan({ rozpoznanie: { pliki: [{ plik: "raw/przed.jpg", przed_po: "przed" }, { plik: "raw/po.jpg", przed_po: "po" }] } }));
  const [p] = znajdz(w, "przed_po");
  const sc = p.akcja.kroki[0].zmiany[0].dopisz;
  assert.equal(sc.szablon, "przed-po");
  assert.deepEqual(sc.media, { przed: "raw/przed.jpg", po: "raw/po.jpg" });
  assert.equal(sc.dane.dopisek, "efekt indywidualny");
});

test("teraz: brak nagrań, praca Claude, brak zgody", () => {
  assert.match(podpowiedziRolki(stan({ pliki: { raw: [], render: [], final: [] }, rolka: { ujecia: [], sceny: [], efekty: {} }, zloz: null })).teraz.tekst, /Wgraj nagrania/);
  assert.match(podpowiedziRolki(stan({ trwaZadanie: true })).teraz.tekst, /Claude/);
  assert.match(podpowiedziRolki(stan({ pola: { "twarz klientki w kadrze": "tak", "zgoda na wizerunek": "nie" } })).teraz.tekst, /zgod/i);
});

test("kolejność: malejąco po sile, przy remisie po czasie", () => {
  const w = podpowiedziRolki(stan());
  for (let i = 1; i < w.mozesz.length; i++) assert.ok(w.mozesz[i - 1].sila >= w.mozesz[i].sila);
});

test("nie_pasuje: funkcja bez podpowiedzi ma powód i co nagrać", () => {
  const w = podpowiedziRolki(stan());
  assert.ok(w.nie_pasuje.przed_po?.powod);
  assert.equal(w.nie_pasuje.operator, undefined);
});

test("dodane: zmiany Claude i automatyczne obiekty", () => {
  const w = podpowiedziRolki(stan((s) => {
    s.zmianyClaude = [{ opis: "Operator kamery włączony", pole: "efekty.operator", ujecie: null }];
    s.rolka.ujecia[1].obiekty = [{ id: "o1", efekt: "obrys", auto: true }];
  }));
  assert.ok(w.dodane.some((d) => /Operator/.test(d.nazwa)));
  assert.ok(w.dodane.some((d) => d.gdzie?.ujecie === 2));
});

test("zastosujZmiany: ustawia zagnieżdżone pole, dopisuje do listy, nie zmienia oryginału", () => {
  const r = { efekty: {}, ujecia: [{ src: "a" }], sceny: [] };
  const n = zastosujZmiany(r, [{ sciezka: ["ujecia", 0, "zoom_na"], wartosc: { przedmiot: "wkładka", start: 0 } }, { sciezka: ["sceny"], dopisz: { szablon: "x" } }, { sciezka: ["napisy", "wlacz"], wartosc: true }]);
  assert.deepEqual(n.ujecia[0].zoom_na, { przedmiot: "wkładka", start: 0 });
  assert.equal(n.sceny.length, 1);
  assert.equal(n.napisy.wlacz, true);
  assert.equal(r.ujecia[0].zoom_na, undefined);
});

test("zastosujZmiany: nieistniejące ujęcie to błąd", () => {
  assert.throws(() => zastosujZmiany({ ujecia: [] }, [{ sciezka: ["ujecia", 4, "krzywa"], wartosc: "efekt" }]), /nieaktualn|Nie ma/);
});

test("obiekt: słowo tuż przed cięciem trafia w ujęcie, które dłużej zostaje (jak obiekty-auto)", () => {
  const w = podpowiedziRolki(stan((s) => { s.zloz.slowa = [["wkładka", 2.8, 3.1]]; }));
  const [p] = znajdz(w, "obiekt");
  assert.ok(p, "brak podpowiedzi");
  assert.deepEqual(p.gdzie, { ujecie: 2, t: 2.8 });
});

test("nie_pasuje: narzędzie już użyte nie jest na liście, wpisy mają nazwę", () => {
  const w = podpowiedziRolki(stan((s) => {
    s.rolka.efekty.operator = true;
    s.rolka.sceny = [{ szablon: "przed-po" }];
    s.rolka.ujecia[2].krzywa = "efekt";
  }));
  for (const f of ["operator", "przed_po", "krzywa"]) assert.equal(w.nie_pasuje[f], undefined, f);
  assert.ok(Object.values(w.nie_pasuje).every((x) => x.nazwa && !x.nazwa.includes("_")));
});

// ---------- poprawki po przeglądzie całości ----------
const PP = [{ plik: "raw/przed.jpg", przed_po: "przed" }, { plik: "raw/po.jpg", przed_po: "po", twarz_klientki: true }];
test("przed i po z twarzą klientki bez zgody: brak podpowiedzi, powód w nie_pasuje", () => {
  const w = podpowiedziRolki(stan({ rozpoznanie: { pliki: PP } }));
  assert.equal(znajdz(w, "przed_po").length, 0);
  assert.match(w.nie_pasuje.przed_po.powod, /zgod/);
  const w2 = podpowiedziRolki(stan({ rozpoznanie: { pliki: PP.map((x) => ({ ...x, twarz_klientki: false })) }, pola: { "twarz klientki w kadrze": "tak" } }));
  assert.equal(znajdz(w2, "przed_po").length, 0);
});
test("przed i po z twarzą klientki i zgodą: jest podpowiedź", () => {
  const w = podpowiedziRolki(stan({ rozpoznanie: { pliki: PP }, pola: { "zgoda na wizerunek": "tak" } }));
  assert.equal(znajdz(w, "przed_po").length, 1);
});
test("obiekt i kamera: ujęcia, które obiekty-auto pomija, nie dostają podpowiedzi", () => {
  // krzywa prędkości
  let w = podpowiedziRolki(stan((s) => { s.zloz.ujecia[1].krzywa = "efekt"; }));
  assert.equal(znajdz(w, "obiekt").length, 0);
  // plan montażu pomija obiekty
  w = podpowiedziRolki(stan({ planPominiete: ["obiekt"] }));
  assert.equal(znajdz(w, "obiekt").length, 0);
  // SAM 3 już odrzucił to słowo w raporcie
  w = podpowiedziRolki(stan((s) => { s.raporty.obiektyAuto = { kandydaci: [{ slowo: "wkładka", t: 4, ujecie: 2, powod: "SAM 3 nie widzi przedmiotu w kadrze" }] }; }));
  assert.equal(znajdz(w, "obiekt").length, 0);
  // konkurencja z innym ujęciem to nie odrzucenie
  w = podpowiedziRolki(stan((s) => { s.raporty.obiektyAuto = { kandydaci: [{ slowo: "wkładka", t: 4, ujecie: 2, powod: "limit efektów na rolkę" }] }; }));
  assert.equal(znajdz(w, "obiekt").length, 1);
});
test("mikrocięcie: słowo w dalszym kawałku ujęcia nie daje obiektu ani najazdu", () => {
  const w = podpowiedziRolki(stan((s) => {
    s.zloz.ujecia.splice(1, 1, { i: 2, rolka: 1, typ: "wideo", src: "proxy/M4_grzanie.mp4", start: 3, dur: 0.8, od: 1, tempo: 1 },
      { i: 3, rolka: 1, typ: "wideo", src: "proxy/M4_grzanie.mp4", start: 3.8, dur: 2.2, od: 2, tempo: 1 });
    s.zloz.ujecia[3].i = 4;
  }));
  assert.equal(znajdz(w, "obiekt").length, 0);
  assert.equal(znajdz(w, "kamera_na_przedmiot").length, 0);
});
test("model w nowszej wersji działa: podpowiedź bez wymaga", () => {
  const w = podpowiedziRolki(stan({ modele: MODELE_OK.map((m) => (m.id === "sam2" ? { ...m, stan: "nowsza" } : m)) }));
  assert.equal(znajdz(w, "obiekt")[0].wymaga, undefined);
});
test("pustyKrok: skrypt, który nic nie zmienił w rolce, to pusty krok", () => {
  const k = [{ typ: "skrypt", skrypt: "obiekty-auto", args: [] }];
  assert.equal(pustyKrok(k, "{\"a\":1}", "{\"a\":1}"), true);
  assert.equal(pustyKrok(k, "{\"a\":1}", "{\"a\":2}"), false);
  assert.equal(pustyKrok([{ typ: "skrypt", skrypt: "mapa-przedmiotow", args: [] }], "x", "x"), false);
});
