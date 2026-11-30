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
import { dueBoard } from "../lib/panel.ts";
import { cashForecast, dailyProjection } from "../lib/forecast.ts";
import { dueItems, dueNature } from "../lib/vencimientos.ts";
import { attachmentError } from "../lib/treasury.ts";
import { lastCollection, clientPortfolio, contractClientOf } from "../lib/enterprise.ts";
import fs from "node:fs";
import { search } from "../lib/search.ts";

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
  assert.equal(Math.round(rows.reduce((a, r) => a + r.actual + r.openCommitments, 0)), Math.round(rep.spent + rep.committed));
  const pend = requestList(s).find((r) => r.project === "luzzo" && !s.approved.includes(r.id) && !s.paidOrders.includes(r.id) && r.status !== "Aprobado" && (r.currency ?? "PYG") === "PYG");
  const line = rows.find((r) => r.requests.includes(pend.id));
  s = applyAction(s, { type: "approve", id: pend.id });
  const afterApprove = budgetRows(s, "luzzo").find((r) => r.id === line.id);
  assert.equal(afterApprove.actual + afterApprove.openCommitments, line.actual + line.openCommitments + pend.amount, "approval = cost recognized once");
  s = applyAction(s, { type: "pay-order", id: pend.id, account: "CTA-03" });
  const afterPay = budgetRows(s, "luzzo").find((r) => r.id === line.id);
  assert.equal(afterPay.actual + afterPay.openCommitments, afterApprove.actual + afterApprove.openCommitments, "paying does not add cost again");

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

test("Panel overdue company payments = cash overdue payables, per currency (same source and same rules)", () => {
  const s = seed();
  const panel = dueBoard(s).windows.vencidos.pagoTotals;
  for (const f of cashForecast(s)) assert.equal(Math.round(f.overdueOut), Math.round(panel[f.currency] ?? 0), f.currency);
  const kinds = new Set(dueItems(s).map((d) => `${d.cat}:${dueNature(d)}`));
  assert(kinds.has("Proveedores:Deuda") && [...kinds].some((k) => k.endsWith(":Recordatorio")), "debts and plain reminders are told apart");
});

test("Tax and vehicle payments leave the chosen account exactly once; reminders without amount are not money", () => {
  let s = seed();
  const b0 = accountBalance(s, "CTA-03");
  s = applyAction(s, { type: "tax-done", id: "IMP-001", account: "CTA-03", actor: FIN });
  assert.equal(accountBalance(s, "CTA-03"), b0 - 96000000);
  assert.throws(() => applyAction(s, { type: "tax-done", id: "IMP-001", account: "CTA-03", actor: FIN }), /ya figura/);
  assert.throws(() => applyAction(s, { type: "tax-done", id: "IMP-002", account: "CTA-01", actor: FIN }), /moneda/);
  s = applyAction(s, { type: "vehicle-obligation-complete", id: "OBL-001", date: "2026-11-15", paid: 180000, nextDue: "2027-11-08", account: "CTA-03" });
  assert.equal(accountBalance(s, "CTA-03"), b0 - 96000000 - 180000);
  for (const c of ["USD", "PYG"]) assert.equal(Math.round(byCur(s, c)), Math.round(panelCash(s, c)), c);
  s = applyAction(s, { type: "reminder", record: { id: "REC-X", project: "luzzo", title: "Llamar al escribano", due: "2026-11-20", done: false } });
  const fl = dailyProjection(s, "PYG");
  assert(!fl.causes.some((c) => /escribano/.test(c.label)), "a reminder is never a payment");
});

test("Direct construction expenses wait for approval; registering is not paying; only a manager records them as paid", () => {
  let s = seed();
  const ARQ = { id: "a", name: "Arquitecto", manager: false, role: "architect" };
  const cash0 = byCur(s, "PYG");
  s = applyAction(s, { type: "expense", record: { project: "luzzo", category: "Materiales", company: "Corralón", name: "Cemento", amount: 2000000, date: "2026-11-15" }, actor: ARQ });
  const g = s.requests.at(-1);
  assert.equal(g.status, "Pendiente de aprobación");
  assert.equal(byCur(s, "PYG"), cash0, "no cash movement yet");
  assert.throws(() => applyAction(s, { type: "expense", record: { project: "luzzo", category: "Materiales", company: "X", name: "Y", amount: 1, date: "2026-11-15" }, payNow: true, actor: ARQ }), /responsable/);
  s = applyAction(s, { type: "approve", id: g.id });
  s = applyAction(s, { type: "pay-order", id: g.id, account: "CTA-03" });
  assert.equal(byCur(s, "PYG"), cash0 - 2000000);
  assert.throws(() => applyAction(s, { type: "pay-order", id: g.id, account: "CTA-03" }), /aprobación previa/, "cannot be paid twice");
});

test("Cross-currency transfer keeps source, target, rate and bank fee apart; reversal fixes both accounts and the fee", () => {
  let s = seed();
  const u0 = accountBalance(s, "CTA-01"), p0 = accountBalance(s, "CTA-03");
  s = op(s, { type: "Transferencia", account: "CTA-01", toAccount: "CTA-03", amount: 1000, toAmount: 7300000, fee: 15 });
  assert.equal(accountBalance(s, "CTA-01"), u0 - 1015);
  assert.equal(accountBalance(s, "CTA-03"), p0 + 7300000);
  const mv = cashMovements(s).filter((m) => m.opId === s.cashOps.at(-1).id);
  assert.deepEqual(mv.map((m) => m.type).sort(), ["Gasto bancario", "Transferencia", "Transferencia"]);
  s = applyAction(s, { type: "cash-op-reverse", id: s.cashOps.at(-1).id, reason: "Error de cuenta", actor: FIN });
  assert.equal(accountBalance(s, "CTA-01"), u0);
  assert.equal(accountBalance(s, "CTA-03"), p0);
});

test("Closing keeps period balances and history; later reversals in an open month do not change them", () => {
  let s = op(seed(), { type: "Otro egreso", account: "CTA-01", amount: 100, date: "2026-11-02", description: "x" });
  const opId = s.cashOps.at(-1).id;
  s = applyAction(s, { type: "period-close", month: "2026-10", actor: FIN });
  const oct = s.closedPeriods.find((p) => p.month === "2026-10").balances["CTA-01"];
  s = applyAction(s, { type: "cash-op-reverse", id: opId, reason: "duplicado", actor: FIN });
  assert.equal(s.closedPeriods.find((p) => p.month === "2026-10").balances["CTA-01"], oct);
  s = applyAction(s, { type: "period-reopen", month: "2026-10", reason: "ajuste", actor: BOSS });
  s = applyAction(s, { type: "period-close", month: "2026-10", actor: FIN });
  assert.deepEqual(s.periodLog.map((e) => e.action), ["Cierre", "Reapertura", "Cierre"]);
  assert.throws(() => applyAction(s, { type: "period-close", month: "2027-01", actor: FIN }), /iniciados/);
});

test("Reconciliation history keeps every attempt, unmatched items and differences, and never creates cash movements", () => {
  let s = seed();
  const n0 = cashMovements(s).length;
  const sys = accountBalance(s, "CTA-01");
  s = applyAction(s, { type: "reconcile", account: "CTA-01", month: "2026-11", statement: sys - 40, matched: [], note: "1er intento", actor: FIN });
  s = applyAction(s, { type: "reconcile", account: "CTA-01", month: "2026-11", statement: sys, matched: [], note: "2do intento", actor: FIN });
  assert.equal(s.reconciliations.length, 2);
  assert(s.reconciliations[0].unmatched.length > 0);
  assert.equal(cashMovements(s).length, n0);
});

test("Budget split: open purchase commitments are not executed cost; reception executes it once; estimates to complete need a manager", () => {
  let s = seed();
  s = applyAction(s, { type: "request", record: { id: "OC-950", project: "luzzo", company: "Ascensores SA", name: "Ascensor · equipo", type: "Compra", amount: 900000000, due: "2026-12-20", status: "Pendiente de aprobación" } });
  s = applyAction(s, { type: "budget-assign", requestId: "OC-950", lineId: "RB-08" });
  s = applyAction(s, { type: "approve", id: "OC-950" });
  let l = budgetRows(s, "luzzo").find((r) => r.id === "RB-08");
  assert.equal(l.openCommitments, 900000000);
  assert.equal(l.actual, 0);
  assert.equal(l.remaining, l.current - 900000000);
  assert(l.forecastIsMinimum, "without an estimate the final cost is only a minimum");
  s = applyAction(s, { type: "deliver", id: "OC-950" });
  l = budgetRows(s, "luzzo").find((r) => r.id === "RB-08");
  assert.equal(l.openCommitments, 0);
  assert.equal(l.actual, 900000000);
  assert.equal(l.unpaid, 900000000);
  assert.throws(() => applyAction(s, { type: "budget-etc", id: "RB-08", amount: 1000000000, note: "instalación", actor: FIN }), /responsable/);
  s = applyAction(s, { type: "budget-etc", id: "RB-08", amount: 1000000000, note: "Instalación y puesta en marcha (cotización)", actor: BOSS });
  l = budgetRows(s, "luzzo").find((r) => r.id === "RB-08");
  assert.equal(l.forecast, 1900000000);
  assert.equal(l.risk, "Riesgo");
});

test("Daily projection: overdue receivables are not assumed collected; deficit date, causes and delayed-collections scenario", () => {
  const s = seed();
  const p = dailyProjection(s, "PYG");
  assert(p.deficit, "the demo has a PYG deficit");
  assert(p.causes.length > 0 && p.causes.every((c) => c.kind === "out"));
  assert(p.series.every((x, i) => x.delayed <= x.base + 0.01 || i === 0));
  const u = dailyProjection(s, "USD");
  const overdueUSD = cashForecast(s).find((f) => f.currency === "USD").overdueIn;
  assert(overdueUSD > 0);
  assert.equal(u.series[0].base, u.start, "nothing overdue is added on day 0");
});

test("Tax payment: closed period, unauthorized roles and a second payment are rejected; budget estimates need a manager", () => {
  let s = applyAction(seed(), { type: "period-close", month: "2026-10", actor: FIN });
  assert.throws(() => applyAction(s, { type: "tax-done", id: "IMP-001", date: "2026-10-20", account: "CTA-03", actor: FIN }), /cerrado/);
  for (const r of ["sales", "buildings", "viewer"]) assert(checkAction({ role: r }, "tax-done"), `${r} cannot pay taxes`);
  for (const r of ["sales", "viewer", "architect"]) assert(checkAction({ role: r }, "cash-op-reverse"), `${r} cannot reverse`);
  const b0 = accountBalance(s, "CTA-03");
  assert.throws(() => applyAction(s, { type: "tax-done", id: "IMP-001", date: "2026-12-20", account: "CTA-03", actor: FIN }), /futura/, "a future-dated payment would never reach the balance");
  s = applyAction(s, { type: "tax-done", id: "IMP-001", date: "2026-11-10", account: "CTA-03", actor: FIN });
  assert.throws(() => applyAction(s, { type: "tax-done", id: "IMP-001", account: "CTA-04", actor: FIN }));
  assert.equal(accountBalance(s, "CTA-03"), b0 - 96000000);
  assert.equal(s.companyPayments.filter((p) => p.ref === "IMP-001").length, 1);
});

test("Attachments: only PDF/JPG/PNG up to 5 MB; a storage failure saves nothing and says so; the UI says files stay in this browser", () => {
  assert.equal(attachmentError("application/pdf", 1000), null);
  assert.equal(attachmentError("image/png", 5 * 1024 * 1024), null);
  assert.match(attachmentError("application/x-msdownload", 10), /PDF/);
  assert.match(attachmentError("image/jpeg", 5 * 1024 * 1024 + 1), /5 MB/);
  assert.match(attachmentError("image/jpeg", 0), /5 MB/);
  const ui = fs.readFileSync("components/treasury/attachments.tsx", "utf8");
  assert.match(ui, /try \{\s*await saveArchive/);
  assert.match(ui, /No se guardó nada/);
  assert.match(ui, /solo en este navegador/);
  assert.match(ui, /sensitiveDocs/, "viewing needs the sensitive-documents permission");
  const ctx = fs.readFileSync("components/enterprise/context.tsx", "utf8");
  assert(ctx.indexOf("localStorage.setItem") > -1 && ctx.indexOf("localStorage.setItem") < ctx.indexOf("setState(next"), "state is saved before it is shown: no half operation on storage failure");
});

test("Buyer card: installment dues carry their contract; last collection comes from the cash list and ignores reversals", () => {
  let s = seed();
  const dues = dueItems(s, 400).filter((d) => d.cat === "Cuotas de clientes");
  assert(dues.length > 0 && dues.every((d) => d.contractId && d.href.endsWith(encodeURIComponent(d.contractId))));
  const cid = dues[0].contractId;
  const k = clientPortfolio(s, contractClientOf(s)[cid]).contracts.find((x) => x.id === cid);
  const before = lastCollection(s, cid);
  s = applyAction(s, { type: "payment", contractId: cid, amount: k.currency === "USD" ? 100 : 100000, date: "2026-11-15", method: "Transferencia bancaria", account: k.currency === "USD" ? "CTA-01" : "CTA-03", reference: "T-1", actor: FIN });
  const after = lastCollection(s, cid);
  assert.equal(after.date, "2026-11-15");
  assert.equal(after.amount, k.currency === "USD" ? 100 : 100000);
  s = applyAction(s, { type: "payment-reverse", id: s.payments.at(-1).id, reason: "error", actor: BOSS });
  assert.deepEqual(lastCollection(s, cid), before, "a reversed payment is not the last collection");
});

test("Links between modules: collections carry their contract, supplier payments their request; search finds a buyer by phone", () => {
  let s = seed();
  const cid = dueItems(s, 400).find((d) => d.cat === "Cuotas de clientes").contractId;
  const k = clientPortfolio(s, contractClientOf(s)[cid]).contracts.find((x) => x.id === cid);
  s = applyAction(s, { type: "payment", contractId: cid, amount: k.currency === "USD" ? 100 : 100000, date: "2026-11-15", method: "Transferencia bancaria", account: k.currency === "USD" ? "CTA-01" : "CTA-03", reference: "T-9", actor: FIN });
  const pay = s.payments.at(-1);
  const mv = cashMovements(s).find((m) => m.paymentId === pay.id);
  assert.equal(mv.contractId, cid);
  const approved = requestList(s).find((r) => r.status === "Aprobado" && (r.currency ?? "PYG") === "PYG");
  s = applyAction(s, { type: "pay-order", id: approved.id, account: "CTA-03" });
  assert.equal(cashMovements(s).find((m) => m.id === approved.id).requestId, approved.id);
  const clientId = contractClientOf(s)[cid];
  s = applyAction(s, { type: "client-update", id: clientId, patch: { phone: "0981 555 777" } });
  const hits = search(s, "0981555777", {});
  assert(hits.some((h) => h.kind === "customer" && h.contractId === cid), "phone digits find the buyer");
  assert.equal(search(s, "0981555777", { viewer: { role: "architect", projects: [] } }).length, 0, "without sales permission the phone finds nothing");
});

test("A buyer with USD and PYG contracts: the client file shows every contract under any header currency, totals never mixed", () => {
  const s = seed();
  const map = contractClientOf(s);
  const usd = Object.keys(map).find((k) => clientPortfolio(s, map[k]).contracts.some((x) => x.id === k && x.currency === "USD"));
  const pyg = Object.keys(map).find((k) => clientPortfolio(s, map[k]).contracts.some((x) => x.id === k && x.currency === "PYG"));
  s.contractClient = { ...map, [pyg]: map[usd] };
  for (const view of [null, "USD", "PYG"]) {
    setCurrencyView(view);
    const pf = clientPortfolio(s, map[usd]);
    assert.deepEqual(pf.contracts.map((k) => k.id).sort(), [usd, pyg].sort(), `view ${view}`);
    assert.deepEqual(pf.totals.map((x) => x.currency).sort(), ["PYG", "USD"], "one total per currency");
    const pT = pf.totals.find((x) => x.currency === "PYG");
    assert.equal(pT.price, pf.contracts.find((k) => k.id === pyg).price, "PYG total has only PYG contracts");
  }
  setCurrencyView(null);
  const ui = fs.readFileSync("components/sales/client-file.tsx", "utf8");
  assert.match(ui, /if \(k\.currency !== currency\) setCurrency\(k\.currency\)/, "opening a contract switches to its currency first");
  assert.match(fs.readFileSync("components/enterprise/finder.tsx", "utf8"), /if \(fileCur && fileCur !== currency\) setCurrency\(fileCur\)/);
});

console.log(`${checks} treasury checks passed.`);
