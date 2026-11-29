// Idioma de revisión (español → turco): solo con opciones de desarrollador; el español es siempre el valor por defecto.
import assert from "node:assert/strict";
import fs from "node:fs";
import { translateText } from "../lib/i18n/index.ts";
import { TR as T1, TR_PATTERNS as P1 } from "../lib/i18n/tr.ts";
import { TR_MODULES, TR_PATTERNS_MODULES } from "../lib/i18n/tr-modules.ts";
const TR = { ...T1, ...TR_MODULES }; const TR_PATTERNS = [...P1, ...TR_PATTERNS_MODULES];

let checks = 0;
const test = (name, fn) => { fn(); checks++; console.log("PASS:", name); };

test("One switch: dev options (and Turkish) exist only when the build sets NEXT_PUBLIC_CAPITEL_DEV_OPTIONS=1", () => {
  const cfg = fs.readFileSync("lib/dev-config.ts", "utf8");
  assert.match(cfg, /process\.env\.NEXT_PUBLIC_CAPITEL_DEV_OPTIONS === "1"/);
  const idx = fs.readFileSync("lib/i18n/index.ts", "utf8");
  assert.match(idx, /if \(!DEV_OPTIONS_ENABLED \|\| typeof window === "undefined"\) return "es";/, "Spanish unless dev options");
  assert.match(fs.readFileSync("app/layout.tsx", "utf8"), /\{DEV_OPTIONS_ENABLED && <DevTranslatorMount \/>\}/);
  assert.match(fs.readFileSync("components/capitel/my-account.tsx", "utf8"), /\{DEV_OPTIONS_ENABLED && <DevOptionsMount \/>\}/);
  for (const f of ["components/capitel/nav-config.ts", "components/login.tsx", "components/capitel/home.tsx"]) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /DevOptions|setLang|Türkçe/, `${f} must not expose the language switch`);
});

test("Translation touches only interface text: names, amounts and user data stay as they are", () => {
  for (const s of ["Gabriela Ocampo", "US$ 2.719.000", "₲ 3.850.000.000", "Barrio Boquerón · Ciudad del Este", "Sofía Giménez Benítez", "RES-0004", "luzzo-12"]) assert.equal(translateText(s), null, s);
  assert.equal(translateText("Disponible"), "Müsait");
  assert.equal(translateText("  Reservar "), "  Rezerve et ");
  assert.equal(translateText("Piso 12"), "12. kat");
  assert.equal(translateText("5 u. · 3 disp."), "5 daire · 3 müsait");
  assert.equal(translateText("Contratos firmados · USD"), "İmzalı sözleşmeler · USD");
  assert.equal(translateText("Demo · datos de ejemplo · 15 nov 2026"), "Demo · örnek veriler · 15 Kas 2026");
  assert.equal(translateText("Gabriela Ocampo · Vendida"), "Gabriela Ocampo · Satıldı", "names inside a composed text stay untouched");
});

test("Dictionary is well-formed: no empty or untranslated values, patterns anchored", () => {
  for (const [k, v] of Object.entries(TR)) { assert(v.trim(), k); }
  for (const [re] of TR_PATTERNS) assert(re.source.startsWith("^") && re.source.endsWith("$"), String(re));
  assert(Object.keys(TR).length > 800);
  assert.equal(translateText("faltan 3 días"), "3 gün kaldı");
  assert.equal(translateText("Cobranza 36 %"), "Tahsilat %36");
});

test("Translator never changes form values, storage or logic", () => {
  const src = fs.readFileSync("components/dev/dom-translator.tsx", "utf8");
  assert.match(src, /"INPUT"/); assert.match(src, /"TEXTAREA"/);
  assert.doesNotMatch(src, /localStorage\.setItem|\.value\s*=|act\(/);
});

test("Customer build never bundles the review tools: the flag is fixed at build time and tools load only through it", () => {
  const cfg = fs.readFileSync("next.config.ts", "utf8");
  assert.match(cfg, /NEXT_PUBLIC_CAPITEL_DEV_OPTIONS: process\.env\.NEXT_PUBLIC_CAPITEL_DEV_OPTIONS === "1" \? "1" : "0"/);
  const mount = fs.readFileSync("components/dev/dev-mount.tsx", "utf8");
  assert.equal((mount.match(/process\.env\.NEXT_PUBLIC_CAPITEL_DEV_OPTIONS === "1" \? dynamic\(/g) ?? []).length, 2);
  for (const f of ["app/layout.tsx", "components/capitel/my-account.tsx"]) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /from "@\/components\/dev\/(dom-translator|dev-options)"|from "\.\.\/dev\/(dom-translator|dev-options)"/, f);
});

console.log(`${checks} i18n checks passed.`);
