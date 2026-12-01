// Grupa „Treść” w twardej ocenie (najczęstsze zarzuty recenzentki), dynamika z kryteriami, wybór kątów turnieju.
import test from "node:test";
import assert from "node:assert/strict";
import { ocenScenariusz, ocenaDynamiki, wynikRecenzji, KRYTERIA_HOOKA, ZASADY_SCENARIUSZA } from "../scripts/ocena-scenariusza.mjs";
import { wybierzKaty, moznaPrzepisac, KATY } from "../scripts/turniej-scenariuszy.mjs";

const test_ = (P, id) => ocenScenariusz(P).testy.find((t) => t.id === id);
const dobry = () => ({
  profil: { cel: "sprzedaż", kategoria: "brwi" },
  hooki: [{ tekst: "55 minut i *zero* bólu", mowisz: "Zgadnij, co bolało przy laminacji?", wizual: "makro szczoteczka unosi brwi", typ: "pytanie", wybrany: true }],
  utrzymanie: ["moment do wysłania: wyślij tej, która boi się laminacji"],
  scenariusz: [
    { od: 0, do: 2, rola: "hook", co_widac: "makro szczoteczka unosi brwi", mowisz: "Zgadnij, co bolało przy laminacji?", na_ekranie: "55 minut i *zero* bólu" },
    { od: 2, do: 4.5, rola: "wartosc", co_widac: "zbliżenie na folię na brwiach", mowisz: "Nic. Czujesz tylko lekkie ciepło." },
    { od: 4.5, do: 7, rola: "wartosc", co_widac: "przebitka: nakłada preparat pędzelkiem", mowisz: "Trwa to około pięćdziesięciu minut." },
    { od: 7, do: 9.5, rola: "rehook", co_widac: "zbliżenie: palec przy oku, przekreślenie", mowisz: "Ale jeden błąd po wyjściu psuje efekt." },
    { od: 9.5, do: 12, rola: "nagroda", co_widac: "przed i po w tym samym świetle", na_ekranie: "efekt indywidualny", mowisz: "Tak wygląda po zabiegu." },
    { od: 12, do: 14, rola: "cta", co_widac: "uśmiech, brwi z bliska", mowisz: "Wyślij tej, która się boi." },
  ],
  materialy: [{ id: "M1", teleprompter: ["Zgadnij, co bolało przy laminacji?"] }],
});

test("dobry scenariusz zalicza wszystkie testy treści", () => {
  const o = ocenScenariusz(dobry());
  const zle = o.testy.filter((t) => t.grupa === "tresc" && !t.ok && !t.pominiety).map((t) => `${t.id}: ${t.zle}`);
  assert.deepEqual(zle, []);
  assert.equal(o.grupy.tresc.max, 25);
  assert.equal(o.maks, 125);
});

test("napis hooka powtarzający mowę dostaje karę", () => {
  const P = dobry(); P.hooki[0].tekst = "Co *bolało* przy laminacji?";
  assert.ok(!test_(P, "hook_dubel").ok);
});

test("placeholder w scenariuszu albo teleprompterze = 0 pkt, ale nawiasy w strukturze nie", () => {
  const P = dobry();
  assert.ok(test_(P, "placeholder").ok, "lista w teleprompterze to nie placeholder");
  P.scenariusz[2].mowisz = "Trwa to około [wpisz realny czas] minut.";
  assert.equal(test_(P, "placeholder").pkt, 0);
  const Q = dobry(); Q.materialy[0].teleprompter = [{ kiedy: "hook", tekst: "Kosztuje XX zł" }];
  assert.equal(test_(Q, "placeholder").pkt, 0);
});

test("zapowiedź zaraz po hooku jest błędem", () => {
  const P = dobry(); P.scenariusz[1].mowisz = "Słyszę to prawie przy każdej wizycie.";
  const t = test_(P, "szybka_wartosc");
  assert.ok(!t.ok); assert.deepEqual(t.gdzie, [1]);
});

test("ulotka: „u nas” i nazwy sprzętu, ale nie nazwy świąt", () => {
  const P = dobry(); P.scenariusz[2].mowisz = "U nas robimy to najnowszym sprzętem.";
  assert.ok(!test_(P, "ulotka").ok);
  const Q = dobry(); Q.scenariusz[2].mowisz = "Na przebarwienia Mesopeel, a na blizny Nanocrystal.";
  assert.ok(!test_(Q, "ulotka").ok);
  const R = dobry(); R.scenariusz[2].mowisz = "Do Mikołajek LamiSet jest tańszy.";
  assert.ok(test_(R, "ulotka").ok);
});

test("pokaż, nie mów: wartość tylko do kamery z gestem traci punkty", () => {
  const P = dobry(); P.scenariusz[2].co_widac = "Wiktoria do kamery, pokazuje palcami";
  const t = test_(P, "pokaz");
  assert.ok(t.wynik < 1); assert.deepEqual(t.gdzie, [2]);
});

test("powtórzony napis w dwóch fragmentach", () => {
  const P = dobry(); P.scenariusz[2].na_ekranie = "Bez zalotki"; P.scenariusz[3].na_ekranie = "Bez zalotki";
  assert.ok(!test_(P, "powtorki").ok);
});

test("ograny hook bez zaskoczenia, także z przymiotnikiem („Trzy zimowe błędy”)", () => {
  const P = dobry(); P.hooki[0].mowisz = "Trzy zimowe błędy. Robisz je?"; P.hooki[0].tekst = "Skarpetki nie *wystarczą*";
  assert.ok(!test_(P, "hook_ograny").ok);
});

test("pytania klientki: potrzeba co najmniej dwóch odpowiedzi", () => {
  assert.ok(test_(dobry(), "pytania_klientki").ok);
  const P = dobry();
  P.scenariusz.forEach((w) => { w.mowisz = "Brwi są ważne."; w.na_ekranie = ""; });
  P.utrzymanie = [];
  assert.equal(test_(P, "pytania_klientki").wynik, 0);
});

test("dwa wezwania z „lub” to połowa punktów CTA", () => {
  const P = dobry(); P.scenariusz[5].mowisz = "Wyślij to koleżance lub zadzwoń do mnie.";
  const t = test_(P, "jedno_cta");
  assert.equal(t.wynik, 0.5); assert.match(t.zle, /strony/);
});

test("dynamika: średnia ważona kryteriów, stare recenzje z samą oceną dalej działają", () => {
  assert.equal(ocenaDynamiki({ kryteria: { nowa_informacja: { ocena: 8 }, dowod: { ocena: 6 }, narastanie: { ocena: 5 }, nagroda: { ocena: 9 } } }), 7);
  assert.equal(ocenaDynamiki({ ocena: 6 }), 6);
  const hook = Object.fromEntries(KRYTERIA_HOOKA.map(([k]) => [k, { ocena: 7 }]));
  assert.deepEqual(wynikRecenzji({ hook: { kryteria: hook }, dynamika: { kryteria: { nowa_informacja: { ocena: 8 }, dowod: { ocena: 6 }, narastanie: { ocena: 5 }, nagroda: { ocena: 9 } } } }), { hook: 70, dynamika: 70, wynik: 70 });
});

test("zasady treści dla scenarzystki opisują wszystkie nowe testy", () => {
  for (const s of ["powtarza mowy", "placeholder", "zapowiedź", "u nas", "obraz-dowód", "pytania klientki", "lub"]) assert.ok(ZASADY_SCENARIUSZA.includes(s), s);
});

test("turniej: inne kąty niż typ obecnego hooka, nie przepisuje nagranych ani zablokowanych", () => {
  const k = wybierzKaty({ hooki: [{ typ: "mit", wybrany: true }] }, 3).map(([id]) => id);
  assert.equal(k.length, 3); assert.ok(!k.includes("werdykt"));
  assert.equal(new Set(KATY.map(([id]) => id)).size, KATY.length);
  assert.ok(moznaPrzepisac(dobry()));
  const Z = dobry(); Z.scenariusz[1].zablokowany = true; assert.ok(!moznaPrzepisac(Z));
  const N = dobry(); N.materialy[0].pliki = ["raw/M1.mov"]; assert.ok(!moznaPrzepisac(N));
});

test("recenzja z wysyłką: 60% hook, 25% dynamika, 15% wysyłka; bez wysyłki stary wzór", async () => {
  const { WAGI_RECENZJI, WIEDZA_INSTAGRAMA } = await import("../scripts/ocena-scenariusza.mjs");
  const hook = Object.fromEntries(KRYTERIA_HOOKA.map(([k]) => [k, { ocena: 8 }]));
  const dyn = { kryteria: { nowa_informacja: { ocena: 8 }, dowod: { ocena: 8 }, narastanie: { ocena: 8 }, nagroda: { ocena: 8 } } };
  assert.deepEqual(wynikRecenzji({ hook: { kryteria: hook }, dynamika: dyn, wysylka: { ocena: 6 } }), { hook: 80, dynamika: 80, wysylka: 60, wynik: 77 });
  assert.equal(wynikRecenzji({ hook: { kryteria: hook }, dynamika: dyn }).wynik, 80);
  assert.equal(WAGI_RECENZJI.hook + WAGI_RECENZJI.dynamika + WAGI_RECENZJI.wysylka, 1);
  assert.match(WIEDZA_INSTAGRAMA, /wysłania/i);
});
