// Etapa 6 · Ventas y clientes: ficha maestra, interesados, cotizaciones, ciclo del contrato con aprobación, plan de pagos
// flexible, adendas, rescisión con devolución, permisos por rol y proyecto. Sin red ni almacenamiento real.
import assert from "node:assert/strict";
import {
  seedState, applyAction, migrateSaved, summary, installmentList, outstanding, customerList, unitTaken, clientsOf, contractClientOf,
  clientPortfolio, quotesOf, leadsOf, adendasOf, rescissionsOf, contractStatusOf, contractMoney, salesPolicyOf, reservationsOf, activeReceipts,
} from "../lib/enterprise.ts";
import { setCurrencyView } from "../lib/currency.ts";
import { resetCatalogCache, syncCatalog } from "../lib/catalog.ts";
import { projectInventory } from "../lib/panel.ts";
import { buildSchedule, validatePlan, planTotals, fitLastAmount, toKurus } from "../lib/plan.ts";
import { findDuplicates } from "../lib/sales-model.ts";
import { checkAction } from "../lib/security.ts";

let checks = 0;
const test = (name, fn) => {
  try {
    resetCatalogCache();
    syncCatalog(seedState);
    fn();
  } finally {
    setCurrencyView(null);
    resetCatalogCache();
    syncCatalog(seedState);
  }
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);
const inv = (s) => projectInventory(s, "luzzo");
const free = (s, n = 0) => inv(s).list.filter((x) => x.status === "Disponible")[n].unit;
const SELLER = { id: "u-ventas", name: "Laura Ventas", manager: false, role: "sales" };
const BOSS = { id: "u-admin", name: "Dirección", manager: true, role: "admin" };
const plan = (over = {}) => ({ deposits: [{ amount: 30000, due: "2026-11-20" }], count: 10, firstDue: "2026-12-15", interim: [], ...over });
const sale = (u, over = {}) => ({
  id: u.id, project: u.project, name: "Cliente de Prueba", unit: u.label, price: u.listPrice, listPrice: u.listPrice, deposit: 0, depositExpected: 30000,
  installment: 0, paidMonths: 0, currency: "USD", plan: plan(), ...over,
});
const draftFlow = (s, u, extra = {}) => applyAction(s, { type: "contract", status: "Borrador", record: sale(u), actor: SELLER, ...extra });
const sign = (s, id) => {
  s = applyAction(s, { type: "contract-submit", id, actor: SELLER });
  s = applyAction(s, { type: "contract-approve", id, confirmed: true, actor: BOSS });
  s = applyAction(s, { type: "contract-status", id, status: "Pendiente de firma", actor: SELLER });
  return applyAction(s, { type: "contract-sign", id, depositPaid: 0, confirmed: true, actor: SELLER });
};

test("Migration: one master record per existing sale, nothing merged by name, finance untouched", () => {
  const s = seed();
  const map = contractClientOf(s);
  const sold = customerList(s).length;
  assert(Object.keys(map).length >= sold + s.drafts.length);
  assert.equal(new Set(Object.values(map)).size, Object.keys(map).length, "one client per contract (no automatic merge)");
  const old = seed();
  delete old.clients;
  delete old.contractClient;
  const m = migrateSaved(JSON.stringify(old)).state;
  assert.deepEqual(clientsOf(m).map((c) => c.name), clientsOf(s).map((c) => c.name));
  assert.deepEqual(summary(m), summary(s), "contracts, receipts and amounts unchanged");
  const after = applyAction(m, { type: "client-note", id: clientsOf(m)[0].id, text: "Llamó por la entrega" });
  assert(after.clients && after.contractClient, "first operation stores the migrated records");
  assert.equal(after.receipts.length, s.receipts.length);
});

test("Duplicates: same document blocks, same phone asks for confirmation, a similar name only warns", () => {
  let s = applyAction(seed(), { type: "client-create", client: { name: "Ana María Ruiz", doc: "4.123.456", phone: "0981 222 333" }, actor: SELLER });
  assert.throws(() => applyAction(s, { type: "client-create", client: { name: "Otra Persona", doc: "4123456" }, actor: SELLER }), /mismo documento/);
  assert.throws(() => applyAction(s, { type: "client-create", client: { name: "Ana Ruiz", phone: "+595 981 222333" }, actor: SELLER }), /duplicado/);
  s = applyAction(s, { type: "client-create", client: { name: "Ana Ruiz", phone: "+595 981 222333" }, confirmDuplicate: true, actor: SELLER });
  const hits = findDuplicates(clientsOf(s), { name: "ana maria ruiz" });
  assert(hits.length && hits.every((h) => !h.strong), "name similarity is only a warning");
  assert.doesNotThrow(() => applyAction(s, { type: "client-create", client: { name: "Ana María Ruiz" }, actor: SELLER }));
});

test("One client, two units and two currencies: separate contracts, one file, USD and PYG never summed", () => {
  let s = applyAction(seed(), { type: "client-create", client: { name: "Inversora Itá S.A.", kind: "Empresa", doc: "80012345-6" }, actor: BOSS });
  const cid = clientsOf(s).at(-1).id;
  const a = free(s, 0), b = free(s, 1);
  s = applyAction(s, { type: "contract", record: sale(a), clientId: cid, confirmSigned: true, actor: BOSS });
  const pyg = sale(b, { currency: "PYG", price: 1_000_000_000, depositExpected: 200_000_000, plan: plan({ deposits: [{ amount: 200_000_000, due: "2026-11-20" }], count: 12 }) });
  s = applyAction(s, { type: "contract", record: pyg, clientId: cid, confirmSigned: true, priceConfirmed: true, actor: BOSS });
  const pf = clientPortfolio(s, cid);
  assert.equal(pf.contracts.length, 2);
  assert.deepEqual(pf.totals.map((t) => t.currency).sort(), ["PYG", "USD"]);
  assert.equal(pf.totals.find((t) => t.currency === "PYG").price, 1_000_000_000);
  assert.equal(pf.totals.find((t) => t.currency === "USD").price, a.listPrice);
});

test("Payment plans: cash, 1, 12, 60 and 120 installments, quarterly and custom plans add up to the contract price", () => {
  const P = 150000;
  assert.equal(buildSchedule(P, plan({ deposits: [{ amount: P, due: "2026-11-20" }], count: 0 })).rows.length, 0, "cash sale");
  for (const n of [1, 12, 60, 120]) {
    const sch = buildSchedule(P, plan({ count: n }));
    assert.equal(sch.rows.length, n);
    assert.equal(toKurus(sch.total), toKurus(P));
    assert.equal(sch.rows.reduce((a, r) => a + toKurus(r.amount), 0) + toKurus(30000), toKurus(P));
  }
  assert.throws(() => validatePlan(P, plan({ count: 121 })));
  const q = buildSchedule(P, plan({ count: 4, every: 3 }));
  assert.deepEqual(q.rows.map((r) => r.due), ["2026-12-15", "2027-03-15", "2027-06-15", "2027-09-15"]);
  const odd = buildSchedule(100000.01, plan({ count: 3 }));
  assert.deepEqual(odd.rows.map((r) => r.amount), [23333, 23333, 23334.01], "rounding goes to the last installment");
  const custom = plan({ count: 3, amounts: [50000, 20000, 50000], dues: ["2026-12-01", "2027-02-10", "2027-07-31"], interim: [{ amount: 0.01, due: "2027-01-01", label: "x" }].slice(0, 0) });
  assert.equal(buildSchedule(P, custom).rows[2].due, "2027-07-31");
  assert.throws(() => validatePlan(P, { ...custom, amounts: [50000, 20000, 49000] }), /faltan/);
  assert.throws(() => validatePlan(P, { ...custom, amounts: [50000, 20000, 51000] }), /supera/);
  assert.deepEqual(fitLastAmount(P, { ...custom, amounts: [50000, 20000, 49000] }), [50000, 20000, 50000]);
  assert.equal(planTotals(P, { ...custom, amounts: [50000, 20000, 49000] }).unassigned, 1000);
  assert.throws(() => validatePlan(1_000_000_000, plan({ deposits: [{ amount: 200_000_000.5, due: "2026-11-20" }] }), "PYG"), /decimales/);
  let s = seed();
  const u = free(s);
  const n = s.contracts.length;
  s = applyAction(s, { type: "contract", record: sale(u, { depositExpected: u.listPrice, plan: plan({ deposits: [{ amount: u.listPrice, due: "2026-11-20" }], count: 0 }) }), confirmSigned: true, actor: BOSS });
  assert.equal(s.contracts.length, n + 1, "cash sale accepted by the engine");
  assert.equal(installmentList(s).filter((i) => i.customerId === u.id).length, 0);
});

test("Lifecycle: drafts are not sales or receivables; sellers cannot sign or approve; managers confirm explicitly", () => {
  const s0 = seed();
  const u = free(s0);
  const before = summary(s0);
  assert.throws(() => applyAction(s0, { type: "contract", record: sale(u), actor: SELLER }), /responsable/);
  assert.throws(() => applyAction(s0, { type: "contract", record: sale(u), actor: BOSS }), /Confirme/);
  let s = draftFlow(s0, u);
  assert(unitTaken(s, u.id), "draft blocks the unit");
  assert.equal(summary(s).revenue, before.revenue, "draft is not a signed sale");
  assert.equal(summary(s).balance, before.balance, "draft is not a receivable");
  assert.throws(() => applyAction(s, { type: "contract-status", id: u.id, status: "Pendiente de firma", actor: SELLER }), /aprobado/);
  s = applyAction(s, { type: "contract-submit", id: u.id, actor: SELLER });
  assert.equal(contractStatusOf(s, u.id), "Pendiente de aprobación");
  assert.throws(() => applyAction(s, { type: "contract-approve", id: u.id, confirmed: true, actor: SELLER }), /responsable/);
  assert.throws(() => applyAction(s, { type: "contract-approve", id: u.id, actor: BOSS }), /Confirme/);
  s = applyAction(s, { type: "contract-approve", id: u.id, confirmed: true, actor: BOSS });
  s = applyAction(s, { type: "contract-status", id: u.id, status: "Pendiente de firma", actor: SELLER });
  assert.throws(() => applyAction(s, { type: "contract-sign", id: u.id, depositPaid: 0, actor: SELLER }), /firmado por ambas partes/);
  s = applyAction(s, { type: "contract-sign", id: u.id, depositPaid: 0, confirmed: true, actor: SELLER });
  assert.equal(contractStatusOf(s, u.id), "Activo");
  assert.equal(summary(s).revenue, before.revenue + u.listPrice);
  assert(s.contractSnapshots[u.id], "signed content stored");
  assert.throws(() => draftFlow(s, u), /vendida/, "the same unit cannot be sold twice");
});

test("Price policy: discounts beyond the editable demo thresholds need confirmation and a manager; cross-currency needs a defined rate", () => {
  const s0 = seed();
  const u = free(s0);
  assert.deepEqual(salesPolicyOf(s0), { warnPct: 10, managerPct: 25, quoteDays: 15 });
  const cheap = sale(u, { price: Math.round(u.listPrice * 0.8) });
  assert.throws(() => applyAction(s0, { type: "contract", status: "Borrador", record: cheap, actor: SELLER }), /precio especial/);
  let s = applyAction(s0, { type: "contract", status: "Borrador", record: cheap, priceConfirmed: true, actor: SELLER });
  assert.throws(() => applyAction(s, { type: "contract-status", id: u.id, status: "Pendiente de firma", actor: SELLER }), /aprobado/);
  assert.throws(() => applyAction(s0, { type: "sales-policy", policy: { warnPct: 30, managerPct: 20, quoteDays: 10 } }), /no válidas/);
  const relaxed = applyAction(s0, { type: "sales-policy", policy: { warnPct: 25, managerPct: 40, quoteDays: 10 }, actor: BOSS });
  assert.doesNotThrow(() => applyAction(relaxed, { type: "contract", status: "Borrador", record: cheap, actor: SELLER }));
  const q = applyAction(applyAction(s0, { type: "client-create", client: { name: "Cliente Cotización" }, actor: SELLER }), {
    type: "quote-create", quote: { clientId: "CLI-" + String(clientsOf(s0).length + 1).padStart(4, "0"), unitId: u.id, currency: "PYG", price: 900_000_000, plan: plan({ deposits: [{ amount: 100_000_000, due: "2026-11-20" }] }), notes: "" }, actor: SELLER,
  });
  assert.equal(quotesOf(q).at(-1).status, "Pendiente de aprobación", "USD list vs PYG price without a defined rate goes to approval");
});

test("Reservation → contract carries client data, parking and price; a different price needs a reason", () => {
  let s = applyAction(seed(), { type: "reservation-create", unitId: free(seed()).id, customer: { name: "Rocío Benítez", doc: "5.555.123", phone: "0985 111 222", email: "rocio@ejemplo.com" }, currency: "USD", price: free(seed()).listPrice, actor: SELLER });
  const r = reservationsOf(s).at(-1);
  const u = free(seed());
  assert.throws(() => applyAction(s, { type: "contract", status: "Borrador", reservationId: r.id, record: sale(u, { name: "Rocío Benítez", price: u.listPrice - 2000 }), actor: SELLER }), /motivo/);
  s = applyAction(s, { type: "contract", status: "Borrador", reservationId: r.id, record: sale(u, { name: "Rocío Benítez" }), actor: SELLER });
  const cl = clientsOf(s).find((c) => c.id === contractClientOf(s)[u.id]);
  assert.equal(cl.doc, "5.555.123");
  assert.equal(cl.phone, "0985 111 222");
  assert.equal(cl.email, "rocio@ejemplo.com");
  assert.deepEqual(s.contractParkings[u.id], r.parkings);
  assert.equal(s.contractWorkflow[u.id].reservationId, r.id);
});

test("Signed contracts are protected: buyer, dates and plan change only through approved adendas; history and snapshot stay", () => {
  let s = seed();
  const u = free(s);
  s = sign(draftFlow(s, u), u.id);
  const snap = structuredClone(s.contractSnapshots[u.id]);
  assert.throws(() => applyAction(s, { type: "customer", id: u.id, patch: { name: "Otro Comprador", phone: "", email: "", owner: "", note: "" }, actor: SELLER }), /adenda/);
  const row = installmentList(s).find((i) => i.customerId === u.id && i.label === "Cuota 3");
  const r1 = applyAction(s, { type: "reschedule", id: row.id, date: "2027-06-15", reason: "Pedido del cliente", actor: SELLER });
  assert.equal(r1.dueEdits[row.id], undefined, "seller only requests");
  assert.equal(adendasOf(r1, u.id).at(-1).status, "Pendiente de aprobación");
  // Cobro de la cuota 1 y reestructuración de las cuotas 2–10 sin cobros
  const first = installmentList(s).find((i) => i.customerId === u.id && i.label === "Cuota 1");
  s = applyAction(s, { type: "receipt", installmentId: first.id, amount: first.amount, method: "Transferencia", reference: "TR-1" });
  const rows = installmentList(s).filter((i) => i.customerId === u.id);
  const replace = rows.filter((i) => i.label !== "Cuota 1").map((i) => i.id);
  const left = rows.filter((i) => i.label !== "Cuota 1").reduce((a, i) => a + i.amount, 0);
  assert.throws(() => applyAction(s, { type: "adenda-create", contractId: u.id, adendaType: "Plan de pagos", reason: "x", change: { replace: [first.id], rows: [{ due: "2027-01-10", amount: 1 }] }, actor: SELLER }), /cobros/);
  assert.throws(() => applyAction(s, { type: "adenda-create", contractId: u.id, adendaType: "Plan de pagos", reason: "x", change: { replace, rows: [{ due: "2027-01-10", amount: left - 1 }] }, actor: SELLER }), /faltan/);
  s = applyAction(s, { type: "adenda-create", contractId: u.id, adendaType: "Plan de pagos", reason: "Reestructuración pedida", change: { replace, rows: [{ due: "2027-03-10", amount: left / 2 }, { due: "2027-09-10", amount: left / 2 }] }, actor: SELLER });
  const ad = adendasOf(s, u.id).at(-1);
  assert.throws(() => applyAction(s, { type: "adenda-decide", id: ad.id, approve: true, actor: SELLER }), /responsable/);
  const paidBefore = contractMoney(s, u.id).collected;
  s = applyAction(s, { type: "adenda-decide", id: ad.id, approve: true, note: "Aprobado", actor: BOSS });
  const now = installmentList(s).filter((i) => i.customerId === u.id);
  assert.equal(now.length, 3, "paid installment kept + 2 new");
  assert(now.some((i) => i.id === first.id && !outstanding(s, i)), "collected installment and receipt kept");
  assert.equal(contractMoney(s, u.id).collected, paidBefore);
  assert.equal(contractMoney(s, u.id).balance, u.listPrice - paidBefore, "price unchanged");
  assert.deepEqual(s.contractSnapshots[u.id], snap, "signed document content unchanged");
});

test("Rescission: approval keeps receipts, blocks the unit until the refund is recorded; no automatic refund or cash movement", () => {
  let s = seed();
  const u = free(s);
  s = applyAction(s, { type: "contract", record: sale(u, { deposit: 30000 }), confirmSigned: true, actor: BOSS });
  const before = summary(s);
  assert.throws(() => applyAction(s, { type: "rescission-create", contractId: u.id, reason: "", actor: SELLER }), /motivo/);
  s = applyAction(s, { type: "rescission-create", contractId: u.id, reason: "Desistimiento del comprador", actor: SELLER });
  const r = rescissionsOf(s).at(-1);
  assert.equal(r.snapshot.collected, 30000);
  assert.equal(summary(s).revenue, before.revenue, "still a sale until approved");
  assert.throws(() => applyAction(s, { type: "rescission-decide", id: r.id, approve: true, note: "ok", actor: SELLER }), /responsable/);
  s = applyAction(s, { type: "rescission-decide", id: r.id, approve: true, note: "Aprobada; devolución según política a confirmar", actor: BOSS });
  assert.equal(contractStatusOf(s, u.id), "Rescindido");
  assert.equal(summary(s).revenue, before.revenue - u.listPrice, "no longer a sale");
  assert.equal(summary(s).cash, before.cash, "money stays in cash until a refund is recorded");
  assert(unitTaken(s, u.id), "unit not back on sale while the refund is pending");
  assert.throws(() => applyAction(s, { type: "contract", status: "Borrador", record: sale(u), actor: SELLER }));
  assert.throws(() => applyAction(s, { type: "rescission-refund", id: r.id, amount: 40000, date: "2026-11-15", reference: "Acta 1" }), /entre 0/);
  s = applyAction(s, { type: "rescission-refund", id: r.id, amount: 25000, date: "2026-11-15", reference: "Acta 1" });
  assert.equal(summary(s).cash, before.cash - 25000);
  assert(!unitTaken(s, u.id), "unit available after closing");
  assert(s.contracts.some((c) => c.id === u.id), "contract record kept");
});

test("Quotes do not reserve; leads convert to clients; closed leads keep the reason", () => {
  let s = seed();
  const u = free(s);
  const lead = leadsOf(s).find((l) => l.status === "Abierta");
  s = applyAction(s, { type: "lead-note", id: lead.id, text: "Llamada de seguimiento", kind: "Llamada", nextContact: "2026-11-20", actor: SELLER });
  s = applyAction(s, { type: "lead-convert", id: lead.id, actor: SELLER });
  const cid = leadsOf(s).find((l) => l.id === lead.id).clientId;
  assert(cid && clientsOf(s).find((c) => c.id === cid).interactions.length >= 2);
  s = applyAction(s, { type: "quote-create", quote: { clientId: cid, unitId: u.id, currency: "USD", price: u.listPrice, plan: plan(), notes: "" }, actor: SELLER });
  assert.equal(quotesOf(s).at(-1).status, "Vigente");
  assert(!unitTaken(s, u.id), "a quote does not block the unit");
  assert.equal(inv(s).list.find((x) => x.unit.id === u.id).status, "Disponible");
  const other = leadsOf(s).find((l) => l.status === "Abierta");
  assert.throws(() => applyAction(s, { type: "lead-close", id: other.id, reason: "", actor: SELLER }), /motivo/);
  s = applyAction(s, { type: "lead-close", id: other.id, reason: "Compró en otro proyecto", actor: SELLER });
  assert.equal(leadsOf(s).find((l) => l.id === other.id).lostReason, "Compró en otro proyecto");
});

test("Project scope and the six roles: permissions are checked by the engine, not only by hidden buttons", () => {
  const s = seed();
  const scoped = { ...SELLER, projects: ["otro-proyecto"] };
  assert.throws(() => applyAction(s, { type: "lead-create", lead: { name: "X Y", project: "luzzo", currency: "USD", notes: "" }, actor: scoped }), /acceso/);
  assert.throws(() => draftFlow(s, free(s), { actor: scoped }), /acceso/);
  const roles = { admin: [], architect: [], finance: [], sales: [], buildings: [], viewer: [] };
  const types = ["client-create", "quote-create", "contract-submit", "contract-approve", "adenda-create", "adenda-decide", "rescission-create", "rescission-decide", "rescission-refund", "sales-policy"];
  for (const role of Object.keys(roles)) for (const t of types) if (!checkAction({ role }, t)) roles[role].push(t);
  assert.deepEqual(roles.admin, types);
  assert.deepEqual(roles.sales, ["client-create", "quote-create", "contract-submit", "adenda-create", "rescission-create"]);
  assert.deepEqual(roles.finance, ["rescission-refund"]);
  for (const r of ["architect", "buildings", "viewer"]) assert.deepEqual(roles[r], [], r);
});

test("PYG receipts never show the dollar sign", () => {
  let s = seed();
  const u = free(s);
  const pyg = sale(u, { currency: "PYG", price: 1_000_000_000, depositExpected: 200_000_000, plan: plan({ deposits: [{ amount: 200_000_000, due: "2026-11-20" }], count: 12 }) });
  s = applyAction(s, { type: "contract", record: pyg });
  const i = installmentList(s).find((x) => x.customerId === u.id);
  s = applyAction(s, { type: "receipt", installmentId: i.id, amount: 1000000, method: "Efectivo", reference: "R-PYG" });
  assert.match(s.audit[0].message, /^Cobro de ₲ 1\.000\.000 registrado$/);
  assert(activeReceipts(s).some((r) => r.reference === "R-PYG"));
});

test("Quote → reservation → contract → signature keeps the payment plan and the parkings end to end", () => {
  let s = seed();
  const u = free(s);
  s = applyAction(s, { type: "client-create", client: { name: "Cadena Prueba", doc: "1.234.567" }, actor: SELLER });
  const cid = clientsOf(s).at(-1).id;
  const custom = plan({ count: 3, amounts: [40000, 40000, u.listPrice - 30000 - 80000], dues: ["2027-01-10", "2027-04-10", "2027-07-10"] });
  s = applyAction(s, { type: "quote-create", quote: { clientId: cid, unitId: u.id, currency: "USD", price: u.listPrice, plan: custom, notes: "" }, actor: SELLER });
  const q = quotesOf(s).at(-1);
  s = applyAction(s, { type: "reservation-create", unitId: u.id, customer: { name: "Cadena Prueba", doc: "1.234.567" }, currency: "USD", price: q.price, actor: SELLER });
  const r = reservationsOf(s).at(-1);
  s = applyAction(s, { type: "contract", status: "Borrador", reservationId: r.id, quoteId: q.id, clientId: cid, record: sale(u, { name: "Cadena Prueba", plan: q.plan, price: q.price }), actor: SELLER });
  assert.equal(quotesOf(s).at(-1).status, "Convertida");
  assert.deepEqual(s.contractParkings[u.id], r.parkings, "parkings from the reservation");
  assert.deepEqual(s.contractParkings[u.id], q.parkings, "same parkings as quoted");
  s = sign(s, u.id);
  const snap = s.contractSnapshots[u.id];
  assert.deepEqual(snap.rows.map((x) => [x.due, x.amount]), [["2027-01-10", 40000], ["2027-04-10", 40000], ["2027-07-10", u.listPrice - 110000]]);
  assert.deepEqual(installmentList(s).filter((i) => i.customerId === u.id).map((i) => [i.due, i.amount]), snap.rows.map((x) => [x.due, x.amount]));
  assert.equal(snap.parkings.length, r.parkings.length);
  assert.equal(contractClientOf(s)[u.id], cid);
});

console.log(`${checks} sales checks passed.`);
