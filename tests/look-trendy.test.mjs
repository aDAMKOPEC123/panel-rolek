import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { LOOKI, TON_MAX, doYCbCr, zYCbCr, krzywa, wagaSkory, lookDla, kolorLooku, lutCube, plikLooku, filtrLooku } from "../scripts/look-marki.mjs";
import { czyPora, wiekDni, oczyscTrendy, doMarkdown, promptTrendow, CO_ILE_DNI } from "../scripts/trendy.mjs";

const PY = process.platform === "win32" ? "python" : "python3";
const chroma = (rgb) => { const [, cb, cr] = doYCbCr(rgb); return Math.hypot(cb, cr); };
const kat = (rgb) => { const [, cb, cr] = doYCbCr(rgb); return (Math.atan2(cr, cb) * 180) / Math.PI; };
const SKORA = [[0.85, 0.66, 0.56], [0.72, 0.52, 0.42], [0.55, 0.38, 0.3], [0.93, 0.78, 0.7]];

test("YCbCr tam i z powrotem bez strat", () => {
  for (const c of [[0, 0, 0], [1, 1, 1], [0.2, 0.5, 0.9], ...SKORA]) zYCbCr(doYCbCr(c)).forEach((v, i) => assert.ok(Math.abs(v - c[i]) < 1e-9));
});

test("krzywa looków rośnie (bez odwróceń tonów)", () => {
  for (const [id, l] of Object.entries(LOOKI)) {
    const k = krzywa(l.krzywa);
    let p = -Infinity;
    for (let x = 0; x <= 1.0001; x += 0.01) { const y = k(x); assert.ok(y >= p - 1e-9, `${id} przy ${x}`); p = y; }
  }
});

test("wagaSkory: skóra tak, szarość, beżowa płytka i niebieski nie", () => {
  for (const c of SKORA) assert.ok(wagaSkory(c) > 0.5, `skóra ${c} (kąt ${kat(c).toFixed(0)}°)`);
  assert.equal(wagaSkory([0.5, 0.5, 0.5]), 0);
  assert.equal(wagaSkory([0.2, 0.4, 0.9]), 0);
  assert.equal(wagaSkory([0.8, 0.76, 0.66]), 0); // beż ok. 150°
});

test("skóra zachowuje odcień i nasycenie we wszystkich lookach", () => {
  for (const id of Object.keys(LOOKI)) {
    const l = lookDla(id, { kolory: { akcent: "#c9897a", tekst: "#2b2420" } });
    for (const c of SKORA) {
      const w = kolorLooku(c, l, { ochrona: 1 });
      assert.ok(Math.abs(kat(w) - kat(c)) < 3, `${id}: odcień ${kat(c).toFixed(1)} -> ${kat(w).toFixed(1)}`);
      assert.ok(chroma(w) <= chroma(c) + 0.005, `${id}: nasycenie skóry wzrosło`);
    }
  }
});

test("nasycenie nie rośnie, szarości dostają najwyżej TON_MAX", () => {
  for (const id of Object.keys(LOOKI)) {
    const l = lookDla(id, {});
    for (let r = 0; r <= 1; r += 0.25) for (let g = 0; g <= 1; g += 0.25) for (let b = 0; b <= 1; b += 0.25) {
      const c = [r, g, b], c0 = chroma(c), c1 = chroma(kolorLooku(c, l));
      assert.ok(c1 <= Math.max(c0, Math.min(c0 + TON_MAX, TON_MAX)) + 0.01, `${id} ${c}: ${c0.toFixed(3)} -> ${c1.toFixed(3)}`);
    }
  }
});

test("z-marki bierze kolory z ustawień, inne looki bez zmian", () => {
  const a = lookDla("z-marki", { kolory: { akcent: "#ff0000", tekst: "#0000ff" } });
  assert.deepEqual(a.tony.swiatla, [1, 0, 0]);
  assert.deepEqual(a.tony.cienie, [0, 0, 1]);
  assert.equal(lookDla("neutralny", {}), LOOKI.neutralny);
  assert.equal(lookDla("nie-ma", {}), null);
});

test("lutCube: nagłówek i n³ wierszy; plikLooku zapisuje raz i podaje filtr", () => {
  const txt = lutCube(LOOKI.neutralny, { n: 5 });
  const w = txt.trim().split("\n");
  assert.equal(w[1], "LUT_3D_SIZE 5");
  assert.equal(w.length, 4 + 125);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "look-"));
  try {
    const p = plikLooku("jasny-premium", {}, { root });
    assert.match(p.plik, /^panel\/\.cache\/looki\/jasny-premium-[0-9a-f]{12}\.cube$/);
    const abs = path.join(root, p.plik), t = fs.statSync(abs).mtimeMs;
    assert.equal(plikLooku("jasny-premium", {}, { root }).plik, p.plik);
    assert.equal(fs.statSync(abs).mtimeMs, t);
    assert.notEqual(plikLooku("jasny-premium", {}, { root, ochrona: 0.3 }).plik, p.plik);
    assert.equal(plikLooku("nie-ma", {}, { root }), null);
    assert.equal(filtrLooku(p), `lut3d=file=${p.plik}:interp=tetrahedral`);
    assert.equal(filtrLooku(null), null);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("kontrola_obrazu.py: ocena odcienia skóry", (t) => {
  const r = spawnSync(PY, ["-X", "utf8", "-c", `import sys; sys.path.insert(0, "scripts"); sys.argv = ["x"]
from kontrola_obrazu import ocena_skory as o
print([o(125, .12), o(125, .02), o(125, .25), o(98, .12), o(150, .1)])`], { encoding: "utf8" });
  if (r.status !== 0) return t.skip(`brak zależności Pythona: ${r.stderr.split("\n").filter(Boolean).pop()}`);
  const w = r.stdout.trim();
  assert.match(w, /^\[None, 'Skóra szara/);
  assert.match(w, /pomarańczowa/);
  assert.match(w, /różowa/);
  assert.match(w, /żółta/);
});

test("trendy: pora co 7 dni, wyłącznik", () => {
  const teraz = Date.parse("2026-12-05T12:00:00Z");
  assert.equal(wiekDni(null, teraz), Infinity);
  assert.equal(czyPora({}, null, teraz), true);
  assert.equal(czyPora({}, { data: "2026-12-01T12:00:00Z" }, teraz), false);
  assert.equal(czyPora({}, { data: new Date(teraz - CO_ILE_DNI * 864e5).toISOString() }, teraz), true);
  assert.equal(czyPora({ trendy: { auto: false } }, null, teraz), false);
});

test("trendy: czyszczenie obietnic, myślników, złych źródeł i kategorii", () => {
  const w = oczyscTrendy({ podsumowanie: "Krótko — i na temat", trendy: [
    { nazwa: "Rolka POV", kategoria: "format", opis: "Widz patrzy oczami klientki.", jak_u_nas: "POV: wchodzisz na laminację brwi.", zrodlo: "https://example.com/a" },
    { nazwa: "Cud", kategoria: "temat", opis: "Zmarszczki znikną po 3 sesjach", jak_u_nas: "x" },
    { nazwa: "Inne", kategoria: "dziwne", opis: "Opis", jak_u_nas: "U nas", zrodlo: "javascript:alert(1)" },
  ] });
  assert.equal(w.podsumowanie, "Krótko, i na temat");
  assert.equal(w.trendy.length, 2);
  assert.equal(w.trendy[1].kategoria, "temat");
  assert.equal(w.trendy[1].zrodlo, "");
  const md = doMarkdown({ data: "2026-12-05T10:00:00Z", ...w });
  assert.match(md, /^# Trendy tygodnia \(2026-12-05\)/);
  assert.match(md, /\*\*U nas:\*\* POV/);
  assert.ok(!md.includes("—"));
});

test("trendy: prompt po polsku, z usługami, bez cudzej muzyki", () => {
  const p = promptTrendow({ gabinet: { uslugi: ["brwi", "podologia"] } }, new Date(2026, 11, 5));
  assert.match(p, /brwi, podologia/);
  assert.match(p, /grudzień 2026/);
  assert.match(p, /licencję/);
});
