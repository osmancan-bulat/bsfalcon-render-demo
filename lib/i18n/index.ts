// Idioma de la interfaz. El español es el idioma del producto y el valor por defecto; el turco es solo un idioma de
// revisión interna, disponible únicamente con las opciones de desarrollador (lib/dev-config). El idioma no interviene
// en cálculos, registros, permisos ni flujos: solo cambia los textos que se muestran.
//
// Uso en código nuevo: t("Texto en español") — el texto español es la clave; la traducción vive en lib/i18n/tr.ts.
// Los componentes existentes se traducen en pantalla con el mismo diccionario (components/dev/dom-translator.tsx).
import { DEV_OPTIONS_ENABLED } from "../dev-config.ts";
import { TR as TR_BASE, TR_PATTERNS as P_BASE, TR_MONTHS, FULL_MONTHS } from "./tr.ts";
import { TR_MODULES, TR_PATTERNS_MODULES } from "./tr-modules.ts";
import { TR_SALES, TR_PATTERNS_SALES } from "./tr-sales.ts";

const TR: Record<string, string> = { ...TR_BASE, ...TR_MODULES, ...TR_SALES };
const TR_PATTERNS = [...TR_PATTERNS_SALES, ...P_BASE, ...TR_PATTERNS_MODULES];

export type Lang = "es" | "tr";
export const LANG_KEY = "capitel-dev-lang";

export function getLang(): Lang {
  if (!DEV_OPTIONS_ENABLED || typeof window === "undefined") return "es";
  try {
    return localStorage.getItem(LANG_KEY) === "tr" ? "tr" : "es";
  } catch {
    return "es";
  }
}
export function setLang(l: Lang) {
  if (!DEV_OPTIONS_ENABLED) return;
  try {
    if (l === "es") localStorage.removeItem(LANG_KEY);
    else localStorage.setItem(LANG_KEY, l);
  } catch {}
}

const segment = (s: string): string | null => {
  const hit = TR[s];
  if (hit !== undefined) return hit;
  for (const [re, out] of TR_PATTERNS) if (re.test(s)) return s.replace(re, out);
  if (s.endsWith(":") && TR[s.slice(0, -1)] !== undefined) return TR[s.slice(0, -1)] + ":";
  if (s.endsWith(".") && TR[s.slice(0, -1)] !== undefined) return TR[s.slice(0, -1)] + ".";
  // "Texto (ejemplo)": se traduce el texto y la marca de ejemplo
  const ex = /^(.+) \(ejemplo\)$/.exec(s);
  if (ex) { const inner = segment(ex[1]); return `${inner ?? ex[1]} (örnek)`; }
  return null;
};
const months = (s: string) => s.replace(/\((enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\)/g, (_, m) => `(${FULL_MONTHS[m]})`).replace(/\b(\d{1,2}) (ene|feb|mar|abr|may|jun|jul|ago|sep|sept|oct|nov|dic)\b/g, (_, d, m) => `${d} ${TR_MONTHS[m] ?? m}`);

/** Traduce un texto completo de la interfaz al turco; devuelve null si no hay traducción (queda en español). */
export function translateText(raw: string): string | null {
  const core = raw.trim();
  if (!core || !/[A-Za-zÁÉÍÓÚáéíóúñÑ]/.test(core)) return null;
  let out = segment(core);
  if (out === null && core.includes(" · ")) {
    const parts = core.split(" · ");
    const tr = parts.map((p) => segment(p.trim()) ?? p);
    if (tr.some((x, i) => x !== parts[i])) out = tr.join(" · ");
  }
  if (out === null) {
    const m = months(core);
    if (m !== core) out = m;
  } else out = months(out);
  if (out === null || out === core) return null;
  const lead = raw.slice(0, raw.length - raw.trimStart().length);
  const trail = raw.slice(raw.trimEnd().length);
  return lead + out + trail;
}

/** Para código nuevo: devuelve el texto en el idioma activo (español si no hay traducción). */
export function t(es: string): string {
  if (getLang() !== "tr") return es;
  return translateText(es) ?? es;
}
