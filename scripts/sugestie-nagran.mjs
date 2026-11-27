import { slug } from "./lib.mjs";
import { porzadkujRezyserie } from "./rezyseria-montazu.mjs";

export function zapiszDecyzjeONagraniu(dokument, indeks, { zdarzenie, decyzja, wersja }) {
  const scena = dokument?.scenariusz?.[indeks];
  if (!scena || scena.zablokowany) throw new Error("Wybierz odblokowaną scenę.");
  if (!["przyjeta", "pominieta"].includes(decyzja)) throw new Error("Wybierz, co zrobić z sugestią.");
  const aktualna = porzadkujRezyserie([scena])[0];
  if (JSON.stringify(aktualna) !== wersja) throw Object.assign(new Error("Scena się zmieniła. Otwórz jej aktualną wersję."), { status: 409 });
  const z = aktualna.rezyseria?.zdarzenia.find((u) => u.id === zdarzenie), s = z?.sugestia_nagrania;
  if (!s || s.stan !== "propozycja") throw new Error("Ta sugestia nie jest już dostępna do przyjęcia.");
  s.stan = decyzja;
  if (decyzja === "przyjeta") {
    const materialy = dokument.materialy ||= [];
    let numer = 1;
    for (const u of s.ujecia) {
      const powiazany = materialy.find((m) => m?.id === u.material && ["wideo", "mowa", "zblizenie"].includes(m.typ));
      if (powiazany) {
        (powiazany.wskazowki_nagrania ||= []).push({ tytul: s.tytul, opis: u.opis, jak: u.jak, czas_s: u.czas_s });
        continue;
      }
      while (materialy.some((m) => typeof m?.id === "string" && m.id.toUpperCase() === `M${numer}`)) numer++;
      const id = `M${numer++}`;
      const skrot = slug(u.opis).slice(0, 44) || "efekt";
      materialy.push({ id, typ: "wideo", nazwa_pliku: `${id}_wideo_${skrot}`, opis: u.opis, jak: u.jak, czas: `${u.czas_s} s`, obowiazkowy: true, teleprompter: [], do_efektu: s.tytul });
      u.material = id;
    }
    z.stan = "zatwierdzony";
  }
  dokument.scenariusz[indeks] = aktualna;
  return aktualna;
}
