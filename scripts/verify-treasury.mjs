// Etapa 8 · Caja, bancos y presupuesto: saldos por cuenta y moneda, suficiencia por cuenta, transferencias que no son
// ingreso, anulaciones, devoluciones, cierre de períodos, rubros del presupuesto sin doble conteo y permisos.
import assert from "node:assert/strict";
import {
  seedState, applyAction, migrateSaved, summary, accountBalances, accountBalance, accountsOf, budgetRows, cashMovements, requestList,
} from "../lib/enterprise.ts";
import { budgetReport } from "../lib/falcon-reports.ts";
import { financialReport } from "../lib/reports.ts";
import { setCurrencyView } from "../lib/currency.ts";
import { resetCatalogCache, syncCatalog } from "../lib/catalog.ts";
import { projectInventory } from "../lib/panel.ts";
import { checkAction } from "../lib/security.ts";

let checks = 0;
const test = (name, fn) => {
  try { resetCatalogCache(); syncCatalog(seedState); fn(); } finally { setCurrencyView(null); resetCatalogCache(); syncCatalog(seedState); }
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);
const FIN = { id: "f", name: "Finanzas", manager: false, role: "finance" };
const BOSS = { id: "b", name: "Dirección", manager: true, role: "admin" };
const byCur = (s, cur) => accountBalances(s).filter((x) => x.account.currency === cur).reduce((a, x) => a + x.balance, 0);
const panelCash = (s, cur) => { setCurrencyView(cur); const v = summary(s, "all").cash; setCurrencyView(null); return v; };
const op = (s, o) => applyAction(s, { type: "cash-op", op: { date: "2026-11-15", description: "Prueba", ...o }, actor: FIN });

test("Panel cash = sum of account balances, per currency; opening balances are not counted twice", () => {
  const s = seed();
  for (const c of ["USD", "PYG"]) assert.equal(Math.round(byCur(s, c) * 100), Math.round(panelCash(s, c) * 100), c);
  const old = seed();
  for (const k of ["accounts", "cashOps", "paidAccounts", "budgetLines"]) delete old[k];
  const m = migrateSaved(JSON.stringify(old)).state;
  for (const c of ["USD", "PYG"]) assert.equal(byCur(m, c), byCur(s, c), `migrated ${c}`);
});

test("Insufficient USD account is not rescued by PYG money (no currency mixing in the funds check)", () => {
  let s = applyAction(seed(), { type: "account-create", account: { name: "Banco chico USD", kind: "Banco", currency: "USD", opening: 100, openingDate: "2026-11-01" }, actor: FIN });
  const acc = accountsOf(s).at(-1).id;
  s = applyAction(s, { type: "request", record: { id: "OC-900", project: "luzzo", company: "Proveedor USD", name: "Equipo importado", type: "Compra", amount: 500, due: "2026-11-20", status: "Pendiente de aprobación", currency: "USD" } });
  s = applyAction(s, { type: "approve", id: "OC-900" });
  assert(accountBalance(s, "CTA-03") > 1e9, "PYG has plenty");
  assert.throws(() => applyAction(s, { type: "pay-order", id: "OC-900", account: acc }), /Saldo insuficiente en Banco chico USD/);
  assert.throws(() => applyAction(s, { type: "pay-order", id: "OC-900", account: "CTA-03" }), /moneda/);
  s = applyAction(s, { type: "pay-order", id: "OC-900", account: "CTA-01" });
  assert.equal(accountBalance(s, "CTA-01"), accountBalance(seed(), "CTA-01") - 500);
});

test("Transfers move money between accounts but are never income or expense; cross-currency needs both amounts", () => {
  let s = seed();
  const rep0 = financialReport(s, { project: "all" });
  const usd0 = byCur(s, "USD");
  s = op(s, { type: "Transferencia", account: "CTA-01", toAccount: "CTA-02", amount: 10000 });
  assert.equal(byCur(s, "USD"), usd0, "same-currency transfer keeps the USD total");
  assert.equal(accountBalance(s, "CTA-02"), 10000);
  assert.equal(panelCash(s, "USD"), usd0);
  assert.deepEqual(financialReport(s, { project: "all" }).collected, rep0.collected);
  assert.throws(() => op(s, { type: "Transferencia", account: "CTA-01", toAccount: "CTA-03", amount: 1000 }), /indique el monto acreditado/);
  s = op(s, { type: "Transferencia", account: "CTA-01", toAccount: "CTA-03", amount: 1000, toAmount: 7300000 });
  assert.equal(byCur(s, "USD"), usd0 - 1000);
  assert.equal(panelCash(s, "USD"), usd0 - 1000, "panel follows the account engine");
  assert.throws(() => op(s, { type: "Transferencia", account: "CTA-02", toAccount: "CTA-01", amount: 999999 }), /Saldo insuficiente/);
  assert(cashMovements(s).filter((m) => m.transfer).every((m) => m.type === "Transferencia"));
});

test("Bank fees and other income/expense change the account and the panel once; reversal restores with a counter-entry", () => {
  let s = seed();
  const usd0 = byCur(s, "USD");
  s = op(s, { type: "Gasto bancario", account: "CTA-01", amount: 35 });
  s = op(s, { type: "Otro ingreso", account: "CTA-01", amount: 200 });
  assert.equal(byCur(s, "USD"), usd0 - 35 + 200);
  assert.equal(panelCash(s, "USD"), usd0 - 35 + 200);
  const id = s.cashOps.find((o) => o.type === "Gasto bancario").id;
  assert.throws(() => applyAction(s, { type: "cash-op-reverse", id, reason: "", actor: FIN }), /motivo/);
  s = applyAction(s, { type: "cash-op-reverse", id, reason: "Cargo devuelto por el banco", actor: FIN });
  assert.equal(byCur(s, "USD"), usd0 + 200);
  assert(s.cashOps.find((o) => o.id === id), "original kept");
});

test("Collections, reversals and refunds land on the chosen account exactly once", () => {
  let s = seed();
  const u = projectInventory(s, "luzzo").list.filter((x) => x.status === "Disponible")[0].unit;
  s = applyAction(s, { type: "contract", record: { id: u.id, project: "luzzo", name: "Cliente Caja", unit: u.label, price: 130000, listPrice: 130000, deposit: 0, depositExpected: 30000, installment: 0, paidMonths: 0, currency: "USD", plan: { deposits: [{ amount: 30000, due: "2026-11-10" }], count: 10, firstDue: "2026-12-15", interim: [] } } });
  const caja0 = accountBalance(s, "CTA-02");
  s = applyAction(s, { type: "payment", contractId: u.id, amount: 30000, date: "2026-11-15", method: "Efectivo", account: "CTA-02", reference: "", actor: FIN });
  assert.equal(accountBalance(s, "CTA-02"), caja0 + 30000);
  const pid = s.payments.at(-1).id;
  s = applyAction(s, { type: "payment-reverse", id: pid, reason: "error", actor: FIN });
  assert.equal(accountBalance(s, "CTA-02"), caja0);
  s = applyAction(s, { type: "payment", contractId: u.id, amount: 30000, date: "2026-11-15", method: "Transferencia bancaria", account: "CTA-01", reference: "T1", actor: FIN });
  s = applyAction(s, { type: "rescission-create", contractId: u.id, reason: "x", actor: BOSS });
  const r = s.rescissions.at(-1);
  s = applyAction(s, { type: "rescission-decide", id: r.id, approve: true, note: "ok", actor: BOSS });
  const b1 = accountBalance(s, "CTA-01");
  assert.throws(() => applyAction(s, { type: "rescission-refund", id: r.id, amount: 5000, date: "2026-11-15", reference: "A", account: "CTA-02", actor: FIN }), /Saldo insuficiente/);
  s = applyAction(s, { type: "rescission-refund", id: r.id, amount: 5000, date: "2026-11-15", reference: "A", account: "CTA-01", actor: FIN });
  assert.equal(accountBalance(s, "CTA-01"), b1 - 5000);
  assert.equal(cashMovements(s).filter((m) => m.type === "Devolución").length, 1);
  for (const c of ["USD", "PYG"]) assert.equal(Math.round(byCur(s, c) * 100), Math.round(panelCash(s, c) * 100), c);
});

test("Accounts: unique names, no deletion with movements, archive only at zero balance, opening locked once used", () => {
  let s = seed();
  assert.throws(() => applyAction(s, { type: "account-create", account: { name: "Caja · dólares (demo)", kind: "Caja", currency: "USD", opening: 0, openingDate: "2026-11-01" }, actor: FIN }), /Ya existe/);
  assert.throws(() => applyAction(s, { type: "account-delete", id: "CTA-01", actor: FIN }), /movimientos/);
  assert.throws(() => applyAction(s, { type: "account-archive", id: "CTA-01", archived: true, actor: FIN }), /saldo cero/);
  assert.throws(() => applyAction(s, { type: "account-update", id: "CTA-01", patch: { opening: 1 }, actor: FIN }), /movimientos/);
  s = applyAction(s, { type: "account-create", account: { name: "Banco nuevo", kind: "Banco", currency: "PYG", opening: 0, openingDate: "2026-11-15" }, actor: FIN });
  const nid = accountsOf(s).at(-1).id;
  s = applyAction(s, { type: "account-archive", id: nid, archived: true, actor: FIN });
  assert.throws(() => applyAction(s, { type: "cash-op", op: { type: "Otro ingreso", account: nid, amount: 1, date: "2026-11-15", description: "x" }, actor: FIN }), /archivada/);
});

test("Closed periods reject money operations dated in them; only an admin reopens with a reason", () => {
  let s = applyAction(seed(), { type: "period-close", month: "2026-10", actor: FIN });
  assert.throws(() => op(s, { type: "Otro egreso", account: "CTA-01", amount: 10, date: "2026-10-20" }), /cerrado/);
  assert.doesNotThrow(() => op(s, { type: "Otro egreso", account: "CTA-01", amount: 10, date: "2026-11-02" }));
  s = applyAction(s, { type: "period-close", month: "2026-11", actor: FIN });
  const u = projectInventory(s, "luzzo").list.filter((x) => x.status === "Disponible")[0].unit;
  assert.throws(() => applyAction(s, { type: "cash-op", op: { type: "Gasto bancario", account: "CTA-01", amount: 5, date: "2026-11-15", description: "x" }, actor: FIN }), /cerrado/);
  assert.equal(checkAction({ role: "finance" }, "period-reopen") !== null, true, "finance cannot reopen");
  assert.throws(() => applyAction(s, { type: "period-reopen", month: "2026-11", reason: "", actor: BOSS }), /motivo/);
  s = applyAction(s, { type: "period-reopen", month: "2026-11", reason: "Corrección de conciliación", actor: BOSS });
  assert.doesNotThrow(() => op(s, { type: "Gasto bancario", account: "CTA-01", amount: 5 }));
  void u;
});

test("Cash count records differences; an adjustment needs a manager and an explanation", () => {
  let s = op(seed(), { type: "Transferencia", account: "CTA-01", toAccount: "CTA-02", amount: 1000 });
  s = applyAction(s, { type: "cash-count", account: "CTA-02", date: "2026-11-15", counted: 990, note: "", actor: FIN });
  assert.equal(s.cashCounts.at(-1).difference, -10);
  assert.equal(accountBalance(s, "CTA-02"), 1000, "no automatic adjustment");
  assert.throws(() => applyAction(s, { type: "cash-count", account: "CTA-02", date: "2026-11-15", counted: 990, note: "faltante", adjust: true, actor: FIN }), /responsable/);
  s = applyAction(s, { type: "cash-count", account: "CTA-02", date: "2026-11-15", counted: 990, note: "faltante de caja chica", adjust: true, actor: BOSS });
  assert.equal(accountBalance(s, "CTA-02"), 990);
});

test("Reconciliation stores statement vs system difference for the month", () => {
  let s = seed();
  const sys = accountBalance(s, "CTA-01");
  s = applyAction(s, { type: "reconcile", account: "CTA-01", month: "2026-11", statement: sys - 40, matched: [], note: "Comisión no registrada", actor: FIN });
  assert.equal(s.reconciliations.at(-1).difference, -40);
  assert.throws(() => applyAction(s, { type: "reconcile", account: "CTA-01", month: "2026-11", statement: 0, matched: ["NO-EXISTE"], note: "", actor: FIN }), /no pertenecen/);
});

test("Budget lines: initial = project budget, actual = report (spent + committed), each cost counted once through approve → pay", () => {
  let s = seed();
  const rows = budgetRows(s, "luzzo");
  setCurrencyView("PYG");
  const rep = budgetReport(s, "luzzo");
  setCurrencyView(null);
  assert.equal(rows.reduce((a, r) => a + r.initial, 0), rep.budget);
  assert.equal(Math.round(rows.reduce((a, r) => a + r.actual, 0)), Math.round(rep.spent + rep.committed));
  const pend = requestList(s).find((r) => r.project === "luzzo" && !s.approved.includes(r.id) && !s.paidOrders.includes(r.id) && r.status !== "Aprobado" && (r.currency ?? "PYG") === "PYG");
  const line = rows.find((r) => r.requests.includes(pend.id));
  s = applyAction(s, { type: "approve", id: pend.id });
  const afterApprove = budgetRows(s, "luzzo").find((r) => r.id === line.id);
  assert.equal(afterApprove.actual, line.actual + pend.amount, "approval = cost incurred once");
  s = applyAction(s, { type: "pay-order", id: pend.id, account: "CTA-03" });
  const afterPay = budgetRows(s, "luzzo").find((r) => r.id === line.id);
  assert.equal(afterPay.actual, afterApprove.actual, "paying does not add cost again");
  assert.equal(afterPay.unpaid, afterApprove.unpaid - pend.amount);
  s = applyAction(s, { type: "expense", record: { project: "luzzo", category: "Mano de obra", company: "Cuadrilla", name: "Jornales", amount: 5000000, date: "2026-11-15" }, budgetLine: "RB-04", account: "CTA-03" });
  assert.equal(budgetRows(s, "luzzo").find((r) => r.id === "RB-04").actual, rows.find((r) => r.id === "RB-04").actual + 5000000);
});

test("Budget revisions keep before/after/reason/approver; only a manager approves", () => {
  let s = seed();
  assert.throws(() => applyAction(s, { type: "budget-revise", id: "RB-09", amount: 4000000000, reason: "Cambio de cerramientos", actor: FIN }), /responsable/);
  s = applyAction(s, { type: "budget-revise", id: "RB-09", amount: 4000000000, reason: "Cambio de cerramientos", actor: BOSS });
  const l = budgetRows(s, "luzzo").find((r) => r.id === "RB-09");
  assert.equal(l.initial, 3600000000);
  assert.equal(l.current, 4000000000);
  assert.deepEqual(l.revisions.at(-1), { date: "2026-11-15", before: 3600000000, after: 4000000000, reason: "Cambio de cerramientos", by: "Dirección" });
  s = applyAction(s, { type: "budget-line-create", project: "luzzo", name: "Paisajismo", amount: 150000000, actor: FIN });
  assert(budgetRows(s, "luzzo").some((r) => r.name === "Paisajismo" && r.actual === 0));
});

test("Six roles: treasury for owner/finance, budget for architect, nothing for sales, buildings or read-only", () => {
  const can = (role, t) => !checkAction({ role }, t);
  for (const t of ["cash-op", "account-create", "reconcile", "period-close"]) {
    assert(can("admin", t) && can("finance", t), t);
    for (const r of ["architect", "sales", "buildings", "viewer"]) assert(!can(r, t), `${r} ${t}`);
  }
  assert(can("architect", "budget-line-create") && !can("architect", "budget-revise"), "architect proposes lines, does not approve revisions");
  assert(can("admin", "budget-revise") && can("admin", "period-reopen") && !can("finance", "period-reopen"));
  for (const r of ["sales", "buildings", "viewer"]) assert(!can(r, "budget-line-create"), r);
});

console.log(`${checks} treasury checks passed.`);
