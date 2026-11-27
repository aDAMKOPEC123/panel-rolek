import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

// „Dodaj”, po którym narzędzie nic nie zmieniło: błąd zamiast „Gotowe”, bez składania, podpowiedź trafia do pominiętych.
test("podpowiedz.mjs: pusty krok obiekty-auto kończy się błędem i pomija podpowiedź", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "podpowiedz-"));
  try {
    const K = path.join(d, "kompozycja");
    fs.mkdirSync(K, { recursive: true });
    fs.writeFileSync(path.join(d, "brief.md"), "# Brief\n");
    fs.writeFileSync(path.join(K, "rolka.json"), JSON.stringify({ ujecia: [{ src: "proxy/M4.mp4", od: 0, do: 3 }], sceny: [], efekty: {} }));
    const za = new Date(Date.now() + 5000);
    fs.writeFileSync(path.join(K, ".zloz.json"), JSON.stringify({ slowa: [], ujecia: [{ i: 1, rolka: 0, typ: "wideo", src: "proxy/M4.mp4", start: 0, dur: 3, od: 0, tempo: 1 }] }));
    fs.utimesSync(path.join(K, ".zloz.json"), za, za);
    const kroki = Buffer.from(JSON.stringify([{ typ: "skrypt", skrypt: "obiekty-auto", args: ["--zapisz", "--ujecie", "1"] }])).toString("base64");
    const r = spawnSync(process.execPath, ["scripts/podpowiedz.mjs", d, "--kroki", kroki, "--id", "obiekt:1:4.0"], { encoding: "utf8" });
    assert.notEqual(r.status, 0);
    assert.match(r.stdout + r.stderr, /Nie udało się dodać/);
    assert.doesNotMatch(r.stdout + r.stderr, /Składam rolkę/);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(K, "podpowiedzi.json"), "utf8")).pominiete, ["obiekt:1:4.0"]);
  } finally { fs.rmSync(d, { recursive: true, force: true }); }
});
