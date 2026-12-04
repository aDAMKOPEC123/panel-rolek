// Wybór gabinetu (firmy) przed panelem: lista, „+ Dodaj gabinet”, przełączenie bez restartu serwera.
// API: GET /api/firmy, POST /api/firmy { nazwa, kolor }, POST /api/firmy/wybierz { id } (scripts/firmy.mjs, panel/server.mjs).
// Opis: docs/PANEL.md, sekcja „Wiele gabinetów”. Po przełączeniu strona wczytuje się od nowa (świeży stan panelu dla tej firmy).
"use strict";

const FIRMA_KLUCZ = "rolki-firma-wybrana";

/** Na starcie (app.js): przy 2+ gabinetach pokaż wybór raz na otwarcie karty przeglądarki. true = panel ma poczekać. */
async function wyborFirmyNaStarcie(start) {
  ustawPrzyciskFirmy(start.firma);
  let w;
  try { w = await api("/api/firmy"); } catch { return false; }
  if (w.migracja?.blad) toast(`Nie udało się przenieść danych do gabinetu: ${w.migracja.blad}`, 12000);
  if (sessionStorage.getItem(FIRMA_KLUCZ) === w.aktywna) return false;
  if (w.firmy.length < 2) { if (w.aktywna) sessionStorage.setItem(FIRMA_KLUCZ, w.aktywna); return false; }
  pokazWyborFirmy(w, { naStarcie: true });
  return true;
}

function ustawPrzyciskFirmy(firma) {
  let b = $("#firmaBtn");
  if (!b) {
    b = document.createElement("button");
    b.id = "firmaBtn"; b.className = "opcje-btn firma-btn"; b.title = "Zmień gabinet albo dodaj nowy";
    $("#projektNazwa")?.after(b);
    b.onclick = async () => { try { pokazWyborFirmy(await api("/api/firmy")); } catch (e) { blad(e); } };
  }
  b.textContent = `🏢 ${firma?.nazwa && !/^todo$/i.test(firma.nazwa) ? firma.nazwa : "Gabinet"}`;
}

function zamknijWyborFirmy() { $("#firmy")?.remove(); document.body.classList.remove("wybor-firmy"); }

function pokazWyborFirmy(w, { naStarcie = false } = {}) {
  document.body.classList.add("wybor-firmy");
  let el = $("#firmy");
  if (!el) { el = document.createElement("div"); el.id = "firmy"; document.body.appendChild(el); }
  const migr = w.migracja && !w.migracja.blad ? `<p class="ramka">Dotychczasowe rolki, plany i ustawienia są teraz w gabinecie „${esc(w.migracja.nazwa)}”. Kopia ustawień: <code>${esc(w.migracja.kopia)}</code>.</p>` : "";
  const karta = (f) => `<button class="firma-karta${f.id === w.aktywna ? " aktywna" : ""}" data-firma="${esc(f.id)}" style="--kolor-firmy:${esc(f.kolor)}">
      <span class="firma-znak">${f.logo ? `<img alt="" src="/api/firmy/${encodeURIComponent(f.id)}/logo">` : esc((f.nazwa || "?").trim().charAt(0).toUpperCase())}</span>
      <span class="firma-opis"><b>${esc(f.nazwa)}</b><small>${[f.osoba, f.miasto].filter(Boolean).map(esc).join(" · ") || (f.kreator ? "" : "do uzupełnienia w kreatorze")}</small>
      <small>${f.rolki ? `rolek: ${f.rolki}` : "bez rolek"}${f.id === w.aktywna ? " · otwarty" : ""}</small></span></button>`;
  el.innerHTML = `<div class="firmy-okno">
    <div class="firmy-gora"><h1>Wybierz gabinet</h1>${naStarcie ? "" : `<button class="btn maly jasny" id="firmyZamknij">✕</button>`}</div>
    <p class="kr-lead">Każdy gabinet ma osobne ustawienia, styl, kalendarz, plany i rolki.</p>
    ${migr}
    ${w.pracuje?.length ? `<p class="ramka ostrzezenie">Trwa: ${w.pracuje.map(esc).join(", ")}. Gabinet zmienisz po zakończeniu.</p>` : ""}
    <div class="firmy-lista">${w.firmy.map(karta).join("")}
      <button class="firma-karta dodaj" id="firmaDodaj"><span class="firma-znak">+</span><span class="firma-opis"><b>Dodaj gabinet</b><small>nowy profil, styl i kalendarz</small></span></button></div>
    <form id="firmaNowa" class="firma-nowa ukryte">
      <label>Nazwa gabinetu<input id="firmaNazwa" maxlength="80" required placeholder="np. Studio Urody Ania"></label>
      <label class="firma-kolor">Kolor<input type="color" id="firmaKolor" value="#b07a6e"></label>
      <button class="btn" type="submit">Dodaj i skonfiguruj</button>
    </form>
    <p id="firmyBlad" class="lic-blad"></p></div>`;
  const bladEl = $("#firmyBlad", el);
  $("#firmyZamknij", el)?.addEventListener("click", zamknijWyborFirmy);
  el.querySelectorAll("[data-firma]").forEach((b) => (b.onclick = async () => {
    const id = b.dataset.firma;
    if (id === w.aktywna) { sessionStorage.setItem(FIRMA_KLUCZ, id); if (naStarcie) location.reload(); else zamknijWyborFirmy(); return; }
    b.disabled = true; bladEl.textContent = "";
    try {
      await api("/api/firmy/wybierz", { method: "POST", body: { id } });
      sessionStorage.setItem(FIRMA_KLUCZ, id);
      location.href = "/";
    } catch (e) { bladEl.textContent = e.message; b.disabled = false; }
  }));
  $("#firmaDodaj", el).onclick = () => { $("#firmaNowa", el).classList.remove("ukryte"); $("#firmaNazwa", el).focus(); };
  $("#firmaNowa", el).onsubmit = async (e) => {
    e.preventDefault();
    const nazwa = $("#firmaNazwa", el).value.trim();
    if (!nazwa) return;
    const przycisk = $("#firmaNowa button", el);
    przycisk.disabled = true; bladEl.textContent = "";
    try {
      const r = await api("/api/firmy", { method: "POST", body: { nazwa, kolor: $("#firmaKolor", el).value } });
      sessionStorage.setItem(FIRMA_KLUCZ, r.aktywna);
      location.href = "/"; // nowy gabinet nie ma znacznika kreatora, więc kreator pierwszego uruchomienia otworzy się sam
    } catch (er) { bladEl.textContent = er.message; przycisk.disabled = false; }
  };
}
