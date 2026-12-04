import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { przeliczSlowa, znajdzLektora, zakresLektora, argumentyCiecia, GRAF_MAX } from "../scripts/lektor-czasy.mjs";
const S = (text, start, end) => ({ text, start, end });

test("argumentyCiecia: graf wprost po -filter_complex, nigdy składnia -/ (ffmpeg < 7)", () => {
  const a = argumentyCiecia("we.wav", [[0.1, 1.2], [1.5, 2.0]], "wy.wav");
  const i = a.indexOf("-filter_complex");
  assert.ok(i > 0);
  assert.ok(!a.some((x) => String(x).startsWith("-/")));
  assert.ok(a[i + 1].includes("atrim=start=0.1:end=1.2") && a[i + 1].endsWith("concat=n=2:v=0:a=1[o]"));
  assert.ok(a[i + 1].includes("afade=t=out:st=1.075:d=0.025"));
  assert.deepEqual(a.slice(0, 2), ["-i", "we.wav"]);
  assert.equal(a[a.length - 1], "wy.wav");
});

test("argumentyCiecia: za długi graf (limit wiersza poleceń Windows) = czytelny błąd", () => {
  const seg = Array.from({ length: 400 }, (_, i) => [i * 2 + 0.123, i * 2 + 1.456]);
  assert.throws(() => argumentyCiecia("we.wav", seg, "wy.wav"), /za dużo kawałków/);
  const ok = Array.from({ length: 200 }, (_, i) => [i * 2 + 0.123, i * 2 + 1.456]);
  assert.ok(argumentyCiecia("we.wav", ok, "wy.wav")[3].length <= GRAF_MAX);
});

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

test("zakresLektora: zapas przed pierwszym i po ostatnim słowie", () => {
  assert.deepEqual(zakresLektora([S("a", 4.5, 5), S("b", 29, 30)], 31), { od: 4.35, do: 30.3 });
  assert.deepEqual(zakresLektora([S("a", 0.05, 1), S("b", 29, 30.9)], 31), { od: 0, do: 31 });
  assert.deepEqual(zakresLektora([], 12), { od: 0, do: 12 });
});
test("przeliczSlowa: segment zaczynający się od 4,35 daje pierwsze słowo na 0,13", () => {
  const w = przeliczSlowa([S("a", 4.5, 5), S("b", 6, 6.5)], [[4.35, 7]]);
  assert.deepEqual([w[0].start, w[1].start], [0.15, 1.65]);
});

test("znajdzLektora: kopie lektor.poprzedni-* nie są brane za lektora", () => {
  const d = tmp();
  dotknij(path.join(d, "audio", "lektor.poprzedni-20261204-120000.webm"));
  dotknij(path.join(d, "audio", "lektor.poprzedni.webm"));
  assert.equal(znajdzLektora(d), null);
  dotknij(path.join(d, "audio", "lektor.webm"));
  assert.equal(znajdzLektora(d), "audio/lektor.webm");
});
