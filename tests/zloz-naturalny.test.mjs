// zloz w montażu naturalnym: dźwięk mowy jako osobne <audio> na kawałek (25 ms wyciszenia),
// ścieżki 30/31 na przemian, wideo wyciszone, tło z nagrań na 65 bez ambientu (choćby ambient: true w starej rolce).
// Projekt tymczasowy z klipami z ffmpeg (lavfi); bez ffmpeg test się pomija.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const maFfmpeg = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" }).status === 0;

test("zloz naturalny: kawałki mowy z wyciszeniem, ścieżki 30/31, wideo muted, tło na 65 bez ambientu", { skip: !maFfmpeg && "brak ffmpeg", timeout: 180000 }, () => {
  const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "rolki-zloz-nat-"));
  try {
    const firmy = path.join(TMP, "firmy");
    fs.mkdirSync(firmy, { recursive: true });
    const proj = path.join(TMP, "01_PROJEKTY", "2026-12-04_gabinet_test-naturalny");
    for (const d of ["proxy", "kompozycja", "napisy", "audio", "render", "final"]) fs.mkdirSync(path.join(proj, d), { recursive: true });
    fs.writeFileSync(path.join(proj, "brief.md"), "# Test\nkategoria: gabinet\nzgoda na wizerunek: nie dotyczy\n", "utf8");
    // klip mowy: ton 0-6 s (głos), potem 4 s cichego szumu (cisza pomieszczenia do tła)
    const klip = (plik, dl) => {
      const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y",
        "-f", "lavfi", "-i", `color=c=gray:s=1080x1920:r=30:d=${dl}`,
        "-f", "lavfi", "-i", `sine=f=220:d=6:r=48000`,
        "-f", "lavfi", "-i", `anoisesrc=d=${dl}:c=pink:a=0.004:r=48000:seed=3`,
        "-filter_complex", "[1]apad[g];[g][2]amix=inputs=2:duration=shortest:normalize=0[a]",
        "-map", "0:v", "-map", "[a]", "-t", String(dl), "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-ac", "1", plik], { encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
    };
    klip(path.join(proj, "proxy", "M1.mp4"), 12);
    klip(path.join(proj, "proxy", "M2.mp4"), 12);
    const rolka = {
      montaz: "naturalny", format: 12, tytul: "Test",
      ujecia: [
        { src: "proxy/M1.mp4", od: 0.5, do: 4.5, segmenty: [[0.5, 2], [2.5, 4.5]], dzwiek: true, glosnosc: 1, przebitki: [] },
        { src: "proxy/M2.mp4", od: 1, do: 3, segmenty: [[1, 3]], dzwiek: true, glosnosc: 1, przebitki: [] },
      ],
      napisy: { wlacz: false },
      efekty: { ambient: true, tlo_z_nagran: true, zapetlenie: false, wytnij_cisze: false },
    };
    fs.writeFileSync(path.join(proj, "kompozycja", "rolka.json"), JSON.stringify(rolka, null, 2), "utf8");
    const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "zloz.mjs"), proj, "--force"], {
      cwd: ROOT, encoding: "utf8", env: { ...process.env, ROLKI_FIRMY_DIR: firmy, ROLKI_FIRMA: "", FORCE_COLOR: "0" }, timeout: 170000,
    });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    const html = fs.readFileSync(path.join(proj, "kompozycja", "index.html"), "utf8");
    const audio = [...html.matchAll(/<audio\b[^>]*>/g)].map((m) => m[0]);
    const kawalki = audio.filter((a) => /id="dzwiek-ujec-\d+"/.test(a));
    assert.equal(kawalki.length, 3, audio.join("\n"));
    for (const a of kawalki) {
      assert.match(a, /data-fade-in="0\.025"/);
      assert.match(a, /data-fade-out="0\.025"/);
    }
    const sciezki = kawalki.map((a) => a.match(/data-track-index="(\d+)"/)[1]);
    assert.deepEqual(sciezki, ["30", "31", "30"]);
    // wideo bez własnego dźwięku (dźwięk niosą kawałki), bez J-cut „uja”
    const wideo = [...html.matchAll(/<video\b[^>]*>/g)].map((m) => m[0]);
    assert.ok(wideo.length >= 2);
    for (const v of wideo) assert.match(v, /\bmuted\b/);
    assert.ok(!/id="uja/.test(html));
    // tło z nagrań na 65, ambient go nie dubluje
    const tlo = audio.filter((a) => /id="tlo"/.test(a));
    assert.equal(tlo.length, 1, `brak tła z nagrań:\n${r.stdout}`);
    assert.match(tlo[0], /data-track-index="65"/);
    assert.ok(!audio.some((a) => /id="ambient"/.test(a)), "ambient obok tła z nagrań");
  } finally {
    fs.rmSync(TMP, { recursive: true, force: true });
  }
});
