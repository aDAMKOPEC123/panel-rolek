import { test } from "node:test";
import assert from "node:assert/strict";
import { FUNKCJE, NARZEDZIA_PANELU, funkcjaPanelu } from "../scripts/katalog-funkcji.mjs";

const REGULY = ["obiekt", "kamera_na_przedmiot", "operator", "krzywa", "zajawka", "przed_po", "gest", "tekst_za_postacia"];

test("funkcje reguł mają kiedy i nie_pasuje", () => {
  for (const id of REGULY) {
    const f = FUNKCJE.find((x) => x.id === id);
    assert.ok(f, `brak funkcji ${id}`);
    for (const pole of ["kiedy", "nie_pasuje"]) {
      assert.equal(typeof f[pole], "string", `${id}.${pole}`);
      assert.ok(f[pole].trim().length > 10, `${id}.${pole} pusty`);
      assert.ok(!f[pole].includes("—"), `${id}.${pole} ma długi myślnik`);
    }
  }
});

test("mapa_przedmiotow jest narzędziem panelu, nie funkcją do nagrania", () => {
  assert.ok(!FUNKCJE.some((x) => x.id === "mapa_przedmiotow"), "nie może trafić do promptów i enum pod_funkcje");
  const f = NARZEDZIA_PANELU.find((x) => x.id === "mapa_przedmiotow");
  assert.ok(f && f.kiedy?.trim() && f.daje?.trim());
  assert.equal(f.ikona, "🔎");
  assert.equal(funkcjaPanelu("mapa_przedmiotow"), f);
  assert.equal(funkcjaPanelu("operator").id, "operator");
  assert.equal(funkcjaPanelu("nie-ma"), null);
});
