// Przygotowanie montażu rolki ze scenariuszem: kroki bez decyzji montażowych robi skrypt, nie agent.
// normalizuj (tylko nowe nagrania) -> rozpoznaj (Claude, pomijane z --bez-ai) -> dopasuj-kwestie -> mapa przedmiotów
// (SAM 3, tylko na karcie graficznej albo z config sam.mapa: true) -> dopasuj-ujecia -> karta reżyserska -> zgodność (gdy jest już montaż). Każdy krok sprawdza, czy jest potrzebny (pliki nowsze od wyniku),
// więc ponowne uruchomienie po przerwie robi tylko resztę. Stan: kompozycja/przebieg.json.
// Użycie: npm run montuj -- <projekt> [--bez-ai] [--force]
// Panel uruchamia to samo z --bez-ai po wgraniu ostatniego obowiązkowego materiału; autopilot w trybie scenariusza bez flag.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, ROZSZ_WIDEO, ROZSZ_AUDIO, uruchom, znajdzProjekt, zapiszJSONAtomowo } from "./lib.mjs";
import { zapiszKarteRezyserska } from "./karta-rezyserska.mjs";
import { zgodnoscProjektu } from "./zgodnosc-scenariusza.mjs";
import { zbudujMape } from "./mapa-przedmiotow.mjs";

const czytaj = (p, d = null) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return d; } };
const mtime = (p) => fs.statSync(p, { throwIfNoEntry: false })?.mtimeMs || 0;
const nagrania = (kat) => (fs.existsSync(kat) ? fs.readdirSync(kat) : []).filter((n) => !n.startsWith(".") && (ROZSZ_WIDEO.test(n) || ROZSZ_AUDIO.test(n)));

// raw/ bez świeżego odpowiednika w proxy/ (wideo) albo audio/ (dźwięk)
export function doNormalizacji(proj) {
  return nagrania(path.join(proj, "raw")).filter((n) => {
    const base = path.parse(n).name;
    const cel = ROZSZ_AUDIO.test(n) ? path.join(proj, "audio", `${base}.wav`) : path.join(proj, "proxy", `${base}.mp4`);
    return mtime(cel) < mtime(path.join(proj, "raw", n));
  });
}

function skrypt(id, args) {
  const r = uruchom(process.execPath, [path.join(ROOT, "scripts", id), ...args], { cicho: true, timeout: 45 * 60 * 1000 });
  if (r.code !== 0) {
    const caly = `${r.stdout}\n${r.stderr}`;
    throw new Error((caly.match(/✗ BŁĄD:[^\n]*/)?.[0] || caly.trim().slice(-400) || "proces nie ukończył pracy").replace(/^✗ BŁĄD:\s*/, ""));
  }
  return r.stdout;
}

export async function przygotujMontaz(proj, { bezAi = false, force = false, log = console.log } = {}) {
  const komp = path.join(proj, "kompozycja");
  fs.mkdirSync(komp, { recursive: true });
  const plikStanu = path.join(komp, "przebieg.json");
  const stan = { start: new Date().toISOString(), koniec: null, bezAi, kroki: [] };
  const zapisz = () => zapiszJSONAtomowo(plikStanu, stan);
  const P = czytaj(path.join(proj, "scenariusz.json"));
  const r = czytaj(path.join(komp, "rolka.json"), {});
  const raw = path.join(proj, "raw");
  const najnowszyRaw = () => Math.max(0, ...fs.readdirSync(raw).filter((n) => !n.startsWith(".")).map((n) => mtime(path.join(raw, n))));

  const krok = async (id, opis, potrzebny, wykonaj, { wymagany = false } = {}) => {
    const k = { id, opis, stan: "nie_trzeba" };
    stan.kroki.push(k);
    if (!force && !potrzebny) { log(`· ${opis}: aktualne`); zapisz(); return; }
    const t0 = Date.now();
    k.stan = "w_trakcie"; zapisz();
    log(`▶ ${opis}…`);
    try {
      const uwaga = await wykonaj();
      k.stan = "zrobiony"; if (uwaga) k.uwaga = String(uwaga).slice(0, 300);
      log(`✓ ${opis}${uwaga ? `: ${k.uwaga}` : ""}`);
    } catch (e) {
      k.stan = "blad"; k.uwaga = e.message.slice(0, 400);
      log(`! ${opis}: ${k.uwaga}`);
      if (wymagany) { stan.koniec = new Date().toISOString(); zapisz(); throw e; }
    } finally { k.czas_s = Math.round((Date.now() - t0) / 100) / 10; zapisz(); }
  };

  const wszystkie = (fs.existsSync(raw) ? fs.readdirSync(raw) : []).filter((n) => !n.startsWith(".") && !/\.(md|czesc)$/i.test(n));
  if (!wszystkie.length) throw new Error("W raw/ nie ma nagrań ani zdjęć. Najpierw wgraj materiały.");

  const nowe = doNormalizacji(proj);
  const cisza = r.efekty?.wytnij_cisze !== false;
  await krok("normalizuj", `Normalizacja ${nowe.length || "wszystkich"} nagrań${cisza ? " z wycięciem ciszy" : ""}`, nowe.length > 0,
    () => { skrypt("normalizuj.mjs", [proj, ...(cisza ? ["--cisza"] : []), ...(force ? [] : nowe.map((n) => `raw/${n}`))]); return `${force ? "wszystkie" : nowe.length} plików`; },
    { wymagany: true });

  if (bezAi) stan.kroki.push({ id: "rozpoznaj", opis: "Rozpoznanie nagrań (Claude)", stan: "pominiety", uwaga: "zrobi je autopilot" });
  else await krok("rozpoznaj", "Rozpoznanie nagrań (Claude)", mtime(path.join(komp, "rozpoznanie.json")) < najnowszyRaw(),
    () => { skrypt("rozpoznaj.mjs", [proj]); return czytaj(path.join(komp, "rozpoznanie.json"))?.podsumowanie; });

  if (P?.scenariusz?.length) {
    const zKwestiami = (P.materialy || []).some((m) => (m.teleprompter || []).some((t) => t?.tekst));
    // Ponowne dopasowanie tylko po nowym nagraniu z mową (M<n> materiału z teleprompterem): zmienia napisy.zrodla w rolka.json.
    const mowa = new Set((P.materialy || []).filter((m) => m.typ === "mowa" || (m.teleprompter || []).some((t) => t?.tekst)).map((m) => m.id.toUpperCase()));
    const proxyMowy = Math.max(0, ...nagrania(path.join(proj, "proxy")).filter((n) => mowa.has(n.match(/^(M\d+)[_.]/i)?.[1]?.toUpperCase())).map((n) => mtime(path.join(proj, "proxy", n))));
    await krok("kwestie", "Dopasowanie kwestii z teleprompteru", zKwestiami && proxyMowy > 0 && mtime(path.join(proj, "napisy", "kwestie.json")) < proxyMowy,
      () => { skrypt("dopasuj-kwestie.mjs", [proj]); const k = czytaj(path.join(proj, "napisy", "kwestie.json")); const bez = (k?.kwestie || []).filter((x) => !x.wybrane).length; return bez ? `${bez} kwestii bez nagranego podejścia` : "wszystkie kwestie mają podejście"; });
    // Mapa przedmiotów: sama pomija aktualne nagrania i liczenie na procesorze (--auto); wynik czyta karta i obiekty-auto.
    await krok("przedmioty", "Mapa przedmiotów (SAM 3)", true, () => {
      const w = zbudujMape(proj, { auto: true, log: () => {} });
      if (w.pominieto) return `pominięta: ${w.powod}`;
      return w.nowe ? `${w.nowe} nagr. w ${w.czas_s} s (${w.slownik.map((x) => x.nazwa).join(", ")})${w.bledy?.length ? `, błędy: ${w.bledy.length}` : ""}` : "aktualna";
    });
    await krok("ujecia", "Dopasowanie ujęć do scen", true, () => { skrypt("dopasuj-ujecia.mjs", [proj]); });
    await krok("karta", "Karta reżyserska", true, () => { zapiszKarteRezyserska(proj); return "kompozycja/karta-rezyserska.md"; });
    if (r.ujecia?.length) await krok("zgodnosc", "Zgodność obecnego montażu ze scenariuszem", true, () => {
      const z = zgodnoscProjektu(proj); zapiszJSONAtomowo(path.join(komp, "zgodnosc.json"), z); return `${z.ocena}/100`;
    });
  }
  stan.koniec = new Date().toISOString();
  stan.gotowe = !stan.kroki.some((k) => k.stan === "blad");
  zapisz();
  return stan;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    const args = process.argv.slice(2);
    const proj = znajdzProjekt(args.find((a) => !a.startsWith("--")));
    const st = await przygotujMontaz(proj, { bezAi: args.includes("--bez-ai"), force: args.includes("--force") });
    console.log(st.gotowe ? "Gotowe: nagrania przygotowane, karta reżyserska w kompozycja/karta-rezyserska.md." : "Przygotowanie skończone z uwagami (kompozycja/przebieg.json).");
  } catch (e) {
    console.error("✗ BŁĄD: " + e.message);
    process.exitCode = 1;
  }
}
