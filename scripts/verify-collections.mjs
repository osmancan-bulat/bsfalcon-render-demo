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
import { allocate, reminderText } from "../lib/collections.ts";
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

console.log(`${checks} collections checks passed.`);
