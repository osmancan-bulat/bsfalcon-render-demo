// Resumen de tesorería: lo REALIZADO (movimientos de caja y bancos) y lo PREVISTO (cuotas por cobrar y pagos
// programados) se calculan por separado. Las proyecciones son estimaciones: los cobros futuros no están garantizados.
import { accountBalances, cashMovements, paymentRows, contractCurrency, treasuryPolicyOf, SNAPSHOT, type EnterpriseState, type CashMovement } from "./enterprise.ts";
import { dueItems, isCompanyPayable } from "./vencimientos.ts";
import { setCurrencyView, currencyView, type Currency } from "./currency.ts";

const plus = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;
const dedupe = (label: string) => label.split(" · ").filter((x, i, xs) => x !== xs[i - 1]).join(" · ");
const INCOME = new Set(["Cobro", "Anticipo", "Otro ingreso", "Anulación de cobro", "Anulación de anticipo", "Anulación · Otro ingreso"]);

export type Flow = { kind: "in" | "out"; label: string; due: string; amount: number; currency: Currency; ref: string; href: string };

function all<T>(fn: () => T): T {
  const prev = currencyView();
  setCurrencyView(null);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
}

/** Movimientos realizados del mes (sin transferencias internas) separados en ingresos y egresos, por moneda. */
export function monthActuals(s: EnterpriseState, month = SNAPSHOT.slice(0, 7), project = "all") {
  const mv = all(() => cashMovements(s, project)).filter((m) => (m.date || SNAPSHOT).startsWith(month) && !m.transfer);
  const by = (cur: Currency) => {
    const xs = mv.filter((m) => m.currency === cur);
    const isIn = (m: CashMovement) => INCOME.has(m.type) || (m.type === "Ajuste de arqueo" && m.amount > 0);
    const income = r2(xs.filter(isIn).reduce((a, m) => a + m.amount, 0));
    const expense = r2(-xs.filter((m) => !isIn(m)).reduce((a, m) => a + m.amount, 0));
    return { currency: cur, income, expense, net: r2(income - expense), count: xs.length };
  };
  return [by("USD"), by("PYG")];
}

/** Flujos previstos: cuotas pendientes (por cobrar) y pagos aprobados / impuestos estimados (por pagar). */
export function expectedFlows(s: EnterpriseState, project = "all"): Flow[] {
  return all(() => {
    const out: Flow[] = [];
    for (const r of paymentRows(s)) {
      if (r.remaining <= 0 || (project !== "all" && r.project !== project)) continue;
      out.push({ kind: "in", label: r.label, due: r.due, amount: r.remaining, currency: contractCurrency(s, r.customerId), ref: r.customerId, href: `/cobros/` });
    }
    // Pagos de la empresa: mismos vencimientos que el Centro de Vencimientos y el panel (deudas aprobadas y gastos
    // estimados con monto). Los recordatorios sin monto no se proyectan como dinero.
    for (const d of dueItems(s, 400)) {
      if (d.done || !d.amount || !isCompanyPayable(d) || (project !== "all" && d.project && d.project !== project)) continue;
      out.push({ kind: "out", label: d.cat === "Proveedores" ? dedupe(`${d.title} · ${d.detail}`) : `${d.title} (estimado)`, due: d.due, amount: d.amount, currency: (d.currency ?? "PYG") as Currency, ref: d.id, href: d.href });
    }
    return out;
  });
}

/** Proyección por moneda a 7, 30 y 90 días: saldo actual + cobros previstos − pagos previstos (los vencidos por pagar se incluyen; los vencidos por cobrar no). */
export function cashForecast(s: EnterpriseState, project = "all", horizons = [7, 30, 90]) {
  const flows = expectedFlows(s, project);
  const bal = accountBalances(s);
  const pol = treasuryPolicyOf(s);
  return (["USD", "PYG"] as Currency[]).map((cur) => {
    const balance = r2(bal.filter((b) => b.account.currency === cur && !b.account.archived).reduce((a, b) => a + b.balance, 0));
    const fs = flows.filter((f) => f.currency === cur);
    const overdueIn = r2(fs.filter((f) => f.kind === "in" && f.due < SNAPSHOT).reduce((a, f) => a + f.amount, 0));
    const overdueOut = r2(fs.filter((f) => f.kind === "out" && f.due < SNAPSHOT).reduce((a, f) => a + f.amount, 0));
    const min = cur === "USD" ? pol.minBalanceUSD : pol.minBalancePYG;
    const rows = horizons.map((h) => {
      const end = plus(SNAPSHOT, h);
      const inflow = r2(fs.filter((f) => f.kind === "in" && f.due >= SNAPSHOT && f.due <= end).reduce((a, f) => a + f.amount, 0));
      const outflow = r2(fs.filter((f) => f.kind === "out" && f.due <= end).reduce((a, f) => a + f.amount, 0));
      const projected = r2(balance + inflow - outflow);
      const worst = r2(balance - outflow);
      return { days: h, inflow, outflow, projected, worst, risk: projected < 0 ? "Déficit" : worst < 0 ? "Depende de cobros" : projected < min ? "Bajo el mínimo" : "" };
    });
    return { currency: cur, balance, overdueIn, overdueOut, min, rows };
  });
}

/**
 * Proyección diaria a `days` días por moneda. Supuestos (se muestran en pantalla):
 * 1) saldo inicial = saldo actual de las cuentas activas; 2) se pagan en su fecha las deudas aprobadas y los gastos
 * estimados (los vencidos, hoy); 3) las cuotas futuras se cobran en su vencimiento; las vencidas NO se cuentan;
 * 4) escenario "cobros demorados": las cuotas futuras llegan `delay` días tarde. Sin intereses, recargos ni conversión.
 */
export function dailyProjection(s: EnterpriseState, cur: Currency, project = "all", days = 90, delay = 30) {
  const flows = expectedFlows(s, project).filter((f) => f.currency === cur);
  const start = accountBalances(s).filter((b) => b.account.currency === cur && !b.account.archived).reduce((a, b) => a + b.balance, 0);
  const pol = treasuryPolicyOf(s);
  const min = cur === "USD" ? pol.minBalanceUSD : pol.minBalancePYG;
  const day = (f: { due: string }) => (f.due < SNAPSHOT ? SNAPSHOT : f.due);
  const series: { date: string; base: number; delayed: number }[] = [];
  let base = start, delayed = start;
  for (let i = 0; i <= days; i++) {
    const d = plus(SNAPSHOT, i);
    for (const f of flows) {
      if (f.kind === "out" && day(f) === d) { base -= f.amount; delayed -= f.amount; }
      if (f.kind === "in" && f.due >= SNAPSHOT && f.due === d) base += f.amount;
      if (f.kind === "in" && f.due >= SNAPSHOT && plus(f.due, delay) === d) delayed += f.amount;
    }
    series.push({ date: d, base: r2(base), delayed: r2(delayed) });
  }
  const firstBelow = (k: "base" | "delayed", lim: number) => series.find((p) => p[k] < lim);
  const deficit = firstBelow("base", 0);
  const causes = deficit
    ? flows.filter((f) => f.kind === "out" && day(f) <= deficit.date).sort((a, b) => b.amount - a.amount).slice(0, 4)
    : [];
  const inflows = flows.filter((f) => f.kind === "in" && f.due >= SNAPSHOT && f.due <= plus(SNAPSHOT, days)).reduce((a, f) => a + f.amount, 0);
  return {
    currency: cur, start: r2(start), min, series,
    deficit: deficit ? { date: deficit.date, amount: r2(-deficit.base) } : null,
    delayedDeficit: firstBelow("delayed", 0) ? { date: firstBelow("delayed", 0)!.date, amount: r2(-firstBelow("delayed", 0)!.delayed) } : null,
    belowMin: firstBelow("base", min)?.date ?? null,
    causes,
    expectedCollections: r2(inflows),
  };
}

/** Saldo real de fin de cada día de los últimos `days` días (solo movimientos registrados). */
export function actualSeries(s: EnterpriseState, cur: Currency, days = 30) {
  const bal = accountBalances(s).filter((b) => b.account.currency === cur);
  const today = bal.reduce((a, b) => a + b.balance, 0);
  const mv = all(() => cashMovements(s, "all")).filter((m) => m.currency === cur);
  const out: { date: string; balance: number }[] = [];
  for (let i = days; i >= 0; i--) {
    const d = plus(SNAPSHOT, -i);
    const after = mv.filter((m) => (m.date || SNAPSHOT) > d && (m.date || SNAPSHOT) <= SNAPSHOT).reduce((a, m) => a + m.amount, 0);
    out.push({ date: d, balance: r2(today - after) });
  }
  return out;
}
