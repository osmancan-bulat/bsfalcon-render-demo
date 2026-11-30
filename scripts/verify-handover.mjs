// Etapa 11 · Entregas y postventa: estados y motivos que impiden entregar, checklist editable, observaciones que
// bloquean, entrega de llaves con controles, garantías definidas por la empresa, permisos y paso a Administración.
import assert from "node:assert/strict";
import { seedState, applyAction, summary, allCustomersRaw, contractParkingCodes, contractClientOf } from "../lib/enterprise.ts";
import { handoverRows, transferPacket } from "../lib/handover.ts";
import { checklistOf, warrantyFor, DEFAULT_CHECKLIST } from "../lib/aftersales.ts";
import { checkAction } from "../lib/security.ts";
import { setCurrencyView } from "../lib/currency.ts";

let checks = 0;
const test = (name, fn) => { try { fn(); } finally { setCurrencyView(null); } checks++; console.log("PASS:", name); };
const seed = () => structuredClone(seedState);
const SALES = { id: "v", name: "Ventas", manager: true, role: "admin" };
const ARQ = { id: "a", name: "Diego (arquitecto)", manager: false, role: "architect" };
const FIN = { id: "f", name: "Cobranzas", manager: false, role: "finance" };
const unitWithParking = (s) => allCustomersRaw(s).find((c) => c.project === "luzzo" && contractParkingCodes(s, c.id).length && !(s.aftersales?.handover?.[c.id]?.saldo) && c.id !== "luzzo-1" && !handoverRows(s).find((r) => r.id === c.id)?.overdue).id;
const ready = (s, u, actor = ARQ) => {
  for (const i of checklistOf(s.aftersales)) s = applyAction(s, { type: "handover-check", unit: u, item: i.id, status: "Conforme", date: "2026-11-15", actor });
  s = applyAction(s, { type: "handover-record", unit: u, meters: { electricidad: "000123", agua: "00045" }, keys: [{ item: "Llave de puerta", qty: 3 }, { item: "Tarjeta de acceso", qty: 2 }], parkingDelivered: "2026-11-15", actor });
  return s;
};

test("Every sold unit has a handover row with its status and the concrete reasons it cannot be delivered yet", () => {
  const s = seed();
  const rows = handoverRows(s, "luzzo");
  assert.equal(rows.length, allCustomersRaw(s).filter((c) => c.project === "luzzo").length);
  assert(rows.every((r) => r.status !== "Entregada"));
  const r = rows[0];
  assert(!r.blockers.some((b) => /^Obra al/.test(b)), "project progress is information, not the unit's readiness");
  assert(r.blockers.includes("Sin aprobación técnica") && r.works > 0 && r.works < 100);
  assert(r.blockers.some((b) => /Checklist/.test(b)) && r.blockers.includes("Sin lectura de medidores") && r.blockers.includes("Sin lista de llaves"));
});

test("Keys cannot be handed over by a user while checklist, meters, key list, parking or blocking observations are pending", () => {
  let s = seed();
  const u = unitWithParking(s);
  s = applyAction(s, { type: "handover-saldo", unit: u, date: "2026-11-10", actor: FIN });
  s = applyAction(s, { type: "handover-step", unit: u, key: "inspeccion", date: "2026-11-12", actor: SALES });
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES }), /checklist incompleto/);
  for (const i of checklistOf(s.aftersales)) s = applyAction(s, { type: "handover-check", unit: u, item: i.id, status: "Conforme", date: "2026-11-15", actor: ARQ });
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES }), /medidores/);
  s = applyAction(s, { type: "handover-record", unit: u, meters: { electricidad: "000123" }, actor: ARQ });
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES }), /llaves y dispositivos/);
  s = applyAction(s, { type: "handover-record", unit: u, keys: [{ item: "Llave de puerta", qty: 3 }], actor: ARQ });
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES }), /cochera/);
  s = applyAction(s, { type: "handover-record", unit: u, parkingDelivered: "2026-11-15", actor: ARQ });
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES }), /aprobación técnica/);
  s = applyAction(s, { type: "handover-tech", unit: u, approve: true, date: "2026-11-15", actor: ARQ });
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-20", actor: SALES }), /futura/);
  s = applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES });
  const row = handoverRows(s).find((r) => r.id === u);
  assert.equal(row.status, "Entregada");
  assert.equal(row.deliveredOn, "2026-11-15");
  assert.throws(() => applyAction(s, { type: "handover-check", unit: u, item: "el-1", status: "Observado", note: "x", date: "2026-11-15", actor: ARQ }), /ya fue entregada/);
  assert(s.aftersales.meta[u].history.some((h) => /Entrega de llaves/.test(h.text)), "handover history");
});

test("An observed checklist item opens a blocking observation; resolving it needs a note and unblocks the delivery", () => {
  let s = seed();
  const u = unitWithParking(s);
  s = applyAction(s, { type: "handover-saldo", unit: u, date: "2026-11-10", actor: FIN });
  s = applyAction(s, { type: "handover-step", unit: u, key: "inspeccion", date: "2026-11-12", actor: SALES });
  s = ready(s, u);
  assert.throws(() => applyAction(s, { type: "handover-check", unit: u, item: "ab-2", status: "Observado", date: "2026-11-15", actor: ARQ }), /Describa/);
  s = applyAction(s, { type: "handover-check", unit: u, item: "ab-2", status: "Observado", note: "Vidrio rayado en el living", responsible: "Fachadas", date: "2026-11-15", defect: true, actor: ARQ });
  const t = s.aftersales.tickets[0];
  assert(t.blocking && t.category === "Observación de entrega" && t.checkItem === "ab-2");
  assert.equal(handoverRows(s).find((r) => r.id === u).status, "Con observaciones");
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES }), /observación/);
  assert.throws(() => applyAction(s, { type: "ticket-work", id: t.id, status: "Resuelto", date: "2026-11-15", actor: ARQ }), /cómo se resolvió/);
  s = applyAction(s, { type: "ticket-work", id: t.id, status: "Resuelto", note: "Vidrio reemplazado", contractor: "Fachadas y Aberturas del Este", date: "2026-11-15", actor: ARQ });
  s = applyAction(s, { type: "handover-check", unit: u, item: "ab-2", status: "Conforme", date: "2026-11-15", actor: ARQ });
  s = applyAction(s, { type: "handover-tech", unit: u, approve: true, date: "2026-11-15", actor: ARQ });
  s = applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES });
  assert.equal(handoverRows(s).find((r) => r.id === u).status, "Entregada");
});

test("Appointments: no past dates; an appointment marks the unit as scheduled; responsible and planned date are kept", () => {
  let s = seed();
  const u = handoverRows(s)[0].id;
  assert.throws(() => applyAction(s, { type: "handover-plan", unit: u, appointment: { date: "2026-11-01", time: "10:00" }, actor: SALES }), /pasado/);
  s = applyAction(s, { type: "handover-plan", unit: u, planned: "2027-12-15", responsible: "Laura (ventas)", appointment: { date: "2026-11-20", time: "10:30", note: "Con el escribano" }, actor: SALES });
  const r = handoverRows(s).find((x) => x.id === u);
  assert.equal(r.status, "Turno agendado");
  assert.equal(r.responsible, "Laura (ventas)");
  assert.equal(r.planned, "2027-12-15");
});

test("Checklist is editable by an administrator; items with recorded checks cannot be removed", () => {
  let s = seed();
  assert(checkAction({ role: "finance" }, "checklist-set"), "only admin");
  const u = handoverRows(s)[0].id;
  s = applyAction(s, { type: "handover-check", unit: u, item: "co-1", status: "Conforme", date: "2026-11-15", actor: ARQ });
  assert.throws(() => applyAction(s, { type: "checklist-set", items: DEFAULT_CHECKLIST.filter((i) => i.id !== "co-1"), actor: SALES }), /revisiones registradas/);
  s = applyAction(s, { type: "checklist-set", items: [...DEFAULT_CHECKLIST, { id: "x-1", group: "Balcón", label: "Baranda firme" }], actor: SALES });
  assert.equal(checklistOf(s.aftersales).at(-1).label, "Baranda firme");
});

test("Warranty comes only from rules the company sets; it runs from the key handover date", () => {
  let s = seed();
  const u = unitWithParking(s);
  const t = { category: "Garantía y reparaciones", unitId: u };
  assert.equal(warrantyFor(s.aftersales, t, "2026-11-15").state, "Sin regla", "no invented warranty");
  assert.throws(() => applyAction(s, { type: "warranty-set", rules: [{ category: "Garantía y reparaciones", months: 12, note: "" }], actor: SALES }), /respaldo/);
  s = applyAction(s, { type: "warranty-set", rules: [{ category: "Garantía y reparaciones", months: 12, note: "Cláusula de garantía del boleto (ejemplo)" }], actor: SALES });
  assert.equal(warrantyFor(s.aftersales, t, "2026-11-15").state, "Sin entrega");
  s = applyAction(s, { type: "handover-step", unit: u, key: "saldo", date: "2026-11-10" });
  s = applyAction(s, { type: "handover-step", unit: u, key: "inspeccion", date: "2026-11-11" });
  s = applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-12" });
  assert.deepEqual([warrantyFor(s.aftersales, t, "2027-11-12").state, warrantyFor(s.aftersales, t, "2027-11-13").state], ["Vigente", "Vencida"]);
});

test("Permissions: the site director records checks, meters and technical claims but not sales steps, appointments or commercial claims", () => {
  for (const ty of ["handover-check", "handover-record", "ticket-work"]) assert.equal(checkAction({ role: "architect" }, ty), null, ty);
  for (const ty of ["handover-step", "handover-plan", "ticket-update", "ticket-create", "warranty-set"]) assert(checkAction({ role: "architect" }, ty), `architect ${ty}`);
  for (const r of ["viewer", "buildings"]) assert(checkAction({ role: r }, "handover-check"), r);
  let s = seed();
  s = applyAction(s, { type: "ticket-create", record: { unitId: "luzzo-21", project: "luzzo", category: "Cesión o reventa", title: "Cesión", opened: "2026-11-15", priority: "Normal" }, actor: SALES });
  assert.throws(() => applyAction(s, { type: "ticket-work", id: s.aftersales.tickets[0].id, status: "En proceso", date: "2026-11-15", actor: ARQ }), /técnicos/);
});

test("Transfer to building management reuses delivery data; the sales account and the condo fees stay separate", () => {
  let s = seed();
  const u = unitWithParking(s);
  for (const key of ["saldo", "inspeccion", "llaves"]) s = applyAction(s, { type: "handover-step", unit: u, key, date: "2026-11-15" });
  const pk = transferPacket(s, u);
  assert(pk.owner && pk.parkings.length && pk.deliveredOn === "2026-11-15");
  const before = summary(s, "all");
  s = applyAction(s, { type: "bld-transfer", ...pk, date: "2026-11-15" });
  const bu = s.buildings.bunits.find((x) => x.unitId === u);
  assert.equal(bu.owner, pk.owner);
  assert.deepEqual(bu.parkings, pk.parkings);
  assert.equal(bu.deliveredOn, "2026-11-15");
  const after = summary(s, "all");
  assert.equal(after.balance, before.balance, "sale receivable untouched");
  assert.equal(after.cash, before.cash, "transfer moves no money");
  assert.equal(s.aftersales.handover[u].administracion, "2026-11-15");
});

const deliverAll = (s0, u) => {
  let s = applyAction(s0, { type: "handover-saldo", unit: u, date: "2026-11-10", actor: FIN });
  s = applyAction(s, { type: "handover-step", unit: u, key: "inspeccion", date: "2026-11-12", actor: SALES });
  s = ready(s, u);
  s = applyAction(s, { type: "handover-tech", unit: u, approve: true, date: "2026-11-15", actor: ARQ });
  return applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES });
};

test("Separate approvals: finance checks the balance, the site director approves the unit, sales hands over the keys", () => {
  assert.equal(checkAction({ role: "finance" }, "handover-saldo"), null);
  for (const r of ["sales", "architect", "viewer"]) assert(checkAction({ role: r }, "handover-saldo"), `${r} cannot approve the balance`);
  assert.equal(checkAction({ role: "architect" }, "handover-tech"), null);
  for (const r of ["sales", "finance", "viewer"]) assert(checkAction({ role: r }, "handover-tech"), `${r} cannot approve technically`);
  for (const r of ["finance", "architect"]) assert(checkAction({ role: r }, "handover-step"), `${r} cannot hand over keys`);
  let s = seed();
  const u = unitWithParking(s);
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "saldo", date: "2026-11-10", actor: SALES }), /Cobranzas/, "sales cannot mark the balance as controlled");
  assert.throws(() => applyAction(s, { type: "handover-tech", unit: u, approve: true, date: "2026-11-15", actor: ARQ }), /checklist incompleto/, "technical approval needs a complete unit");
  s = ready(s, u);
  s = applyAction(s, { type: "handover-tech", unit: u, approve: true, date: "2026-11-15", actor: ARQ });
  s = applyAction(s, { type: "handover-check", unit: u, item: "el-1", status: "Observado", note: "Toma suelta", date: "2026-11-15", actor: ARQ });
  assert.equal(s.aftersales.meta[u].techApproval, undefined, "a later change withdraws the technical approval");
});

test("A unit is never delivered twice nor transferred twice to building management", () => {
  const u = unitWithParking(seed());
  let s = deliverAll(seed(), u);
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15", actor: SALES }), /dos veces/);
  assert.throws(() => applyAction(s, { type: "handover-step", unit: u, key: "llaves", date: "2026-11-15" }), /dos veces/, "not even by the system");
  assert.throws(() => applyAction(s, { type: "handover-saldo", unit: u, date: "2026-11-15", actor: FIN }), /ya fue entregada/);
  const pk = transferPacket(s, u);
  s = applyAction(s, { type: "bld-transfer", ...pk, date: "2026-11-15" });
  assert.throws(() => applyAction(s, { type: "bld-transfer", ...pk, date: "2026-11-15" }), /ya está en administración/);
});

test("The handover record is frozen when the keys are delivered: later client changes do not alter it", () => {
  let s = seed();
  const u = unitWithParking(s);
  s = deliverAll(s, u);
  const acta = s.aftersales.meta[u].acta;
  assert(acta && acta.buyer && acta.contract && acta.keys.length && acta.meters.electricidad === "000123");
  const clientId = contractClientOf(s)[u];
  s = applyAction(s, { type: "client-update", id: clientId, patch: { name: "Nombre Cambiado Después" } });
  assert.equal(s.aftersales.meta[u].acta.buyer, acta.buyer, "acta keeps the buyer at delivery");
  assert.deepEqual(s.aftersales.meta[u].acta, acta);
});

test("Overdue installments block the financial check (only for user operations)", () => {
  const s = seed();
  const late = handoverRows(s).find((r) => r.overdue > 0);
  assert(late, "the demo has an overdue buyer");
  assert.throws(() => applyAction(s, { type: "handover-saldo", unit: late.id, date: "2026-11-15", actor: FIN }), /cuotas vencidas/);
});

console.log(`${checks} handover checks passed.`);
