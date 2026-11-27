// Stan rolki dla reguł podpowiedzi (scripts/podpowiedzi.mjs), złożony wyłącznie z plików, które już są na dysku.
// Bez analiz i bez uruchamiania Pythona (panel liczy to przy każdym otwarciu rolki).
//   stanPodpowiedzi(projDir, { trwaZadanie }) -> stan
import fs from "node:fs";
import path from "node:path";
import { ROOT, czytajBrief } from "./lib.mjs";
import { stanModeli } from "./modele.mjs";
import { podsumowanieMap } from "./mapa-przedmiotow.mjs";

const czytaj = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const pliki = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => !n.startsWith(".") && !/^readme\.md$/i.test(n) && fs.statSync(path.join(dir, n)).isFile()) : []);
const zData = (dir) => pliki(dir).map((nazwa) => ({ nazwa, data: fs.statSync(path.join(dir, nazwa)).mtime.toISOString() }));

// Karta graficzna z pamięci testu SAM (narzedzia/sam-env/.sam-test.json, pisze ją stanSam); bez spawnu Pythona.
function maKarte() {
  const t = czytaj(path.join(ROOT, "narzedzia", "sam-env", ".sam-test.json"), null)?.test;
  return !!t && t.urzadzenie && t.urzadzenie !== "cpu";
}

export function stanPodpowiedzi(projDir, { trwaZadanie = false } = {}) {
  const K = path.join(projDir, "kompozycja"), RJ = path.join(K, "rolka.json");
  const rolka = czytaj(RJ, null) || { ujecia: [], sceny: [], efekty: {} };
  const zloz = czytaj(path.join(K, ".zloz.json"), null);
  let klipy = null;
  try { klipy = podsumowanieMap(projDir); } catch {}
  let pola = {};
  try { pola = czytajBrief(projDir).pola || {}; } catch {}
  const zmiany = czytaj(path.join(K, "zmiany-claude.json"), []) || [];
  const plan = czytaj(path.join(K, "plan-montazu.json"), null);
  return {
    projekt: path.basename(projDir),
    rolka: { ujecia: [], sceny: [], efekty: {}, ...rolka },
    zloz: zloz && Array.isArray(zloz.ujecia) ? { slowa: Array.isArray(zloz.slowa) ? zloz.slowa : [], ujecia: zloz.ujecia } : null,
    przedmioty: klipy ? { klipy } : null,
    maMape: !!klipy && Object.keys(klipy).length > 0,
    maKarte: maKarte(),
    raporty: { obiektyAuto: czytaj(path.join(K, "obiekty-auto.json")), gestyAuto: czytaj(path.join(K, "gesty-auto.json")) },
    planPominiete: (Array.isArray(plan?.narzedzia) ? plan.narzedzia : []).filter((n) => n?.decyzja === "pomin").map((n) => n.id),
    rozpoznanie: czytaj(path.join(K, "rozpoznanie.json")),
    scenariusz: czytaj(path.join(projDir, "scenariusz.json")),
    modele: stanModeli().map(({ id, stan, nazwa, rozmiarTxt }) => ({ id, stan, nazwa, rozmiarTxt })),
    zmianyClaude: zmiany.slice(-3).flatMap((z) => z.zmiany || []),
    pliki: { raw: pliki(path.join(projDir, "raw")), render: zData(path.join(projDir, "render")), final: zData(path.join(projDir, "final")) },
    pola,
    rolkaZmiana: fs.existsSync(RJ) ? fs.statSync(RJ).mtime.toISOString() : null,
    trwaZadanie,
  };
}
