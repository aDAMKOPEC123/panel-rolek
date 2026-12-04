// Który model Claude do czego (koszt): config.json -> claude_modele { scenariusze, ocena, montaz }.
// Wartość to alias CLI (`claude --model`): "opus" | "sonnet" | "haiku", albo "" = domyślny model z Claude Code.
// scenariusze: pisanie i poprawianie scenariuszy (rozmowa o pomyśle, gotowe pomysły, plan tygodnia, dopracuj, turnieje).
// ocena: recenzentka i sędziny turnieju hooków (osobno, bo zmiana modelu oceny przesuwa skalę punktów).
// montaz: autopilot, asystent, rozpoznawanie nagrań, vlog naturalny (rodzaj vlog-naturalny), reżyseria, dobór i audyt montażu (wszystko inne).
// Zmienna CLAUDE_MODEL_<GRUPA> (np. CLAUDE_MODEL_SCENARIUSZE=haiku) nadpisuje config do testów.
import fs from "node:fs";
import path from "node:path";
import { DANE } from "./lib.mjs";

export const DOMYSLNE_MODELE = { scenariusze: "sonnet", ocena: "sonnet", montaz: "opus" };
export const MODELE_DO_WYBORU = ["opus", "sonnet", "haiku", ""];
const SCENARIUSZE = new Set(["pomysl", "dopracuj", "turniej-scenariuszy", "turniej-hookow", "szybkie-pomysly", "plan-tygodnia", "pomysly-ai", "research-hook", "gabinet"]);
const OCENA = new Set(["recenzent", "ocena", "sedzina"]);

/** Grupa dla rodzaju zadania (ten sam „rodzaj” co w dzienniku kosztów). */
export const grupaModelu = (rodzaj) => (OCENA.has(rodzaj) ? "ocena" : SCENARIUSZE.has(rodzaj) ? "scenariusze" : "montaz");

/** Ustawienia z config.json uzupełnione domyślnymi. */
export function ustawieniaModeli() {
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(path.join(DANE, "config.json"), "utf8")).claude_modele || {}; } catch {}
  const out = {};
  for (const [g, d] of Object.entries(DOMYSLNE_MODELE)) {
    const v = process.env[`CLAUDE_MODEL_${g.toUpperCase()}`] ?? cfg[g];
    out[g] = MODELE_DO_WYBORU.includes(v) ? v : d;
  }
  return out;
}

/** Alias modelu dla rodzaju zadania; "" = bez --model (domyślny model Claude Code). */
export const modelClaude = (rodzaj) => ustawieniaModeli()[grupaModelu(rodzaj)];
