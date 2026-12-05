// Zgodność montażu ze scenariuszem: czy rolka.json realizuje scenariusz.json (kwestie, hook, obraz scen,
// teksty na ekranie, kolejność, CTA, zatwierdzona reżyseria, przyjęte sugestie nagrań, długość).
// Czysta funkcja `zgodnoscScenariusza` + CLI: npm run zgodnosc -- <projekt> [--json]  -> kompozycja/zgodnosc.json
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const KARY = { krytyczne: 20, wazne: 8, kosmetyka: 3 };
const lista = (v) => (Array.isArray(v) ? v : []);
const slowa = (t) => String(t || "").toLowerCase().replace(/\*/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 1);
// część słów z `a`, które są też w `b` (0-1)
export function pokrycie(a, b) {
  const A = slowa(a), B = new Set(slowa(b));
  return A.length ? A.filter((w) => B.has(w)).length / A.length : 0;
}
const baza = (src) => path.basename(String(src || "")).replace(/\.[^.]+$/, "").replace(/(_(kolor|stab|hd|slow|surowe))+$/i, "").toLowerCase();

// plik -> materiał (M1…): prefiks nazwy, potem kwestie (wybrane.plik), potem pewne rozpoznanie
export function mapaMaterialow(kwestie, rozpoznanie) {
  const m = new Map();
  for (const p of lista(rozpoznanie?.pliki)) if (p?.material && (p.pewnosc ?? 0) >= 0.7) m.set(baza(p.plik), p.material);
  for (const k of lista(kwestie?.kwestie)) if (k?.material && k.wybrane?.plik) m.set(baza(k.wybrane.plik), k.material);
  return (src) => {
    const b = baza(src), pref = b.match(/^(m\d+)(?:[_.]|$)/);
    return pref ? pref[1].toUpperCase() : m.get(b) || null;
  };
}

function zrodlaRolki(r) {
  const z = [];
  for (const u of lista(r?.ujecia)) { z.push(u.src); for (const p of lista(u.przebitki)) z.push(p.src); }
  for (const s of lista(r?.sceny)) for (const v of Object.values(s.media || {})) z.push(v);
  z.push(r?.voiceover?.src, r?.zajawka?.src);
  return z.filter((s) => typeof s === "string" && s);
}
const tekstyScen = (r) => lista(r?.sceny).map((s) => ({ szablon: s.szablon, start: Number(s.start) || 0, tekst: Object.values(s.dane || {}).filter((v) => typeof v === "string").join(" ") }));

// Pokrycie kwestii: ujęcie (albo lektor) z tego samego pliku, które nachodzi na wybrany fragment.
function kwestiaWRolce(k, r) {
  const b = baza(k.wybrane.plik), od = Number(k.wybrane.od) || 0, d = Number(k.wybrane.do) || od;
  if (r?.voiceover?.src && baza(r.voiceover.src) === b) return 0;
  const i = lista(r?.ujecia).findIndex((u) => baza(u.src) === b && Math.min(Number(u.do), d) - Math.max(Number(u.od) || 0, od) > Math.min(0.5, (d - od) / 2));
  return i < 0 ? null : i;
}

/**
 * @param {object} P scenariusz.json
 * @param {object} r rolka.json
 * @param {object} o { kwestie, rozpoznanie, pliki: nazwy plików w raw/, dlugosc: s z .zloz.json }
 */
export function zgodnoscScenariusza(P, r, { kwestie = null, rozpoznanie = null, pliki = [], dlugosc = null } = {}) {
  const testy = [];
  const dodaj = (id, waga, ok, opis, scena) => testy.push({ id, waga, ok, opis, ...(scena != null ? { scena } : {}) });
  const sceny = lista(P?.scenariusz);
  const materialOf = mapaMaterialow(kwestie, rozpoznanie);
  const uzyte = new Set(zrodlaRolki(r).map(materialOf).filter(Boolean));
  const wgrane = new Set([...pliki.map(materialOf), ...lista(P?.materialy).flatMap((m) => lista(m?.pliki).length ? [m.id] : [])].filter(Boolean));
  const materialy = new Map(lista(P?.materialy).filter((m) => m?.id).map((m) => [m.id, m]));
  const teksty = tekstyScen(r);
  const kw = lista(kwestie?.kwestie);
  const nr = (i) => `scena ${i + 1}`;

  // 1. kwestie: każda scena z mową ma swoją kwestię w montażu
  const kolejnosc = [];
  sceny.forEach((s, i) => {
    if (!s?.mowisz || slowa(s.mowisz).length < 2) return;
    const k = kw.map((k) => ({ k, p: pokrycie(s.mowisz, k.tekst) })).filter((x) => x.p >= 0.6).sort((a, b) => b.p - a.p)[0]?.k;
    if (!kwestie) return dodaj("kwestia", "wazne", false, `${nr(i)}: brak napisy/kwestie.json, uruchom dopasuj-kwestie`, i);
    if (!k) return dodaj("kwestia", "wazne", false, `${nr(i)}: kwestia „${s.mowisz.slice(0, 50)}” nie ma odpowiednika w kwestie.json`, i);
    if (!k.wybrane?.plik) return dodaj("kwestia", "krytyczne", false, `${nr(i)}: kwestia „${s.mowisz.slice(0, 50)}” nie ma nagranego podejścia`, i);
    const u = kwestiaWRolce(k, r);
    if (u == null) return dodaj("kwestia", "krytyczne", false, `${nr(i)}: kwestia „${s.mowisz.slice(0, 50)}” jest nagrana, ale nie ma jej w montażu`, i);
    kolejnosc.push({ i, u, k });
  });
  if (sceny.some((s) => s?.mowisz) && !testy.some((t) => t.id === "kwestia")) dodaj("kwestia", "krytyczne", true, "wszystkie kwestie są w montażu");

  // 2. kolejność kwestii jak w scenariuszu (lektor pomijamy: u === 0 może być zwykłym pierwszym ujęciem)
  const zUjec = kolejnosc.filter((x) => !(r?.voiceover?.src && baza(r.voiceover.src) === baza(x.k.wybrane.plik)));
  const odwrocone = zUjec.filter((x, j) => j > 0 && x.u < zUjec[j - 1].u);
  dodaj("kolejnosc", "wazne", !odwrocone.length, odwrocone.length ? `kwestie poza kolejnością scenariusza: ${odwrocone.map((x) => nr(x.i)).join(", ")}` : "kwestie w kolejności scenariusza");

  // 3. hook: wybrany hook na ekranie od początku
  const hook = lista(P?.hooki).find((h) => h?.wybrany) || lista(P?.hooki)[0];
  if (hook?.tekst) {
    const t = teksty.filter((t) => t.start <= 0.5).sort((a, b) => pokrycie(hook.tekst, b.tekst) - pokrycie(hook.tekst, a.tekst))[0];
    const ok = !!t && pokrycie(hook.tekst, t.tekst) >= 0.7;
    dodaj("hook", "wazne", ok, ok ? `hook „${hook.tekst}” od początku` : `brak wybranego hooka „${hook.tekst}” na ekranie w pierwszych 0,5 s`);
  }

  // 4. obraz scen: materiał sceny (przebitka albo materiał inny niż mowa) użyty w montażu
  sceny.forEach((s, i) => {
    for (const id of [s?.przebitka, materialy.get(s?.material)?.typ !== "mowa" ? s?.material : null]) {
      if (!id || !materialy.has(id) || uzyte.has(id)) continue;
      const m = materialy.get(id);
      if (!wgrane.has(id)) dodaj("obraz", m.obowiazkowy === false ? "kosmetyka" : "wazne", false, `${nr(i)}: materiał ${id}${m.opis || m.nazwa_pliku ? ` (${m.opis || m.nazwa_pliku})` : ""} nie jest wgrany`.slice(0, 200), i);
      else dodaj("obraz", "wazne", false, `${nr(i)}: materiał ${id} jest wgrany, ale nie ma go w montażu`, i);
    }
  });
  if (!testy.some((t) => t.id === "obraz")) dodaj("obraz", "wazne", true, "materiały scen są w montażu");

  // 5. teksty na ekranie ze scenariusza
  sceny.forEach((s, i) => {
    if (!s?.na_ekranie || slowa(s.na_ekranie).length < 1) return;
    if (!teksty.some((t) => pokrycie(s.na_ekranie, t.tekst) >= 0.7)) dodaj("na_ekranie", "wazne", false, `${nr(i)}: brak tekstu na ekranie „${s.na_ekranie}”`, i);
  });

  // 6. CTA
  const cta = sceny.findIndex((s) => s?.rola === "cta");
  if (cta >= 0) {
    const plansza = teksty.some((t) => /^(cta-koncowe|cta-komentarz|cta-zapisz|ig-obserwuj|tekst-natywny)$/.test(t.szablon) && (!dlugosc || t.start >= dlugosc * 0.6));
    const mowa = kolejnosc.some((x) => x.i === cta);
    dodaj("cta", "wazne", plansza || mowa, plansza || mowa ? "CTA na końcu" : "brak CTA: ani plansza na końcu, ani kwestia CTA");
  }

  // 7. zatwierdzona reżyseria i przyjęte sugestie nagrań
  sceny.forEach((s, i) => {
    for (const z of lista(s?.rezyseria?.zdarzenia)) {
      if (z?.stan === "zatwierdzony") {
        const mat = z.material && lista(s.rezyseria.materialy).find((m) => m.id === z.material)?.zrodlo?.match(/\bM\d+\b/)?.[0];
        if (mat && !uzyte.has(mat)) dodaj("rezyseria", "wazne", false, `${nr(i)}: zatwierdzone zdarzenie „${(z.opis || "").slice(0, 60)}” potrzebuje ${mat}, którego nie ma w montażu`, i);
        if (z.tekst && slowa(z.tekst).length && !teksty.some((t) => pokrycie(z.tekst, t.tekst) >= 0.7)) dodaj("rezyseria", "wazne", false, `${nr(i)}: zatwierdzony tekst „${z.tekst.slice(0, 60)}” nie pojawia się na ekranie`, i);
      }
      const sg = z?.sugestia_nagrania;
      if (sg?.stan === "przyjeta") for (const u of lista(sg.ujecia)) {
        if (u.material && !uzyte.has(u.material)) dodaj("sugestia", "wazne", false, `${nr(i)}: przyjęte ujęcie pod „${sg.tytul}” (${u.material}) nie jest w montażu${wgrane.has(u.material) ? "" : " i nie jest wgrane"}`, i);
      }
    }
  });

  // 8. długość względem scenariusza
  const plan = Math.max(0, ...sceny.map((s) => Number(s?.do) || 0));
  if (plan && dlugosc) {
    const odch = Math.abs(dlugosc - plan) / plan;
    dodaj("dlugosc", "kosmetyka", odch <= 0.3, `rolka ${dlugosc.toFixed(1)} s, scenariusz ${plan.toFixed(1)} s`);
  }

  const bledy = testy.filter((t) => !t.ok);
  const ocena = Math.max(0, 100 - bledy.reduce((a, t) => a + KARY[t.waga], 0));
  return { ocena, krytyczne: bledy.filter((t) => t.waga === "krytyczne").length, wazne: bledy.filter((t) => t.waga === "wazne").length, testy };
}

const czytaj = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
// Opcjonalnie { rolka, dlugosc }: sprawdza podany montaż (np. próbkę audytu) zamiast zapisanego rolka.json i .zloz.json.
export function zgodnoscProjektu(proj, { rolka, dlugosc } = {}) {
  const P = czytaj(path.join(proj, "scenariusz.json"));
  if (!P?.scenariusz?.length) return null;
  const r = rolka || czytaj(path.join(proj, "kompozycja", "rolka.json")) || {};
  const raw = path.join(proj, "raw");
  const pliki = fs.existsSync(raw) ? fs.readdirSync(raw).filter((n) => !n.startsWith(".") && !/\.md$/i.test(n)) : [];
  const wynik = zgodnoscScenariusza(P, r, {
    kwestie: czytaj(path.join(proj, "napisy", "kwestie.json")), rozpoznanie: czytaj(path.join(proj, "kompozycja", "rozpoznanie.json")),
    pliki, dlugosc: dlugosc !== undefined ? dlugosc : (czytaj(path.join(proj, "kompozycja", ".zloz.json"))?.dlugosc ?? null),
  });
  return { data: new Date().toISOString(), ...wynik };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const { znajdzProjekt, zapiszJSONAtomowo } = await import("./lib.mjs");
  try {
    const proj = znajdzProjekt(process.argv[2]);
    const w = zgodnoscProjektu(proj);
    if (!w) throw new Error("Ta rolka nie ma scenariusza (scenariusz.json), nie ma czego porównać.");
    zapiszJSONAtomowo(path.join(proj, "kompozycja", "zgodnosc.json"), w);
    if (process.argv.includes("--json")) console.log(JSON.stringify(w));
    else {
      console.log(`Zgodność ze scenariuszem: ${w.ocena}/100 (krytyczne ${w.krytyczne}, ważne ${w.wazne})`);
      for (const t of w.testy) console.log(`${t.ok ? "✓" : t.waga === "krytyczne" ? "✗" : "!"} ${t.opis}`);
    }
  } catch (e) {
    console.error("✗ BŁĄD: " + e.message);
    process.exitCode = 1;
  }
}
