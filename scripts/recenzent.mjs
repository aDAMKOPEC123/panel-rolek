// Recenzentka AI scenariusza (plan: docs/PLAN_scenariusz_hook.md, etap 2).
//   npm run recenzja -- <id pomysłu z 01_PROJEKTY/_pomysly | projekt>
// Prompt, schemat i wywołanie: scripts/recenzja-ai.mjs (osobna sesja `claude -p`, nie autorka scenariusza).
// Wynik: _pomysly/<id>/recenzja.json albo <projekt>/recenzja.json. Po zapisie odświeża
// 03_BIBLIOTEKA/research/zarzuty-recenzentki.md (najczęstsze zarzuty, czyta je scenarzystka).
import fs from "node:fs";
import path from "node:path";
import { ROOT, PROJEKTY, ARCHIWUM, blad, ok, info, uwaga, znajdzProjekt } from "./lib.mjs";
import { recenzuj } from "./recenzja-ai.mjs";
import { KRYTERIA_HOOKA, KRYTERIA_DYNAMIKI } from "./ocena-scenariusza.mjs";
import { zapiszZarzuty } from "./zarzuty-recenzentki.mjs";

const args = process.argv.slice(2);
const cel = args.find((a) => !a.startsWith("--"));
if (!cel) blad("Podaj id pomysłu albo projekt.", "npm run recenzja -- 2026-11-16_142420");
const pom = path.join(PROJEKTY, "_pomysly", cel, "pomysl.json");
const plik = fs.existsSync(pom) ? pom : path.join(znajdzProjekt(cel), "scenariusz.json");
if (!fs.existsSync(plik)) blad(`Nie ma scenariusza: ${path.relative(ROOT, plik)}`);
const P = JSON.parse(fs.readFileSync(plik, "utf8"));
if (!(P.hooki || []).length) blad("Scenariusz nie ma jeszcze hooków.", "Recenzja ma sens, gdy są hooki (najlepiej też scenariusz).");

info(`Recenzentka czyta scenariusz (${path.relative(ROOT, plik)}), to trwa ok. 30-90 s ...`);
let wynik;
try { wynik = await recenzuj(P, { plik }); } catch (e) { blad("Recenzja się nie udała.", e.message); }
const out = path.join(path.dirname(plik), "recenzja.json");
fs.writeFileSync(out, JSON.stringify(wynik, null, 2));
try { zapiszZarzuty(); } catch (e) { uwaga(`Nie odświeżyłam listy zarzutów: ${e.message}`); }

// ---------- raport ----------
const wr = wynik.recenzja, rec = wynik;
ok(`Recenzja: hook ${wr.hook}/100${wr.dynamika != null ? `, dynamika ${wr.dynamika}/100` : ""}${wr.wysylka != null ? `, wysyłka ${wr.wysylka}/100` : ""} → recenzentka ${wr.wynik}, twarda ${wynik.twarda}, ŁĄCZNIE ${wynik.laczna}/100  (${wynik.czas_s} s)`);
console.log("\nZarzuty:");
rec.zarzuty.forEach((z, i) => console.log(`  ${i + 1}. ${z}`));
console.log("\nHook (★):");
for (const [k, n] of KRYTERIA_HOOKA) console.log(`  ${n.padEnd(28)} ${rec.hook.kryteria[k].ocena}/10  ${rec.hook.kryteria[k].dlaczego}`);
if (rec.dynamika?.kryteria && rec.dynamika.ocena != null) {
  console.log("\nDynamika:");
  for (const [k, n] of KRYTERIA_DYNAMIKI) console.log(`  ${n.padEnd(28)} ${rec.dynamika.kryteria[k].ocena}/10  ${rec.dynamika.kryteria[k].dlaczego}`);
  if (rec.dynamika.najslabszy) console.log(`  najsłabszy moment ${rec.dynamika.najslabszy.od}-${rec.dynamika.najslabszy.do} s: ${rec.dynamika.najslabszy.dlaczego}`);
}
if (rec.wysylka?.ocena != null) console.log(`\nWysyłka: ${rec.wysylka.ocena}/10, komu: ${rec.wysylka.komu}. ${rec.wysylka.dlaczego}`);
console.log("\nWidzki:");
for (const w of rec.widzki) console.log(`  ${w.kto}: ${w.przewija_w_sekundzie == null ? "ogląda do końca" : `przewija w ${w.przewija_w_sekundzie} s`}. ${w.dlaczego}`);
console.log(`\nPrzewidywanie: ${rec.przewidywanie.zostaje_po_3s}% zostaje po 3 s, ${rec.przewidywanie.do_konca}% do końca`);
console.log("\nRanking hooków:");
for (const h of rec.hooki_ranking.slice().sort((a, b) => b.ocena - a.ocena)) console.log(`  ${h.ocena}/10  „${P.hooki[h.indeks]?.tekst}”  ${h.zdanie}`);
console.log("\nPoprawki:");
rec.poprawki.forEach((p, i) => console.log(`  ${i + 1}. ${p.co}\n     dlaczego: ${p.dlaczego}\n     np.: ${p.przyklad}${p.uwaga ? `\n     ! ${p.uwaga}` : ""}`));
if ((rec.poprawki || []).some((p) => p.uwaga)) uwaga("Część propozycji obiecuje efekt: przeredaguj je przed użyciem.");
info(`Zapisano ${path.relative(ROOT, out)}`);
