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

test("szablony scen z rejestru: plik istnieje i trzyma kontrakt szablonu", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { SZABLONY_SCEN, katalogDoPromptu } = await import("../scripts/katalog-funkcji.mjs");
  assert.ok(SZABLONY_SCEN.length >= 10);
  const prompt = katalogDoPromptu();
  for (const s of SZABLONY_SCEN) {
    const plik = path.join("04_SZABLONY_HF", "compositions", `${s.szablon}.html`);
    assert.ok(fs.existsSync(plik), `brak ${plik}`);
    const html = fs.readFileSync(plik, "utf8");
    for (const pole of ["nazwa", "rola", "kiedy", "dane", "czas"]) assert.ok(String(s[pole] || "").trim(), `${s.szablon}.${pole}`);
    assert.ok(!JSON.stringify(s).includes("—"), `${s.szablon}: długi myślnik w katalogu`);
    assert.ok(!html.includes("—"), `${s.szablon}: długi myślnik w szablonie`);
    assert.ok(prompt.includes(`- ${s.szablon} (`), `${s.szablon} nie trafia do promptów`);
    assert.match(html, new RegExp(`data-composition-id="${s.szablon}"`));
    assert.match(html, new RegExp(`id="${s.szablon}-clip" class="clip `), `${s.szablon}: jeden .clip z prefiksem`);
    assert.match(html, new RegExp(`var ID = "${s.szablon}";`));
    assert.match(html, /window\.__timelines\[ID\] = tl/);
    assert.match(html, /var\(--(akcent|nude|bialy|tlo-jasne)/, `${s.szablon}: kolory marki`);
    assert.ok(!/Math\.random|Date\.now/.test(html), `${s.szablon}: render musi być powtarzalny`);
    assert.ok(!/saturate|blur\(\d{2,}/.test(html), `${s.szablon}: bez podbijania nasycenia i wygładzania`);
    // każde id w szablonie z prefiksem (zloz robi kolejne instancje <szablon>-2)
    for (const [, id] of html.matchAll(/\sid="([a-z0-9-]+)"/g)) assert.ok(id === "root" || id.startsWith(`${s.szablon}-`), `${s.szablon}: id "${id}" bez prefiksu`);
    const zm = JSON.parse(html.match(/data-composition-variables='([\s\S]*?)'\s*>/)[1]);
    for (const z of zm) assert.ok("default" in z, `${s.szablon}.${z.id} bez wartości domyślnej`);
    // każde pole z katalogu (pierwsze słowo przed nawiasem/spacją) jest zmienną szablonu
    for (const pole of s.dane.replace(/\([^)]*\)/g, "").split(",").map((x) => x.trim().split(/[\s(]/)[0]).filter(Boolean)) {
      assert.ok(zm.some((z) => z.id === pole), `${s.szablon}: pole „${pole}” z katalogu nie jest zmienną`);
    }
  }
});
