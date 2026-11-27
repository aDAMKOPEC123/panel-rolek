// Podpowiedzi narzędzi w panelu (dane: S.projekt.podpowiedzi z serwera, reguły: scripts/podpowiedzi.mjs).
// Wspólne dla trybu prostego (prosty.js: „Co dodał Claude”, „Możesz jeszcze”) i zaawansowanego (app.js: przy ujęciach).
// „Dodaj” = POST /api/projekt/<p>/podpowiedz/<id> {tryb} -> zadanie z paskiem; „Nie teraz” = .../pomin.
(function () {
  const pl = (x) => String(Math.round(x * 10) / 10).replace(".", ",");
  const gdzieTxt = (g, tryb) => !g ? "" : tryb === "prosty" ? (g.t != null ? `w ${pl(g.t)} s` : "") : [g.ujecie ? `ujęcie ${g.ujecie}` : "", g.t != null ? `${pl(g.t)} s` : ""].filter(Boolean).join(" · ");

  /** Linia „Teraz: …” (po_co w podpowiedzi myszką). */
  window.liniaTeraz = (teraz, klasa = "pr-teraz") => (teraz?.tekst ? `<p class="${klasa}" title="${esc(teraz.po_co || "")}"><b>Teraz:</b> ${esc(teraz.tekst)} <small class="podpowiedz">${esc(teraz.po_co || "")}</small></p>` : "");

  /** Lista „Możesz jeszcze” / „Pasuje tu”: [{id, ikona, nazwa, gdzie, dlaczego, efekt, czas, wymaga}]. */
  window.htmlPodpowiedzi = (lista, tryb) => `<ul class="pod-lista">${lista.map((p) => `<li class="pod-poz">
      <span class="pod-ikona">${esc(p.ikona || "✨")}</span>
      <div class="pod-opis"><b>${esc(tryb === "prosty" ? String(p.nazwa).replace(/\s*\(.*\)$/, "") : p.nazwa)}</b>${gdzieTxt(p.gdzie, tryb) ? ` <small class="podpowiedz">${esc(gdzieTxt(p.gdzie, tryb))}</small>` : ""}<br>
        <small>${esc(p.dlaczego)}${p.efekt ? `: ${esc(p.efekt)}` : ""}</small></div>
      <div class="pod-akcje">${p.wymaga ? `<button class="btn maly jasny" data-pod-model title="Ten efekt potrzebuje modelu AI">Pobierz model ${esc(p.wymaga.nazwa || "")} (${esc(p.wymaga.rozmiarTxt || "")})</button>`
        : `<button class="btn maly" data-pod-dodaj="${esc(p.id)}" data-pod-nazwa="${esc(p.nazwa)}" data-zadanie title="Potrwa ${esc(p.czas || "chwilę")}">Dodaj <small>${esc(p.czas || "")}</small></button>`}
        <button class="btn maly jasny" data-pod-pomin="${esc(p.id)}">Nie teraz</button></div></li>`).join("")}</ul>`;

  /** Karta „Co dodał Claude”: [{nazwa, gdzie, dlaczego}]. */
  window.htmlDodane = (dodane, tryb) => !dodane?.length ? "" : `<ul class="pod-lista pod-dodane">${dodane.map((d) => `<li>✓ <b>${esc(d.nazwa)}</b>${d.gdzie?.ujecie ? ` <small class="podpowiedz">${tryb === "prosty" ? "" : `ujęcie ${d.gdzie.ujecie}`}</small>` : ""}${d.dlaczego ? `<br><small>${esc(d.dlaczego)}</small>` : ""}</li>`).join("")}</ul>`;

  /** Podpięcie przycisków w elemencie el. */
  window.podepnijPodpowiedzi = (el, tryb, poKliknieciu) => {
    const P = S.projekt;
    el.querySelectorAll("[data-pod-dodaj]").forEach((b) => (b.onclick = async () => {
      try {
        poKliknieciu?.();
        const z = await api(`/api/projekt/${encodeURIComponent(P.nazwa)}/podpowiedz/${encodeURIComponent(b.dataset.podDodaj)}`, { method: "POST", body: { tryb } });
        sledz(z, `Dodaję: ${b.dataset.podNazwa}`, () => odswiezProjekt());
      } catch (e) { blad(e); odswiezProjekt(); }
    }));
    el.querySelectorAll("[data-pod-pomin]").forEach((b) => (b.onclick = async () => {
      try { await api(`/api/projekt/${encodeURIComponent(P.nazwa)}/podpowiedz/${encodeURIComponent(b.dataset.podPomin)}/pomin`, { method: "POST" }); odswiezProjekt(); } catch (e) { blad(e); }
    }));
    el.querySelectorAll("[data-pod-model]").forEach((b) => (b.onclick = () => window.oknoModeli?.()));
    odswiezPrzyciski();
  };
})();
