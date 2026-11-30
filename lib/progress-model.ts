// Etapa 10 · Avance de obra: programa (fechas planificadas y reales), tareas, bitácora de obra e historial de avance.
// El avance físico sale de los paquetes de obra y sus pesos (motor existente); lo planificado, de las fechas.
// Fechas, tareas y bitácora de LUZZO son DE EJEMPLO hasta que la dirección de obra cargue su programa real.

export type WorkSchedule = {
  plannedStart: string;
  plannedEnd: string;
  actualStart?: string;
  actualEnd?: string;
  /** Responsable en la empresa (dirección de obra, jefe de obra…). El contratista es el del paquete. */
  responsible?: string;
  /** Motivo del atraso, si lo hay (lo carga la dirección de obra). */
  delayReason?: string;
  /** Rubros del presupuesto que corresponden a este paquete (para comparar costo y avance). */
  budgetLines?: string[];
  example?: boolean;
};
export type SiteTask = {
  id: string;
  workId: string;
  name: string;
  due: string;
  responsible: string;
  done?: { date: string; by: string };
  example?: boolean;
};
export type SiteLog = {
  id: string;
  project: string;
  date: string;
  workId?: string;
  text: string;
  weather?: string;
  crew?: number;
  by: string;
  at: string;
  example?: boolean;
};
export type ProgressEntry = { workId: string; date: string; from: number; to: number; note: string; by: string };

export const DELAY_THRESHOLD = 5; // puntos de avance por debajo de lo planificado para considerar atraso

export const SEED_SCHEDULE: Record<string, WorkSchedule> = {
  w1: { plannedStart: "2025-08-01", plannedEnd: "2026-01-31", actualStart: "2025-08-04", actualEnd: "2026-02-10", responsible: "Dirección de obra", budgetLines: ["RB-02"], example: true },
  w2: { plannedStart: "2026-02-01", plannedEnd: "2027-06-30", actualStart: "2026-02-12", responsible: "Dirección de obra", delayReason: "Lluvias de octubre y reprogramación de la entrega de acero (ejemplo)", budgetLines: ["RB-03"], example: true },
  w3: { plannedStart: "2026-10-01", plannedEnd: "2027-09-30", actualStart: "2026-10-06", responsible: "Jefatura de instalaciones", budgetLines: ["RB-06", "RB-07", "RB-08"], example: true },
  w4: { plannedStart: "2026-10-15", plannedEnd: "2027-10-31", actualStart: "2026-10-20", responsible: "Dirección de obra", budgetLines: ["RB-09"], example: true },
  w5: { plannedStart: "2027-03-01", plannedEnd: "2027-11-30", responsible: "Arquitectura", budgetLines: ["RB-10"], example: true },
};
export const SEED_TASKS: SiteTask[] = [
  { id: "TA-001", workId: "w2", name: "Hormigonado de la losa del piso 6", due: "2026-11-25", responsible: "Dirección de obra", example: true },
  { id: "TA-002", workId: "w2", name: "Columnas del piso 7", due: "2026-12-10", responsible: "Dirección de obra", example: true },
  { id: "TA-003", workId: "w3", name: "Cañerías sanitarias pisos 4 a 6", due: "2026-11-28", responsible: "Jefatura de instalaciones", example: true },
  { id: "TA-004", workId: "w4", name: "Aprobar muestras de revestimiento de fachada", due: "2026-11-20", responsible: "Arquitectura", example: true },
  { id: "TA-005", workId: "w5", name: "Revisar proyecto ejecutivo de amenities", due: "2026-12-15", responsible: "Arquitectura", example: true },
  { id: "TA-006", workId: "w2", name: "Ensayo de probetas de la losa del piso 5", due: "2026-11-12", responsible: "Dirección de obra", example: true },
];
export const SEED_SITE_LOGS: SiteLog[] = [
  { id: "BIT-001", project: "luzzo", date: "2026-11-14", workId: "w2", text: "Encofrado de la losa del piso 6 al 70 %. Llegó parte del acero; falta el resto para completar la armadura.", weather: "Soleado", crew: 34, by: "Dirección de obra", at: "2026-11-14T17:30", example: true },
  { id: "BIT-002", project: "luzzo", date: "2026-11-13", workId: "w3", text: "Cañerías sanitarias del piso 3 terminadas y probadas a presión.", weather: "Nublado", crew: 9, by: "Jefatura de instalaciones", at: "2026-11-13T16:10", example: true },
];

const day = (iso: string) => Date.parse(iso + "T00:00:00Z");
export const daysBetween = (a: string, b: string) => Math.round((day(b) - day(a)) / 86400000);
/** Avance planificado a una fecha: lineal entre inicio y fin planificados (0 antes, 100 después). */
export function plannedAt(sc: Pick<WorkSchedule, "plannedStart" | "plannedEnd"> | undefined, on: string) {
  if (!sc) return null;
  if (on <= sc.plannedStart) return 0;
  if (on >= sc.plannedEnd) return 100;
  const total = daysBetween(sc.plannedStart, sc.plannedEnd);
  return total > 0 ? Math.round((daysBetween(sc.plannedStart, on) / total) * 1000) / 10 : 100;
}
export const isoDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(day(v));
