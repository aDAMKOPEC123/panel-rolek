// Podpowiedzi narzędzi we właściwym momencie (projekt: docs/superpowers/specs/2026-11-27-podpowiedzi-narzedzi-design.md).
// Czysty moduł (przeglądarka z /lib/podpowiedzi.mjs i Node): reguły na stanie rolki, który serwer składa z plików, które
// już są (rolka.json, .zloz.json, przedmioty.json, raporty skryptów, rozpoznanie, stan modeli). Bez wywołań Claude.
//   podpowiedziRolki(stan, { pominiete }) -> { teraz, dodane, mozesz, nie_pasuje }
//   zastosujZmiany(rolka, zmiany) -> nowa rolka (łatki akcji „Dodaj”)
// Nowa reguła: wpis kiedy/nie_pasuje w scripts/katalog-funkcji.mjs (KIEDY) + funkcja w REGULY niżej + test w tests/.
import { funkcjaPanelu, przedmiotZeSlowa } from "./katalog-funkcji.mjs";

const PROG_MALY = 0.04;      // przedmiot mniejszy niż 4% kadru = warto podjechać kamerą
const DLUGIE_UJECIE = 6;     // s źródła bez mowy = warto przyspieszyć środek
const SILA = { mapa_przedmiotow: 6, obiekt: 5, kamera_na_przedmiot: 4, zajawka: 4, przed_po: 4, tekst_za_postacia: 3, operator: 3, krzywa: 2, gest: 2 };
const WYKLUCZONE_NATURALNY = new Set(["obiekt", "tekst_za_postacia", "gest"]);
const MODEL = { obiekt: "sam2", gest: "dlonie", mapa_przedmiotow: "sam3" };
const STALE = new Set(["twarz", "dłoń", "ekran"]); // przedmioty z mapy, na których nie robimy kamery na przedmiot

const r1 = (x) => Math.round(x * 10) / 10;
const pl = (x) => String(r1(x)).replace(".", ",");
const idPod = (f, u, t) => `${f}:${u ?? "-"}:${t == null ? "-" : r1(t).toFixed(1)}`;
const jestWideo = (src) => /\.(mp4|mov|m4v|webm|mkv)$/i.test(String(src || ""));
const mowaW = (u) => !!(u?.dzwiek || u?.kwestia);
const bazowy = (src) => String(src).replace(/_kolor(\.[^.]+)$/i, "$1");

function odcinkiKlipu(przedmioty, src) {
  const k = przedmioty?.klipy || {};
  return (k[src] || k[bazowy(src)] || {}).odcinki || [];
}

/** Podpowiedź z opisem funkcji z katalogu. */
function pod(funkcja, { ujecie = null, t = null, dlaczego, kroki, czas = "ok. 1 min", efekt }) {
  const f = funkcjaPanelu(funkcja) || { nazwa: funkcja, ikona: "✨", daje: "" };
  return { id: idPod(funkcja, ujecie, t), funkcja, ikona: f.ikona, nazwa: f.nazwa, gdzie: ujecie || t != null ? { ujecie, t } : null,
    dlaczego, efekt: efekt || f.daje, czas, akcja: { kroki }, sila: SILA[funkcja] || 1 };
}
const latka = (zmiany) => ({ typ: "rolka", zmiany });
const skrypt = (nazwa, args = []) => ({ typ: "skrypt", skrypt: nazwa, args });

// ---------- reguły: stan -> lista podpowiedzi ----------
const REGULY = {
  obiekt(s) {
    if (!s.zloz?.slowa || !s.maMape) return [];
    const out = [], uzyte = new Set();
    for (const [slowo, start] of s.zloz.slowa) {
      const p = przedmiotZeSlowa(slowo);
      if (!p) continue;
      // to samo ujęcie co w obiekty-auto: na ekranie w chwili słowa albo do 0,5 s po nim, wygrywa to, które dłużej zostaje
      const zostaje = (x) => x.start + x.dur - Math.max(x.start, start - 0.15);
      const z = (s.zloz.ujecia || []).filter((x) => x.typ === "wideo" && x.start <= start + 0.5 && start < x.start + x.dur).sort((a, b) => zostaje(b) - zostaje(a))[0];
      if (!z || uzyte.has(z.rolka)) continue;
      const u = s.rolka.ujecia?.[z.rolka];
      if (!u || u.obiekty?.length) continue;
      const ts = z.od + (start - z.start) * (z.tempo || 1);
      if (!odcinkiKlipu(s.przedmioty, z.src).some((o) => o.pojecie === p.pojecie && ts >= o.od - 0.5 && ts <= o.do + 0.5)) continue;
      uzyte.add(z.rolka);
      out.push(pod("obiekt", { ujecie: z.rolka + 1, t: start, czas: "ok. 2 min",
        dlaczego: `mówisz „${slowo}” w ${pl(start)} s, a ${p.nazwa} jest wtedy w kadrze`,
        kroki: [skrypt("obiekty-auto", ["--zapisz", "--ujecie", String(z.rolka + 1)])] }));
    }
    return out;
  },
  kamera_na_przedmiot(s) {
    if (!s.maMape) return [];
    const wMowie = new Set((s.zloz?.slowa || []).map(([w]) => przedmiotZeSlowa(w)?.pojecie).filter(Boolean));
    const out = [];
    (s.rolka.ujecia || []).forEach((u, i) => {
      if (!jestWideo(u.src) || u.zoom_na || u.kadr) return;
      const od = Number(u.od || 0), doo = Number(u.do ?? od), tempo = u.tempo || 1;
      const kand = odcinkiKlipu(s.przedmioty, u.src).filter((o) => !STALE.has(o.nazwa) && o.pole != null && o.pole < PROG_MALY && o.do >= od && o.od <= doo)
        .sort((a, b) => (wMowie.has(b.pojecie) ? 1 : 0) - (wMowie.has(a.pojecie) ? 1 : 0) || b.max - a.max)[0];
      if (!kand) return;
      const start = r1(Math.max(0, kand.od - od) / tempo);
      const z = (s.zloz?.ujecia || []).find((x) => x.rolka === i);
      out.push(pod("kamera_na_przedmiot", { ujecie: i + 1, t: z ? z.start + start : null,
        dlaczego: `${kand.nazwa} jest w tym ujęciu, ale mała w kadrze`,
        kroki: [latka([{ sciezka: ["ujecia", i, "zoom_na"], wartosc: { przedmiot: kand.nazwa, start } }])] }));
    });
    return out;
  },
  operator(s) {
    if (s.rolka.efekty?.operator) return [];
    const i = (s.rolka.ujecia || []).findIndex(mowaW);
    if (i < 0) return [];
    return [pod("operator", { dlaczego: "w rolce mówisz do kamery", kroki: [latka([{ sciezka: ["efekty", "operator"], wartosc: true }])] })];
  },
  krzywa(s) {
    const out = [];
    (s.rolka.ujecia || []).forEach((u, i) => {
      if (!jestWideo(u.src) || mowaW(u) || u.krzywa || (u.tempo && u.tempo !== 1) || u.segmenty?.length) return;
      const dl = Number(u.do ?? 0) - Number(u.od || 0);
      if (!(dl > DLUGIE_UJECIE)) return;
      const z = (s.zloz?.ujecia || []).find((x) => x.rolka === i);
      out.push(pod("krzywa", { ujecie: i + 1, t: z ? z.start : null, dlaczego: `to ujęcie trwa ${pl(dl)} s bez mowy`,
        kroki: [latka([{ sciezka: ["ujecia", i, "krzywa"], wartosc: "efekt" }])] }));
    });
    return out;
  },
  zajawka(s) {
    if (s.rolka.efekty?.zajawka || !(s.rolka.ujecia || []).length) return [];
    const maEfekt = (s.rolka.sceny || []).some((x) => x.szablon === "przed-po") || (s.rolka.ujecia || []).some((u) => jestWideo(u.src) && !mowaW(u));
    if (!maEfekt) return [];
    return [pod("zajawka", { dlaczego: "masz ujęcie z efektem, które może otworzyć rolkę", kroki: [latka([{ sciezka: ["efekty", "zajawka"], wartosc: true }])] })];
  },
  przed_po(s) {
    if ((s.rolka.sceny || []).some((x) => x.szablon === "przed-po")) return [];
    const pliki = s.rozpoznanie?.pliki || [];
    const przed = pliki.find((x) => x.przed_po === "przed")?.plik, po = pliki.find((x) => x.przed_po === "po")?.plik;
    if (!przed || !po) return [];
    const koniec = (s.zloz?.ujecia || []).reduce((m, x) => Math.max(m, x.start + x.dur), 0);
    return [pod("przed_po", { dlaczego: "w nagraniach jest stan przed i po zabiegu",
      kroki: [latka([{ sciezka: ["sceny"], dopisz: { szablon: "przed-po", start: r1(Math.max(0, koniec - 3)), czas: 3, dane: { tryb: "wipe", dopisek: "efekt indywidualny" }, media: { przed, po } } }])] })];
  },
  gest(s) {
    return (s.raporty?.gestyAuto?.przejscia || []).filter((g) => {
      const u = s.rolka.ujecia?.[g.ujecie - 1];
      return u && !u.przejscie_recznie && u.przejscie_po !== g.typ;
    }).map((g) => pod("gest", { ujecie: g.ujecie, t: g.t, dlaczego: `${g.powod || "gest dłoni"} na końcu ujęcia`,
      kroki: [skrypt("gesty-auto", ["--zapisz", "--ujecie", String(g.ujecie)])] }));
  },
  tekst_za_postacia(s) {
    const u = s.rolka.ujecia?.[0];
    if (!u || !mowaW(u) || !jestWideo(u.src) || (s.rolka.sceny || []).some((x) => x.szablon === "tekst-za-postacia")) return [];
    const hook = (s.scenariusz?.hooki || []).find((h) => h.wybrany)?.tekst || s.scenariusz?.hooki?.[0]?.tekst || s.rolka.tytul || "";
    if (!hook) return [];
    const base = String(u.src).split("/").pop().replace(/\.[^.]+$/, "");
    const dur = Number(u.do ?? 0) - Number(u.od || 0);
    return [pod("tekst_za_postacia", { ujecie: 1, t: 0, czas: "kilka minut", dlaczego: "rolka zaczyna się od Ciebie mówiącej do kamery",
      kroki: [skrypt("wytnij-tlo", [u.src]), latka([{ sciezka: ["sceny"], dopisz: { szablon: "tekst-za-postacia", start: 0, czas: r1(Math.min(2.5, dur || 2.5)), dane: { tekst: hook }, media: { tlo: u.src, wyciete: `wyciete/${base}.webm` } } }])] })];
  },
  mapa_przedmiotow(s) {
    if (s.maMape) return [];
    const teksty = [...(s.zloz?.slowa || []).map(([w]) => w), ...JSON.stringify(s.scenariusz || "").split(/[^\p{L}]+/u)];
    if (!teksty.some((w) => przedmiotZeSlowa(w))) return [];
    return [pod("mapa_przedmiotow", { czas: s.maKarte ? "ok. 2 min" : "kilka minut", dlaczego: "w rolce mówisz o przedmiotach, a nagrania nie są jeszcze sprawdzone",
      kroki: [skrypt("mapa-przedmiotow", [])] })];
  },
};

function teraz(s) {
  const pola = s.pola || {}, pliki = s.pliki || {};
  const ujecia = s.rolka?.ujecia || [];
  if (!(pliki.raw || []).length) return { tekst: "Wgraj nagrania z telefonu albo komputera.", po_co: "Z nich Claude złoży rolkę." };
  if (s.trwaZadanie) return { tekst: "Claude pracuje nad rolką, poczekaj na wynik.", po_co: "W tym czasie nie zmieniaj rolki, żeby zmiany się nie nadpisały." };
  if (!ujecia.length) return { tekst: "Kliknij „Zmontuj z Claude”.", po_co: "Claude obejrzy nagrania, zada kilka pytań i ułoży rolkę." };
  if (/^tak/i.test(pola["twarz klientki w kadrze"] || "") && !/^tak/i.test(pola["zgoda na wizerunek"] || ""))
    return { tekst: "Zaznacz, czy klientka zgodziła się na pokazanie twarzy.", po_co: "Bez zgody nie zrobisz wersji końcowej." };
  const ost = (l) => (l || []).reduce((m, f) => Math.max(m, Date.parse(f.data) || 0), 0);
  const zmiana = Date.parse(s.rolkaZmiana || 0) || 0;
  if (!ost(pliki.render) || ost(pliki.render) < zmiana) return { tekst: "Zrób wersję roboczą i obejrzyj rolkę.", po_co: "Na podglądzie zobaczysz, co poprawić, zanim powstanie wersja końcowa." };
  const status = pola.status || "";
  if (/opublikowana/i.test(status)) return { tekst: "Po tygodniu sprawdź wyniki rolki.", po_co: "Z wyników panel uczy się, co działa na Twoje konto." };
  if (ost(pliki.final) && ost(pliki.final) >= zmiana) return { tekst: "Pobierz film, skopiuj opis i opublikuj.", po_co: "Rolka jest gotowa." };
  return { tekst: "Obejrzyj wersję roboczą, popraw, co trzeba, i zrób wersję końcową.", po_co: "Wersja końcowa ma pełną jakość i przechodzi kontrolę przed publikacją." };
}

function dodane(s) {
  const out = [], klucz = new Set();
  const dodaj = (nazwa, ujecie, dlaczego = "") => { const k = `${nazwa}|${ujecie ?? ""}`; if (klucz.has(k)) return; klucz.add(k); out.push({ nazwa, gdzie: ujecie ? { ujecie } : null, dlaczego }); };
  for (const z of s.zmianyClaude || []) dodaj(z.opis, z.ujecie ?? null);
  (s.rolka?.ujecia || []).forEach((u, i) => {
    for (const o of u.obiekty || []) if (o.auto) dodaj(`Efekt na przedmiocie (${o.efekt})`, i + 1, "pada nazwa przedmiotu, a widać go w kadrze");
    for (const x of u.sledzenie || []) if (x.auto === "gesty") dodaj("Ozdoba za palcem", i + 1, "wskazujesz palcem");
    if (u.przejscie_ai && !u.przejscie_recznie) dodaj(`Przejście: ${u.przejscie_ai.przejscie}`, i + 1, u.przejscie_ai.powod || "");
  });
  return out;
}

export function podpowiedziRolki(s, { pominiete = [] } = {}) {
  const pomin = new Set(pominiete);
  const naturalny = s.rolka?.montaz === "naturalny";
  const modele = new Map((s.modele || []).map((m) => [m.id, m]));
  let mozesz = [];
  const nie_pasuje = {};
  for (const [f, regula] of Object.entries(REGULY)) {
    const lista = naturalny && WYKLUCZONE_NATURALNY.has(f) ? [] : regula(s);
    if (!lista.length && f !== "mapa_przedmiotow") {
      const opis = funkcjaPanelu(f);
      if (opis?.nie_pasuje) nie_pasuje[f] = { powod: opis.nie_pasuje, co_nagrac: opis.nagraj || "" };
    }
    for (const p of lista) {
      if (pomin.has(p.id)) continue;
      const m = MODEL[f] && modele.get(MODEL[f]);
      if (m && m.stan !== "jest") p.wymaga = { model: m.id, nazwa: m.nazwa, rozmiarTxt: m.rozmiarTxt };
      mozesz.push(p);
    }
  }
  mozesz.sort((a, b) => b.sila - a.sila || (a.gdzie?.t ?? 999) - (b.gdzie?.t ?? 999));
  return { teraz: teraz(s), dodane: dodane(s), mozesz, nie_pasuje };
}

/** Łatki akcji: [{ sciezka: [...], wartosc } | { sciezka: [...], dopisz }]. Nie zmienia oryginału. */
export function zastosujZmiany(rolka, zmiany) {
  const r = JSON.parse(JSON.stringify(rolka || {}));
  for (const z of zmiany || []) {
    const sc = z.sciezka || [];
    let o = r;
    for (let i = 0; i < sc.length - 1; i++) {
      const k = sc[i];
      if (typeof k === "number") {
        if (!Array.isArray(o) || !o[k]) throw new Error("Nie ma takiego miejsca w rolce (podpowiedź nieaktualna).");
        o = o[k];
      } else {
        if (o[k] == null) o[k] = typeof sc[i + 1] === "number" ? [] : {};
        o = o[k];
      }
    }
    const ost = sc[sc.length - 1];
    if (typeof ost === "number" && (!Array.isArray(o) || o[ost] === undefined)) throw new Error("Nie ma takiego miejsca w rolce (podpowiedź nieaktualna).");
    if ("dopisz" in z) {
      if (!Array.isArray(o[ost])) o[ost] = [];
      o[ost].push(z.dopisz);
    } else o[ost] = z.wartosc;
  }
  return r;
}
