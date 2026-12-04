// Wybór modelu Claude: scenariusze, ocena i montaż osobno (scripts/modele-claude.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { grupaModelu, modelClaude, DOMYSLNE_MODELE } from "../scripts/modele-claude.mjs";

test("rodzaje zadań trafiają do właściwych grup", () => {
  for (const r of ["pomysl", "dopracuj", "turniej-scenariuszy", "turniej-hookow", "szybkie-pomysly", "plan-tygodnia"]) assert.equal(grupaModelu(r), "scenariusze", r);
  for (const r of ["recenzent", "sedzina"]) assert.equal(grupaModelu(r), "ocena", r);
  for (const r of ["autopilot", "asystent", "rozpoznaj", "vlog-naturalny", "rezyseruj", "audyt-autopilota", "cos-nowego"]) assert.equal(grupaModelu(r), "montaz", r);
});

test("domyślnie Sonnet do scenariuszy i oceny, Opus do montażu; zmienna środowiska nadpisuje", () => {
  assert.deepEqual(DOMYSLNE_MODELE, { scenariusze: "sonnet", ocena: "sonnet", montaz: "opus" });
  process.env.CLAUDE_MODEL_SCENARIUSZE = "haiku";
  try { assert.equal(modelClaude("pomysl"), "haiku"); } finally { delete process.env.CLAUDE_MODEL_SCENARIUSZE; }
  process.env.CLAUDE_MODEL_MONTAZ = "cos-zlego";
  try { assert.equal(modelClaude("autopilot"), "opus"); } finally { delete process.env.CLAUDE_MODEL_MONTAZ; }
});
