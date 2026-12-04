import { test } from "node:test";
import assert from "node:assert/strict";
import { zrodlaPrzebitek } from "../scripts/vlog-naturalny.mjs";

test("zrodlaPrzebitek: okna rolki z zrodlo rolka, import bez uruchamiania komendy", () => {
  const okna = [{ id: "P1", src: "proxy/a.mp4", od: 0, do: 4 }, { id: "P2", src: "proxy/b.mp4", od: 1, do: 3, zrodlo: "inne" }];
  const w = zrodlaPrzebitek("/x", { okna });
  assert.deepEqual(w.map((o) => o.zrodlo), ["rolka", "rolka"]);
  assert.equal(w[0].src, "proxy/a.mp4");
  assert.equal(okna[1].zrodlo, "inne"); // wejście bez zmian
  assert.deepEqual(zrodlaPrzebitek("/x", {}), []);
});
