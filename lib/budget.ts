// Presupuesto por proyecto y rubro (etapa 8). Cada costo (certificado, compra o gasto) se imputa a UN rubro y se cuenta
// una sola vez aunque pase por aprobado → pagado. Los montos son en guaraníes (moneda de obra de la demo).
export type BudgetRevision = { date: string; before: number; after: number; reason: string; by: string };
export type BudgetLine = {
  id: string;
  project: string;
  name: string;
  /** Presupuesto inicial y presupuesto vigente aprobado. */
  initial: number;
  current: number;
  /** Costo anterior a la implementación del sistema (ejemplo), incluido en el costo real y en lo pagado. */
  prior: number;
  revisions: BudgetRevision[];
  archived?: boolean;
  example?: boolean;
};

const L = (id: string, name: string, bn: number, priorBn = 0): BudgetLine => ({
  id, project: "luzzo", name, initial: bn * 1e9, current: bn * 1e9, prior: priorBn * 1e9, revisions: [], example: true,
});
/** Rubros de ejemplo de LUZZO: suman el presupuesto (₲ 46.500 M) y el costo anterior (₲ 14.200 M) del proyecto. */
export const SEED_BUDGET: BudgetLine[] = [
  L("RB-01", "Terreno", 6, 6),
  L("RB-02", "Fundaciones y subsuelo", 4, 3.6),
  L("RB-03", "Estructura de hormigón", 12, 3.8),
  L("RB-04", "Mano de obra", 4.5, 0.5),
  L("RB-05", "Materiales generales", 3, 0.3),
  L("RB-06", "Instalaciones eléctricas", 2.6),
  L("RB-07", "Instalaciones sanitarias y mecánicas", 2.4),
  L("RB-08", "Ascensores", 1.8),
  L("RB-09", "Fachada y aberturas", 3.6),
  L("RB-10", "Áreas comunes y amenities", 3.1),
  L("RB-11", "Gastos generales y equipos", 3.5),
];

const RULES: [RegExp, string][] = [
  [/terreno|escritur/i, "Terreno"],
  [/fundaci|subsuelo|pilot|excavaci/i, "Fundaciones y subsuelo"],
  [/estructura|hormig|losa|acero|encofr/i, "Estructura de hormigón"],
  [/mano de obra/i, "Mano de obra"],
  [/el[eé]ctric|tablero/i, "Instalaciones eléctricas"],
  [/sanitari|mec[aá]nic|cañer|agua|desag/i, "Instalaciones sanitarias y mecánicas"],
  [/ascensor/i, "Ascensores"],
  [/fachada|abertura|vidri|alumin|mamposter/i, "Fachada y aberturas"],
  [/piscina|amenit|terraza|quincho|gimnasio|sauna/i, "Áreas comunes y amenities"],
  [/material/i, "Materiales generales"],
  [/alquiler|equipo|flete|general/i, "Gastos generales y equipos"],
];
/** Rubro sugerido para un costo sin imputación explícita (por descripción, proveedor y tipo). */
export function suggestLine(lines: BudgetLine[], r: { project: string; name: string; company: string; description?: string; type: string }) {
  const own = lines.filter((l) => l.project === r.project && !l.archived);
  const text = `${r.description ?? ""} ${r.name} ${r.company}`;
  for (const [re, name] of RULES) if (re.test(text)) {
    const hit = own.find((l) => l.name === name);
    if (hit) return hit.id;
  }
  return own.find((l) => /general/i.test(l.name))?.id ?? own[0]?.id;
}
