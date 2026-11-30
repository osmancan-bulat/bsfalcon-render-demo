// Inventario (etapa 5): reservas, cocheras como registros propios, asistente de torre, permisos por dato,
// historial con antes/después, migración de guardados anteriores y guardado seguro. Sin red ni almacenamiento real.
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  seedState, applyAction, migrateSaved, contractParkingCodes, contractList, contractCurrency, reservationsOf, activeReservation, parkingsOf, unitParkings, parkingHeld, unitTaken, inventorySettingsOf,
} from "../lib/enterprise.ts";
import { setCurrencyView } from "../lib/currency.ts";
import { resetCatalogCache, syncCatalog } from "../lib/catalog.ts";
import { units } from "../lib/units.ts";
import { projectInventory, projectStatus, currencySummary } from "../lib/panel.ts";
import { reservationStatus, buildBlockPlan, planProblems, DEMO_NOW, addHours } from "../lib/inventory-model.ts";
import { inventoryAccess, canSeeAudit, inferAuditModule } from "../lib/inventory-access.ts";
import { checkAction, ROLES } from "../lib/security.ts";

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
const firstFree = (s, n = 0) => inv(s).list.filter((x) => x.status === "Disponible")[n].unit;
const SELLER = { id: "u-ventas", name: "Laura Ventas", manager: false };
const OTHER = { id: "u-otro", name: "Otro Vendedor", manager: false };
const BOSS = { id: "u-admin", name: "Dirección", manager: true };
const reserve = (s, unitId, over = {}) => applyAction(s, { type: "reservation-create", unitId, customer: { name: "Cliente de Prueba" }, currency: "USD", actor: SELLER, ...over });
const sale = (u, over = {}) => ({
  id: u.id, project: u.project, name: "Cliente de Prueba", unit: u.label, price: 150000, listPrice: u.listPrice, deposit: 0, depositExpected: 30000,
  installment: 0, paidMonths: 0, currency: "USD", plan: { deposits: [{ amount: 30000, due: "2026-11-20" }], count: 10, firstDue: "2026-12-15", interim: [] }, ...over,
});
const lastRes = (s) => reservationsOf(s).at(-1);

test("Seed reservations: three examples with customer, seller and expiry; one is already expired", () => {
  const rs = reservationsOf(seed()).filter((r) => r.project === "luzzo");
  assert.equal(rs.length, inv(seed()).counts.Reservada);
  assert(rs.every((r) => r.customer.name && r.seller.name && r.expiresAt && r.history.length));
  assert.deepEqual(rs.map((r) => reservationStatus(r)).sort(), ["Activa", "Activa", "Vencida"]);
});

test("Migration: an old save with `reserved` and no reservation records keeps every reservation, once", () => {
  const old = seed();
  const u = firstFree(old);
  delete old.reservations;
  old.reserved = [...(old.reserved ?? []), u.id];
  const m = migrateSaved(JSON.stringify(old));
  assert(m, "migrates");
  const rs = reservationsOf(m.state);
  assert(rs.some((r) => r.unitId === u.id && r.origin === "migrada"), "legacy reserved unit becomes a record");
  assert.equal(new Set(rs.map((r) => r.unitId)).size, rs.length, "no duplicates");
  assert.equal(inv(m.state).list.find((x) => x.unit.id === u.id).status, "Reservada");
});

test("Saved inventory fields survive a reload (reservations, parking edits, settings, revision)", () => {
  let s = reserve(seed(), firstFree(seed()).id);
  s = applyAction(s, { type: "inventory-settings", settings: { reservationHours: 48, parkingIndependentSale: false } });
  s = { ...s, rev: 7 };
  const m = migrateSaved(JSON.stringify(s));
  assert.deepEqual(reservationsOf(m.state), reservationsOf(s));
  assert.equal(inventorySettingsOf(m.state).reservationHours, 48);
  assert.equal(m.state.rev, 7);
});

test("Double reservation is rejected; the reservation stores customer, seller, expiry and no money movement", () => {
  const s0 = seed();
  const u = firstFree(s0);
  const cash = JSON.stringify(s0.receipts ?? []);
  const s = reserve(s0, u.id, { price: 140000, notes: "Visita sábado" });
  const r = lastRes(s);
  assert.equal(r.seller.id, SELLER.id);
  assert.equal(r.expiresAt, addHours(DEMO_NOW, inventorySettingsOf(s).reservationHours));
  assert.equal(r.price, 140000);
  assert.equal(JSON.stringify(s.receipts ?? []), cash, "a reservation never creates a receipt");
  assert.throws(() => reserve(s, u.id, { actor: OTHER }), /ya está reservada/);
  assert.equal(reservationsOf(s).filter((x) => x.unitId === u.id && x.status === "Activa").length, 1);
});

test("Expiry by demo date: expired reservation still blocks until released; release keeps history", () => {
  const s0 = seed();
  const exp = reservationsOf(s0).find((r) => reservationStatus(r) === "Vencida");
  assert(activeReservation(s0, exp.unitId), "still holds");
  assert.throws(() => reserve(s0, exp.unitId), /ya está reservada/);
  const act = reservationsOf(s0).find((r) => reservationStatus(r) === "Activa");
  assert.throws(() => applyAction(s0, { type: "reservation-release", id: act.id, actor: BOSS }), /Solo se libera una reserva vencida/);
  const s = applyAction(s0, { type: "reservation-release", id: exp.id, actor: BOSS });
  const r = reservationsOf(s).find((x) => x.id === exp.id);
  assert.equal(r.status, "Liberada");
  assert(r.history.length > exp.history.length);
  assert.equal(inv(s).list.find((x) => x.unit.id === exp.unitId).status, "Disponible");
});

test("Unauthorized cancellation: another seller cannot cancel; a manager can, always with a reason", () => {
  const s = reserve(seed(), firstFree(seed()).id);
  const r = lastRes(s);
  assert.throws(() => applyAction(s, { type: "reservation-cancel", id: r.id, reason: "No compra", actor: OTHER }), /Solo el vendedor/);
  assert.throws(() => applyAction(s, { type: "reservation-cancel", id: r.id, reason: "", actor: BOSS }), /motivo/);
  assert.throws(() => applyAction(s, { type: "reservation-extend", id: r.id, expiresAt: addHours(r.expiresAt, 24), reason: "Pide más tiempo", actor: OTHER }), /Solo el vendedor/);
  const s2 = applyAction(s, { type: "reservation-extend", id: r.id, expiresAt: addHours(r.expiresAt, 24), reason: "Pide más tiempo", actor: SELLER });
  assert.throws(() => applyAction(s2, { type: "reservation-extend", id: r.id, expiresAt: r.expiresAt, reason: "otra", actor: SELLER }), /posterior/);
  const s3 = applyAction(s2, { type: "reservation-cancel", id: r.id, reason: "Cliente desistió", actor: BOSS });
  const c = reservationsOf(s3).find((x) => x.id === r.id);
  assert.equal(c.status, "Cancelada");
  assert.equal(c.reason, "Cliente desistió");
  assert.equal(inv(s3).list.find((x) => x.unit.id === r.unitId).status, "Disponible");
});

test("Reservation → sale: needs the reservation id; a failed sale leaves the reservation intact", () => {
  const s0 = seed();
  const u = firstFree(s0);
  const s = reserve(s0, u.id);
  const r = lastRes(s);
  assert.throws(() => applyAction(s, { type: "contract", record: sale(u) }), /reserv/i, "a reserved unit is not sold without converting its reservation");
  assert.throws(() => applyAction(s, { type: "contract", reservationId: r.id, record: sale(u, { price: 0 }) }));
  assert.equal(activeReservation(s, u.id).id, r.id, "failed sale: reservation still active");
  const s2 = applyAction(s, { type: "contract", reservationId: r.id, record: sale(u) });
  assert.equal(reservationsOf(s2).find((x) => x.id === r.id).status, "Convertida en venta");
  assert.equal(inv(s2).list.find((x) => x.unit.id === u.id).status, "Vendida");
  assert.throws(() => applyAction(s2, { type: "contract", record: sale(u, { name: "Otro" }) }), "double sale rejected");
});

test("Sale cancellation (draft) returns the unit and its parking to inventory; active contracts need a refund process", () => {
  const s0 = seed();
  const u = firstFree(s0);
  const s = applyAction(s0, { type: "contract", status: "Borrador", record: sale(u) });
  assert.equal(inv(s).list.find((x) => x.unit.id === u.id).status, "En firma");
  const pk = unitParkings(s, u.id)[0];
  if (pk) assert.equal(inv(s).parking.rows.find((x) => x.parking.id === pk.id).status, "En firma");
  const s2 = applyAction(s, { type: "contract-cancel", id: u.id, reason: "Rescisión de prueba" });
  assert.equal(inv(s2).list.find((x) => x.unit.id === u.id).status, "Disponible");
  if (pk) assert.equal(inv(s2).parking.rows.find((x) => x.parking.id === pk.id).status, "Disponible");
  const active = applyAction(s0, { type: "contract", record: sale(u) });
  assert.throws(() => applyAction(active, { type: "contract-cancel", id: u.id, reason: "x" }), /devolución/);
});

test("LUZZO parking: 60 independent records, unique codes, one unit at most per space", () => {
  const ps = parkingsOf(seed()).filter((p) => p.project === "luzzo");
  assert.equal(ps.length, 60);
  assert.equal(new Set(ps.map((p) => p.id)).size, 60);
  assert.equal(new Set(ps.map((p) => `${p.block}:${p.code}`)).size, 60);
  assert.equal(inv(seed()).parking.total, 60);
});

test("Parking: a unit can hold several spaces or none; a space is never linked twice", () => {
  const s0 = seed();
  const a = firstFree(s0, 0), b = firstFree(s0, 1);
  const pa = unitParkings(s0, a.id)[0];
  assert(pa, "demo unit has a space");
  let s = applyAction(s0, { type: "parking-assign", parkingId: pa.id, unitId: b.id, reason: "Reasignación de prueba" });
  assert.equal(unitParkings(s, a.id).length, 0, "unit without parking");
  assert.equal(unitParkings(s, b.id).length, 2, "unit with two spaces");
  assert.equal(parkingsOf(s).filter((p) => p.id === pa.id).length, 1, "the space exists once");
  assert.equal(parkingsOf(s).find((p) => p.id === pa.id).unitId, b.id);
  assert.throws(() => applyAction(s, { type: "parking-assign", parkingId: pa.id, unitId: b.id, reason: "otra vez" }), /ya está vinculada/);
  assert.throws(() => applyAction(s, { type: "parking-assign", parkingId: pa.id, unitId: null, reason: "" }), /motivo/);
  const e = s.audit[0];
  assert.equal(e.before.startsWith("Depto."), true);
  assert(e.reason && e.after);
});

test("Parking of a reserved or signed unit cannot change without an amendment", () => {
  const s0 = seed();
  const u = firstFree(s0);
  const s = applyAction(s0, { type: "contract", record: sale(u) });
  const pk = unitParkings(s, u.id)[0];
  assert.throws(() => applyAction(s, { type: "parking-assign", parkingId: pk.id, unitId: null, reason: "Cambio no autorizado" }), /adenda/);
  const r = reservationsOf(s0).find((x) => reservationStatus(x) === "Activa");
  const rp = unitParkings(s0, r.unitId)[0];
  if (rp) assert.throws(() => applyAction(s0, { type: "parking-assign", parkingId: rp.id, unitId: null, reason: "Cambio" }), /adenda/);
  assert.match(checkAction({ role: "sales" }, "parking-assign") ?? "", /Sin permiso/, "sales cannot edit parking records");
});

test("Independent parking sale stays OFF: nobody can enable it until the policy and its sale flow exist", () => {
  const s0 = seed();
  assert.equal(inventorySettingsOf(s0).parkingIndependentSale, false);
  assert.throws(() => applyAction(s0, { type: "inventory-settings", settings: { reservationHours: 72, parkingIndependentSale: true } }), /sigue deshabilitada/);
  const a = firstFree(s0, 0), b = firstFree(s0, 1);
  const free = applyAction(s0, { type: "parking-assign", parkingId: unitParkings(s0, b.id)[0].id, unitId: null, reason: "Liberar para prueba" });
  const loose = parkingsOf(free).find((p) => p.project === "luzzo" && !p.unitId);
  assert.throws(() => reserve(free, a.id, { parkings: [loose.id] }), /deshabilitada/);
  assert.match(checkAction({ role: "sales" }, "inventory-settings") ?? "", /administrador/);
  // El motor ya admite la cochera adicional para cuando la política se habilite (estado simulado, no alcanzable desde la interfaz)
  const on = { ...free, inventorySettings: { reservationHours: 72, parkingIndependentSale: true } };
  const s = reserve(on, a.id, { parkings: [loose.id] });
  assert(lastRes(s).parkings.includes(loose.id) && parkingHeld(s, loose.id));
  assert.equal(applyAction(s0, { type: "inventory-settings", settings: { reservationHours: 48, parkingIndependentSale: false } }).inventorySettings.reservationHours, 48);
});

test("A sold unit cannot be archived (nor deleted); an available one is archived and keeps history", () => {
  const s0 = seed();
  const sold = inv(s0).list.find((x) => x.status === "Vendida").unit;
  assert.throws(() => applyAction(s0, { type: "unit-archive", id: sold.id, reason: "Prueba" }), /no se archiva/);
  for (const role of ["architect", "sales", "finance", "viewer", "buildings"]) assert(checkAction({ role }, "unit-archive"), `${role} cannot archive`);
  assert.equal(checkAction({ role: "admin" }, "unit-archive"), null);
  const r = reservationsOf(s0).find((x) => reservationStatus(x) === "Activa");
  assert.throws(() => applyAction(s0, { type: "unit-archive", id: r.unitId, reason: "Prueba" }), /no se archiva/);
  const u = firstFree(s0);
  const pk = unitParkings(s0, u.id)[0];
  const s = applyAction(s0, { type: "unit-archive", id: u.id, reason: "Unificación de unidades" });
  assert(!units.some((x) => x.id === u.id), "hidden from inventory");
  assert.equal(inv(s).total, inv(s0).total - 1);
  if (pk) assert.equal(parkingsOf(s).find((p) => p.id === pk.id).unitId, undefined, "its parking is freed, not deleted");
  assert.equal(s.audit[0].unit, u.id);
});

test("Block wizard: mixed floors and typologies, basement and ground floor, independent parking", () => {
  const s0 = seed();
  const x = {
    block: "Z", numbering: "{torre}{piso}{n}", currency: "PYG", facade: "Norte", parkingPerUnit: 1, parkingExtra: 3, parkingTemplate: "Z-{n}", parkingLevel: "Subsuelo 1",
    rows: [
      { floor: 0, units: [{ type: "Local", gross: 120, listPrice: 900000000 }] },
      { floor: 1, units: [{ type: "1 dormitorio", gross: 47, listPrice: 450000000 }, { type: "2 dormitorios", gross: 81, listPrice: 760000000 }, { type: "1 dormitorio", gross: 47, listPrice: 450000000 }] },
      { floor: 2, units: [{ type: "2 dormitorios", gross: 81, listPrice: 760000000 }, { type: "2 dormitorios", gross: 83.5, listPrice: 780000000 }] },
    ],
  };
  const plan = buildBlockPlan(x);
  assert.equal(plan.units.length, 6);
  assert.deepEqual(plan.units.map((u) => u.label), ["ZPB01", "Z101", "Z102", "Z103", "Z201", "Z202"]);
  assert.equal(plan.parkings.length, 9);
  const existing = { unitLabels: units.filter((u) => u.project === "luzzo").map((u) => u.label), parkingCodes: parkingsOf(s0).filter((p) => p.project === "luzzo").map((p) => p.code), blocks: [...new Set(units.filter((u) => u.project === "luzzo").map((u) => u.block))] };
  assert.deepEqual(planProblems(x, plan, existing), []);
  const before = inv(s0);
  const s = applyAction(s0, { type: "units-create", project: "luzzo", block: "Z", units: plan.units, parkings: plan.parkings, currency: "PYG", facade: "Norte" });
  const after = inv(s);
  assert.equal(after.total, before.total + 6);
  assert.equal(after.parking.total, before.parking.total + 9);
  assert(after.list.filter((i) => i.unit.block === "Z").every((i) => i.unit.currency === "PYG" && i.status === "Disponible"));
  assert.equal(after.parking.rows.filter((r) => r.parking.block === "Z" && !r.parking.unitId).length, 3);
  // Las unidades existentes no cambian
  for (const i of before.list) assert.equal(after.list.find((y) => y.unit.id === i.unit.id).status, i.status);
});

test("Block wizard rejects conflicting numbers, repeated floors and an existing tower", () => {
  const s0 = seed();
  const existing = { unitLabels: ["101"], parkingCodes: ["Z-01"], blocks: ["A"] };
  const x = { block: "A", numbering: "{n}", currency: "USD", facade: "", parkingPerUnit: 1, parkingExtra: 0, parkingTemplate: "Z-{n}", parkingLevel: "S1", rows: [{ floor: 1, units: [{ type: "1 dormitorio", gross: 47, listPrice: 1 }] }, { floor: 2, units: [{ type: "1 dormitorio", gross: 47, listPrice: 1 }] }] };
  const p = planProblems(x, buildBlockPlan(x), existing);
  assert(p.some((m) => /ya existe en este proyecto/.test(m)), "tower exists");
  assert(p.some((m) => /Número repetido/.test(m)), "duplicate labels");
  assert(p.some((m) => /cochera Z-01 ya existe/i.test(m)), "parking code conflict");
  const y = { ...x, rows: [{ floor: 1, units: [] }, { floor: 1, units: [] }] };
  assert(planProblems(y, buildBlockPlan(y), existing).some((m) => /pisos repetidos/i.test(m)));
  const lu = units.find((u) => u.project === "luzzo");
  assert.throws(() => applyAction(s0, { type: "units-create", project: "luzzo", block: "Q", units: [{ label: lu.label, floor: 1, type: "x", gross: 40, listPrice: 1 }], parkings: [], currency: "USD", facade: "" }), /ya existe/);
});

test("Project isolation: a tower in another project does not touch LUZZO inventory or parking", () => {
  const s0 = seed();
  let s = applyAction(s0, { type: "project-create", record: { name: "Torre Aislada", code: "TAI", location: "Prueba", delivery: "A definir", description: "Prueba" } });
  const id = s.projectsCustom.at(-1).id;
  const x = { block: "A", numbering: "{piso}{n}", currency: "USD", facade: "", parkingPerUnit: 1, parkingExtra: 0, parkingTemplate: "{n}", parkingLevel: "S1", rows: [{ floor: 1, units: [{ type: "1 dormitorio", gross: 47, listPrice: 90000 }] }] };
  const plan = buildBlockPlan(x);
  s = applyAction(s, { type: "units-create", project: id, block: "A", units: plan.units, parkings: plan.parkings, currency: "USD", facade: "" });
  assert.deepEqual(inv(s).counts, inv(s0).counts);
  assert.equal(inv(s).parking.total, 60);
  assert(parkingsOf(s).filter((p) => p.project === id).every((p) => p.id.startsWith(`${id}:`)));
  assert.equal(projectInventory(s, id).total, 1);
});

test("USD and PYG stay separate: reservation keeps its currency, PYG units are never summed with USD", () => {
  const s0 = seed();
  const u = firstFree(s0);
  const s = reserve(s0, u.id, { price: 1000000000, currency: "PYG" });
  assert.equal(lastRes(s).currency, "PYG");
  assert.throws(() => reserve(s0, u.id, { currency: "EUR" }), /Moneda/);
  const src = fs.readFileSync("components/enterprise/inventory/inventory-view.tsx", "utf8");
  assert.match(src, /stockByCur/);
  assert.match(src, /no se convierten monedas/);
});

test("Panel, LUZZO center, Ventas and inventory read the same counts", () => {
  for (const s of [seed(), reserve(seed(), firstFree(seed()).id)]) {
    const i = inv(s);
    const st = projectStatus(s, "luzzo").stock;
    assert.equal(st.total, i.total);
    assert.equal(st.available, i.counts.Disponible);
    assert.equal(st.reserved, i.counts.Reservada + i.counts["En firma"]);
    assert.equal(st.sold + st.delivered, i.counts.Vendida, "delivered is a subset of sold (no double counting)");
  }
});

test("Six roles + overrides: technical, commercial, client and financial data are gated separately", () => {
  const a = (role, extra = {}) => inventoryAccess({ role, ...extra });
  assert.equal(ROLES.length, 6);
  const arch = a("architect");
  assert.deepEqual([arch.technical, arch.listPrice, arch.client, arch.saleAmount, arch.collections, arch.reserve, arch.editInventory], [true, false, false, false, false, false, true]);
  const sales = a("sales");
  assert.deepEqual([sales.listPrice, sales.client, sales.saleAmount, sales.collections, sales.reserve, sales.manager, sales.settings], [true, true, true, true, true, false, false]);
  const viewer = a("viewer");
  assert.deepEqual([viewer.listPrice, viewer.saleAmount, viewer.collections, viewer.reserve, viewer.editInventory, viewer.exportCsv], [true, false, false, false, false, false]);
  const fin = a("finance");
  assert.deepEqual([fin.collections, fin.saleAmount, fin.reserve, fin.editInventory], [true, true, false, false]);
  const bld = a("buildings");
  assert.deepEqual([bld.technical, bld.listPrice, bld.client, bld.collections, bld.editInventory], [true, false, false, false, false]);
  const adm = a("admin");
  assert(Object.values(adm).every(Boolean));
  // Ajustes por usuario
  assert.equal(a("architect", { overrides: { satis: "view" } }).client, true);
  assert.equal(a("sales", { overrides: { satis: "view" } }).reserve, false);
  assert.equal(a("sales", { flagOverrides: { approve: true } }).manager, true);
  for (const role of ["architect", "buildings", "viewer"]) assert.match(checkAction({ role }, "reservation-create") ?? "", /Sin permiso/, role);
});

test("History records user-facing before/after/reason and respects permissions", () => {
  const s0 = seed();
  const u = firstFree(s0);
  let s = applyAction(s0, { type: "unit-update", id: u.id, reason: "Nueva lista", patch: { type: u.type, gross: u.gross, listPrice: u.listPrice + 1000, facade: u.facade } });
  const e = s.audit[0];
  assert.equal(e.unit, u.id);
  assert.match(e.before, new RegExp(String(u.listPrice)));
  assert.match(e.after, new RegExp(String(u.listPrice + 1000)));
  assert.equal(e.reason, "Nueva lista");
  assert.equal(e.module, "projeler");
  s = reserve(s, u.id);
  const r = s.audit[0];
  assert.equal(r.module, "satis");
  assert.equal(canSeeAudit({ role: "architect" }, r), false, "architect does not see reservation (client) history");
  assert.equal(canSeeAudit({ role: "architect" }, e), true);
  assert.equal(canSeeAudit({ role: "sales" }, r), true);
  // Un cambio de precio no modifica contratos firmados
  const sold = inv(s0).list.find((x) => x.status === "Vendida").unit;
  assert.throws(() => applyAction(s0, { type: "unit-update", id: sold.id, patch: { type: sold.type, gross: sold.gross, listPrice: 1, facade: sold.facade } }), /no puede editarse/);
});

test("Save safety (static): save before showing, rollback on failure, newer data from another tab is loaded", () => {
  const src = fs.readFileSync("components/enterprise/context.tsx", "utf8");
  const act = src.slice(src.indexOf("rev: (current.current.rev ?? 0) + 1"));
  assert(act.indexOf('localStorage.setItem("capitel-enterprise-v1"') < act.indexOf("setState(next)"), "persist first, then update the screen");
  assert.match(src, /La operación NO se aplicó y los datos anteriores están intactos/);
  assert.match(src, /storedRev > \(current\.current\.rev \?\? 0\)/);
  assert.match(src, /addEventListener\("storage"/);
  assert.doesNotMatch(src, /Sigue visible en esta sesión, pero se perderá/);
});

test("UI wiring: a unit never redirects to the client file; client link and tabs are permission-gated; Spanish only", () => {
  assert(!fs.existsSync("components/enterprise/units-view.tsx"), "old map that redirected to the client file is gone");
  const detail = fs.readFileSync("components/enterprise/inventory/unit-detail.tsx", "utf8");
  const card = fs.readFileSync("components/sales/buyer-card.tsx", "utf8");
  assert.match(detail, /<BuyerCard contractId=/, "a sold unit shows its buyer card first");
  assert.match(detail, /sold && !acc\.client/, "without sales permission the buyer stays hidden");
  assert.match(card, /canOpenFile\(viewer/, "client file link is permission-gated");
  assert.match(card, /if \(!acc\.sales\) return/, "buyer data needs sales permission");
  assert.match(card, /acc\.money && a \?/, "amounts need collections permission");
  assert.match(card, /acc\.moneyEdit && signed/, "registering a collection needs collections edit");
  assert.doesNotMatch(card, /\+595 9\d\d 000/, "no invented phone numbers");
  const finder = fs.readFileSync("components/enterprise/finder.tsx", "utf8");
  assert.match(finder, /<UnitDetail/);
  const common = fs.readFileSync("components/enterprise/inventory/common.tsx", "utf8");
  assert.match(common, /customer: acc\.client \?/);
  assert.match(common, /overdue: acc\.collections \?/);
  for (const f of fs.readdirSync("components/enterprise/inventory")) {
    const t = fs.readFileSync(`components/enterprise/inventory/${f}`, "utf8");
    assert.doesNotMatch(t, /[ğışİĞŞ]|\b(daire|müşteri|satış|otopark|kat)\b/i, `${f} has Turkish text`);
  }
  const search = fs.readFileSync("lib/search.ts", "utf8");
  assert.match(search, /open\("unidades", "parking", pk\.id\)/);
});

test("Price far from the list price: warning + confirmation; large deviations only by a manager", () => {
  const s0 = seed();
  const u = firstFree(s0);
  assert.doesNotThrow(() => reserve(s0, u.id, { price: Math.round(u.listPrice * 0.95) }), "5 % off: no confirmation needed");
  assert.throws(() => reserve(s0, u.id, { price: Math.round(u.listPrice * 0.8) }), /difiere -20 %/);
  const ok = reserve(s0, u.id, { price: Math.round(u.listPrice * 0.8), priceConfirmed: true });
  assert.match(lastRes(ok).history[0].detail, /precio especial confirmado/);
  assert.throws(() => reserve(s0, u.id, { price: Math.round(u.listPrice / 10), priceConfirmed: true }), /solo lo puede registrar un responsable/, "typo (10x less) blocked for a seller");
  assert.doesNotThrow(() => reserve(s0, u.id, { price: Math.round(u.listPrice * 0.6), priceConfirmed: true, actor: BOSS }));
  const fx = s0.fx.PYG;
  assert.doesNotThrow(() => reserve(s0, u.id, { price: Math.round(u.listPrice * fx), currency: "PYG" }), "same value in PYG");
  assert.throws(() => reserve(s0, u.id, { price: Math.round(u.listPrice), currency: "PYG" }), /difiere/, "USD amount typed as PYG is caught");
});

test("Expired reservation: unit stays blocked and cannot be sold (not even from that reservation) until extended or released", () => {
  const s0 = seed();
  const exp = reservationsOf(s0).find((r) => reservationStatus(r) === "Vencida");
  const u = units.find((x) => x.id === exp.unitId);
  const item = inv(s0).list.find((x) => x.unit.id === u.id);
  assert.equal(item.status, "Reservada");
  assert.equal(item.reservationExpired, true);
  assert.equal(inv(s0).expiredReservations, 1);
  assert.throws(() => applyAction(s0, { type: "contract", record: sale(u) }), /reserva/);
  assert.throws(() => applyAction(s0, { type: "contract", reservationId: exp.id, record: sale(u) }), /venció/);
  const ext = applyAction(s0, { type: "reservation-extend", id: exp.id, expiresAt: addHours(DEMO_NOW, 24), reason: "Cliente confirma", actor: BOSS });
  assert.equal(inv(ext).list.find((x) => x.unit.id === u.id).reservationExpired, false);
  assert.doesNotThrow(() => applyAction(ext, { type: "contract", reservationId: exp.id, record: sale(u) }));
  const rel = applyAction(s0, { type: "reservation-release", id: exp.id, actor: BOSS });
  assert.equal(reservationsOf(rel).find((r) => r.id === exp.id).history.length, exp.history.length + 1, "history kept");
});

test("Contracts keep their parking and price: later parking or list-price changes never rewrite a signed contract", () => {
  const s0 = seed();
  const u = firstFree(s0, 0), other = firstFree(s0, 1);
  let s = reserve(s0, u.id);
  const r = lastRes(s);
  s = applyAction(s, { type: "contract", reservationId: r.id, record: sale(u) });
  const codes = contractParkingCodes(s, u.id);
  assert.deepEqual(s.contractParkings[u.id], r.parkings, "contract copies the reservation parking");
  const price = contractList(s).find((c) => c.unitId === u.id).price;
  const op = unitParkings(s, other.id)[0];
  s = applyAction(s, { type: "parking-assign", parkingId: op.id, unitId: null, reason: "Cambio en otra unidad" });
  s = applyAction(s, { type: "unit-update", id: other.id, patch: { type: other.type, gross: other.gross, listPrice: other.listPrice * 2, facade: other.facade } });
  assert.deepEqual(contractParkingCodes(s, u.id), codes);
  assert.equal(contractList(s).find((c) => c.unitId === u.id).price, price);
  for (const pk of unitParkings(s, u.id)) assert.throws(() => applyAction(s, { type: "parking-assign", parkingId: pk.id, unitId: null, reason: "Intento" }), /adenda/);
  assert.throws(() => applyAction(s, { type: "unit-update", id: u.id, patch: { type: u.type, gross: u.gross, listPrice: 1, facade: u.facade } }), /no puede editarse/);
});

test("Signed vs in-signature totals: inventory signed sum equals the panel Contratado; drafts are separate", () => {
  const s = seed();
  const i = inv(s);
  const list = contractList(s);
  const sum = (st, cur) => i.list.filter((x) => x.status === st).map((x) => list.find((c) => c.unitId === x.unit.id)).filter(Boolean).reduce((a, c) => a + (contractCurrency(s, c.id) === cur ? c.price : 0), 0);
  for (const cur of ["USD", "PYG"]) assert.equal(sum("Vendida", cur), currencySummary(s, cur, "luzzo").contracted, `${cur}: signed = panel contracted`);
  assert(sum("En firma", "USD") > 0, "drafts exist and are reported apart");
  const src = fs.readFileSync("components/enterprise/inventory/inventory-view.tsx", "utf8");
  for (const t of ["Contratos firmados", "En firma (sin firmar)", "Ventas firmadas", "Avance comercial"]) assert(src.includes(t), t);
});

test("Architect: no client data through unit history (incl. old untagged entries), parking detail, search or export", () => {
  const s0 = seed();
  const arch = { role: "architect" };
  for (const e of s0.audit) if (/Cobro|Contrato|Venta/.test(e.message)) assert.equal(canSeeAudit(arch, e), false, e.message);
  assert.equal(inferAuditModule({ entity: "luzzo-4", message: "Cobro parcial registrado (US$ 1.380)" }), "tahsilat");
  assert.equal(canSeeAudit(arch, { entity: "luzzo-9", message: "Contrato firmado" }), false, "legacy entry without module");
  const parking = fs.readFileSync("components/enterprise/inventory/parking.tsx", "utf8");
  assert(parking.includes("inv.acc.client && unit?.customer"));
  assert.equal(inventoryAccess(arch).exportCsv, false);
  const search = fs.readFileSync("lib/search.ts", "utf8");
  assert(search.includes("Sin nombre del comprador"));
});

console.log(`\n${checks} inventory checks passed.`);
