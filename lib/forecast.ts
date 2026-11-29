// Resumen de tesorería: lo REALIZADO (movimientos de caja y bancos) y lo PREVISTO (cuotas por cobrar y pagos
// programados) se calculan por separado. Las proyecciones son estimaciones: los cobros futuros no están garantizados.
import { accountBalances, cashMovements, paymentRows, contractCurrency, requestList, requestStatus, netPayable, treasuryPolicyOf, SNAPSHOT, type EnterpriseState, type CashMovement } from "./enterprise.ts";
import { seedTaxes } from "./taxes.ts";
import { setCurrencyView, currencyView, curOf, type Currency } from "./currency.ts";

const plus = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const r2 = (n: number) => Math.round(n * 100) / 100;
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
    for (const q of requestList(s)) {
      if ((project !== "all" && q.project !== project) || requestStatus(s, q) !== "Aprobado") continue;
      out.push({ kind: "out", label: `${q.company} · ${q.name}`, due: q.due, amount: netPayable(s, q), currency: curOf(q, "PYG"), ref: q.id, href: `/certificaciones/?abrir=request:${q.id}` });
    }
    for (const t of (s.taxes ?? seedTaxes).items) {
      if (t.status !== "Pendiente" || !t.amount || (project !== "all" && t.project && t.project !== project)) continue;
      out.push({ kind: "out", label: `${t.name} (estimado)`, due: t.due, amount: t.amount, currency: "PYG", ref: t.id, href: "/impuestos/" });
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
