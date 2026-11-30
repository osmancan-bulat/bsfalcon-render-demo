// Etapa 10 · vistas del avance de obra, a partir del motor central. Tres medidas que NO se mezclan:
// 1) avance físico (paquetes × pesos, lo carga la dirección de obra), 2) gasto (costo real / presupuesto vigente),
// 3) certificado (certificados aprobados / valor de los contratos de obra). Lo planificado sale de las fechas del programa.
import { workList, progressInfo, budgetRows, workContracts, workAccount, requestList, requestStatus, scheduleOf, siteTasksOf, siteLogsOf, SNAPSHOT, type EnterpriseState } from "./enterprise.ts";
import { plannedAt, daysBetween, DELAY_THRESHOLD, type WorkSchedule } from "./progress-model.ts";
import { supplierKey } from "./suppliers.ts";
import { setCurrencyView, currencyView } from "./currency.ts";

const r1 = (n: number) => Math.round(n * 10) / 10;
function all<T>(fn: () => T): T {
  const prev = currencyView();
  setCurrencyView(null);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
}

export type WorkRow = ReturnType<typeof workRows>[number];
/** Paquetes de obra con programa, avance planificado y real, estado y tareas. */
export function workRows(s: EnterpriseState, project: string, on = SNAPSHOT) {
  const sch = scheduleOf(s);
  const tasks = siteTasksOf(s);
  return workList(s)
    .filter((w) => w.project === project)
    .map((w) => {
      const sc: WorkSchedule | undefined = sch[w.id];
      const planned = plannedAt(sc, on);
      const gap = planned === null ? null : r1(w.progress - planned);
      const overdue = !!sc && w.progress < 100 && on > sc.plannedEnd;
      const late = overdue || (gap !== null && gap <= -DELAY_THRESHOLD);
      const status = w.progress >= 100 ? "Terminado" : w.progress === 0 ? (sc && on >= sc.plannedStart ? "Sin iniciar · debería haber empezado" : "Sin iniciar") : late ? "Atrasado" : "En curso";
      const ts = tasks.filter((t) => t.workId === w.id);
      return {
        ...w,
        schedule: sc,
        planned,
        gap,
        late: late || status === "Sin iniciar · debería haber empezado",
        overdueDays: overdue && sc ? daysBetween(sc.plannedEnd, on) : 0,
        status,
        tasks: ts,
        openTasks: ts.filter((t) => !t.done),
      };
    });
}

/** Resumen del proyecto para el propietario: fase actual, atrasos, próximos trabajos y las tres medidas por separado. */
export function progressSummary(s: EnterpriseState, project: string, on = SNAPSHOT) {
  const rows = workRows(s, project, on);
  const info = progressInfo(s, project);
  const weight = rows.reduce((a, w) => a + w.weight, 0);
  const plannedRows = rows.filter((w) => w.planned !== null);
  const planned = weight === 100 && plannedRows.length === rows.length ? r1(rows.reduce((a, w) => a + (w.weight * (w.planned ?? 0)) / 100, 0)) : null;
  const physical = info.value;
  // Gasto: costo real ejecutado / presupuesto vigente (presupuesto por rubros del proyecto).
  const lines = budgetRows(s, project);
  const budget = lines.reduce((a, l) => a + l.current, 0);
  const spent = lines.reduce((a, l) => a + l.actual, 0);
  // Certificado: certificados de obra aprobados (o pagados) sobre el valor de los contratos de obra del proyecto.
  const works = all(() => workContracts(s, project));
  const contractValue = works.reduce((a, w) => a + w.value, 0);
  const certified = works.reduce((a, w) => a + workAccount(s, w.id).certified, 0);
  const inProgress = rows.filter((w) => w.progress > 0 && w.progress < 100).sort((a, b) => (a.schedule?.plannedEnd ?? "9").localeCompare(b.schedule?.plannedEnd ?? "9"));
  const horizon = new Date(Date.parse(on + "T00:00:00Z") + 14 * 86400000).toISOString().slice(0, 10);
  const upcomingTasks = rows.flatMap((w) => w.openTasks.map((t) => ({ ...t, work: w.name }))).filter((t) => t.due <= horizon).sort((a, b) => a.due.localeCompare(b.due));
  const startingSoon = rows.filter((w) => w.progress === 0 && w.schedule && w.schedule.plannedStart > on && w.schedule.plannedStart <= horizon);
  return {
    rows,
    physical,
    planned,
    gap: physical !== null && planned !== null ? r1(physical - planned) : null,
    spentPct: budget ? r1((spent / budget) * 100) : null,
    spent,
    budget,
    certifiedPct: contractValue ? r1((certified / contractValue) * 100) : null,
    certified,
    contractValue,
    phase: inProgress[0]?.name ?? (rows.every((w) => w.progress >= 100) && rows.length ? "Obra terminada" : rows.find((w) => w.progress === 0)?.name ?? "—"),
    late: rows.filter((w) => w.late),
    upcomingTasks,
    overdueTasks: upcomingTasks.filter((t) => t.due < on),
    startingSoon,
    logs: siteLogsOf(s).filter((l) => l.project === project),
    example: rows.some((w) => w.schedule?.example),
  };
}

/** Costo del paquete frente a su avance: presupuesto de sus rubros, costo real, certificado del contratista. */
export function workCost(s: EnterpriseState, workId: string) {
  const w = workList(s).find((x) => x.id === workId);
  const sc = scheduleOf(s)[workId];
  if (!w) return null;
  const lines = budgetRows(s, w.project).filter((l) => sc?.budgetLines?.includes(l.id));
  const reqs = all(() => requestList(s)).filter((r) => r.project === w.project && supplierKey(r.company) === supplierKey(w.company));
  return {
    budget: lines.reduce((a, l) => a + l.current, 0),
    spent: lines.reduce((a, l) => a + l.actual, 0),
    lines: lines.map((l) => ({ id: l.id, name: l.name })),
    requests: reqs.map((r) => ({ id: r.id, type: r.type, name: r.name, amount: r.amount, status: requestStatus(s, r) })),
    value: w.value,
  };
}
