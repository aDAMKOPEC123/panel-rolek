// Cloudflare Worker: wydania Panelu rolek. Paczka do pobrania tylko z ważnym kodem licencji.
//   GET  /wydanie.json  -> podpisany opis najnowszego wydania (publiczny: wersja, co nowego, skrót paczki)
//   POST /pobierz       -> { kod, wersja } -> ZIP z R2 (wydania/<wersja>.zip), gdy kod jest na liście i nie jest unieważniony
// Lista licencji: R2 licencje.json { kody: [hex], uniewaznione: [hex] }, hex = HMAC-SHA256(PIEPRZ, kod bez ROLKI i myślników).
// PIEPRZ to sekret Workera (npx wrangler secret put PIEPRZ), znany tylko autorowi: z listy nie da się odtworzyć kodów,
// a skróty scrypt z aplikacji (licencja/kody.json, jest w każdej paczce) nie otwierają pobierania.
// HMAC zamiast scrypt: darmowy plan Workers ma 10 ms procesora na zapytanie, scrypt aplikacji trwa ok. 50-100 ms.
// Kody mają 60 bitów losowości, więc zgadywanie nie ma sensu; limit 20 prób na minutę z jednego adresu i tak jest.

const WERSJA = /^\d{4}\.\d{2}\.\d{2}(?:\.\d{1,3})?$/;
const normalizuj = (kod) => String(kod || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^ROLKI/, "");
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...h } });

let licencje = null; // { czas, kody: Set, uniewaznione: Set }
async function listaLicencji(env) {
  if (licencje && Date.now() - licencje.czas < 60e3) return licencje;
  const o = await env.WYDANIA.get("licencje.json");
  const j = o ? await o.json() : { kody: [], uniewaznione: [] };
  licencje = { czas: Date.now(), kody: new Set(j.kody || []), uniewaznione: new Set(j.uniewaznione || []) };
  return licencje;
}

async function hmac(pieprz, tekst) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(pieprz), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(tekst));
  return [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const proby = new Map(); // adres -> [czasy] (w obrębie jednej instancji Workera)
function zaDuzo(ip) {
  const t = Date.now(), l = (proby.get(ip) || []).filter((x) => t - x < 60e3);
  l.push(t);
  proby.set(ip, l);
  if (proby.size > 5000) proby.clear();
  return l.length > 20;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "GET" && url.pathname === "/wydanie.json") {
      const o = await env.WYDANIA.get("wydanie.json");
      if (!o) return json({ blad: "Brak wydania." }, 404);
      return new Response(o.body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300" } });
    }
    if (req.method === "POST" && url.pathname === "/pobierz") {
      const ip = req.headers.get("CF-Connecting-IP") || "?";
      if (zaDuzo(ip)) return json({ blad: "Za dużo prób. Spróbuj za minutę." }, 429);
      let b = {};
      try { b = await req.json(); } catch {}
      const n = normalizuj(b.kod);
      if (n.length !== 12 || !WERSJA.test(String(b.wersja || ""))) return json({ blad: "Brak kodu licencji albo wersji." }, 400);
      if (!env.PIEPRZ) return json({ blad: "Serwer wydań nie jest skonfigurowany (brak sekretu PIEPRZ)." }, 500);
      const L = await listaLicencji(env), h = await hmac(env.PIEPRZ, n);
      if (!L.kody.has(h) || L.uniewaznione.has(h)) {
        console.log(JSON.stringify({ zdarzenie: "odmowa", koncowka: n.slice(8), wersja: b.wersja }));
        return json({ blad: "Ten kod licencji nie uprawnia do pobrania aktualizacji. Napisz do autora panelu." }, 403);
      }
      const o = await env.WYDANIA.get(`wydania/${b.wersja}.zip`);
      if (!o) return json({ blad: `Nie ma paczki ${b.wersja}.` }, 404);
      console.log(JSON.stringify({ zdarzenie: "pobranie", koncowka: n.slice(8), wersja: b.wersja }));
      return new Response(o.body, { headers: { "Content-Type": "application/zip", "Content-Length": String(o.size), "Content-Disposition": `attachment; filename="panel-rolek-${b.wersja}.zip"`, "Cache-Control": "no-store" } });
    }
    if (req.method === "GET" && url.pathname === "/") return new Response("Panel rolek: serwer wydań. Aktualizacje pobiera sam panel.", { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    return json({ blad: "Nie ma takiej ścieżki." }, 404);
  },
};
