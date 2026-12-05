import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { podmienZrodlo, uwagiUsuwania } from "../scripts/usun-przedmiot.mjs";
import { ruchKlatek, planRife, podmienWydluzenie, PROG_RUCHU } from "../scripts/wydluz.mjs";

const PY = process.platform === "win32" ? "python" : "python3";

test("ruchKlatek: stały obraz 0, zmieniający się powyżej progu", () => {
  const a = new Uint8Array(100).fill(50), b = new Uint8Array(100).fill(60);
  assert.equal(ruchKlatek([a, a, a]), 0);
  assert.equal(ruchKlatek([a]), 0);
  assert.equal(ruchKlatek([a, b, a]), 10);
  assert.ok(ruchKlatek([a, b]) > PROG_RUCHU);
});

test("planRife: do 2 s siła 3, dalej 4, kawałek końca do 1 s", () => {
  assert.deepEqual(planRife(6, 1.5), { K: 3, od: 5.25, do: 6, rampa: 0.25 });
  const p = planRife(6, 3);
  assert.equal(p.K, 4);
  assert.equal(p.od, 5);
  // krótki klip: najwyżej połowa długości
  const k = planRife(1, 2);
  assert.equal(k.od, 0.5);
  assert.ok(k.rampa >= 0 && k.rampa <= 0.25);
});

test("podmienWydluzenie: ujęcie do końca klipu dostaje nowy koniec, środek bez zmian", () => {
  const r = { ujecia: [{ src: "proxy/a.mp4", od: 1, do: 4 }, { src: "proxy/a.mp4", od: 0, do: 2 }, { src: "proxy/a.mp4" }, { src: "proxy/b.mp4", do: 4 }] };
  assert.equal(podmienWydluzenie(r, "proxy/a.mp4", "proxy/a_dl.mp4", 4, 5.5), 3);
  assert.deepEqual(r.ujecia.map((u) => [u.src, u.do]), [["proxy/a_dl.mp4", 5.5], ["proxy/a_dl.mp4", 2], ["proxy/a_dl.mp4", 5.5], ["proxy/b.mp4", 4]]);
});

test("podmienZrodlo: ujęcia i przebitki", () => {
  const r = { ujecia: [{ src: "proxy/a.mp4", przebitki: [{ src: "proxy/a.mp4" }, { src: "proxy/c.mp4" }] }, { src: "proxy/b.mp4" }] };
  assert.equal(podmienZrodlo(r, "proxy/a.mp4", "proxy/a_bez_p1.mp4"), 2);
  assert.equal(r.ujecia[0].src, "proxy/a_bez_p1.mp4");
  assert.equal(r.ujecia[0].przebitki[0].src, "proxy/a_bez_p1.mp4");
  assert.equal(r.ujecia[0].przebitki[1].src, "proxy/c.mp4");
});

test("uwagiUsuwania: kamera z ręki, brak LaMa, słabe pokrycie", () => {
  assert.deepEqual(uwagiUsuwania({ metoda: "plansza", model: "lama" }, 1), []);
  const u = uwagiUsuwania({ metoda: "klatki", model: "opencv" }, 0.5);
  assert.equal(u.length, 3);
  assert.match(u[0], /migotać/);
  assert.ok(!u.join(" ").includes("—"));
});

test("usun_przedmiot.py: statyw, czerwony prostokąt znika (OpenCV, bez modelu)", { timeout: 180000 }, (t) => {
  const ma = spawnSync(PY, ["-c", "import cv2, numpy"], { encoding: "utf8" });
  if (ma.status !== 0) return t.skip("brak Pythona z OpenCV");
  const kat = fs.mkdtempSync(path.join(os.tmpdir(), "usun-test-"));
  try {
    const wej = path.join(kat, "wej.mp4"), npz = path.join(kat, "m.npz"), wyj = path.join(kat, "wyj.mp4"), js = path.join(kat, "w.json");
    // szare tło z łagodnym gradientem i czerwony prostokąt (stoi przez 1 s)
    let r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "gradients=s=1080x1920:c0=0x707070:c1=0x909090:d=1:r=30:speed=0", "-vf", "drawbox=x=400:y=800:w=200:h=300:color=red@1:t=fill,format=yuv420p", "-c:v", "libx264", "-crf", "16", wej], { encoding: "utf8" });
    if (r.status !== 0) return t.skip("ffmpeg bez filtra gradients");
    const gen = `import numpy as np, sys
W, H = 1080, 1920
m = np.zeros((H, W), np.uint8); m[800:1100, 400:600] = 1
pak = np.stack([np.packbits(m, axis=None)] * 30)
np.savez_compressed(sys.argv[1], maski=pak, puste=np.array([], np.int32), od=0.0, fps=30.0, w=W, h=H)`;
    r = spawnSync(PY, ["-c", gen, npz], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    r = spawnSync(PY, ["-X", "utf8", path.join("scripts", "usun_przedmiot.py"), wej, npz, wyj, js], { encoding: "utf8", env: { ...process.env, ROLKI_NARZEDZIA: kat } });
    assert.equal(r.status, 0, r.stderr);
    const w = JSON.parse(fs.readFileSync(js, "utf8"));
    assert.equal(w.metoda, "plansza");
    assert.equal(w.statyw, true);
    assert.equal(w.model, "opencv");
    assert.equal(w.zamalowane, 30);
    // środek dawnego prostokąta: już nie czerwony
    const px = spawnSync("ffmpeg", ["-v", "error", "-ss", "0.5", "-i", wyj, "-frames:v", "1", "-vf", "crop=10:10:495:945", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer" }).stdout;
    const sr = [0, 1, 2].map((c) => px.filter((_, i) => i % 3 === c).reduce((s, v) => s + v, 0) / (px.length / 3));
    assert.ok(sr[0] - sr[1] < 30, `nadal czerwono: ${sr.map(Math.round)}`);
  } finally {
    fs.rmSync(kat, { recursive: true, force: true });
  }
});
