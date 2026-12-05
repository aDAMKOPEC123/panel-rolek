import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { FUNKCJE, NARZEDZIA_PANELU, funkcjaPanelu, SZABLONY_SCEN, ROLE_SCEN, SZABLONY_HOOKA, SZABLONY_CTA, katalogDoPromptu, szablonyDoPromptu, rotacjaSzablonow, tekstHooka } from "../scripts/katalog-funkcji.mjs";
import { policzUzycia } from "../scripts/uzycia-szablonow.mjs";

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

test("szablony scen: plik istnieje, rola znana, pola z katalogu są zmiennymi; z rejestru trzymają kontrakt", () => {
  assert.ok(SZABLONY_SCEN.length >= 30);
  assert.equal(new Set(SZABLONY_SCEN.map((s) => s.szablon)).size, SZABLONY_SCEN.length, "powtórzony szablon");
  const prompt = katalogDoPromptu();
  for (const s of SZABLONY_SCEN) {
    const plik = path.join("04_SZABLONY_HF", "compositions", `${s.szablon}.html`);
    assert.ok(fs.existsSync(plik), `brak ${plik}`);
    const html = fs.readFileSync(plik, "utf8");
    for (const pole of ["nazwa", "rola", "kiedy", "dane", "czas"]) assert.ok(String(s[pole] || "").trim(), `${s.szablon}.${pole}`);
    assert.ok(ROLE_SCEN[s.rola], `${s.szablon}: nieznana rola ${s.rola}`);
    assert.ok(!JSON.stringify(s).includes("—"), `${s.szablon}: długi myślnik w katalogu`);
    assert.ok(prompt.includes(`- ${s.szablon} (`), `${s.szablon} nie trafia do promptów`);
    assert.match(html, new RegExp(`data-composition-id="${s.szablon}"`));
    const zm = JSON.parse(html.match(/data-composition-variables='([\s\S]*?)'\s*>/)?.[1] || "[]");
    // każde pole z katalogu (pierwsze słowo przed nawiasem/spacją, kadr_x/kadr_y osobno) jest zmienną szablonu
    if (s.dane !== "brak") {
      for (const pole of s.dane.replace(/\([^)]*\)/g, "").split(",").flatMap((x) => x.trim().split(/[\s(]/)[0].split("/")).filter(Boolean)) {
        assert.ok(zm.some((z) => z.id === pole), `${s.szablon}: pole „${pole}” z katalogu nie jest zmienną`);
      }
    }
    if (!s.rejestr) continue;
    assert.ok(!html.includes("—"), `${s.szablon}: długi myślnik w szablonie`);
    assert.match(html, new RegExp(`id="${s.szablon}-clip" class="clip `), `${s.szablon}: jeden .clip z prefiksem`);
    assert.match(html, new RegExp(`var ID = "${s.szablon}";`));
    assert.match(html, /window\.__timelines\[ID\] = tl/);
    assert.match(html, /var\(--(akcent|nude|bialy|tlo-jasne)/, `${s.szablon}: kolory marki`);
    assert.match(html, /var RUCH = /, `${s.szablon}: styl ruchu marki`);
    assert.ok(!/Math\.random|Date\.now/.test(html), `${s.szablon}: render musi być powtarzalny`);
    assert.ok(!/saturate|blur\(\d{2,}/.test(html), `${s.szablon}: bez podbijania nasycenia i wygładzania`);
    // każde id w szablonie z prefiksem (zloz robi kolejne instancje <szablon>-2)
    for (const [, id] of html.matchAll(/\sid="([a-z0-9-]+)"/g)) assert.ok(id === "root" || id.startsWith(`${s.szablon}-`), `${s.szablon}: id "${id}" bez prefiksu`);
    for (const z of zm) assert.ok("default" in z, `${s.szablon}.${z.id} bez wartości domyślnej`);
  }
});

test("sceny według ról: hook, CTA, zamienniki i tekst hooka", () => {
  for (const r of ["hook", "rehook", "wartosc", "porownanie", "cena", "dowod", "cta", "przejscie"]) assert.ok(SZABLONY_SCEN.some((s) => s.rola === r), r);
  assert.ok(SZABLONY_SCEN.filter((s) => s.rola === "hook").length >= 5);
  assert.ok(SZABLONY_SCEN.filter((s) => s.rola === "cta").length >= 3);
  // panel ma kopię list (app.js SZ_HOOK, SZ_CTA)
  const app = fs.readFileSync("panel/public/app.js", "utf8");
  const lista = (nazwa) => JSON.parse(app.match(new RegExp(`const ${nazwa} = (\\[[^\\]]*\\]);`))[1]);
  assert.deepEqual([...lista("SZ_HOOK")].sort(), [...SZABLONY_HOOKA].sort());
  assert.deepEqual([...lista("SZ_CTA")].sort(), [...SZABLONY_CTA].sort());
  const p = szablonyDoPromptu();
  assert.ok(p.indexOf("HOOK (") >= 0 && p.indexOf("HOOK (") < p.indexOf("CTA ("));
  assert.equal(rotacjaSzablonow({ rolek: 2, ile: { "hook-tytul": 2 } }), "", "za mało rolek");
  const r = rotacjaSzablonow({ rolek: 6, ile: { "hook-tytul": 5, "cta-koncowe": 4, "przejscie-flash": 6, "pytanie-dm": 1 } });
  assert.match(r, /hook-tytul był w 5\/6/);
  assert.match(r, /cta-koncowe był w 4\/6, zamiast niego pasuje cta-komentarz/);
  assert.ok(!r.includes("przejscie-flash"), "przejścia mogą się powtarzać");
  assert.ok(!/zamiast niego pasuje[^;]*pytanie-dm/.test(r), "zamiennik nie może być już użyty");
  assert.ok(!r.includes("—"));
  assert.match(szablonyDoPromptu({ uzycia: { rolek: 6, ile: { "hook-tytul": 6 } } }), /RÓŻNORODNOŚĆ/);
  assert.match(katalogDoPromptu({ uzycia: { rolek: 6, ile: { "hook-tytul": 6 } } }), /RÓŻNORODNOŚĆ/);
  assert.equal(tekstHooka({ wiadomosci: "k: Ile trzyma?|j:zwykle 6 tygodni" }), "Ile trzyma?");
  assert.equal(tekstHooka({ tekst: "To nie {}", slowa: "krem|serum" }), "To nie serum");
  assert.equal(tekstHooka({ mit: "Henna niszczy" }), "Henna niszczy");
  assert.equal(tekstHooka({}), "");
});

test("użycia szablonów: raz na rolkę, instancje -2 jak szablon", () => {
  const w = policzUzycia([{ sceny: [{ szablon: "hook-tytul" }, { szablon: "hook-tytul-2" }, { szablon: "cta-koncowe" }] }, { sceny: [{ szablon: "hook-tytul" }] }, {}]);
  assert.deepEqual(w, { rolek: 3, ile: { "hook-tytul": 2, "cta-koncowe": 1 } });
});
