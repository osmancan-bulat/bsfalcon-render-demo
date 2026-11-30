// Etapa 9 · Gastos y proveedores: ficha única por firma, pagos parciales y agrupados, anulaciones, recepciones
// parciales, facturas sin doble costo, límites de aprobación, anticipos, descuentos y fondo de reparo, permisos.
import assert from "node:assert/strict";
import {
  seedState, applyAction, summary, accountBalance, accountBalances, budgetRows, cashMovements, requestList, requestStatus,
  requestRemaining, netPayable, suppliersOf, supplierOfName, supplierAccount, workContracts, workAccount, receivedAmount,
} from "../lib/enterprise.ts";
import { dueItems } from "../lib/vencimientos.ts";
import { cashForecast } from "../lib/forecast.ts";
import { dueBoard } from "../lib/panel.ts";
import { checkAction } from "../lib/security.ts";
import { setCurrencyView } from "../lib/currency.ts";
import { supplierKey } from "../lib/suppliers.ts";

let checks = 0;
const test = (name, fn) => {
  try { fn(); } finally { setCurrencyView(null); }
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);
const FIN = { id: "f", name: "Finanzas", manager: true, role: "finance" };
const BOSS = { id: "b", name: "Dirección", manager: true, role: "admin" };
const req = (s, id) => requestList(s).find((r) => r.id === id);
const pyg = (s) => accountBalances(s).filter((x) => x.account.currency === "PYG").reduce((a, x) => a + x.balance, 0);
const panelCash = (s, cur) => { setCurrencyView(cur); const v = summary(s, "all").cash; setCurrencyView(null); return v; };
const line = (s, r) => budgetRows(s, r.project).find((l) => l.requests.includes(r.id));
const pay = (s, supplierId, lines, extra = {}) => applyAction(s, { type: "supplier-pay", supplierId, lines, account: "CTA-03", date: "2026-11-15", method: "Transferencia bancaria", reference: extra.reference ?? `T-${Math.random().toString(36).slice(2, 7)}`, actor: FIN, ...extra });

test("One supplier record per firm; duplicates by name variant or RUC are rejected; a used legal name cannot be renamed", () => {
  let s = seed();
  const list = suppliersOf(s);
  assert.equal(new Set(list.map((x) => supplierKey(x.name))).size, list.length, "no duplicated firms");
  const cer = req(s, "CER-013");
  const sp = supplierOfName(s, cer.company);
  assert(sp && sp.kind === "Contratista" && sp.migrated, "contractor derived from work contracts, flagged to complete");
  assert(!sp.phone && !sp.ruc, "no invented contact or tax data");
  assert.throws(() => applyAction(s, { type: "supplier-create", record: { kind: "Proveedor", name: cer.company.replace(/S\.R\.L\./, "SRL").toUpperCase() }, actor: FIN }), /Ya existe/);
  s = applyAction(s, { type: "supplier-update", id: sp.id, patch: { ruc: "80012345-6", phone: "0981 000 000" }, actor: FIN });
  assert.throws(() => applyAction(s, { type: "supplier-create", record: { kind: "Proveedor", name: "Otra Firma SA", ruc: "80012345 6" }, actor: FIN }), /RUC/);
  assert.throws(() => applyAction(s, { type: "supplier-update", id: sp.id, patch: { name: "Nombre Nuevo SA" }, actor: FIN }), /no se puede cambiar/);
  s = applyAction(s, { type: "supplier-create", record: { kind: "Proveedor", name: "Hormigonera Central SA" }, actor: FIN });
  assert.equal(s.suppliers.at(-1).name, "Hormigonera Central SA");
});

test("Partial payment: cash, supplier balance, due center, panel and budget move once; the rest stays payable; overpaying is rejected", () => {
  let s = seed();
  const r = req(s, "CER-013");
  const sp = supplierOfName(s, r.company);
  const cash0 = pyg(s), line0 = line(s, r), net = netPayable(s, r);
  s = pay(s, sp.id, [{ requestId: r.id, amount: 200000000 }]);
  assert.equal(pyg(s), cash0 - 200000000, "cash once");
  assert.equal(Math.round(panelCash(s, "PYG")), Math.round(pyg(s)), "panel cash = accounts");
  assert.equal(requestStatus(s, r), "Aprobado");
  assert.equal(requestRemaining(s, r), net - 200000000);
  assert.equal(dueItems(s, 400).find((d) => d.id === `PRV:${r.id}`).amount, net - 200000000, "due center shows the balance");
  const l1 = line(s, r);
  assert.equal(l1.actual, line0.actual, "paying never adds cost");
  assert.equal(l1.unpaid, line0.unpaid - 200000000);
  const acc = supplierAccount(s, sp.id).find((x) => x.currency === "PYG");
  const mine = requestList(s).filter((x) => supplierKey(x.company) === supplierKey(sp.name) && requestStatus(s, x) === "Aprobado");
  assert.equal(acc.owed, mine.reduce((a, x) => a + requestRemaining(s, x), 0), "supplier owes = remaining of all its approved requests");
  assert.throws(() => pay(s, sp.id, [{ requestId: r.id, amount: net }]), /supera el saldo/);
  assert.throws(() => applyAction(s, { type: "pay-order", id: r.id, account: "CTA-03" }), /pagos parciales/, "the full-payment shortcut cannot pay twice");
  s = pay(s, sp.id, [{ requestId: r.id, amount: net - 200000000 }]);
  assert.equal(requestStatus(s, r), "Pagada");
  assert.equal(pyg(s), cash0 - net);
  assert(!dueItems(s, 400).some((d) => d.id === `PRV:${r.id}`), "paid requests leave the due center");
  for (const f of cashForecast(s)) assert.equal(Math.round(f.overdueOut), Math.round(dueBoard(s).windows.vencidos.pagoTotals[f.currency] ?? 0));
});

test("Duplicate payment reference, mixed currencies, another supplier's request and insufficient funds are rejected", () => {
  let s = seed();
  const r = req(s, "CER-013");
  const sp = supplierOfName(s, r.company);
  s = pay(s, sp.id, [{ requestId: r.id, amount: 1000000 }], { reference: "TRF-555" });
  assert.throws(() => pay(s, sp.id, [{ requestId: r.id, amount: 1000000 }], { reference: "trf-555" }), /misma referencia/);
  const other = requestList(s).find((x) => supplierKey(x.company) !== supplierKey(r.company) && requestStatus(s, x) === "Aprobado");
  if (other) assert.throws(() => pay(s, sp.id, [{ requestId: other.id, amount: 1 }]), /otro proveedor/);
  assert.throws(() => pay(s, sp.id, [{ requestId: r.id, amount: 1000 }], { account: "CTA-01" }), /moneda/);
  s = applyAction(s, { type: "cash-op", op: { type: "Transferencia", account: "CTA-03", toAccount: "CTA-04", amount: pyg(s) - 1000, date: "2026-11-15", description: "vaciar banco" }, actor: FIN });
  assert.throws(() => pay(s, sp.id, [{ requestId: r.id, amount: 5000000 }]), /saldo|fondos|insuficiente/i);
});

test("Grouped payment covers several requests of one supplier with one transfer; reversal restores cash, balances and budget", () => {
  let s = seed();
  const r = req(s, "CER-013");
  const sp = supplierOfName(s, r.company);
  s = applyAction(s, { type: "request", record: { id: "CER-099", project: r.project, company: r.company, name: "Certificado de obra · adicional", type: "Certificado de obra", amount: 10000000, due: "2026-11-25", status: "Pendiente de aprobación" } });
  s = applyAction(s, { type: "approve", id: "CER-099" });
  const cash0 = pyg(s);
  s = pay(s, sp.id, [{ requestId: r.id, amount: 100000000 }, { requestId: "CER-099", amount: 10000000 }]);
  const p = s.supplierPayments.at(-1);
  assert.equal(p.lines.length, 2);
  assert.equal(cashMovements(s).filter((m) => m.opId === p.id).length, 2, "one movement per request, same payment");
  assert.equal(requestStatus(s, req(s, "CER-099")), "Pagada");
  assert.equal(pyg(s), cash0 - 110000000);
  assert.throws(() => applyAction(s, { type: "supplier-payment-reverse", id: p.id, reason: "", actor: FIN }), /motivo/);
  s = applyAction(s, { type: "supplier-payment-reverse", id: p.id, reason: "Transferencia rechazada por el banco", actor: FIN });
  assert.equal(pyg(s), cash0);
  assert.equal(requestStatus(s, req(s, "CER-099")), "Aprobado");
  assert.equal(requestRemaining(s, r), netPayable(s, r));
  assert.throws(() => applyAction(s, { type: "supplier-payment-reverse", id: p.id, reason: "x", actor: FIN }), /ya fue anulado/);
});

test("Purchases: quotes are compared before approval; partial reception moves commitment to actual cost; never more than ordered", () => {
  let s = seed();
  const oc = req(s, "OC-021");
  s = applyAction(s, { type: "quote-add", requestId: oc.id, supplier: "Aceros del Este SA", amount: 239000000, note: "entrega 10 días", actor: FIN });
  s = applyAction(s, { type: "quote-add", requestId: oc.id, supplier: oc.company, amount: 248000000, note: "original", actor: FIN });
  assert.throws(() => applyAction(s, { type: "quote-add", requestId: oc.id, supplier: "ACEROS DEL ESTE S.A.", amount: 1, note: "", actor: FIN }), /ya cotizó/);
  s = applyAction(s, { type: "quote-pick", requestId: oc.id, index: 0, actor: BOSS });
  assert.equal(req(s, oc.id).company, "Aceros del Este SA");
  assert.equal(req(s, oc.id).amount, 239000000);
  s = applyAction(s, { type: "approve", id: oc.id });
  assert.throws(() => applyAction(s, { type: "quote-add", requestId: oc.id, supplier: "X", amount: 1, note: "", actor: FIN }), /antes de aprobar/);
  const l0 = line(s, req(s, oc.id));
  s = applyAction(s, { type: "reception-create", requestId: oc.id, amount: 100000000, date: "2026-11-15", note: "12 t", actor: FIN });
  const l1 = line(s, req(s, oc.id));
  assert.equal(l1.actual, l0.actual + 100000000);
  assert.equal(l1.openCommitments, l0.openCommitments - 100000000);
  assert.equal(l1.unpaid, l0.unpaid + 100000000, "received and not paid is a debt");
  assert.throws(() => applyAction(s, { type: "reception-create", requestId: oc.id, amount: 140000000, date: "2026-11-15", note: "", actor: FIN }), /más de lo pedido/);
  s = applyAction(s, { type: "reception-create", requestId: oc.id, amount: 139000000, date: "2026-11-15", note: "resto", actor: FIN });
  assert(s.delivered.includes(oc.id));
  assert.equal(receivedAmount(s, req(s, oc.id)), 239000000);
  assert.equal(line(s, req(s, oc.id)).openCommitments, l0.openCommitments - 239000000);
});

test("Invoices back a cost but never add it; duplicate numbers, totals above the order and inconsistent totals are rejected", () => {
  let s = seed();
  const r = req(s, "CER-013");
  const l0 = line(s, r), cash0 = pyg(s);
  const f = { requestId: r.id, number: "001-001-0000123", date: "2026-11-10", net: 543636364, tax: 54363636, total: 598000000 };
  s = applyAction(s, { type: "invoice-create", record: f, actor: FIN });
  assert.equal(line(s, r).actual, l0.actual, "an invoice is not a second cost");
  assert.equal(pyg(s), cash0, "an invoice is not a payment");
  assert.throws(() => applyAction(s, { type: "invoice-create", record: { ...f, number: "001-001-0000 123" }, actor: FIN }), /ya está registrada/);
  assert.throws(() => applyAction(s, { type: "invoice-create", record: { ...f, number: "002", net: 1, tax: 0, total: 1 }, actor: FIN }), /superaría/);
  s = applyAction(s, { type: "invoice-void", id: s.invoices[0].id, reason: "datos mal cargados", actor: FIN });
  assert.throws(() => applyAction(s, { type: "invoice-create", record: { ...f, number: "003", tax: 1 }, actor: FIN }), /Neto \+ impuesto/);
  assert.throws(() => applyAction(s, { type: "invoice-create", record: { ...f, requestId: "CER-014", number: "004" }, actor: FIN }), /aprobada/);
});

test("Approval limit set by the company: above it only an administrator approves; without a limit the usual approver rule applies", () => {
  let s = seed();
  assert.doesNotThrow(() => applyAction(s, { type: "approve", id: "OC-022", actor: FIN }));
  s = applyAction(s, { type: "procurement-policy", policy: { approvalLimitPYG: 300000000, approvalLimitUSD: null }, actor: BOSS });
  assert.throws(() => applyAction(s, { type: "approve", id: "CER-014", actor: FIN }), /límite de aprobación/);
  assert.doesNotThrow(() => applyAction(s, { type: "approve", id: "OC-022", actor: FIN }), "below the limit");
  assert.doesNotThrow(() => applyAction(s, { type: "approve", id: "CER-014", actor: BOSS }));
  assert(checkAction({ role: "finance" }, "procurement-policy"), "only admin sets limits");
});

test("Subcontract: advance is cash but not cost; certificates deduct advance and retain the repair fund as set by the company; release is capped", () => {
  let s = seed();
  const cer = req(s, "CER-014");
  const w = workContracts(s).find((x) => supplierKey(x.company) === supplierKey(cer.company) && x.project === cer.project);
  assert(w, "certificate belongs to a work contract");
  assert.equal(netPayable(s, cer), cer.amount, "without terms nothing is deducted");
  s = applyAction(s, { type: "work-terms", workId: w.id, advanceAmortPct: 10, retentionPct: 5, note: "Cláusulas 7 y 9 del contrato", actor: BOSS });
  const cash0 = pyg(s), b0 = budgetRows(s, cer.project).reduce((a, l) => a + l.actual, 0);
  s = applyAction(s, { type: "work-advance", workId: w.id, amount: 300000000, account: "CTA-03", date: "2026-11-15", method: "Transferencia bancaria", reference: "ANT-1", actor: BOSS });
  assert.equal(pyg(s), cash0 - 300000000);
  assert.equal(budgetRows(s, cer.project).reduce((a, l) => a + l.actual, 0), b0, "an advance is not cost");
  s = applyAction(s, { type: "approve", id: cer.id, actor: BOSS });
  const amort = Math.round(cer.amount * 0.1), ret = Math.round(cer.amount * 0.05);
  assert.deepEqual(s.certDeductions[cer.id], { amort, retention: ret });
  assert.equal(netPayable(s, cer), cer.amount - amort - ret);
  const wa = workAccount(s, w.id);
  assert.equal(wa.advanceBalance, 300000000 - amort);
  assert.equal(wa.retentionHeld, ret);
  const l = line(s, cer);
  assert(l.unpaid >= netPayable(s, cer) + ret, "retained fund is still owed");
  s = applyAction(s, { type: "work-terms", workId: w.id, advanceAmortPct: 0, retentionPct: 0, note: "cambio", actor: BOSS });
  assert.deepEqual(s.certDeductions[cer.id], { amort, retention: ret }, "terms changed later do not rewrite approved certificates");
  assert.throws(() => applyAction(s, { type: "retention-release", workId: w.id, amount: ret + 1, account: "CTA-03", date: "2026-11-15", method: "Transferencia bancaria", reference: "DEV-1", actor: BOSS }), /supera el fondo/);
  const before = line(s, cer), costBefore = budgetRows(s, cer.project).reduce((a, x) => a + x.actual, 0);
  s = applyAction(s, { type: "retention-release", workId: w.id, amount: ret, account: "CTA-03", date: "2026-11-15", method: "Transferencia bancaria", reference: "DEV-1", actor: BOSS });
  assert.equal(workAccount(s, w.id).retentionHeld, 0);
  assert.equal(line(s, cer).unpaid, before.unpaid - ret, "a released fund is no longer owed in the budget");
  assert.equal(line(s, cer).paid, before.paid + ret);
  assert.equal(budgetRows(s, cer.project).reduce((a, x) => a + x.actual, 0), costBefore, "releasing the fund is not new cost");
  assert.deepEqual(s.certDeductions[cer.id], { amort, retention: ret }, "release does not rewrite the approved certificate");
  assert.equal(netPayable(s, cer), cer.amount - amort - ret);
  const adv = s.supplierPayments.find((p) => p.kind === "Anticipo");
  assert.throws(() => applyAction(s, { type: "supplier-payment-reverse", id: adv.id, reason: "error", actor: FIN }), /ya se descontó/, "an amortized advance cannot be reversed");
  const rel = s.supplierPayments.find((p) => p.kind === "Devolución de fondo de reparo");
  s = applyAction(s, { type: "supplier-payment-reverse", id: rel.id, reason: "devuelta por el banco", actor: FIN });
  assert.equal(workAccount(s, w.id).retentionHeld, ret, "reversing the release holds the fund again");
  assert.equal(line(s, cer).unpaid, before.unpaid);
});

test("Permissions: sales, buildings and read-only cannot touch suppliers or pay; paying and terms need an approver; reversal needs finance", () => {
  for (const t of ["supplier-create", "supplier-pay", "invoice-create", "reception-create", "work-advance", "retention-release"])
    for (const r of ["sales", "buildings", "viewer"]) assert(checkAction({ role: r }, t), `${r} ${t}`);
  for (const t of ["supplier-pay", "work-advance", "work-terms", "quote-pick"]) assert(!checkAction({ role: "admin" }, t), `admin ${t}`);
  assert(checkAction({ role: "architect" }, "supplier-payment-reverse"), "architect cannot reverse payments");
});

test("USD and PYG are never added: a supplier with requests in both currencies gets one balance per currency", () => {
  let s = seed();
  const r = req(s, "CER-013");
  const sp = supplierOfName(s, r.company);
  s = applyAction(s, { type: "request", record: { id: "OC-USD-1", project: r.project, company: r.company, name: "Equipo importado", type: "Compra", amount: 12000, due: "2026-12-10", status: "Aprobado", currency: "USD" } });
  const rows = supplierAccount(s, sp.id);
  assert.deepEqual(rows.map((x) => x.currency).sort(), ["PYG", "USD"]);
  assert.equal(rows.find((x) => x.currency === "USD").owed, 12000);
  assert(rows.find((x) => x.currency === "PYG").owed >= netPayable(s, r));
  assert.throws(() => pay(s, sp.id, [{ requestId: r.id, amount: 1000 }, { requestId: "OC-USD-1", amount: 10 }]), /mezclar USD y PYG/);
});

test("Closed periods and future dates block supplier payments; accounts stay equal to the panel cash", () => {
  let s = applyAction(seed(), { type: "period-close", month: "2026-10", actor: FIN });
  const r = req(s, "CER-013");
  const sp = supplierOfName(s, r.company);
  assert.throws(() => pay(s, sp.id, [{ requestId: r.id, amount: 1000 }], { date: "2026-10-20" }), /cerrado/);
  assert.throws(() => pay(s, sp.id, [{ requestId: r.id, amount: 1000 }], { date: "2026-12-01" }), /futura/);
  s = pay(s, sp.id, [{ requestId: r.id, amount: 1000 }]);
  for (const c of ["USD", "PYG"]) assert.equal(Math.round(panelCash(s, c)), Math.round(accountBalances(s).filter((x) => x.account.currency === c).reduce((a, x) => a + x.balance, 0)), c);
  assert.equal(accountBalance(s, "CTA-03") > 0, true);
});

console.log(`${checks} supplier checks passed.`);
