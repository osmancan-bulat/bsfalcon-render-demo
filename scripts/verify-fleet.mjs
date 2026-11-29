// Vehículos: alta y edición, patente y seguro, períodos de recordatorio, completar con pago + nuevo vencimiento,
// historial y restablecimiento. Montos en guaraníes; fechas de ejemplo.
import assert from "node:assert/strict";
import { seedState, applyAction, summary } from "../lib/enterprise.ts";
import { fleetReminders, bucketOf, vehicleSummary, seedFleet, BUCKETS } from "../lib/fleet.ts";

let checks = 0;
const test = (name, fn) => {
  fn();
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);

test("Seed fleet is representative and covers every reminder bucket", () => {
  const f = seedState.fleet;
  assert.equal(f.vehicles.length, 5);
  assert(f.vehicles.every((v) => /\(ejemplo\)/.test(v.assignee)));
  const r = fleetReminders(f);
  for (const b of BUCKETS) assert(r.counts[b] > 0, b);
  assert.deepEqual(r.overdue.map((x) => x.id), ["OBL-001", "OBL-002"]);
  // Cada vehículo tiene patente municipal y al menos un seguro
  for (const v of f.vehicles) {
    assert(f.obligations.some((o) => o.vehicleId === v.id && o.kind === "Patente municipal"), v.id);
    assert(f.obligations.some((o) => o.vehicleId === v.id && o.kind === "Seguro"), v.id);
  }
  // Las fechas de patente se presentan como ejemplo (no son calendario oficial)
  assert(f.obligations.filter((o) => o.kind === "Patente municipal" && o.status === "Abierto").every((o) => /ejemplo/.test(o.note ?? "")));
});

test("Reminder buckets: 7 / 15 / 30 days, overdue and completed follow the due date", () => {
  const base = { id: "X", vehicleId: "VEH-01", kind: "Seguro", status: "Abierto" };
  assert.equal(bucketOf({ ...base, due: "2026-11-14" }), "Vencido");
  assert.equal(bucketOf({ ...base, due: "2026-11-15" }), "7 días");
  assert.equal(bucketOf({ ...base, due: "2026-11-22" }), "7 días");
  assert.equal(bucketOf({ ...base, due: "2026-11-23" }), "15 días");
  assert.equal(bucketOf({ ...base, due: "2026-11-30" }), "15 días");
  assert.equal(bucketOf({ ...base, due: "2026-12-15" }), "30 días");
  assert.equal(bucketOf({ ...base, due: "2026-12-16" }), "Más adelante");
  assert.equal(bucketOf({ ...base, due: "2026-01-01", status: "Completado" }), "Completado");
});

test("Add and edit a vehicle: Mercosur plate format, duplicates, km cannot go backwards, history kept", () => {
  let s = seed();
  s = applyAction(s, { type: "vehicle-create", record: { plate: "aahz 777", brand: "Toyota", model: "Corolla Cross", year: 2025, type: "Automóvil", fuel: "Nafta", project: "luzzo", assignee: "Arquitectura (ejemplo)", km: 1200, status: "Activo" } });
  const v = s.fleet.vehicles.at(-1);
  assert.equal(v.plate, "AAHZ 777");
  assert.equal(v.id, "VEH-06");
  assert.throws(() => applyAction(s, { type: "vehicle-create", record: { ...v, plate: "AAHZ 777" } }), /ya está registrada/);
  assert.throws(() => applyAction(s, { type: "vehicle-create", record: { ...v, plate: "ABC" } }), /chapa/);
  s = applyAction(s, { type: "vehicle-update", id: v.id, patch: { assignee: "Dirección general (ejemplo)", project: "general" } });
  assert.equal(s.fleet.vehicles.at(-1).assignee, "Dirección general (ejemplo)");
  assert.match(s.fleet.history[0].text, /Cambio de asignación/);
  assert.throws(() => applyAction(s, { type: "vehicle-km", id: v.id, km: 1000, date: "2026-11-15" }), /no puede ser menor/);
  s = applyAction(s, { type: "vehicle-km", id: v.id, km: 1850, date: "2026-11-15" });
  assert.equal(s.fleet.vehicles.at(-1).km, 1850);
  assert.equal(s.audit[0].entity, v.id);
});

test("Tax and insurance dates: completing records the payment, creates the next due date and leaves history", () => {
  let s = seed();
  const before = fleetReminders(s.fleet);
  assert.throws(() => applyAction(s, { type: "vehicle-obligation-complete", id: "OBL-003", date: "2026-11-15", paid: 6800000, nextDue: "2026-11-10" }), /posterior/);
  s = applyAction(s, { type: "vehicle-obligation-complete", id: "OBL-003", date: "2026-11-15", paid: 6800000, nextDue: "2027-11-20", reference: "POL-EJEMPLO-2215" });
  const done = s.fleet.obligations.find((o) => o.id === "OBL-003");
  assert.equal(done.status, "Completado");
  assert.equal(done.paid, 6800000);
  const renewed = s.fleet.obligations.at(-1);
  assert.equal(renewed.kind, "Seguro");
  assert.equal(renewed.due, "2027-11-20");
  assert.equal(renewed.status, "Abierto");
  const after = fleetReminders(s.fleet);
  assert.equal(after.counts["7 días"], before.counts["7 días"] - 1);
  assert.equal(after.counts["Completado"], before.counts["Completado"] + 1);
  assert.match(s.fleet.history[0].text, /Seguro completado · ₲ 6\.800\.000 pagados · nuevo vencimiento 2027-11-20/);
  assert.throws(() => applyAction(s, { type: "vehicle-obligation-complete", id: "OBL-003", date: "2026-11-15", paid: 1, nextDue: "2028-01-01" }), /ya fue completada/);
  // Nueva obligación de patente con recordatorio
  s = applyAction(s, { type: "vehicle-obligation-add", record: { vehicleId: "VEH-05", kind: "Patente municipal", due: "2026-11-25", amount: 540000 } });
  assert(fleetReminders(s.fleet).open.some((o) => o.vehicleId === "VEH-05" && o.kind === "Patente municipal" && o.bucket === "15 días"));
});

test("Fuel, service and documents: costs, consumption and service status are consistent", () => {
  let s = seed();
  const s0 = vehicleSummary(s.fleet, "VEH-02");
  s = applyAction(s, { type: "vehicle-fuel", record: { vehicleId: "VEH-02", date: "2026-11-15", liters: 60, amount: 476000, km: 127050, station: "Estación (ejemplo)" } });
  const s1 = vehicleSummary(s.fleet, "VEH-02");
  assert.equal(s1.fuelCost, s0.fuelCost + 476000);
  assert(s1.consumption > 5 && s1.consumption < 20);
  assert.equal(s.fleet.vehicles.find((v) => v.id === "VEH-02").km, 127050);
  s = applyAction(s, { type: "vehicle-service", record: { vehicleId: "VEH-01", date: "2026-11-15", kind: "Avería", km: 48300, cost: 0, provider: "Taller (ejemplo)", description: "Falla de batería", status: "Abierto" } });
  assert.equal(s.fleet.vehicles.find((v) => v.id === "VEH-01").status, "En taller");
  const sid = s.fleet.services.at(-1).id;
  s = applyAction(s, { type: "vehicle-service-close", id: sid, cost: 950000, date: "2026-11-15" });
  assert.throws(() => applyAction(s, { type: "vehicle-fuel", record: { vehicleId: "VEH-02", date: "2026-11-20", liters: 10, amount: 80000, km: 127100 } }), /futura/, "a future-dated vehicle payment is rejected");
  assert.equal(s.fleet.vehicles.find((v) => v.id === "VEH-01").status, "Activo");
  assert.equal(vehicleSummary(s.fleet, "VEH-01").serviceCost, 950000);
  s = applyAction(s, { type: "vehicle-doc", record: { vehicleId: "VEH-01", title: "Póliza 2026–2027 (demostración)", kind: "Póliza", date: "2026-11-15", expiry: "2027-11-15" } });
  assert.equal(s.fleet.docs.at(-1).vehicleId, "VEH-01");
  assert.throws(() => applyAction(s, { type: "vehicle-doc", record: { vehicleId: "VEH-01", title: "x", kind: "Póliza", date: "2026-11-15", expiry: "2026-01-01" } }));
});

test("Fleet payments never change sales or collections; cash (PYG) drops once by what was paid; reset restores the seed", () => {
  let s = seed();
  const before = summary(s);
  s = applyAction(s, { type: "vehicle-fuel", record: { vehicleId: "VEH-04", date: "2026-11-15", liters: 50, amount: 397000, km: 211800, station: "x" } });
  s = applyAction(s, { type: "vehicle-obligation-complete", id: "OBL-001", date: "2026-11-15", paid: 180000, nextDue: "2027-11-08" });
  const after = summary(s);
  assert.deepEqual({ ...after, cash: 0 }, { ...before, cash: 0 }, "only cash changes");
  assert.equal(after.cash, before.cash - 397000 - 180000);
  s = applyAction(s, { type: "reset" });
  assert.deepEqual(s.fleet, seedFleet);
});

console.log(`${checks} fleet suites passed.`);
