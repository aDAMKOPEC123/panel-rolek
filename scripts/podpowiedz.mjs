// Wykonanie podpowiedzi „Dodaj” (panel: POST /api/projekt/<p>/podpowiedz/<id>): kroki po kolei, potem złożenie
// i w trybie prostym render roboczy. Kroki liczy scripts/podpowiedzi.mjs; tu tylko je wykonujemy.
//   node scripts/podpowiedz.mjs <projekt> --kroki <base64 JSON> [--render]
// Krok "rolka": łatki zastosujZmiany -> rolka.json. Krok "skrypt": tylko skrypty z listy niżej, projekt doklejany na początek.
import fs from "node:fs";
import path from "node:path";
import { ROOT, info, ok, blad, znajdzProjekt, uruchom, zapiszJSONAtomowo } from "./lib.mjs";
import { zastosujZmiany } from "./podpowiedzi.mjs";

const DOZWOLONE = new Set(["obiekty-auto", "gesty-auto", "wytnij-tlo", "mapa-przedmiotow"]);
const a = process.argv.slice(2);
const iK = a.indexOf("--kroki");
const proj = znajdzProjekt(a.find((x, i) => !x.startsWith("--") && i !== iK + 1));
let kroki;
try { kroki = JSON.parse(Buffer.from(a[iK + 1] || "", "base64").toString("utf8")); } catch { blad("Nieczytelne kroki podpowiedzi."); }
if (!Array.isArray(kroki) || !kroki.length) blad("Brak kroków podpowiedzi.");
const RJ = path.join(proj, "kompozycja", "rolka.json");

for (const [n, k] of kroki.entries()) {
  if (k.typ === "rolka") {
    info(`Krok ${n + 1}: zmiana montażu…`);
    const r = JSON.parse(fs.readFileSync(RJ, "utf8"));
    let nowa;
    try { nowa = zastosujZmiany(r, k.zmiany); } catch (e) { blad(e.message); }
    zapiszJSONAtomowo(RJ, nowa);
  } else if (k.typ === "skrypt") {
    if (!DOZWOLONE.has(k.skrypt)) blad(`Skrypt „${k.skrypt}” nie jest dozwolony w podpowiedziach.`);
    if (!(k.args || []).every((x) => typeof x === "string")) blad("Złe argumenty skryptu.");
    info(`Krok ${n + 1}: ${k.skrypt}…`);
    const r = uruchom(process.execPath, [path.join(ROOT, "scripts", `${k.skrypt}.mjs`), proj, ...(k.args || [])], { pokaz: true, timeout: 60 * 60 * 1000 });
    if (r.code !== 0) blad(`Krok ${n + 1} (${k.skrypt}) się nie udał.`);
  } else blad(`Nieznany krok: ${k.typ}`);
}
info("Składam rolkę…");
if (uruchom(process.execPath, [path.join(ROOT, "scripts", "zloz.mjs"), proj], { pokaz: true, timeout: 20 * 60 * 1000 }).code !== 0) blad("Złożenie rolki się nie udało.");
if (a.includes("--render")) {
  info("Wersja robocza…");
  if (uruchom(process.execPath, [path.join(ROOT, "scripts", "render.mjs"), proj], { pokaz: true, timeout: 60 * 60 * 1000 }).code !== 0) blad("Render roboczy się nie udał.");
}
ok("Gotowe.");
