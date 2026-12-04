import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { przeliczSlowa, znajdzLektora } from "../scripts/lektor-czasy.mjs";
const S = (text, start, end) => ({ text, start, end });

test("przeliczSlowa: wycięte słowa wypadają, czasy przesunięte o wycięte odcinki", () => {
  const w = przeliczSlowa([S("a", 0.2, 0.5), S("b", 1.2, 1.5), S("c", 2.2, 2.6)], [[0, 1], [2, 3]]);
  assert.equal(w.length, 2);
  assert.deepEqual([w[0].text, w[0].start, w[0].end], ["a", 0.2, 0.5]);
  assert.deepEqual([w[1].text, w[1].start, w[1].end], ["c", 1.2, 1.6]);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "lektor-"));
const dotknij = (p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, ""); };

test("znajdzLektora: proxy/L1_*", () => {
  const d = tmp(); dotknij(path.join(d, "proxy", "L1_lektor.mp4"));
  assert.equal(znajdzLektora(d), "proxy/L1_lektor.mp4");
});
test("znajdzLektora: audio/lektor.* ma pierwszeństwo", () => {
  const d = tmp(); dotknij(path.join(d, "proxy", "L1_lektor.mp4")); dotknij(path.join(d, "audio", "lektor.webm"));
  assert.equal(znajdzLektora(d), "audio/lektor.webm");
});
test("znajdzLektora: voiceover.src z rolka.json przed proxy", () => {
  const d = tmp(); dotknij(path.join(d, "proxy", "L1_lektor.mp4")); dotknij(path.join(d, "audio", "inny.wav"));
  fs.mkdirSync(path.join(d, "kompozycja")); fs.writeFileSync(path.join(d, "kompozycja", "rolka.json"), JSON.stringify({ voiceover: { src: "audio/inny.wav" } }));
  assert.equal(znajdzLektora(d), "audio/inny.wav");
});
test("znajdzLektora: nic nie ma", () => assert.equal(znajdzLektora(tmp()), null));
