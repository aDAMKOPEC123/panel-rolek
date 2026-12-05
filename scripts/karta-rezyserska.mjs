// Karta reżyserska: jeden plik do przeczytania przez agenta przed montażem rolki ze scenariuszem.
// Składa scenariusz.json (sceny, kwestie, reżyseria, sugestie nagrań), kompozycja/plan-montazu.json (przyjęty dobór)
// stan nagrań (co wgrane) i mapę przedmiotów (kompozycja/przedmioty.json) w kompozycja/karta-rezyserska.md. Nic nie wymyśla: tylko zbiera i podpowiada narzędzie.
// CLI: npm run karta -- <projekt>
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mapaMaterialow } from "./zgodnosc-scenariusza.mjs";

// Skrót z .claude/skills/rolki-beauty/references/mapa-animacji.md (pierwszy wybór). Zmieniasz mapę: zmień też tu.
export const MAPA_ANIMACJI = {
  typografia: "tekst-animowany (pojawianie/marker/kolko/wyskok/maszyna), w hooku hook-tytul albo hook-podmiana (jedno słowo się podmienia), mit do obalenia: mit-fakt; krótki tekst na macie/wkładce: napisy_na (napis na powierzchni); dalej tekst-za-postacia, efekt-ae",
  dane: "tekst-animowany efekt licznik albo liczba-kontekst (liczba na cały ekran, potem zdanie), czas wizyty: czas-zabiegu, lista: lista-krokow / lista-ptaszki / notatka-telefon, cena: cena-oferta / cena-za-postacia, prawdziwa opinia: opinia-klientki",
  grafika: "efekt na przedmiocie (npm run obiekty-auto: obrys/reflektor/aureola/iskry/etykieta na słowie), sledzenie ujęcia (kolko/strzalka/etykieta/proporcje); dalej zaznacz-detal (odręczne kółko/strzałka/podkreślenie), efekt-ae ramka/strzalka",
  kamera: "zoom_na, kadr (na przedmiot: {przedmiot: \"wkładka\"}), stopklatka (+ scena stopklatka-kolaz), efekty.operator (+ operator_na), punch_in; dalej zdjecie-3d, glebia-tla, zwolnij",
  przejscie: "przejscie_po (ciecie/whip/fala/ostrosc/przez_postac/przez_przedmiot) albo npm run przejscia; gest na końcu ujęcia: npm run gesty-auto; scena na cięciu: przejscie-atrament / przejscie-kreski / przejscie-swiatlo / przejscie-flash",
  wideo: "przebitki ujęcia z mową albo osobne ujęcie, tempo",
  zdjecie: "ujęcie ze zdjęciem (kadr, zoom_na), zdjecie-3d, przed-po",
  komentarz: "pytanie klientki: pytanie-dm; prawdziwy komentarz widza: odpowiedz-komentarz; myśl przy osobie: dymek; dalej tekst-natywny albo moj-* karta komentarza + podpis „Komentarze ilustracyjne”",
  interfejs: "nagranie ekranu jako ujęcie z kadr / zoom_na",
  dzwiek: "foley, dzwiek_wczesniej, efekty.dzwieki, efekty.ambient",
  inne: "najbliższy typ z mapy, dopiero potem nowy moj-*",
};
const STAN = { zatwierdzony: "ZATWIERDZONE", propozycja: "propozycja" };
const lista = (v) => (Array.isArray(v) ? v : []);
const s1 = (n) => (Math.round(Number(n) * 10) / 10).toLocaleString("pl-PL");
const jedna = (t) => String(t ?? "").replace(/\s+/g, " ").trim();

/** Czysta funkcja: dane -> markdown. `pliki` = nazwy w raw/ (do oznaczenia, co jest wgrane). */
export function kartaRezyserska(P, { plan = null, pliki = [], kwestie = null, rozpoznanie = null, rolka = null, przedmioty = null } = {}) {
  const materialOf = mapaMaterialow(kwestie, rozpoznanie);
  const wgrane = new Map();
  for (const f of pliki) { const m = materialOf(f); if (m) wgrane.set(m, [...(wgrane.get(m) || []), f]); }
  for (const m of lista(P?.materialy)) for (const f of lista(m?.pliki)) wgrane.set(m.id, [...new Set([...(wgrane.get(m.id) || []), path.basename(f)])]);
  const materialy = new Map(lista(P?.materialy).filter((m) => m?.id).map((m) => [m.id, m]));
  const opisMat = (id) => {
    if (!id) return "";
    const m = materialy.get(id), w = wgrane.get(id);
    return `${id}${m?.opis ? ` (${jedna(m.opis).slice(0, 80)})` : ""}: ${w?.length ? `wgrane ${w.join(", ")}` : m?.obowiazkowy === false ? "brak, opcjonalny" : "**BRAK**"}`;
  };
  const hook = lista(P?.hooki).find((h) => h?.wybrany) || lista(P?.hooki)[0];
  const L = [`# Karta reżyserska: ${jedna(P?.profil?.temat || P?.profil?.pomysl || "rolka")}`, "",
    "Wygenerowana przez `npm run karta` ze scenariusza, planu montażu i nagrań. Kąt, hook, kolejność scen i CTA są przyjęte. Zasady: `.claude/skills/rolki-beauty/references/tryb-scenariusza.md`.", ""];
  if (hook?.tekst) L.push(`**Hook:** „${jedna(hook.tekst)}”${hook.mowisz ? `, mówi: „${jedna(hook.mowisz)}”` : ""}${hook.wizual ? `. Obraz: ${jedna(hook.wizual)}` : ""}${hook.dzwiek ? `. Dźwięk: ${jedna(hook.dzwiek)}` : ""}`, "");

  L.push("## Plan montażu");
  if (plan) {
    L.push(`- Koncepcja: ${jedna(plan.koncepcja)}`, `- Styl: ${plan.montaz?.przyjety ? plan.montaz.id : `${plan.montaz?.obecny || "reklamowy"} (propozycja ${plan.montaz?.id} nieprzyjęta)`}${plan.montaz?.powod ? `, ${jedna(plan.montaz.powod)}` : ""}`);
    const ef = lista(plan.efekty).filter((e) => e.przyjety);
    if (ef.length) L.push(`- Efekty: ${ef.map((e) => `${e.id} ${e.uzyj ? "tak" : "nie"}`).join(", ")}`);
    for (const n of lista(plan.narzedzia)) L.push(`- Narzędzie ${n.id}: **${n.decyzja}**, ${jedna(n.opis)}${n.zapytanie ? ` (szukaj: „${n.zapytanie}”)` : ""}`);
  } else L.push("- Brak przyjętego doboru (kompozycja/plan-montazu.json). Decyzje bierz z rolka.json i pamięci autopilota.");
  if (rolka) L.push(`- Obecny rolka.json: montaz ${rolka.montaz || "reklamowy"}, napisy ${rolka.napisy?.styl || "domyślne"}, ruch ${rolka.ruch || "z configu"}, efekty włączone: ${Object.entries(rolka.efekty || {}).filter(([, v]) => v === true).map(([k]) => k).join(", ") || "brak"}`);
  L.push("");

  L.push("## Sceny");
  lista(P?.scenariusz).forEach((s, i) => {
    if (!s) return;
    L.push(`### ${i + 1}. ${s1(s.od)}-${s1(s.do)} s${s.rola ? ` · ${s.rola}` : ""}${s.zablokowany ? " · zablokowana" : ""}`);
    if (s.mowisz) {
      const k = lista(kwestie?.kwestie).find((k) => jedna(k.tekst) === jedna(s.mowisz) || (k.material === s.material && jedna(k.tekst).startsWith(jedna(s.mowisz).slice(0, 20))));
      L.push(`- Mówi: „${jedna(s.mowisz)}”${k?.wybrane ? ` → ${k.wybrane.plik} ${s1(k.wybrane.od)}-${s1(k.wybrane.do)} s${k.recznie ? " (wybór ręczny)" : ""}` : kwestie ? " → **brak nagranego podejścia**" : ""}`);
    }
    if (s.co_widac) L.push(`- Obraz: ${jedna(s.co_widac)}`);
    if (s.material) L.push(`- Materiał: ${opisMat(s.material)}`);
    if (s.przebitka) L.push(`- Przebitka: ${opisMat(s.przebitka)}`);
    if (s.na_ekranie) L.push(`- Na ekranie: „${jedna(s.na_ekranie)}”`);
    if (s.bodziec) L.push(`- Bodziec: ${jedna(s.bodziec)}`);
    const r = s.rezyseria;
    if (r?.koncepcja) L.push(`- Reżyseria: ${jedna(r.koncepcja)}${r.wskazowki ? ` Wskazówki: ${jedna(r.wskazowki)}` : ""}`);
    for (const z of lista(r?.zdarzenia)) {
      const szcz = [z.tekst && `tekst „${jedna(z.tekst)}”`, z.pozycja && `pozycja ${jedna(z.pozycja)}`, z.animacja && `ruch ${jedna(z.animacja)}`, z.synchronizacja && `na sygnał ${jedna(z.synchronizacja)}`, z.material && `materiał ${z.material}`].filter(Boolean).join(", ");
      L.push(`  - [${STAN[z.stan] || z.stan || "propozycja"}] ${s1(z.od)}-${s1(z.do)} s od początku sceny · ${z.typ}: ${jedna(z.opis)}${szcz ? ` (${szcz})` : ""}`, `    czym: ${MAPA_ANIMACJI[z.typ] || MAPA_ANIMACJI.inne}`);
      const sg = z.sugestia_nagrania;
      if (sg?.stan === "przyjeta") L.push(`    nagranie pod efekt „${jedna(sg.tytul)}”: ${lista(sg.ujecia).map((u) => `${u.material ? opisMat(u.material) : "bez materiału"}, ${jedna(u.jak)}`).join("; ")}`);
    }
    L.push("");
  });

  L.push(...sekcjaPrzedmiotow(przedmioty));
  const brak = lista(P?.materialy).filter((m) => m?.obowiazkowy !== false && !wgrane.get(m.id)?.length);
  L.push("## Braki nagrań", brak.length ? brak.map((m) => `- ${m.id} ${m.nazwa_pliku || ""}: ${jedna(m.opis)}`).join("\n") : "- wszystkie obowiązkowe materiały są wgrane", "");
  return L.join("\n");
}

/** Sekcja z mapy przedmiotów (kompozycja/przedmioty.json -> klipy): co SAM 3 widzi w każdym nagraniu i kiedy.
 *  Pojedyncze klatki poniżej 70% pomijane (szum), twarz i dłoń tylko od 80%. */
export function sekcjaPrzedmiotow(przedmioty) {
  const klipy = przedmioty?.klipy || przedmioty;
  if (!klipy || typeof klipy !== "object" || !Object.keys(klipy).length) return [];
  const L = ["## Co widać w nagraniach (mapa przedmiotów SAM 3)", "Czas w sekundach nagrania źródłowego (od/do ujęcia), w nawiasie najwyższa pewność. Efekt na przedmiocie (obiekty-auto, obiekt --x --y) kładź tylko tam, gdzie przedmiot jest widoczny; punkt do kliknięcia jest w kompozycja/przedmioty/<nagranie>.json (x, y w klatce t)."];
  for (const [src, k] of Object.entries(klipy).sort()) {
    const o = lista(k?.odcinki).filter((x) => (x.do > x.od || x.max >= 0.7) && (!["twarz", "dłoń"].includes(x.nazwa) || x.max >= 0.8));
    L.push(`- ${src}: ${o.length ? o.map((x) => `${x.nazwa} ${s1(x.od)}${x.do > x.od ? `-${s1(x.do)}` : ""} s (${Math.round(x.max * 100)}%)`).join(", ") : "żadnego przedmiotu z listy"}`);
  }
  L.push("");
  return L;
}

const czytaj = (p) => { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } };
export function zapiszKarteRezyserska(proj) {
  const P = czytaj(path.join(proj, "scenariusz.json"));
  if (!P?.scenariusz?.length) return null;
  const raw = path.join(proj, "raw");
  const pliki = fs.existsSync(raw) ? fs.readdirSync(raw).filter((n) => !n.startsWith(".") && !/\.(md|czesc)$/i.test(n)) : [];
  const md = kartaRezyserska(P, {
    plan: czytaj(path.join(proj, "kompozycja", "plan-montazu.json")), pliki,
    kwestie: czytaj(path.join(proj, "napisy", "kwestie.json")), rozpoznanie: czytaj(path.join(proj, "kompozycja", "rozpoznanie.json")),
    rolka: czytaj(path.join(proj, "kompozycja", "rolka.json")), przedmioty: czytaj(path.join(proj, "kompozycja", "przedmioty.json")),
  });
  const plik = path.join(proj, "kompozycja", "karta-rezyserska.md");
  fs.mkdirSync(path.dirname(plik), { recursive: true });
  fs.writeFileSync(plik, md);
  return plik;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const { znajdzProjekt } = await import("./lib.mjs");
  try {
    const plik = zapiszKarteRezyserska(znajdzProjekt(process.argv[2]));
    if (!plik) throw new Error("Ta rolka nie ma scenariusza (scenariusz.json).");
    console.log("Zapisano " + path.relative(process.cwd(), plik));
  } catch (e) {
    console.error("✗ BŁĄD: " + e.message);
    process.exitCode = 1;
  }
}
