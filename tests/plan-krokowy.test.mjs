// Planowanie dzień po dniu: kolejka dni, typy tygodni i kontekst do promptu (bez zapisu sesji na dysk).
import test from "node:test";
import assert from "node:assert/strict";
import { nowaSesja, zbudujKolejke, kontekstSesji, biezaca, nastepnaWKolejce, postep } from "../scripts/plan-krokowy.mjs";
import { TYPY_TYGODNIA, typDoPromptu } from "../scripts/typy-tygodnia.mjs";

const publikacje = [{ dzien: "pn", typ_publikacji: "rolka" }, { dzien: "sr", typ_publikacji: "rolka", cel_publikacji: "edukacyjny" }, { dzien: "pt", typ_publikacji: "karuzela" }];
const bezPlanow = () => null;

test("kolejka: dni w kolejnych tygodniach, bez minionych i bez dni z gotowym wpisem", () => {
  const plany = (od) => (od === "2026-12-07" ? { dni: [{ data: "2026-12-09", typ_publikacji: "rolka", stan: "plan" }] } : null);
  const k = zbudujKolejke({ tygodnie: [{ od: "2026-11-30" }, { od: "2026-12-07" }], publikacje, dzis: "2026-12-02", plany });
  assert.deepEqual(k.map((x) => x.data), ["2026-12-02", "2026-12-04", "2026-12-07", "2026-12-11"]);
  assert.equal(k[0].cel_publikacji, "edukacyjny");
  assert.equal(k[1].typ_publikacji, "karuzela");
  assert.ok(k.every((x) => x.stan === "czeka_na_plan" && x.wpis === null));
});

test("sesja: typ dla każdego tygodnia, brakujące = pierwszy, nieznane = mieszany", () => {
  const s = nowaSesja({ od: "2026-12-02", tygodni: 3, publikacje, typy: ["sprzedazowy", "edukacyjny"], dzis: "2026-12-01", plany: bezPlanow });
  assert.deepEqual(s.tygodnie, [{ od: "2026-11-30", typ: "sprzedazowy" }, { od: "2026-12-07", typ: "edukacyjny" }, { od: "2026-12-14", typ: "sprzedazowy" }]);
  assert.equal(s.stan, "trwa");
  assert.equal(nowaSesja({ od: "2026-12-07", publikacje, typy: ["xyz"], dzis: "2026-12-01", plany: bezPlanow }).tygodnie[0].typ, "mieszany");
  assert.equal(postep(s).razem, 8);
  assert.equal(biezaca(s), null);
  assert.equal(nastepnaWKolejce(s).data, "2026-12-02");
});

test("kontekst: numer w tygodniu, typ, odrzucone i sugestia prowadzącej", () => {
  const s = nowaSesja({ od: "2026-12-07", publikacje, typy: ["zasiegowy"], dzis: "2026-12-01", plany: bezPlanow });
  s.sugestia = "bez mówienia do kamery";
  s.kolejka[0].odrzucone.push({ tytul: "3 błędy przy laminacji", powod: "za ograne" });
  const t = kontekstSesji(s, s.kolejka[1], { odrzucenie: { tytul: "Mit o wosku", powod: "było niedawno" } });
  assert.match(t, /2\. z 3 w tygodniu/);
  assert.match(t, /Zasięgowy/);
  assert.match(t, /3 błędy przy laminacji \(powód: za ograne\)/);
  assert.match(t, /ODRZUCIŁA PROPOZYCJĘ „Mit o wosku”.*było niedawno/);
  assert.match(t, /SUGESTIA PROWADZĄCEJ.*bez mówienia do kamery/);
});

test("typy tygodnia: każdy ma nazwę, opis i zasady; prompt podaje zasady typu", () => {
  for (const [id, t] of Object.entries(TYPY_TYGODNIA)) assert.ok(t.nazwa && t.opis && t.zasady && t.ikona, id);
  assert.match(typDoPromptu("sprzedazowy"), /zapisy/);
  assert.match(typDoPromptu("nieznany"), /Mieszany/);
});

test("sesja z listą tygodni z kalendarza: tylko te tygodnie, także z przerwą", () => {
  const s = nowaSesja({ lista: ["2026-12-07", "2026-12-21", "2026-12-28"], publikacje, typy: ["edukacyjny", "okazja", "zasiegowy"], dzis: "2026-12-01", plany: bezPlanow });
  assert.deepEqual(s.tygodnie.map((t) => t.od + ":" + t.typ), ["2026-12-07:edukacyjny", "2026-12-21:okazja", "2026-12-28:zasiegowy"]);
  assert.ok(!s.kolejka.some((k) => k.od === "2026-12-14"));
});
