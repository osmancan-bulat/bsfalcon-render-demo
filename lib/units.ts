// Inventario de unidades — Grupo Capitel Urbano · LUZZO (Barrio Boquerón, Ciudad del Este).
// VERIFICADO (grupocapitelurbano.com.py y brochure oficial, consulta 28 nov 2026): 13 niveles, 60 departamentos
// (40 de 2 dormitorios y 20 de 1 dormitorio), 60 cocheras, tipologías de 47 m² (1 dormitorio, 1 baño) y
// 81 m² (2 dormitorios, 2 baños).
// DATOS DE DEMOSTRACIÓN: la distribución por piso, la numeración de unidades y cocheras, la orientación y los
// precios de lista (referencias de avisos inmobiliarios ~US$ 82.000 y ~US$ 141.750, no son lista oficial).
export type Unit = {
  id: string;
  project: string;
  no: number;
  label: string;
  block: string;
  floor: number;
  floorLabel: string;
  type: string;
  gross: number;
  net: number;
  facade: string;
  corner: boolean;
  /** Precio de lista referencial (USD). */
  listPrice: number;
  /** Cochera asignada (numeración de demostración). Desde la versión de inventario, las cocheras son registros propios
   *  (lib/inventory-model); este campo solo se usa para migrar las asignaciones existentes. */
  parking?: string;
  /** Moneda del precio de lista (por defecto USD). */
  currency?: "USD" | "PYG";
  /** Unidad archivada (no se borra: conserva su historial). */
  archived?: boolean;
};

const round50 = (n: number) => Math.round(n / 50) * 50;
export const floorLabel = (f: number) => (f === 0 ? "Planta baja" : f < 0 ? `Subsuelo ${-f}` : `Piso ${f}`);

/** Tipologías oficiales de LUZZO. */
export const LUZZO_TYPES = {
  "1D": { type: "1 dormitorio", gross: 47, baths: 1, base: 82000, plan: "/images/capitel/planta-1hab.webp", photos: ["/images/capitel/sala-1hab.webp", "/images/capitel/hab-1hab.webp", "/images/capitel/apto-1dorm-1.webp"] },
  "2D": { type: "2 dormitorios", gross: 81, baths: 2, base: 141750, plan: "/images/capitel/planta-2hab.webp", photos: ["/images/capitel/sala-2hab.webp", "/images/capitel/hab-2hab.webp", "/images/capitel/apto-2dorm-1.webp"] },
} as const;
export const typologyOf = (u: Pick<Unit, "type">) => (u.type.startsWith("1") ? LUZZO_TYPES["1D"] : LUZZO_TYPES["2D"]);

/**
 * LUZZO: pisos 1 a 12 con 5 unidades (A–E) — distribución de demostración. Pisos 1–8: A y E de 1 dormitorio;
 * pisos 9–12: solo A de 1 dormitorio. Total 20 × 1D + 40 × 2D = 60 (coincide con lo publicado).
 */
function luzzoUnit(no: number): Unit {
  const floor = 1 + Math.floor((no - 1) / 5), k = (no - 1) % 5;
  const one = k === 0 || (k === 4 && floor <= 8);
  const t = one ? LUZZO_TYPES["1D"] : LUZZO_TYPES["2D"];
  return {
    id: `luzzo-${no}`,
    project: "luzzo",
    no,
    label: `${floor * 100 + k + 1}`,
    block: "LUZZO",
    floor,
    floorLabel: floorLabel(floor),
    type: t.type,
    gross: t.gross,
    net: t.gross,
    facade: k < 3 ? "Frente" : "Contrafrente",
    corner: k === 0 || k === 4,
    listPrice: round50(t.base * (1 + (floor - 1) * 0.007)),
    parking: `C-${String(no).padStart(2, "0")}`,
  };
}

/** Unidades precargadas: LUZZO 60. */
export const units: Unit[] = Array.from({ length: 60 }, (_, i) => luzzoUnit(i + 1));
// El catálogo puede ampliarse en tiempo de ejecución (lib/catalog.ts): el arreglo y el índice se actualizan en el lugar.
const byId = new Map(units.map((u) => [u.id, u]));
export function rebuildUnitIndex() {
  byId.clear();
  for (const u of units) byId.set(u.id, u);
}
export const unitById = (id: string) => byId.get(id);
export const unitLabel = (id: string) => byId.get(id)?.label ?? id;

/** Ubicación legible: "LUZZO · Piso 5 · Depto. 5B". El id técnico no cambia. */
export function unitPlace(id: string): string {
  const u = byId.get(id);
  if (!u) return id;
  return `${u.block} · ${u.floorLabel} · Depto. ${u.label}`;
}
/** Id de unidad de una venta: coincide con el id del cliente/contrato. */
export const unitPlaceFor = (customerId: string, fallback = "") =>
  byId.has(customerId) ? unitPlace(customerId) : fallback;
/** Ubicación corta: "Depto. 5B". */
export function unitShort(id: string): string {
  const u = byId.get(id);
  if (!u) return id;
  return `Depto. ${u.label}`;
}
export const m2 = (n: number) => n.toLocaleString("es-PY", { maximumFractionDigits: 2 });
