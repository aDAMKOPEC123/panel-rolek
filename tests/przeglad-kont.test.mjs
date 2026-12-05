import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// osobny gabinet w katalogu tymczasowym, żeby nie pisać do prawdziwego banku hooków
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "rolki-konta-"));
process.env.ROLKI_FIRMY_DIR = path.join(TMP, "firmy");
delete process.env.ROLKI_FIRMA;
globalThis.__ROLKI_RZUCAJ = true;
const lib = await import("../scripts/lib.mjs");
const { dodajFirme } = await import("../scripts/firmy.mjs");
lib.ustawFirme(dodajFirme("Test kont"));
const { kontaZTekstu, czyPrzypomniec, zWyniku, doMarkdown, promptPrzegladu, przegladKont, kontaDoPromptu, wczytajPrzeglad, CO_ILE_DNI, MAKS_ROLEK } = await import("../scripts/przeglad-kont.mjs");
const { czytajBank } = await import("../scripts/bank-hookow.mjs");

const ROLKA = { konto: "@Brwi.Studio", link: "https://www.instagram.com/reel/abc", hook: "Przestań tak nakładać krem pod oczy, bo od lat robisz sobie tym krzywdę i nawet o tym nie wiesz", wizual: "zbliżenie na palec",
  wyswietlenia: "120 tys.", srednia_konta: "8 tys.", typ: "błąd", format: "błędy", mechanizm: "Rozpoznanie siebie — przerwany nawyk.",
  budowa: { hook: "zakaz w 1 s", srodek: "pokaz złego ruchu", nagroda: "dobry ruch", cta: "zapisz", dlugosc_s: 14.6 }, ocena: 8, kategoria: "twarz",
  nasza_wersja: { tekst: "Przestań tak *czesać* brwi", mowisz: "Ten ruch rozwala Ci laminację.", wizual: "szczoteczka w kadrze" } };

test("kontaZTekstu: @, linki do profili, przecinki, powtórki, maks. 10", () => {
  assert.deepEqual(kontaZTekstu("@Ala, https://www.instagram.com/ola.k/ ; @ala  https://www.tiktok.com/@kosmo_x?lang=pl"), ["@ala", "@ola.k", "@kosmo_x"]);
  assert.deepEqual(kontaZTekstu(["@a1", "zle konto!", ""]), ["@a1"]);
  assert.equal(kontaZTekstu(Array.from({ length: 15 }, (_, i) => `@konto${i}`)).length, 10);
  assert.deepEqual(kontaZTekstu(undefined), []);
});

test("czyPrzypomniec: tylko z kontami i po 7 dniach", () => {
  const teraz = Date.parse("2026-12-05T12:00:00Z");
  assert.equal(czyPrzypomniec({}, null, teraz), false);
  assert.equal(czyPrzypomniec({ trendy: { konta: ["@a"] } }, null, teraz), true);
  assert.equal(czyPrzypomniec({ trendy: { konta: ["@a"] } }, { data: "2026-12-02T12:00:00Z" }, teraz), false);
  assert.equal(czyPrzypomniec({ trendy: { konta: ["@a"] } }, { data: new Date(teraz - CO_ILE_DNI * 864e5).toISOString() }, teraz), true);
});

test("zWyniku: cytat do 15 słów, krotność, myślniki, zgadnięte linki odrzucone, obietnica z uwagą", () => {
  let n = 0;
  const { wpisy, przeglad } = zWyniku({ rolki: [ROLKA, { ...ROLKA, link: "instagram.com/x", hook: "Drugi", kategoria: "zla", typ: "zly",
    nasza_wersja: { tekst: "Zmarszczki *znikną*", mowisz: "Po 3 zabiegach", wizual: "" } }, { hook: "" }], wzorce: ["Krótko — do 15 s", "Efekt na zawsze"] },
  { teraz: new Date("2026-12-05T10:00:00Z"), koszt: 0.123, losuj: () => `id${++n}` });
  assert.equal(wpisy.length, 2);
  const [a, b] = wpisy;
  assert.equal(a.konto, "@brwi.studio");
  assert.equal(a.hook.split(" ").length, 16); // 15 słów + „…”
  assert.equal(a.krotnosc, 15);
  assert.equal(a.dlugosc, "15 s");
  assert.equal(a.zrodlo, "przeglad-kont");
  assert.ok(!a.mechanizm.includes("—"));
  assert.equal(a.uwaga, undefined);
  assert.equal(b.link, "");
  assert.equal(b.kategoria, "inne");
  assert.equal(b.typ, "ciekawość");
  assert.match(b.uwaga, /obiecuje/);
  assert.deepEqual(przeglad.wzorce, ["Krótko, do 15 s"]);
  assert.equal(przeglad.ile, 2);
  assert.equal(przeglad.koszt_usd, 0.12);
  assert.deepEqual(przeglad.id, ["id1", "id2"]);
  const md = doMarkdown(przeglad, wpisy);
  assert.match(md, /^# Przegląd kont z branży \(2026-12-05\)/);
  assert.match(md, /CTA: zapisz/);
  assert.ok(!md.includes("—"));
});

test("promptPrzegladu: konta, limit rolek, zakaz zgadywania", () => {
  const p = promptPrzegladu("@a „hook” 10 tys.", { konta: ["@a", "@b"], osoba: "Wiktoria" });
  assert.match(p, /@a, @b/);
  assert.match(p, new RegExp(`maks\\. ${MAKS_ROLEK}`));
  assert.match(p, /NIE zgaduj/);
  assert.match(p, /Wiktoria/);
});

test("przegladKont: zapis do banku, konta.json i wzorce w kontekście", async () => {
  const generuj = async (prompt, schemat, o) => { assert.equal(o.rodzaj, "przeglad-kont"); return { dane: { rolki: [ROLKA], wzorce: ["Hook-zakaz w pierwszej sekundzie"] }, koszt: 0.05 }; };
  await assert.rejects(przegladKont("  ", { cfg: {}, generuj }), /Wklej/);
  const { wpisy } = await przegladKont("@brwi.studio hook", { cfg: { trendy: { konta: ["@brwi.studio"] } }, generuj });
  assert.equal(czytajBank().hooki[0].id, wpisy[0].id);
  assert.equal(wczytajPrzeglad().ile, 1);
  assert.match(kontaDoPromptu(), /Hook-zakaz w pierwszej sekundzie/);
  await assert.rejects(przegladKont("coś", { cfg: {}, generuj: async () => ({ dane: { rolki: [], wzorce: [] }, koszt: 0 }) }), /nie rozpoznał/);
});

test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
