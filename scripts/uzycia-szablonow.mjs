// Które szablony scen grały w ostatnich rolkach (kompozycja/rolka.json -> sceny[].szablon) wybranego gabinetu.
// Wynik idzie do katalogDoPromptu({ uzycia }) (scripts/katalog-funkcji.mjs): agent dostaje „RÓŻNORODNOŚĆ”, czyli szablony
// w ponad połowie ostatnich rolek i zamienniki z tej samej roli, które jeszcze nie grały.
import fs from "node:fs";
import path from "node:path";
import { PROJEKTY, ARCHIWUM } from "./lib.mjs";

/** Liczy szablony w rolka.json (każdy szablon raz na rolkę; instancje <szablon>-2 liczone jako szablon). */
export function policzUzycia(rolki) {
  const ile = {};
  for (const r of rolki) {
    const w = new Set((r?.sceny || []).map((s) => String(s?.szablon || "").replace(/-\d+$/, "")).filter(Boolean));
    for (const s of w) ile[s] = (ile[s] || 0) + 1;
  }
  return { rolek: rolki.length, ile };
}

/** Ostatnie n rolek (01_PROJEKTY i 05_ARCHIWUM, po dacie z nazwy folderu), z pominięciem `bez` (bieżąca rolka). */
export function uzyciaSzablonow({ n = 8, bez = null } = {}) {
  const foldery = [];
  for (const baza of [PROJEKTY, ARCHIWUM]) {
    let lista = [];
    try { lista = fs.readdirSync(baza); } catch {}
    for (const f of lista) if (/^\d{4}-\d{2}-\d{2}_/.test(f) && f !== bez) foldery.push({ f, p: path.join(baza, f, "kompozycja", "rolka.json") });
  }
  const rolki = [];
  for (const { p } of foldery.sort((a, b) => b.f.localeCompare(a.f))) {
    if (rolki.length >= n) break;
    try { rolki.push(JSON.parse(fs.readFileSync(p, "utf8"))); } catch {}
  }
  return policzUzycia(rolki);
}
