// Panel general · cálculos (Grupo Capitel Urbano · demo).
// Todo sale de los motores existentes (financialReport, summary, paymentRows, dueItems, budgetReport, salesReport):
// el panel no tiene cifras propias. Cada resumen se calcula en UNA moneda; USD y PYG nunca se suman.
// La "fecha de la demo" es la fecha fija del escenario (SNAPSHOT), no la fecha real de hoy.
import { isCompanyPayable } from "./vencimientos.ts";
import {
  SNAPSHOT,
  summary,
  paymentRows,
  customerList,
  requestList,
  requestStatus,
  progressInfo,
  workList,
  allCustomers,
  type EnterpriseState,
} from "./enterprise.ts";
import { financialReport, salesReport } from "./reports.ts";
import { budgetReport } from "./falcon-reports.ts";
import { isDueAlert, dueItems, dayDiff, totalsByCurrency, type DueItem, type DueCategory } from "./vencimientos.ts";
import { currencyView, setCurrencyView, curOf, type Currency } from "./currency.ts";
import { units } from "./units.ts";
import { canSeeDue, type Viewer } from "./access.ts";
import { isDelivered } from "./aftersales.ts";
import { reservedUnits, isLandownerUnit, reservationsOf, parkingsOf, parkingHeld } from "./enterprise.ts";
import { reservationHolds, reservationStatus } from "./inventory-model.ts";

/** Fecha del escenario de la demo (no es la fecha real de hoy). */
export { SNAPSHOT as DEMO_DATE };

const r2 = (n: number) => Math.round(n * 100) / 100;
const sum = <T>(xs: T[], f: (x: T) => number) => r2(xs.reduce((a, x) => a + f(x), 0));

/** Ejecuta un cálculo en la vista de una moneda (o de ambas con null) y restaura la vista anterior. */
export function withView<T>(c: Currency | null, fn: () => T): T {
  const prev = currencyView();
  setCurrencyView(c);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
}

const monthOf = (iso: string) => iso.slice(0, 7);
const lastDay = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
};
const addMonths = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/* ------------------------------------------------------------------ */
/* 0. Inventario por proyecto (fuente única de estados de unidades y cocheras) */
/* ------------------------------------------------------------------ */
/** Estado comercial (un solo valor por unidad). La entrega y los atrasos de pago son dimensiones aparte. */
export type UnitStatus = "Disponible" | "Reservada" | "En firma" | "Vendida" | "Canje" | "Propietario del terreno";
export const UNIT_STATUSES: UnitStatus[] = ["Disponible", "Reservada", "En firma", "Vendida", "Canje", "Propietario del terreno"];

/** Inventario del proyecto: una fila por unidad con estado comercial, entrega, atraso de pago, reserva y cocheras.
 *  Fuente única para panel, centro del proyecto, Ventas y la pantalla de unidades. */
export function projectInventory(s: EnterpriseState, project: string) {
  return withView(null, () => {
    const sold = new Set(allCustomers(s).map((c) => c.id));
    const drafts = new Set((s.drafts ?? []).map((d) => d.id));
    const barter = new Set(s.barters.map((b) => b.unitId));
    const reserved = new Set(reservedUnits(s, project));
    const late = new Set(paymentRows(s).filter((r) => r.project === project && r.remaining > 0 && r.due < SNAPSHOT).map((r) => r.customerId));
    const res = new Map(reservationsOf(s).filter((r) => r.project === project && reservationHolds(r)).map((r) => [r.unitId, r]));
    const pks = parkingsOf(s).filter((p) => p.project === project && !p.archived);
    const statusOf = (id: string): UnitStatus =>
      sold.has(id) ? "Vendida" : drafts.has(id) ? "En firma" : barter.has(id) ? "Canje" : reserved.has(id) ? "Reservada" : isLandownerUnit(s, id) ? "Propietario del terreno" : "Disponible";
    const list = units
      .filter((u) => u.project === project)
      .map((u) => {
        const status = statusOf(u.id);
        const r = res.get(u.id);
        return {
          unit: u,
          status,
          delivered: status === "Vendida" && isDelivered(s.aftersales, u.id),
          overdue: late.has(u.id),
          /** Reservada con la reserva vencida: sigue bloqueada hasta que se extienda o se libere. */
          reservationExpired: status === "Reservada" && !!r && reservationStatus(r) === "Vencida",
          reservation: status === "Reservada" && r ? { ...r, state: reservationStatus(r) } : undefined,
          parkings: pks.filter((p) => p.unitId === u.id),
        };
      });
    const count = (st: UnitStatus) => list.filter((x) => x.status === st).length;
    const byUnit = new Map(list.map((x) => [x.unit.id, x.status]));
    const parkingStatus = (p: (typeof pks)[number]): UnitStatus =>
      p.unitId ? (byUnit.get(p.unitId) ?? "Disponible") : parkingHeld(s, p.id) ? (reservationsOf(s).some((r) => reservationHolds(r) && r.parkings.includes(p.id)) ? "Reservada" : "Vendida") : "Disponible";
    const parkingRows = pks.map((p) => ({ parking: p, status: parkingStatus(p) }));
    const pcount = (st: UnitStatus) => parkingRows.filter((x) => x.status === st).length;
    return {
      list,
      total: list.length,
      counts: Object.fromEntries(UNIT_STATUSES.map((st) => [st, count(st)])) as Record<UnitStatus, number>,
      delivered: list.filter((x) => x.delivered).length,
      overdue: list.filter((x) => x.overdue).length,
      expiredReservations: list.filter((x) => x.reservationExpired).length,
      parking: {
        total: pks.length,
        rows: parkingRows,
        /** Vinculadas a una unidad (asignación de inventario). */
        assigned: pks.filter((p) => p.unitId).length,
        /** Comprometidas: siguen a una unidad reservada, en firma, vendida o en canje (o reservadas como adicional). */
        linked: parkingRows.filter((x) => x.status !== "Disponible" && x.status !== "Propietario del terreno").length,
        byStatus: Object.fromEntries(UNIT_STATUSES.map((st) => [st, pcount(st)])) as Record<UnitStatus, number>,
      },
    };
  });
}

/* ------------------------------------------------------------------ */
/* 1. Resumen financiero por moneda                                    */
/* ------------------------------------------------------------------ */
export type CurrencySummary = {
  currency: Currency;
  contracts: number;
  /** Suma de precios de los contratos firmados en esta moneda. */
  contracted: number;
  /** Cobrado acumulado de esos contratos (anticipos, cuotas y pagos intermedios; sin cobros anulados). */
  collected: number;
  /** Saldo por cobrar = contratado − cobrado (incluye el saldo contra entrega). */
  balance: number;
  /** Vencido e impago a la fecha de la demo (cuotas, pagos intermedios y anticipos). */
  overdue: number;
  overdueCount: number;
  overdueClients: number;
  /** Caja y bancos: saldo calculado por el motor de caja (apertura del mes + ingresos − anulaciones − pagos). No es lo cobrado acumulado. */
  cash: number;
  /** Lo que vence en el mes de la demo según los planes de pago (cuotas, pagos intermedios y anticipos). */
  monthExpected: number;
  /** Pagado de lo que vence este mes, sin importar cuándo se pagó (incluye adelantos de meses anteriores). */
  monthPaid: number;
  /** Lo que falta cobrar de lo que vence este mes (incluye lo ya vencido dentro del mes). */
  monthPending: number;
  /** Ingresos de caja del mes hasta la fecha de la demo: incluye cobros de atrasos de meses anteriores y adelantos
   *  de meses futuros; neto de anulaciones registradas en el mes. No se usa para medir el cumplimiento del mes. */
  monthInflow: number;
};

export function currencySummary(s: EnterpriseState, c: Currency, project = "all"): CurrencySummary {
  return withView(c, () => {
    const all = financialReport(s, { project });
    const month = financialReport(s, { project, from: `${SNAPSHOT.slice(0, 7)}-01`, to: SNAPSHOT });
    const rows = paymentRows(s).filter((r) => project === "all" || r.project === project);
    const overdueRows = rows.filter((r) => r.remaining > 0 && r.due < SNAPSHOT);
    const monthRows = rows.filter((r) => monthOf(r.due) === monthOf(SNAPSHOT));
    return {
      currency: c,
      contracts: customerList(s).filter((x) => project === "all" || x.project === project).length,
      contracted: all.contracted,
      collected: all.collected,
      balance: all.balance,
      overdue: sum(overdueRows, (r) => r.remaining),
      overdueCount: overdueRows.length,
      overdueClients: new Set(overdueRows.map((r) => r.customerId)).size,
      cash: summary(s, project).cash,
      monthExpected: sum(monthRows, (r) => r.amount),
      monthPaid: sum(monthRows, (r) => r.paid),
      monthPending: sum(monthRows, (r) => r.remaining),
      monthInflow: month.inflow,
    };
  });
}

/* ------------------------------------------------------------------ */
/* 2. Cobranza mensual: 6 meses cobrados + 6 meses esperados            */
/* ------------------------------------------------------------------ */
export type SeriesPoint = {
  month: string;
  /** Cobrado en el mes (neto de anulaciones). Solo meses pasados y el mes de la demo hasta su fecha. */
  actual: number | null;
  /** Pendiente de cobro con vencimiento en el mes (desde la fecha de la demo). */
  expected: number | null;
  current: boolean;
};

export function collectionSeries(s: EnterpriseState, c: Currency, back = 6, ahead = 6): { points: SeriesPoint[]; overdue: number } {
  return withView(c, () => {
    const now = monthOf(SNAPSHOT);
    const open = paymentRows(s).filter((r) => r.remaining > 0);
    const points: SeriesPoint[] = [];
    for (let i = -(back - 1); i <= ahead; i++) {
      const m = addMonths(now, i);
      const past = i <= 0;
      const actual = past
        ? financialReport(s, { project: "all", from: `${m}-01`, to: i === 0 ? SNAPSHOT : lastDay(m) }).inflow
        : null;
      const expected = i >= 0 ? sum(open.filter((r) => monthOf(r.due) === m && r.due >= SNAPSHOT), (r) => r.remaining) : null;
      points.push({ month: m, actual, expected, current: i === 0 });
    }
    return { points, overdue: sum(open.filter((r) => r.due < SNAPSHOT), (r) => r.remaining) };
  });
}

/* ------------------------------------------------------------------ */
/* 3. Vencimientos de la empresa                                       */
/* ------------------------------------------------------------------ */
export type DueKind = "cobro" | "pago" | "aviso" | "edificio";
const KIND: Record<DueCategory, DueKind> = {
  "Cuotas de clientes": "cobro",
  Contratos: "cobro",
  Impuestos: "pago",
  "Vehículos · patente": "pago",
  "Vehículos · seguro": "pago",
  "Vehículos · mantenimiento": "pago",
  Proveedores: "pago",
  Recordatorios: "aviso",
  // Escenario futuro del edificio: no pertenece a la operación actual de la constructora.
  "Gastos del edificio": "edificio",
  Expensas: "edificio",
  "Mantenimiento y servicios": "edificio",
};
export const dueKind = (d: Pick<DueItem, "cat">) => KIND[d.cat];

/** Espacio de trabajo: la constructora (operación actual) o la administración de edificios (simulación futura). */
export type Space = "obra" | "edificios";
export const inSpace = (d: Pick<DueItem, "cat">, space: Space) => (dueKind(d) === "edificio") === (space === "edificios");

/**
 * Fuente única de vencimientos para el panel, la barra de menú, el centro de notificaciones y el Centro de
 * Vencimientos: ambas monedas (cada ítem en la suya) y solo los del espacio indicado.
 */
/** Filtro de quién mira: permisos del usuario (categoría y proyectos) y proyecto elegido en el selector. */
export type DueScope = { viewer?: Viewer; project?: string };
const inScopeDue = (d: DueItem, o: DueScope) =>
  (o.viewer === undefined || canSeeDue(o.viewer, d)) && (!o.project || o.project === "all" || !d.project || d.project === o.project);

export function spaceDues(s: EnterpriseState, space: Space | "all", o: DueScope = {}, horizon = 120, includeCompleted = false): DueItem[] {
  return withView(null, () => dueItems(s, horizon, includeCompleted)).filter((d) => (space === "all" || inSpace(d, space)) && inScopeDue(d, o));
}

/** Ventanas sin superposición (las mismas del Centro de Vencimientos): vencidos · hoy · días 1 a 7 · días 8 a 30. */
export type DueWindow = "vencidos" | "hoy" | "7" | "30";
export function inWindow(d: Pick<DueItem, "due">, w: DueWindow, today = SNAPSHOT) {
  const n = dayDiff(d.due, today);
  if (w === "vencidos") return n < 0;
  if (w === "hoy") return n === 0;
  if (w === "7") return n >= 1 && n <= 7;
  return n >= 8 && n <= 30;
}
export const WINDOWS: { id: DueWindow; label: string; hint: string; bucket: string }[] = [
  { id: "vencidos", label: "Vencidos", hint: "antes de la fecha de la demo", bucket: "Vencidos" },
  { id: "hoy", label: "Hoy", hint: "fecha de la demo", bucket: "Hoy" },
  { id: "7", label: "1–7 días", hint: "próxima semana", bucket: "Próximos 7 días" },
  { id: "30", label: "8–30 días", hint: "sin los 7 primeros", bucket: "Próximos 30 días" },
];

/** Contadores de aviso por espacio (mismo criterio en todas las pantallas). */
export function spaceCounts(s: EnterpriseState, space: Space | "all", o: DueScope = {}) {
  const xs = spaceDues(s, space, o).filter((d) => !d.done);
  return {
    overdue: xs.filter((d) => inWindow(d, "vencidos")).length,
    today: xs.filter((d) => inWindow(d, "hoy")).length,
    /** Avisos activos: vencidos + los que entraron en su período de aviso. */
    alerts: xs.filter((d) => isDueAlert(d)).length,
  };
}

export function dueBoard(s: EnterpriseState, o: DueScope = {}) {
  const items = withView(null, () => dueItems(s, 120)).filter((d) => !d.done && inScopeDue(d, o));
  const company = items.filter((d) => inSpace(d, "obra"));
  const building = items.filter((d) => inSpace(d, "edificios"));
  const windows = Object.fromEntries(
    WINDOWS.map((w) => {
      const xs = company.filter((d) => inWindow(d, w.id));
      const cobros = xs.filter((d) => dueKind(d) === "cobro");
      // Pagos = deudas y gastos estimados con monto; los recordatorios y los contratos sin firmar no son dinero.
      const pagos = xs.filter((d) => isCompanyPayable(d));
      return [w.id, { items: xs, cobros, pagos, cobroTotals: totalsByCurrency(cobros), pagoTotals: totalsByCurrency(pagos) }];
    }),
  ) as Record<DueWindow, { items: DueItem[]; cobros: DueItem[]; pagos: DueItem[]; cobroTotals: Partial<Record<Currency, number>>; pagoTotals: Partial<Record<Currency, number>> }>;
  return {
    windows,
    building: { overdue: building.filter((d) => inWindow(d, "vencidos")).length, next30: building.filter((d) => inWindow(d, "hoy") || inWindow(d, "7") || inWindow(d, "30")).length },
  };
}

/* ------------------------------------------------------------------ */
/* 4. Estado de LUZZO                                                  */
/* ------------------------------------------------------------------ */
export function projectStatus(s: EnterpriseState, project = "luzzo") {
  return withView(null, () => {
    // Mismo inventario que el centro de proyecto (una sola regla de estados)
    const inv = projectInventory(s, project);
    const c = inv.counts;
    // Vendidas y entregadas no se cuentan dos veces: la barra muestra vendidas sin entregar + entregadas
    const stock = { total: inv.total, available: c["Disponible"], reserved: c["Reservada"] + c["En firma"], sold: c["Vendida"] - inv.delivered, delivered: inv.delivered };
    const progress = progressInfo(s, project);
    const packages = workList(s)
      .filter((w) => w.project === project)
      .map((w) => ({ id: w.id, name: w.name, progress: w.progress, weight: w.weight, status: w.status }));
    const pending = requestList(s)
      .filter((r) => r.project === project && requestStatus(s, r) === "Pendiente de aprobación")
      .map((r) => ({ id: r.id, type: r.type, company: r.company, amount: r.amount, currency: curOf(r, "PYG") }));
    const budget = withView("PYG", () => budgetReport(s, project));
    return {
      stock,
      parking: { total: inv.parking.total, linked: inv.parking.linked },
      progress,
      packages,
      pending,
      pendingTotals: { certificados: pending.filter((p) => p.type === "Certificado de obra").length, compras: pending.filter((p) => p.type !== "Certificado de obra").length },
      budget: { currency: "PYG" as Currency, budget: budget.budget, spent: budget.spent, committed: budget.committed, usedRate: budget.usedRate },
    };
  });
}

/* ------------------------------------------------------------------ */
/* 5. Montos abreviados legibles                                       */
/* ------------------------------------------------------------------ */
/**
 * Abrevia en millones ("M" = millones): ₲ 3.850 M · ₲ 66,1 M · US$ 2,72 M. Nunca "mil M".
 * Devuelve también el valor completo para mostrarlo junto al abreviado o al tocarlo.
 */
export function amountParts(n: number, c: Currency): { short: string; full: string; abbreviated: boolean } {
  const sym = c === "USD" ? "US$" : "₲";
  const full = `${n < 0 ? "-" : ""}${sym} ${new Intl.NumberFormat("es-PY", { maximumFractionDigits: c === "USD" && Math.round(Math.abs(n) * 100) % 100 ? 2 : 0, minimumFractionDigits: c === "USD" && Math.round(Math.abs(n) * 100) % 100 ? 2 : 0 }).format(Math.abs(c === "PYG" ? Math.round(n) : n))}`;
  if (Math.abs(n) < 1e6) return { short: full, full, abbreviated: false };
  const m = Math.abs(n) / 1e6;
  const digits = c === "USD" ? 2 : m >= 100 ? 0 : 1;
  const short = `${n < 0 ? "-" : ""}${sym} ${new Intl.NumberFormat("es-PY", { maximumFractionDigits: digits }).format(m)} M`;
  return { short, full, abbreviated: true };
}
