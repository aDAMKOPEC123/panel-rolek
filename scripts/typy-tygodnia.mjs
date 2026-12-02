// Typy tygodnia dla planowania (plan-tygodnia.mjs, plan-krokowy.mjs, panel: okno planu). Czysty moduł.
// Każdy typ mówi Claude, jak rozłożyć cele i formaty w tygodniu; jest ważniejszy niż ogólne proporcje z promptu planu.
export const TYPY_TYGODNIA = {
  mieszany: {
    nazwa: "Mieszany", ikona: "🎨",
    opis: "Zwykły tydzień: edukacja, wizerunek i oszczędna promocja.",
    zasady: "Łącz edukację i wizerunek z oszczędną promocją: maks. jedna publikacja sprzedażowa w tygodniu, min. jedna naturalna (kulisy, POV).",
  },
  sprzedazowy: {
    nazwa: "Sprzedażowy", ikona: "💰",
    opis: "Wypełnić grafik: zabiegi, efekty, oferta, wolne terminy.",
    zasady: "Cel tygodnia: zapisy. Każda publikacja prowadzi do zabiegu z profilu gabinetu (te z „promuj” najpierw). Ułóż łuk: najpierw problem klientki i efekt (przed/po z „efekt indywidualny”), potem jak wygląda wizyta (zdejmij obawy: ból, czas, cena), na końcu konkretna oferta albo wolne terminy. Do 2-3 publikacji sprzedażowych w tygodniu, ale zawsze z wartością dla widza, nie jak ulotka. CTA: umów się, napisz, link w bio. Ceny tylko z profilu gabinetu.",
  },
  edukacyjny: {
    nazwa: "Edukacyjny", ikona: "📚",
    opis: "Porady, mity, błędy: budowa eksperckości i zapisy rolek.",
    zasady: "Cel tygodnia: zapisy i wysłania. Porady, mity, najczęstsze błędy, „rzeczy, które kosmetolożka chce, żebyś wiedziała”, odpowiedzi na pytania klientek. Zero sprzedaży poza miękkim CTA w jednej publikacji. Każda publikacja uczy jednej konkretnej rzeczy i ma obraz-dowód. CTA: zapisz, wyślij komuś, kto…",
  },
  zasiegowy: {
    nazwa: "Zasięgowy", ikona: "🚀",
    opis: "Nowi widzowie: treści do wysyłania, trendy, POV, humor.",
    zasady: "Cel tygodnia: zasięg u osób, które nie obserwują (wysłania na zasięg). Tematy szerokie i rozpoznawalne („to Ty”), POV, humor z gabinetu, szybkie zaskoczenia, krótkie rolki 7-15 s. Każda ma jeden konkretny powód, żeby wysłać ją jednej osobie. Bez sprzedaży. CTA: wyślij tej, która…",
  },
  zaufanie: {
    nazwa: "Zaufanie i kulisy", ikona: "🤝",
    opis: "Kim jestem, higiena, kulisy, historie klientek.",
    zasady: "Cel tygodnia: zaufanie. Kulisy (przygotowanie stanowiska, higiena, sterylizacja narzędzi), kim jest prowadząca i dlaczego tak pracuje, historia jednej klientki (za zgodą), dzień w gabinecie. Naturalny wygląd, mówione do kamery. Bez sprzedaży. CTA: obserwuj, napisz pytanie.",
  },
  okazja: {
    nazwa: "Pod okazję", ikona: "🎁",
    opis: "Cały tydzień pod najbliższą okazję (święta, walentynki, wesela).",
    zasady: "Cel tygodnia: najbliższa okazja z kalendarza (patrz OKAZJE w kontekście). Łuk: przypomnienie o okazji i problemie (np. „przed świętami”), przygotowanie (co zrobić i kiedy się umówić), voucher albo prezent, ostatnie wolne terminy. Każda publikacja nawiązuje do okazji w hooku albo nagrodzie.",
  },
  premiera: {
    nazwa: "Premiera zabiegu", ikona: "✨",
    opis: "Wprowadzenie nowego albo mniej znanego zabiegu.",
    zasady: "Cel tygodnia: jeden zabieg (wskazany w uwagach, inaczej ten z „promuj” w profilu). Łuk: zajawka i ciekawość (co to jest), edukacja (dla kogo, jak działa, czy boli, ile trwa), proces krok po kroku, efekt („efekt indywidualny”), na końcu zaproszenie na pierwsze terminy. Nazwy sprzętu tłumacz na to, co klientka poczuje i zobaczy.",
  },
};
export const TYP_DOMYSLNY = "mieszany";
export const typTygodnia = (id) => TYPY_TYGODNIA[id] || TYPY_TYGODNIA[TYP_DOMYSLNY];

/** Fragment promptu planu: typ tygodnia (ważniejszy niż ogólne proporcje). */
export function typDoPromptu(id) {
  const t = typTygodnia(id);
  return `TYP TYGODNIA: ${t.nazwa}. ${t.zasady} (Ten typ jest ważniejszy niż ogólne proporcje celów; cel dnia z listy wymaganych publikacji dalej obowiązuje, gdy nie jest „dowolny”.)`;
}
