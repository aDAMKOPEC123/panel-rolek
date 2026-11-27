// Aktualizacje panelu i modele AI (serwer: /api/aktualizacja, /api/modele; skrypty: scripts/aktualizacje.mjs, scripts/modele.mjs).
// Przy starcie i co 12 h: nowa wersja = pasek u góry „Nowa wersja … [Co nowego] [Zaktualizuj]”. Po aktualizacji serwer
// się zamyka (nowy kod działa po ponownym uruchomieniu), panel czeka, aż wróci, i przeładowuje stronę.
// Po restarcie raz okno „Co nowego” + modele do pobrania. Okno „🧠 Modele AI”: lista z ⚙ Opcje (stan, rozmiar, Pobierz).
(function () {
  const $a = (s, el = document) => el.querySelector(s);
  // „Co nowego” z Markdownu: nagłówki, wypunktowania, akapity (bez HTML z zewnątrz: wszystko przez esc)
  const md = (t) => String(t || "").split(/\r?\n/).map((l) => {
    if (/^#{1,3}\s/.test(l)) return `<h3 style="margin:12px 0 4px">${esc(l.replace(/^#+\s*/, ""))}</h3>`;
    if (/^\s*[-*]\s/.test(l)) return `<li>${esc(l.replace(/^\s*[-*]\s*/, ""))}</li>`;
    return l.trim() ? `<p style="margin:4px 0">${esc(l)}</p>` : "";
  }).join("").replace(/(<li>.*?<\/li>)+/g, (m) => `<ul style="margin:4px 0 8px 18px">${m}</ul>`);
  const MB = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1).replace(".", ",")} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);

  function pasek(s) {
    let p = $a("#pasekAktualizacji");
    if (!s?.nowa) { if (p) p.remove(); return; }
    if (sessionStorage.getItem("aktualizacjaPozniej") === s.dostepna) return;
    if (!p) { p = document.createElement("div"); p.id = "pasekAktualizacji"; document.body.prepend(p); }
    p.style.cssText = "position:sticky;top:0;z-index:50;display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;padding:8px 14px;background:var(--akcent);color:#fff;font-size:14px";
    p.innerHTML = `<span>🎁 Nowa wersja panelu: <b>${esc(s.dostepna)}</b>${s.lokalna ? ` (masz ${esc(s.lokalna)})` : ""}</span><button class="btn maly jasny" id="akCoNowego">Co nowego i aktualizacja</button><button class="btn maly jasny" id="akPozniej" title="Przypomnę przy następnym otwarciu panelu">Później</button>`;
    $a("#akCoNowego", p).onclick = () => oknoAktualizacji(s);
    $a("#akPozniej", p).onclick = () => { sessionStorage.setItem("aktualizacjaPozniej", s.dostepna); p.remove(); };
  }

  function oknoAktualizacji(s) {
    const m = modal(`<h2>Nowa wersja ${esc(s.dostepna)}</h2>
      <div style="max-height:46vh;overflow:auto;margin:8px 0 12px">${md(s.co_nowego) || '<p class="podpowiedz">Poprawki i ulepszenia.</p>'}</div>
      <p class="podpowiedz">Paczka ${MB(s.rozmiar || 0)}, pobierana Twoim kodem licencji. Projekty, nagrania, ustawienia i marka zostają. Poprzednia wersja zostaje w kopii: w razie kłopotu „↶ Wróć do poprzedniej wersji” w ⚙ Opcje.</p>
      <div class="rzad" style="justify-content:flex-end;gap:8px"><button class="btn jasny" id="akAnuluj">Później</button><button class="btn" id="akTeraz">⬇️ Zaktualizuj teraz</button></div>`);
    $a("#akAnuluj", m).onclick = zamknijModal;
    $a("#akTeraz", m).onclick = () => {
      zamknijModal();
      uruchom("aktualizacje", ["--zainstaluj"], { opis: `Aktualizacja panelu do ${s.dostepna}`, po: ({ kod } = {}) => { if (kod === 0) poAktualizacji(s.dostepna); } });
    };
  }

  // Serwer ma już nowe pliki: zamykamy go i czekamy, aż prowadząca uruchomi panel ponownie.
  function poAktualizacji(wersja, cofniecie) {
    modal(`<h2>${cofniecie ? "Przywrócono poprzednią wersję" : `Gotowe: wersja ${esc(wersja)}`}</h2>
      <p>Jeszcze jeden krok: <b>zamknij czarne okno panelu</b> (to, które otworzyło się przy starcie) i <b>uruchom panel ponownie</b> dwuklikiem „Uruchom panel”.</p>
      <p class="podpowiedz" id="akCzekam">Czekam, aż panel wróci… ta strona odświeży się sama.</p>`);
    api("/api/aktualizacja/zamknij", { method: "POST" }).catch(() => {});
    let byl = true;
    const t = setInterval(async () => {
      try {
        const r = await fetch("/api/start", { cache: "no-store" });
        if (r.ok && !byl) { clearInterval(t); location.reload(); }
        if (!r.ok) byl = false;
      } catch { byl = false; }
    }, 3000);
  }

  // Po restarcie: „Co nowego” raz + modele, których brakuje albo mają nowszą wersję
  async function poRestarcie(s) {
    if (!s?.zainstalowano) return;
    let brak = [];
    try { brak = (await api("/api/modele")).modele.filter((x) => x.dostep === "publiczny" && x.stan !== "jest"); } catch {}
    const z = s.zainstalowano;
    const m = modal(`<h2>Co nowego w wersji ${esc(z.na)}</h2>
      <div style="max-height:44vh;overflow:auto;margin:8px 0">${md(z.co_nowego) || "<p>Poprawki i ulepszenia.</p>"}</div>
      ${brak.length ? `<p><b>Nowe funkcje potrzebują modeli AI:</b> ${brak.map((x) => `${esc(x.nazwa)} (${esc(x.rozmiarTxt)})`).join(", ")}.</p>` : ""}
      ${z.pominiete?.length ? `<p class="podpowiedz">Pliki startowe (${esc(z.pominiete.join(", "))}) zmienią się przy aktualizacji z pełnej paczki. Panel działa bez tego.</p>` : ""}
      <div class="rzad" style="justify-content:flex-end;gap:8px">${brak.length ? `<button class="btn jasny" id="akModele">🧠 Pobierz modele</button>` : ""}<button class="btn" id="akOk">OK</button></div>`);
    api("/api/aktualizacja/widziane", { method: "POST" }).catch(() => {});
    $a("#akOk", m).onclick = zamknijModal;
    const b = $a("#akModele", m); if (b) b.onclick = () => oknoModeli();
  }

  async function sprawdz(wymus) {
    let s;
    try { s = await api(`/api/aktualizacja${wymus ? "?wymus=1" : ""}`); } catch { return null; } // bez licencji: 403, cicho
    pasek(s);
    if (!wymus) poRestarcie(s);
    return s;
  }

  // Okno modeli: stan, rozmiar, licencja; publiczne = Pobierz (zadanie z paskiem), reszta = komenda albo instrukcja
  async function oknoModeli() {
    let d;
    try { d = await api("/api/modele"); } catch (e) { return blad(e); }
    const IK = { jest: "✓", brak: "·", nowsza: "↑", niedostepny: "×" };
    const wiersz = (x) => {
      const akcja = x.dostep === "publiczny" && x.stan !== "jest" && x.stan !== "niedostepny" ? `<button class="btn maly" data-pobierz="${esc(x.id)}">${x.stan === "nowsza" ? "↑ Zaktualizuj" : "⬇️ Pobierz"}${x.rozmiarTxt ? ` ${esc(x.rozmiarTxt)}` : ""}</button>`
        : x.stan === "jest" ? `<span class="chip ok">✓ jest</span>`
        : x.dostep === "zgoda" ? `<button class="btn maly jasny" data-instr="${esc(x.id)}">Jak zdobyć</button>`
        : x.komenda ? `<code title="Wpisz w terminalu, w folderze panelu">${esc(x.komenda)}</code>`
        : `<small class="podpowiedz">${esc(x.uwaga || "")}</small>`;
      return `<div class="efekt ${x.stan === "jest" ? "wlaczony" : ""}" style="align-items:center"><span class="efekt-ikona">${IK[x.stan] || "·"}</span><div class="efekt-opis"><b>${esc(x.nazwa)}</b><p>${esc(x.po_co)}${x.uwaga && x.stan !== "jest" && x.dostep === "publiczny" ? ` · ${esc(x.uwaga)}` : ""} · <small>${esc(x.licencja)}</small></p></div>${akcja}</div>`;
    };
    const m = modal(`<h2>🧠 Modele AI</h2><p class="podpowiedz">Modele do efektów dodatkowych. Pobierają się z oficjalnych źródeł i są sprawdzane skrótem. Bez nich panel działa, tylko dana funkcja jest prostsza albo wyłączona.</p>
      <div class="efekty">${d.modele.map(wiersz).join("")}</div>
      <div class="rzad" style="justify-content:flex-end;margin-top:10px"><button class="btn" id="mdOk">Gotowe</button></div>`);
    $a("#mdOk", m).onclick = zamknijModal;
    m.querySelectorAll("[data-pobierz]").forEach((b) => (b.onclick = () => {
      const x = d.modele.find((y) => y.id === b.dataset.pobierz);
      zamknijModal();
      uruchom("modele", ["--pobierz", x.id], { opis: `Pobieranie: ${x.nazwa}`, po: ({ kod } = {}) => { if (kod === 0) { toast(`✓ ${x.nazwa}: gotowe`, 3000); oknoModeli(); } } });
    }));
    m.querySelectorAll("[data-instr]").forEach((b) => (b.onclick = () => {
      const x = d.modele.find((y) => y.id === b.dataset.instr);
      modal(`<h2>${esc(x.nazwa)}</h2><p class="podpowiedz">Autor modelu (${esc(x.licencja)}) wymaga akceptacji warunków, więc panel nie może pobrać go sam.</p><ol>${(x.instrukcja || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ol><div class="rzad" style="justify-content:flex-end"><button class="btn" id="mdWroc">Wróć</button></div>`);
      $a("#mdWroc").onclick = () => oknoModeli();
    }));
  }

  async function oknoWersji() {
    const s = await sprawdz(true) || {};
    const m = modal(`<h2>🔄 Wersja panelu</h2>
      <p>Masz: <b>${esc(s.lokalna || (s.dev ? "wersja deweloperska (Git)" : "starsza paczka"))}</b>${s.dostepna ? ` · najnowsza: <b>${esc(s.dostepna)}</b>` : ""}</p>
      ${!s.wlaczone ? `<p class="podpowiedz">Ta instalacja nie ma ustawionego serwera wydań.</p>` : s.blad ? `<p class="podpowiedz">Nie udało się sprawdzić: ${esc(s.blad)}</p>` : s.nowa ? "" : `<p class="podpowiedz">✓ Masz najnowszą wersję.</p>`}
      <div class="rzad" style="justify-content:flex-end;gap:8px">${s.mozna_cofnac ? `<button class="btn jasny" id="akCofnij">↶ Wróć do poprzedniej wersji</button>` : ""}${s.nowa ? `<button class="btn" id="akNowa">Co nowego i aktualizacja</button>` : ""}<button class="btn jasny" id="akZamknij">Zamknij</button></div>`);
    $a("#akZamknij", m).onclick = zamknijModal;
    const n = $a("#akNowa", m); if (n) n.onclick = () => oknoAktualizacji(s);
    const c = $a("#akCofnij", m);
    if (c) c.onclick = () => { if (!confirm("Wrócić do poprzedniej wersji panelu? Projekty i ustawienia zostają.")) return; zamknijModal(); uruchom("aktualizacje", ["--cofnij"], { opis: "Przywracanie poprzedniej wersji", po: ({ kod } = {}) => { if (kod === 0) poAktualizacji(null, true); } }); };
  }

  window.oknoModeli = oknoModeli;
  window.oknoWersji = oknoWersji;
  setTimeout(() => sprawdz(false), 4000);
  setInterval(() => sprawdz(true), 12 * 60 * 60e3);
})();
