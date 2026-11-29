// Etapa 7 · Cobranzas: cobro único con reparto en varias cuotas, parcial, anticipado, manual, anulación con contrapartida,
// devoluciones, monedas separadas, redondeo, duplicados, compatibilidad con datos anteriores y permisos.
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  seedState, applyAction, migrateSaved, summary, installmentList, outstanding, openItems, paymentsOf, cashMovements, clientPortfolio, contractClientOf, contractMoney, activeReceipts,
} from "../lib/enterprise.ts";
import { dueItems } from "../lib/vencimientos.ts";
import { setCurrencyView } from "../lib/currency.ts";
import { resetCatalogCache, syncCatalog } from "../lib/catalog.ts";
import { projectInventory } from "../lib/panel.ts";
import { allocate, reminderText, waPhone } from "../lib/collections.ts";
import { financialReport } from "../lib/reports.ts";
import { paymentRows, customerList } from "../lib/enterprise.ts";
import { checkAction } from "../lib/security.ts";

let checks = 0;
const test = (name, fn) => {
  try { resetCatalogCache(); syncCatalog(seedState); fn(); } finally { setCurrencyView(null); resetCatalogCache(); syncCatalog(seedState); }
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);
const free = (s, n = 0) => projectInventory(s, "luzzo").list.filter((x) => x.status === "Disponible")[n].unit;
const FIN = { id: "u-fin", name: "Finanzas", manager: false, role: "finance" };
const BANK = { USD: "Banco · cuenta en dólares (demo)", PYG: "Banco · cuenta en guaraníes (demo)" };
/** Venta firmada: anticipo 30.000 (10.000 cobrados en la firma), 10 cuotas iguales desde dic-2026. */
function sold(s, cur = "USD", n = 0) {
  const u = free(s, n);
  const P = cur === "USD" ? 130000 : 1_000_000_000;
  const D = cur === "USD" ? 30000 : 200_000_000;
  s = applyAction(s, { type: "contract", record: { id: u.id, project: u.project, name: "Cliente Cobranza", unit: u.label, price: P, listPrice: P, deposit: cur === "USD" ? 10000 : 50_000_000, depositExpected: D, depositDate: "2026-11-15", installment: 0, paidMonths: 0, currency: cur, plan: { deposits: [{ amount: D, due: "2026-11-10" }], count: 10, firstDue: "2026-12-15", interim: [] } } });
  return { s, id: u.id };
}
const pay = (s, contractId, amount, over = {}) => applyAction(s, { type: "payment", contractId, amount, date: "2026-11-15", method: "Transferencia bancaria", account: BANK.USD, reference: `TR-${amount}-${over.ref ?? ""}`, actor: FIN, ...over });

test("Partial payment: oldest debt first (overdue deposit), the rest stays pending", () => {
  let { s, id } = sold(seed());
  const before = openItems(s, id);
  assert.equal(before[0].target, "deposit");
  assert.equal(before[0].remaining, 20000);
  s = pay(s, id, 5000);
  const p = paymentsOf(s).at(-1);
  assert.deepEqual(p.lines.map((l) => [l.target, l.amount]), [["deposit", 5000]]);
  assert.equal(openItems(s, id)[0].remaining, 15000);
});

test("One payment over several installments = one cash movement, counted once in cash and collections", () => {
  let { s, id } = sold(seed());
  const before = summary(s);
  const cashBefore = cashMovements(s).length;
  s = pay(s, id, 20000 + 10000 * 2);
  const p = paymentsOf(s).at(-1);
  assert.deepEqual(p.lines.map((l) => l.amount), [20000, 10000, 10000]);
  assert.equal(summary(s).cash, before.cash + 40000, "cash grows once by the paid amount");
  assert.equal(summary(s).collected, before.collected + 40000);
  const mv = cashMovements(s).filter((m) => m.paymentId === p.id);
  assert.equal(mv.length, 1);
  assert.equal(mv[0].amount, 40000);
  assert.equal(cashMovements(s).length, cashBefore + 1);
  assert.equal(activeReceipts(s).filter((r) => r.paymentId === p.id).length, 2, "installment lines keep the existing receipt structure");
});

test("Early payment and manual allocation to chosen installments; wrong manual sums are rejected", () => {
  let { s, id } = sold(seed());
  const last = installmentList(s).filter((i) => i.customerId === id).at(-1);
  assert.throws(() => pay(s, id, 5000, { lines: [{ target: last.id, amount: 4000 }] }), /Falta asignar/);
  assert.throws(() => pay(s, id, 15000, { lines: [{ target: last.id, amount: 15000 }] }), /supera el saldo/);
  s = pay(s, id, 10000, { lines: [{ target: last.id, amount: 10000 }] });
  assert.equal(outstanding(s, installmentList(s).find((i) => i.id === last.id)), 0, "future installment paid early");
  assert.equal(openItems(s, id)[0].target, "deposit", "older debt untouched by the manual choice");
});

test("Overpayment is never silently accepted; paying exactly the total debt settles the contract", () => {
  let { s, id } = sold(seed());
  const debt = openItems(s, id).reduce((a, i) => a + i.remaining, 0);
  assert.throws(() => pay(s, id, debt + 1), /política de anticipos/);
  s = pay(s, id, debt);
  assert.equal(openItems(s, id).length, 0);
  assert.equal(contractMoney(s, id).balance, 0);
});

test("Duplicates: the same voucher cannot be registered twice for the contract", () => {
  let { s, id } = sold(seed());
  s = pay(s, id, 1000, { ref: "X" });
  assert.throws(() => pay(s, id, 1000, { ref: "X" }), /ya fue registrado/);
  assert.throws(() => applyAction(s, { type: "payment", contractId: id, amount: 1000, date: "2026-11-15", method: "Transferencia bancaria", account: BANK.USD, reference: "", actor: FIN }), /comprobante/);
});

test("Reversal: reason required, receipts kept as reversed, balances and cash restored with a counter-entry", () => {
  let { s, id } = sold(seed());
  const base = summary(s);
  s = pay(s, id, 40000);
  const p = paymentsOf(s).at(-1);
  assert.throws(() => applyAction(s, { type: "payment-reverse", id: p.id, reason: "", actor: FIN }), /motivo/);
  s = applyAction(s, { type: "payment-reverse", id: p.id, reason: "Transferencia rechazada por el banco", actor: FIN });
  assert.throws(() => applyAction(s, { type: "payment-reverse", id: p.id, reason: "otra", actor: FIN }), /ya fue anulado/);
  assert.equal(summary(s).cash, base.cash);
  assert.equal(summary(s).collected, base.collected);
  assert.equal(openItems(s, id)[0].remaining, 20000, "deposit pending again");
  assert(s.receipts.filter((r) => r.paymentId === p.id).every((r) => r.reversal), "lines kept, marked reversed");
  const mv = cashMovements(s).filter((m) => m.paymentId === p.id);
  assert.deepEqual(mv.map((m) => m.amount).sort((a, b) => a - b), [-40000, 40000]);
});

test("Currencies stay separate: PYG has no decimals, the account must be in the contract currency, no conversion", () => {
  let { s, id } = sold(seed(), "PYG");
  assert.throws(() => pay(s, id, 1000.5, { account: BANK.PYG }), /decimales/);
  assert.throws(() => pay(s, id, 1_000_000), /moneda del contrato/);
  s = pay(s, id, 160_000_000, { account: BANK.PYG });
  assert.match(s.audit[0].message, /₲ 160\.000\.000/);
  const p = paymentsOf(s).at(-1);
  assert.equal(p.currency, "PYG");
  setCurrencyView("USD");
  assert(!cashMovements(s).some((m) => m.paymentId === p.id), "PYG movement not mixed into the USD view");
  setCurrencyView(null);
});

test("Rounding: cents are split exactly and nothing is lost", () => {
  const items = [{ target: "a", label: "A", due: "2026-11-01", remaining: 33.33 }, { target: "b", label: "B", due: "2026-12-01", remaining: 33.34 }];
  assert.deepEqual(allocate(items, 66.67).map((l) => l.amount), [33.33, 33.34]);
  assert.deepEqual(allocate(items, 0.01).map((l) => l.amount), [0.01]);
  assert.throws(() => allocate(items, 66.68));
});

test("Refunds appear once as their own cash movement and reduce cash once", () => {
  let { s, id } = sold(seed());
  const BOSS = { id: "b", name: "Dirección", manager: true };
  s = applyAction(s, { type: "rescission-create", contractId: id, reason: "Desiste", actor: BOSS });
  const r = s.rescissions.at(-1);
  s = applyAction(s, { type: "rescission-decide", id: r.id, approve: true, note: "ok", actor: BOSS });
  const cash = summary(s).cash;
  s = applyAction(s, { type: "rescission-refund", id: r.id, amount: 8000, date: "2026-11-15", reference: "Acta 7", actor: FIN });
  assert.equal(summary(s).cash, cash - 8000);
  const dev = cashMovements(s).filter((m) => m.type === "Devolución");
  assert.equal(dev.length, 1);
  assert.equal(dev[0].amount, -8000);
});

test("Older data: saves without payments keep their receipts as individual movements; new payments coexist", () => {
  const old = seed();
  delete old.payments;
  const m = migrateSaved(JSON.stringify(old)).state;
  const legacy = cashMovements(m).filter((x) => x.type === "Cobro" && !x.paymentId).length;
  assert.equal(legacy, cashMovements(seed()).filter((x) => x.type === "Cobro" && !x.paymentId).length);
  assert.deepEqual(summary(m), summary(seed()));
});

test("Every module sees the same payment: client file, due center, contract balance", () => {
  let { s, id } = sold(seed());
  const cid = contractClientOf(s)[id];
  const before = clientPortfolio(s, cid).totals[0].collected;
  const dueBefore = dueItems(s).filter((d) => d.id.startsWith(`CLI:${id}-`)).length;
  s = pay(s, id, 30000);
  assert.equal(clientPortfolio(s, cid).totals[0].collected, before + 30000);
  assert.equal(dueItems(s).filter((d) => d.id.startsWith(`CLI:${id}-`)).length, dueBefore - 1, "paid installment leaves the due center");
  assert.equal(clientPortfolio(s, cid).receipts.filter((r) => r.paymentId).length, 1);
});

test("Permissions by role and the reminder text never claims it was sent", () => {
  const ok = (role, t) => !checkAction({ role }, t);
  assert(ok("admin", "payment") && ok("finance", "payment") && ok("finance", "payment-reverse"));
  for (const r of ["sales", "architect", "buildings", "viewer"]) assert(!ok(r, "payment") && !ok(r, "payment-reverse"), r);
  const t = reminderText({ name: "Ana Pérez", unit: "604", project: "LUZZO", items: [{ label: "Cuota 3", due: "15/12/2026", amount: "US$ 7.308" }], overdue: true });
  assert.match(t, /^Hola Ana/);
  assert.doesNotMatch(t, /enviado|enviamos automáticamente/i);
  const ctx = fs.readFileSync("components/enterprise/context.tsx", "utf8");
  assert(ctx.indexOf('localStorage.setItem("capitel-enterprise-v1"') < ctx.indexOf("setState(next)"), "saved before showing: a storage failure applies nothing");
});

test("Statuses and totals: partial and overdue rows add up to each contract balance (both currencies)", () => {
  let { s, id } = sold(seed());
  ({ s } = sold(s, "PYG", 1));
  const first = installmentList(s).find((i) => i.customerId === id);
  s = pay(s, id, 20000 + 3000, { lines: [{ target: "deposit", amount: 20000 }, { target: first.id, amount: 3000 }] });
  const row = paymentRows(s).find((r) => r.id === first.id || r.installmentId === first.id);
  assert.equal(row.status, "Pago parcial");
  assert.equal(row.remaining, first.amount - 3000);
  setCurrencyView(null);
  for (const c of customerList(s)) {
    const rows = paymentRows(s).filter((r) => r.customerId === c.id);
    const sum = Math.round(rows.reduce((a, r) => a + r.remaining, 0) * 100);
    assert.equal(sum, Math.round(contractMoney(s, c.id).balance * 100), `${c.id} rows = balance`);
  }
  const late = paymentRows(s).filter((r) => r.status === "Vencida");
  assert(late.every((r) => r.remaining > 0 && r.due < "2026-11-15"));
});

test("A payment is counted once everywhere: panel, report, client, contract, cash", () => {
  let { s, id } = sold(seed());
  const f = { project: "all" };
  const before = { sum: summary(s), rep: financialReport(s, f), cash: cashMovements(s).filter((m) => m.type === "Cobro").reduce((a, m) => a + m.amount, 0) };
  s = pay(s, id, 25000);
  const rep = financialReport(s, f);
  assert.equal(summary(s).collected - before.sum.collected, 25000);
  assert.equal(Math.round((rep.collected ?? rep.cobrado ?? 0) - (before.rep.collected ?? before.rep.cobrado ?? 0)), 25000);
  assert.equal(cashMovements(s).filter((m) => m.type === "Cobro").reduce((a, m) => a + m.amount, 0) - before.cash, 25000);
  assert.equal(contractMoney(s, id).collected, 10000 + 25000);
});

test("Receipt keeps the balance at payment time; later payments do not change it; reversed receipts stay marked", () => {
  let { s, id } = sold(seed());
  s = pay(s, id, 20000);
  const p1 = paymentsOf(s).at(-1);
  assert.equal(p1.balanceAfter, 130000 - 10000 - 20000);
  assert.equal(p1.lines[0].remainingAfter, 0);
  s = pay(s, id, 10000, { ref: "B" });
  assert.equal(paymentsOf(s).find((p) => p.id === p1.id).balanceAfter, 100000, "unchanged by the next payment");
  s = applyAction(s, { type: "payment-reverse", id: p1.id, reason: "error", actor: FIN });
  const r = paymentsOf(s).find((p) => p.id === p1.id);
  assert(r.reversal && r.balanceAfter === 100000);
});

test("Double submit, wrong account, reversal after a later payment and refunds cannot be duplicated", () => {
  let { s, id } = sold(seed());
  const a = { type: "payment", contractId: id, amount: 5000, date: "2026-11-15", method: "Transferencia bancaria", account: BANK.USD, reference: "DBL-1", actor: FIN };
  s = applyAction(s, a);
  assert.throws(() => applyAction(s, a), /ya fue registrado/, "same action twice = rejected by the engine");
  assert.throws(() => applyAction(s, { ...a, reference: "DBL-2", account: "Caja · guaraníes (demo)" }), /moneda del contrato/);
  assert.throws(() => applyAction(s, { ...a, reference: "DBL-3", date: "2026-12-01" }), /futura/);
  const p1 = paymentsOf(s).at(-1);
  s = pay(s, id, 15000, { ref: "C" });
  s = applyAction(s, { type: "payment-reverse", id: p1.id, reason: "rechazado", actor: FIN });
  assert.equal(openItems(s, id)[0].remaining, 5000, "only the reversed part is pending again");
  const BOSS = { id: "b", name: "Dirección", manager: true };
  s = applyAction(s, { type: "rescission-create", contractId: id, reason: "x", actor: BOSS });
  const rs = s.rescissions.at(-1);
  s = applyAction(s, { type: "rescission-decide", id: rs.id, approve: true, note: "ok", actor: BOSS });
  s = applyAction(s, { type: "rescission-refund", id: rs.id, amount: 1000, date: "2026-11-15", reference: "A1", actor: FIN });
  assert.throws(() => applyAction(s, { type: "rescission-refund", id: rs.id, amount: 1000, date: "2026-11-15", reference: "A1", actor: FIN }), /No hay una devolución pendiente/);
  const ctx = fs.readFileSync("components/enterprise/context.tsx", "utf8");
  assert(/last\.current\?\.key === key && now - last\.current\.at < 1000/.test(ctx), "UI ignores an identical action within 1 s");
  assert(/disabled=\{busy/.test(fs.readFileSync("components/collections/payment-form.tsx", "utf8")), "button locked while saving");
});

test("WhatsApp reminder carries name, unit, amounts with currency and due dates from the records", () => {
  let { s, id } = sold(seed(), "PYG");
  const rows = paymentRows(s).filter((r) => r.customerId === id && r.remaining > 0).slice(0, 2);
  const t = reminderText({ name: "Cliente Cobranza", unit: "604", project: "LUZZO", overdue: true, items: rows.map((r) => ({ label: r.label, due: r.due, amount: `₲ ${r.remaining.toLocaleString("es-PY")}` })) });
  assert.match(t, /Hola Cliente/);
  assert.match(t, /departamento 604 en LUZZO/);
  assert.equal(waPhone("0981 444 555"), "595981444555");
  assert.equal(waPhone("+595 981 444555"), "595981444555");
  assert.match(t, /₲ 150\.000\.000 \(vence 2026-11-10\)/);
});

test("Overdue is the same in panel, collections and client accounts (deposit parts included), per currency", () => {
  const s = seed();
  const { clientsOf } = { clientsOf: (x) => x.clients };
  for (const cur of ["USD", "PYG"]) {
    setCurrencyView(cur);
    const panel = summary(s).overdueTotal;
    const rows = paymentRows(s).filter((r) => r.status === "Vencida").reduce((a, r) => a + r.remaining, 0);
    setCurrencyView(null);
    const accounts = clientsOf(s).reduce((a, c) => a + (clientPortfolio(s, c.id).totals.find((t) => t.currency === cur)?.overdue ?? 0), 0);
    assert.equal(Math.round(rows * 100), Math.round(panel * 100), `${cur} collections = panel`);
    assert.equal(Math.round(accounts * 100), Math.round(panel * 100), `${cur} accounts = panel`);
  }
});

console.log(`${checks} collections checks passed.`);
