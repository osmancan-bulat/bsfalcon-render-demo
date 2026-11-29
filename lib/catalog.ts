// Catálogo de proyectos y unidades: proyecto precargado (LUZZO) + proyectos, bloques y unidades que agrega el
// usuario. Los arreglos `projects` y `units` se comparten en toda la aplicación; syncCatalog(estado) los actualiza
// en el lugar (un proyecto nuevo aparece en cada pantalla, selector e informe sin cambios de código).
import { projects, type Project, type ProjectStatus } from "./data.ts";
import { units, rebuildUnitIndex, type Unit } from "./units.ts";

export type CatalogState = {
  projectsCustom?: Project[];
  projectEdits?: Record<string, Partial<Project>>;
  unitsCustom?: Unit[];
  unitEdits?: Record<string, Partial<Unit>>;
};

const BUILTIN_PROJECTS: Project[] = projects.map((p) => ({ ...p }));
const BUILTIN_UNITS: Unit[] = units.map((u) => ({ ...u }));
export const BUILTIN_PROJECT_IDS = BUILTIN_PROJECTS.map((p) => p.id);

let synced: object | null = null;
/** Todas las unidades, incluidas las archivadas (las cocheras y el historial no dependen de que la unidad esté visible). */
export const allUnits: Unit[] = BUILTIN_UNITS.map((u) => ({ ...u }));
/** Sincroniza el catálogo con el estado dado (no recalcula para el mismo estado). */
export function syncCatalog(s: CatalogState) {
  if (synced === s) return;
  synced = s;
  const every = [...BUILTIN_UNITS, ...(s.unitsCustom ?? [])].map((u) => ({
    ...u,
    ...(s.unitEdits?.[u.id] ?? {}),
  }));
  const us = every.filter((u) => !u.archived);
  const ps = [
    ...BUILTIN_PROJECTS.map((p) => ({ ...p, ...(s.projectEdits?.[p.id] ?? {}) })),
    ...(s.projectsCustom ?? []).map((p) => ({ ...p, ...(s.projectEdits?.[p.id] ?? {}) })),
  ].map((p) => ({ ...p, total: us.filter((u) => u.project === p.id).length }));
  projects.splice(0, projects.length, ...ps);
  units.splice(0, units.length, ...us);
  allUnits.splice(0, allUnits.length, ...every);
  rebuildUnitIndex();
}
/** Fuerza la resincronización en la próxima llamada (pruebas y restablecimiento). */
export const resetCatalogCache = () => {
  synced = null;
};

export const projectById = (id: string) => projects.find((p) => p.id === id);
/**
 * Regla de alcance (fuente única): es válido "all" o un proyecto existente y no archivado.
 * Un proyecto eliminado, archivado o inexistente no puede usarse como alcance.
 */
export const isScopeValid = (id: string | null | undefined): id is string =>
  id === "all" || projects.some((p) => p.id === id && p.status !== "Archivado");
/** Convierte un alcance no válido en "all" (todos los proyectos). */
export const resolveScope = (id: string | null | undefined) =>
  isScopeValid(id) ? id : "all";
/** Motivo del alcance no válido: ¿proyecto archivado o inexistente? */
export const scopeProblem = (id: string | null | undefined) =>
  isScopeValid(id) ? null : projectById(id ?? "") ? "archived" : "missing";
export const projectCode = (id: string) => projectById(id)?.code ?? "XX";
/** Proyectos visibles en el selector y el resumen (excepto archivados). */
export const visibleProjects = () => projects.filter((p) => p.status !== "Archivado");
export const PROJECT_STATUSES: ProjectStatus[] = ["Activo", "Finalizado", "Archivado"];

/** Dirección del centro de proyecto: LUZZO tiene su propia dirección; los nuevos usan la dirección general. */
export const hubHref = (id: string) =>
  id === "luzzo"
    ? "/luzzo"
    : id === "all"
      ? "/resumen"
      : `/proyecto/?id=${encodeURIComponent(id)}`;

const floorLabel = (f: number) =>
  f === 0 ? "Planta baja" : f < 0 ? `Subsuelo ${-f}` : `Piso ${f}`;
/** Genera las unidades de un bloque nuevo; la numeración continúa desde la última unidad del proyecto. */
export function makeBlockUnits(
  project: string,
  existing: Unit[],
  b: { block: string; floors: number; perFloor: number; startFloor: number; type: string; gross: number; listPrice: number; facade: string },
): Unit[] {
  let no = Math.max(0, ...existing.filter((u) => u.project === project).map((u) => u.no));
  const out: Unit[] = [];
  for (let f = b.startFloor; f < b.startFloor + b.floors; f++)
    for (let k = 0; k < b.perFloor; k++) {
      no++;
      out.push({
        id: `${project}-${no}`,
        project,
        no,
        label: `${b.block}-${String(no).padStart(2, "0")}`,
        block: b.block,
        floor: f,
        floorLabel: floorLabel(f),
        type: b.type,
        gross: b.gross,
        net: Math.round(b.gross * 0.82),
        facade: b.facade,
        corner: k === 0 || k === b.perFloor - 1,
        listPrice: b.listPrice,
      });
    }
  return out;
}
export { floorLabel };
