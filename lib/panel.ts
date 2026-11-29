// Panel general · cálculos (Grupo Capitel Urbano · demo).
// Todo sale de los motores existentes (financialReport, summary, paymentRows, dueItems, budgetReport, salesReport):
// el panel no tiene cifras propias. Cada resumen se calcula en UNA moneda; USD y PYG nunca se suman.
// La "fecha de la demo" es la fecha fija del escenario (SNAPSHOT), no la fecha real de hoy.
import {
  SNAPSHOT,
  MONTH_START,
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
import { dueItems, dayDiff, totalsByCurrency, type DueItem, type DueCategory } from "./vencimientos.ts";
import { currencyView, setCurrencyView, curOf, type Currency } from "./currency.ts";
import { units } from "./units.ts";
import { isDelivered } from "./aftersales.ts";

/** Fecha del escenario de la demo (no es la fecha real de hoy). */
export const DEMO_DATE = SNAPSHOT;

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
  /** Lo que vence en el mes de la demo según los planes de pago. */
  monthExpected: number;
  /** Cobrado en el mes de la demo hasta la fecha de la demo (neto de anulaciones registradas en el mes). */
  monthCollected: number;
  /** Lo que queda por cobrar de lo que vence este mes. */
  monthPending: number;
};

export function currencySummary(s: EnterpriseState, c: Currency): CurrencySummary {
  return withView(c, () => {
    const all = financialReport(s, { project: "all" });
    const month = financialReport(s, { project: "all", from: MONTH_START, to: DEMO_DATE });
    const rows = paymentRows(s);
    const overdueRows = rows.filter((r) => r.remaining > 0 && r.due < DEMO_DATE);
    const monthRows = rows.filter((r) => monthOf(r.due) === monthOf(DEMO_DATE));
    return {
      currency: c,
      contracts: customerList(s).length,
      contracted: all.contracted,
      collected: all.collected,
      balance: all.balance,
      overdue: sum(overdueRows, (r) => r.remaining),
      overdueCount: overdueRows.length,
      overdueClients: new Set(overdueRows.map((r) => r.customerId)).size,
      cash: summary(s, "all").cash,
      monthExpected: sum(monthRows, (r) => r.amount),
      monthCollected: month.inflow,
      monthPending: sum(monthRows, (r) => r.remaining),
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
    const now = monthOf(DEMO_DATE);
    const open = paymentRows(s).filter((r) => r.remaining > 0);
    const points: SeriesPoint[] = [];
    for (let i = -(back - 1); i <= ahead; i++) {
      const m = addMonths(now, i);
      const past = i <= 0;
      const actual = past
        ? financialReport(s, { project: "all", from: `${m}-01`, to: i === 0 ? DEMO_DATE : lastDay(m) }).inflow
        : null;
      const expected = i >= 0 ? sum(open.filter((r) => monthOf(r.due) === m && r.due >= DEMO_DATE), (r) => r.remaining) : null;
      points.push({ month: m, actual, expected, current: i === 0 });
    }
    return { points, overdue: sum(open.filter((r) => r.due < DEMO_DATE), (r) => r.remaining) };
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

export type DueWindow = "vencidos" | "hoy" | "7" | "30";
/** Ventanas: vencidos (< fecha de la demo) · hoy · 7 = días 1 a 7 · 30 = días 1 a 30 (incluye los 7 primeros). */
export function inWindow(d: Pick<DueItem, "due">, w: DueWindow, today = DEMO_DATE) {
  const n = dayDiff(d.due, today);
  if (w === "vencidos") return n < 0;
  if (w === "hoy") return n === 0;
  if (w === "7") return n >= 1 && n <= 7;
  return n >= 1 && n <= 30;
}
export const WINDOWS: { id: DueWindow; label: string; hint: string }[] = [
  { id: "vencidos", label: "Vencidos", hint: "antes de la fecha de la demo" },
  { id: "hoy", label: "Hoy", hint: "fecha de la demo" },
  { id: "7", label: "7 días", hint: "días 1 a 7" },
  { id: "30", label: "30 días", hint: "días 1 a 30 · incluye los 7 días" },
];

export function dueBoard(s: EnterpriseState) {
  const items = withView(null, () => dueItems(s, 120)).filter((d) => !d.done);
  const company = items.filter((d) => dueKind(d) !== "edificio");
  const building = items.filter((d) => dueKind(d) === "edificio");
  const windows = Object.fromEntries(
    WINDOWS.map((w) => {
      const xs = company.filter((d) => inWindow(d, w.id));
      const cobros = xs.filter((d) => dueKind(d) === "cobro");
      const pagos = xs.filter((d) => dueKind(d) !== "cobro");
      return [w.id, { items: xs, cobros, pagos, cobroTotals: totalsByCurrency(cobros), pagoTotals: totalsByCurrency(pagos) }];
    }),
  ) as Record<DueWindow, { items: DueItem[]; cobros: DueItem[]; pagos: DueItem[]; cobroTotals: Partial<Record<Currency, number>>; pagoTotals: Partial<Record<Currency, number>> }>;
  return {
    windows,
    building: { overdue: building.filter((d) => inWindow(d, "vencidos")).length, next30: building.filter((d) => inWindow(d, "30") || inWindow(d, "hoy")).length },
  };
}

/* ------------------------------------------------------------------ */
/* 4. Estado de LUZZO                                                  */
/* ------------------------------------------------------------------ */
export function projectStatus(s: EnterpriseState, project = "luzzo") {
  return withView(null, () => {
    const t = salesReport(s, { project }).total;
    const delivered = allCustomers(s).filter((c) => c.project === project && isDelivered(s.aftersales, c.id)).length;
    const stock = { total: t.total, available: t.available, reserved: t.reserved + t.inSigning, sold: t.sold - delivered, delivered };
    const parkingTotal = units.filter((u) => u.project === project && u.parking).length;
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
      parking: { total: parkingTotal, linked: Math.min(parkingTotal, stock.reserved + stock.sold + stock.delivered) },
      progress,
      packages,
      pending,
      pendingTotals: { certificados: pending.filter((p) => p.type === "Certificado de obra").length, compras: pending.filter((p) => p.type !== "Certificado de obra").length },
      budget: { currency: "PYG" as Currency, budget: budget.budget, spent: budget.spent, committed: budget.committed, usedRate: budget.usedRate },
    };
  });
}
