// Administración de edificios (Grupo Capitel Urbano · demo).
// ESCENARIO FUTURO SIMULADO: LUZZO está en obra y no fue entregado. Este módulo muestra cómo se administraría el
// edificio después de la entrega; las unidades marcadas "simulación" no son propietarios reales.
// Las expensas del consorcio están SEPARADAS de las cuotas de compraventa: nunca se suman ni se compensan.
// Montos en guaraníes (PYG). No se envían avisos externos.

import { operatingDay as BUILDING_SNAPSHOT } from "./operating-clock.ts";
export { BUILDING_SNAPSHOT };
export type BUnit = {
  /** Id de la unidad del catálogo (luzzo-12). */
  unitId: string;
  building: string;
  label: string;
  m2: number;
  owner: string;
  resident: string;
  residentType: "Propietario" | "Inquilino" | "Desocupada";
  /** true = registro de la simulación; false = transferido desde Entregas. */
  sim: boolean;
  since: string;
  /** Etapa 11: datos traídos de Entregas al transferir (no se vuelven a cargar). */
  phone?: string;
  email?: string;
  parkings?: string[];
  deliveredOn?: string;
};
export type Fee = { id: string; building: string; unitId: string; period: string; due: string; amount: number; concept: string };
export type FeePayment = { id: string; feeId: string; amount: number; date: string; method: string };
export type CommonExpense = { id: string; building: string; date: string; concept: string; category: string; provider: string; amount: number; paid: boolean };
export type WorkOrder = { id: string; building: string; title: string; area: string; kind: "Preventivo" | "Correctivo"; provider: string; due: string; status: "Pendiente" | "En curso" | "Resuelto"; cost: number };
export type Incident = { id: string; building: string; unitId?: string; title: string; reportedBy: string; date: string; priority: "Normal" | "Alta"; status: "Abierta" | "En curso" | "Cerrada" };
export type BProvider = { id: string; name: string; service: string; contractEnd?: string; monthly?: number };
export type Service = { id: string; building: string; name: string; provider: string; account: string; due: string; amount: number; status: "Pendiente" | "Pagado" };
export type Booking = { id: string; building: string; amenity: string; unitId: string; date: string; slot: string; status: "Confirmada" | "Cancelada" };
export type BDoc = { id: string; building: string; title: string; kind: string; date: string; status: string };
export type Building = { id: string; project: string; name: string; status: string; feePerM2: number; units: number; openingBalance?: number };
export type BuildingState = {
  buildings: Building[];
  bunits: BUnit[];
  fees: Fee[];
  payments: FeePayment[];
  expenses: CommonExpense[];
  orders: WorkOrder[];
  incidents: Incident[];
  providers: BProvider[];
  services: Service[];
  bookings: Booking[];
  docs: BDoc[];
};

export const AMENITIES = ["Quincho 1", "Quincho 2", "SUM", "Piscina", "Coworking · sala de reuniones"] as const;
export const SLOTS = ["09:00–13:00", "13:00–18:00", "19:00–23:59"] as const;

/** Unidades de la simulación: 20 de los 60 departamentos (piso, número y m² del catálogo de demostración). */
const SIM_UNITS: [number, string, string, BUnit["residentType"]][] = [
  [1, "Propietario 01 (simulación)", "", "Propietario"], [2, "Propietario 02 (simulación)", "", "Propietario"],
  [3, "Propietario 03 (simulación)", "Inquilino 03 (simulación)", "Inquilino"], [5, "Propietario 05 (simulación)", "", "Propietario"],
  [6, "Propietario 06 (simulación)", "", "Propietario"], [7, "Propietario 07 (simulación)", "Inquilino 07 (simulación)", "Inquilino"],
  [8, "Propietario 08 (simulación)", "", "Propietario"], [10, "Propietario 10 (simulación)", "", "Desocupada"],
  [11, "Propietario 11 (simulación)", "", "Propietario"], [12, "Propietario 12 (simulación)", "Inquilino 12 (simulación)", "Inquilino"],
  [13, "Propietario 13 (simulación)", "", "Propietario"], [16, "Propietario 16 (simulación)", "", "Propietario"],
  [17, "Propietario 17 (simulación)", "", "Propietario"], [18, "Propietario 18 (simulación)", "Inquilino 18 (simulación)", "Inquilino"],
  [21, "Propietario 21 (simulación)", "", "Propietario"], [22, "Propietario 22 (simulación)", "", "Propietario"],
  [26, "Propietario 26 (simulación)", "", "Propietario"], [27, "Propietario 27 (simulación)", "", "Desocupada"],
  [31, "Propietario 31 (simulación)", "Inquilino 31 (simulación)", "Inquilino"], [32, "Propietario 32 (simulación)", "", "Propietario"],
];
const unitInfo = (no: number) => {
  const floor = 1 + Math.floor((no - 1) / 5), k = (no - 1) % 5;
  const one = k === 0 || (k === 4 && floor <= 8);
  return { label: String(floor * 100 + k + 1), m2: one ? 47 : 81 };
};
const FEE_PER_M2 = 12000;
export const feeFor = (m2: number, perM2 = FEE_PER_M2) => Math.round((m2 * perM2) / 1000) * 1000;

const bunits: BUnit[] = SIM_UNITS.map(([no, owner, resident, type]) => {
  const u = unitInfo(no);
  return { unitId: `luzzo-${no}`, building: "LZ-ADM", label: u.label, m2: u.m2, owner, resident: resident || (type === "Desocupada" ? "—" : owner), residentType: type, sim: true, since: "2026-09-01" };
});
const fees: Fee[] = [];
const payments: FeePayment[] = [];
bunits.forEach((b, i) => {
  for (const [period, due] of [["2026-10", "2026-10-10"], ["2026-11", "2026-11-10"]] as const) {
    const id = `EXP-${period.replace("-", "")}-${b.label}`;
    const amount = feeFor(b.m2);
    fees.push({ id, building: b.building, unitId: b.unitId, period, due, amount, concept: `Expensas ordinarias ${period.slice(5)}/${period.slice(0, 4)}` });
    // Octubre: todos pagaron salvo 2 unidades; noviembre: 12 pagaron, 1 pago parcial
    const paidOct = i !== 7 && i !== 17;
    const paidNov = i < 12;
    if (period === "2026-10" && paidOct) payments.push({ id: `PEX-${payments.length + 1}`, feeId: id, amount, date: "2026-10-09", method: "Transferencia bancaria" });
    if (period === "2026-11" && paidNov) payments.push({ id: `PEX-${payments.length + 1}`, feeId: id, amount, date: "2026-11-08", method: "Transferencia bancaria" });
    if (period === "2026-11" && i === 12) payments.push({ id: `PEX-${payments.length + 1}`, feeId: id, amount: Math.round(amount / 2), date: "2026-11-12", method: "Efectivo" });
  }
});

export const seedBuildings: BuildingState = {
  buildings: [{ id: "LZ-ADM", project: "luzzo", name: "Consorcio LUZZO", status: "Escenario futuro simulado · edificio en obra", feePerM2: FEE_PER_M2, units: 60 }],
  bunits,
  fees,
  payments,
  expenses: [
    { id: "GC-001", building: "LZ-ADM", date: "2026-11-03", concept: "Limpieza de áreas comunes · noviembre", category: "Limpieza", provider: "Servicios de limpieza (ejemplo)", amount: 4800000, paid: true },
    { id: "GC-002", building: "LZ-ADM", date: "2026-11-05", concept: "Mantenimiento de piscina", category: "Mantenimiento", provider: "Piscinas del Este (ejemplo)", amount: 1350000, paid: true },
    { id: "GC-003", building: "LZ-ADM", date: "2026-11-07", concept: "Seguridad y portería · noviembre", category: "Seguridad", provider: "Seguridad privada (ejemplo)", amount: 9600000, paid: false },
    { id: "GC-004", building: "LZ-ADM", date: "2026-11-10", concept: "Insumos de limpieza y laundry", category: "Insumos", provider: "Distribuidora (ejemplo)", amount: 720000, paid: true },
  ],
  orders: [
    { id: "OT-001", building: "LZ-ADM", title: "Mantenimiento preventivo de ascensores", area: "Ascensores", kind: "Preventivo", provider: "Ascensores (ejemplo)", due: "2026-11-18", status: "Pendiente", cost: 1900000 },
    { id: "OT-002", building: "LZ-ADM", title: "Revisión de bomba de la piscina", area: "Terraza · piscina", kind: "Correctivo", provider: "Piscinas del Este (ejemplo)", due: "2026-11-14", status: "En curso", cost: 650000 },
    { id: "OT-003", building: "LZ-ADM", title: "Control de extintores y señalización", area: "Todos los pisos", kind: "Preventivo", provider: "Seguridad contra incendios (ejemplo)", due: "2026-12-05", status: "Pendiente", cost: 1100000 },
    { id: "OT-004", building: "LZ-ADM", title: "Limpieza de tanques de agua", area: "Sala de máquinas", kind: "Preventivo", provider: "Servicios sanitarios (ejemplo)", due: "2026-10-30", status: "Resuelto", cost: 1450000 },
  ],
  incidents: [
    { id: "INC-001", building: "LZ-ADM", unitId: "luzzo-12", title: "Filtración en techo del baño", reportedBy: "Inquilino 12 (simulación)", date: "2026-11-12", priority: "Alta", status: "En curso" },
    { id: "INC-002", building: "LZ-ADM", title: "Luz del pasillo del piso 4 sin funcionar", reportedBy: "Portería", date: "2026-11-13", priority: "Normal", status: "Abierta" },
    { id: "INC-003", building: "LZ-ADM", title: "Ruidos molestos en horario nocturno (quincho 2)", reportedBy: "Propietario 21 (simulación)", date: "2026-11-02", priority: "Normal", status: "Cerrada" },
  ],
  providers: [
    { id: "PRV-001", name: "Ascensores (ejemplo)", service: "Mantenimiento de ascensores", contractEnd: "2027-06-30", monthly: 1900000 },
    { id: "PRV-002", name: "Seguridad privada (ejemplo)", service: "Portería y vigilancia 24 h", contractEnd: "2027-01-31", monthly: 9600000 },
    { id: "PRV-003", name: "Servicios de limpieza (ejemplo)", service: "Limpieza de áreas comunes", contractEnd: "2026-12-31", monthly: 4800000 },
    { id: "PRV-004", name: "Piscinas del Este (ejemplo)", service: "Mantenimiento de piscina", monthly: 1350000 },
  ],
  services: [
    { id: "SVC-001", building: "LZ-ADM", name: "Energía eléctrica · áreas comunes", provider: "ANDE", account: "Cuenta de ejemplo", due: "2026-11-20", amount: 6200000, status: "Pendiente" },
    { id: "SVC-002", building: "LZ-ADM", name: "Agua potable", provider: "Prestador local", account: "Cuenta de ejemplo", due: "2026-11-22", amount: 1800000, status: "Pendiente" },
    { id: "SVC-003", building: "LZ-ADM", name: "Internet · coworking y lobby", provider: "Proveedor de internet (ejemplo)", account: "Cuenta de ejemplo", due: "2026-11-10", amount: 450000, status: "Pagado" },
  ],
  bookings: [
    { id: "RES-001", building: "LZ-ADM", amenity: "Quincho 1", unitId: "luzzo-6", date: "2026-11-21", slot: "19:00–23:59", status: "Confirmada" },
    { id: "RES-002", building: "LZ-ADM", amenity: "SUM", unitId: "luzzo-17", date: "2026-11-22", slot: "13:00–18:00", status: "Confirmada" },
    { id: "RES-003", building: "LZ-ADM", amenity: "Coworking · sala de reuniones", unitId: "luzzo-11", date: "2026-11-18", slot: "09:00–13:00", status: "Confirmada" },
  ],
  docs: [
    { id: "BD-001", building: "LZ-ADM", title: "Reglamento de copropiedad (borrador)", kind: "Reglamento", date: "2026-11-01", status: "Borrador" },
    { id: "BD-002", building: "LZ-ADM", title: "Reglamento de uso de amenities", kind: "Reglamento", date: "2026-11-01", status: "Borrador" },
    { id: "BD-003", building: "LZ-ADM", title: "Acta de asamblea · simulación", kind: "Acta", date: "2026-10-20", status: "Ejemplo" },
  ],
};

const r2 = (n: number) => Math.round(n * 100) / 100;
export const feePaid = (s: BuildingState, feeId: string) => r2(s.payments.filter((p) => p.feeId === feeId).reduce((a, p) => a + p.amount, 0));
export const feeBalance = (s: BuildingState, f: Fee) => r2(f.amount - feePaid(s, f.id));
/** Estado de cuenta de expensas de una unidad (independiente de la cuenta de compraventa). */
export function unitFeeAccount(s: BuildingState, unitId: string, today = BUILDING_SNAPSHOT) {
  const fs = s.fees.filter((f) => f.unitId === unitId).sort((a, b) => a.due.localeCompare(b.due));
  const charged = fs.reduce((a, f) => a + f.amount, 0);
  const paid = fs.reduce((a, f) => a + feePaid(s, f.id), 0);
  const overdue = fs.filter((f) => f.due < today).reduce((a, f) => a + feeBalance(s, f), 0);
  return { fees: fs, charged: r2(charged), paid: r2(paid), balance: r2(charged - paid), overdue: r2(overdue) };
}
export function buildingSummary(s: BuildingState, building: string, today = BUILDING_SNAPSHOT) {
  const us = s.bunits.filter((u) => u.building === building);
  const fs = s.fees.filter((f) => f.building === building);
  const charged = fs.reduce((a, f) => a + f.amount, 0);
  const collected = fs.reduce((a, f) => a + feePaid(s, f.id), 0);
  const morosos = us.filter((u) => unitFeeAccount(s, u.unitId, today).overdue > 0);
  const expenses = s.expenses.filter((e) => e.building === building);
  return {
    units: us.length,
    owners: us.filter((u) => u.residentType === "Propietario").length,
    tenants: us.filter((u) => u.residentType === "Inquilino").length,
    charged: r2(charged),
    collected: r2(collected),
    balance: r2(charged - collected),
    overdue: r2(morosos.reduce((a, u) => a + unitFeeAccount(s, u.unitId, today).overdue, 0)),
    morosos: morosos.length,
    expenses: r2(expenses.reduce((a, e) => a + e.amount, 0)),
    expensesUnpaid: r2(expenses.filter((e) => !e.paid).reduce((a, e) => a + e.amount, 0)),
    openOrders: s.orders.filter((o) => o.building === building && o.status !== "Resuelto").length,
    openIncidents: s.incidents.filter((i) => i.building === building && i.status !== "Cerrada").length,
  };
}

/** Saldo registrado del consorcio; nunca usa cuentas ni movimientos de la desarrolladora. */
export function buildingCash(s: BuildingState, building: string) {
  const opening = s.buildings.find((x) => x.id === building)?.openingBalance ?? 0;
  const collected = s.payments.filter((p) => s.fees.some((f) => f.id === p.feeId && f.building === building)).reduce((n, p) => n + p.amount, 0);
  const expenses = s.expenses.filter((e) => e.building === building && e.paid).reduce((n, e) => n + e.amount, 0);
  const services = s.services.filter((v) => v.building === building && v.status === "Pagado").reduce((n, v) => n + v.amount, 0);
  return r2(opening + collected - expenses - services);
}

export type BuildingAction =
  | { type: "bld-opening"; building: string; amount: number }
  | { type: "bld-unit-contact"; unitId: string; phone: string }
  | { type: "bld-fee-generate"; building: string; period: string; due: string }
  | { type: "bld-fee-pay"; feeId: string; amount: number; date: string; method: string }
  | { type: "bld-expense"; record: Omit<CommonExpense, "id"> }
  | { type: "bld-order"; record: Omit<WorkOrder, "id" | "status"> }
  | { type: "bld-order-status"; id: string; status: WorkOrder["status"] }
  | { type: "bld-incident"; record: Omit<Incident, "id" | "status"> }
  | { type: "bld-incident-status"; id: string; status: Incident["status"] }
  | { type: "bld-booking"; record: Omit<Booking, "id" | "status"> }
  | { type: "bld-booking-cancel"; id: string }
  | { type: "bld-service-pay"; id: string }
  | { type: "bld-transfer"; unitId: string; label: string; m2: number; owner: string; resident: string; residentType: BUnit["residentType"]; date: string; phone?: string; email?: string; parkings?: string[]; deliveredOn?: string };

const iso = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const nextId = (prefix: string, ids: string[]) => {
  let n = ids.filter((x) => x.startsWith(prefix + "-")).length + 1;
  while (ids.includes(`${prefix}-${String(n).padStart(3, "0")}`)) n++;
  return `${prefix}-${String(n).padStart(3, "0")}`;
};
const gs = (n: number) => `₲ ${Math.round(n).toLocaleString("es-PY")}`;

/**
 * Aplica una operación de administración de edificios.
 * `delivered(unitId)` indica si la unidad tiene las llaves entregadas (requisito de la transferencia controlada).
 */
export function applyBuilding(s: BuildingState, a: BuildingAction, delivered: (unitId: string) => boolean): { next: BuildingState; message: string; entity: string } {
  const bld = (id: string) => {
    const b = s.buildings.find((x) => x.id === id);
    if (!b) throw Error("Edificio no encontrado.");
    return b;
  };
  if (a.type === "bld-opening") {
    const b = bld(a.building);
    if (b.openingBalance !== undefined) throw Error("El saldo de apertura ya fue registrado.");
    if (!Number.isSafeInteger(a.amount) || a.amount < 0) throw Error("El saldo de apertura debe ser un importe válido en guaraníes.");
    return { next: { ...s, buildings: s.buildings.map((x) => x.id === b.id ? { ...x, openingBalance: a.amount } : x) }, message: `Saldo de apertura del edificio: ${gs(a.amount)}`, entity: b.id };
  }
  if (a.type === "bld-unit-contact") {
    const unit = s.bunits.find((u) => u.unitId === a.unitId);
    if (!unit) throw Error("Unidad no encontrada.");
    const phone = a.phone.trim();
    if (phone && !/^\+?[0-9 ()-]{7,24}$/.test(phone)) throw Error("Número de teléfono no válido.");
    return { next: { ...s, bunits: s.bunits.map((u) => u.unitId === a.unitId ? { ...u, phone } : u) }, message: `Contacto actualizado: Depto. ${unit.label}`, entity: unit.unitId };
  }
  if (a.type === "bld-fee-generate") {
    const b = bld(a.building);
    if (!/^\d{4}-\d{2}$/.test(a.period)) throw Error("Período no válido (AAAA-MM).");
    if (!iso(a.due)) throw Error("Fecha de vencimiento no válida.");
    const us = s.bunits.filter((u) => u.building === b.id);
    if (!us.length) throw Error("El edificio no tiene unidades en administración.");
    const created: Fee[] = [];
    for (const u of us) {
      const id = `EXP-${a.period.replace("-", "")}-${u.label}`;
      if (s.fees.some((f) => f.id === id)) continue;
      created.push({ id, building: b.id, unitId: u.unitId, period: a.period, due: a.due, amount: feeFor(u.m2, b.feePerM2), concept: `Expensas ordinarias ${a.period.slice(5)}/${a.period.slice(0, 4)}` });
    }
    if (!created.length) throw Error("Las expensas de ese período ya fueron generadas.");
    const total = created.reduce((x, f) => x + f.amount, 0);
    return { next: { ...s, fees: [...s.fees, ...created] }, message: `Expensas ${a.period} generadas: ${created.length} unidades · ${gs(total)}`, entity: `EXP-${a.period}` };
  }
  if (a.type === "bld-fee-pay") {
    const f = s.fees.find((x) => x.id === a.feeId);
    if (!f) throw Error("Expensa no encontrada.");
    if (!iso(a.date)) throw Error("Fecha no válida.");
    if (!Number.isFinite(a.amount) || a.amount <= 0) throw Error("El monto debe ser positivo.");
    const left = feeBalance(s, f);
    if (left <= 0) throw Error("Esta expensa ya está pagada.");
    if (a.amount > left + 0.001) throw Error(`El monto supera el saldo de la expensa (${gs(left)}).`);
    const id = `PEX-${s.payments.length + 1}`;
    const rest = r2(left - a.amount);
    return {
      next: { ...s, payments: [...s.payments, { id, feeId: f.id, amount: r2(a.amount), date: a.date, method: a.method || "Transferencia bancaria" }] },
      message: rest > 0 ? `Cobro parcial de expensas ${gs(a.amount)} · saldo ${gs(rest)}` : `Expensa ${f.period} cancelada · ${gs(a.amount)}`,
      entity: f.id,
    };
  }
  if (a.type === "bld-expense") {
    const r = a.record;
    bld(r.building);
    if (!r.concept.trim()) throw Error("El concepto es obligatorio.");
    if (!iso(r.date)) throw Error("Fecha no válida.");
    if (!Number.isFinite(r.amount) || r.amount <= 0) throw Error("El monto debe ser positivo.");
    const id = nextId("GC", s.expenses.map((x) => x.id));
    return { next: { ...s, expenses: [{ ...r, id, concept: r.concept.trim() }, ...s.expenses] }, message: `Gasto común registrado: ${r.concept.trim()} · ${gs(r.amount)}`, entity: id };
  }
  if (a.type === "bld-order") {
    const r = a.record;
    bld(r.building);
    if (!r.title.trim()) throw Error("El título es obligatorio.");
    if (!iso(r.due)) throw Error("Fecha no válida.");
    if (!Number.isFinite(r.cost) || r.cost < 0) throw Error("Costo no válido.");
    const id = nextId("OT", s.orders.map((x) => x.id));
    return { next: { ...s, orders: [{ ...r, id, title: r.title.trim(), status: "Pendiente" }, ...s.orders] }, message: `Orden de mantenimiento ${id} creada`, entity: id };
  }
  if (a.type === "bld-order-status") {
    const o = s.orders.find((x) => x.id === a.id);
    if (!o) throw Error("Orden no encontrada.");
    if (o.status === a.status) throw Error("No hay cambios.");
    return { next: { ...s, orders: s.orders.map((x) => (x.id === o.id ? { ...x, status: a.status } : x)) }, message: `${o.id}: ${a.status}`, entity: o.id };
  }
  if (a.type === "bld-incident") {
    const r = a.record;
    bld(r.building);
    if (!r.title.trim()) throw Error("La descripción es obligatoria.");
    if (!iso(r.date)) throw Error("Fecha no válida.");
    const id = nextId("INC", s.incidents.map((x) => x.id));
    return { next: { ...s, incidents: [{ ...r, id, title: r.title.trim(), status: "Abierta" }, ...s.incidents] }, message: `Incidencia ${id} registrada`, entity: id };
  }
  if (a.type === "bld-incident-status") {
    const i = s.incidents.find((x) => x.id === a.id);
    if (!i) throw Error("Incidencia no encontrada.");
    if (i.status === a.status) throw Error("No hay cambios.");
    return { next: { ...s, incidents: s.incidents.map((x) => (x.id === i.id ? { ...x, status: a.status } : x)) }, message: `${i.id}: ${a.status}`, entity: i.id };
  }
  if (a.type === "bld-booking") {
    const r = a.record;
    bld(r.building);
    if (!iso(r.date)) throw Error("Fecha no válida.");
    if (!(AMENITIES as readonly string[]).includes(r.amenity)) throw Error("Espacio común no válido.");
    if (!(SLOTS as readonly string[]).includes(r.slot)) throw Error("Horario no válido.");
    if (!s.bunits.some((u) => u.unitId === r.unitId && u.building === r.building)) throw Error("La unidad no pertenece al edificio.");
    if (s.bookings.some((b) => b.status === "Confirmada" && b.amenity === r.amenity && b.date === r.date && b.slot === r.slot))
      throw Error(`${r.amenity} ya está reservado el ${r.date} en el horario ${r.slot}.`);
    const id = nextId("RES", s.bookings.map((x) => x.id));
    return { next: { ...s, bookings: [...s.bookings, { ...r, id, status: "Confirmada" }] }, message: `Reserva confirmada: ${r.amenity} · ${r.date} · ${r.slot}`, entity: id };
  }
  if (a.type === "bld-booking-cancel") {
    const b = s.bookings.find((x) => x.id === a.id);
    if (!b) throw Error("Reserva no encontrada.");
    if (b.status === "Cancelada") throw Error("La reserva ya está cancelada.");
    return { next: { ...s, bookings: s.bookings.map((x) => (x.id === b.id ? { ...x, status: "Cancelada" } : x)) }, message: `Reserva ${b.id} cancelada`, entity: b.id };
  }
  if (a.type === "bld-service-pay") {
    const v = s.services.find((x) => x.id === a.id);
    if (!v) throw Error("Servicio no encontrado.");
    if (v.status === "Pagado") throw Error("El servicio ya está pagado.");
    return { next: { ...s, services: s.services.map((x) => (x.id === v.id ? { ...x, status: "Pagado" } : x)) }, message: `${v.name}: pago registrado · ${gs(v.amount)}`, entity: v.id };
  }
  // Transferencia controlada: solo unidades con llaves entregadas; la deuda de compraventa queda en Ventas.
  if (!delivered(a.unitId)) throw Error("Solo se pueden transferir unidades con la entrega de llaves registrada.");
  if (!a.owner.trim()) throw Error("El propietario es obligatorio.");
  if (!iso(a.date)) throw Error("Fecha no válida.");
  const existing = s.bunits.find((u) => u.unitId === a.unitId);
  if (existing && !existing.sim) throw Error("La unidad ya está en administración del edificio.");
  const b = s.buildings[0];
  const rec: BUnit = { unitId: a.unitId, building: b.id, label: a.label, m2: a.m2, owner: a.owner.trim(), resident: a.resident.trim() || a.owner.trim(), residentType: a.residentType, sim: false, since: a.date, ...(a.phone ? { phone: a.phone } : {}), ...(a.email ? { email: a.email } : {}), ...(a.parkings?.length ? { parkings: a.parkings } : {}), ...(a.deliveredOn ? { deliveredOn: a.deliveredOn } : {}) };
  return {
    next: { ...s, bunits: existing ? s.bunits.map((u) => (u.unitId === a.unitId ? rec : u)) : [...s.bunits, rec] },
    message: `Depto. ${a.label} transferido a ${b.name}: las expensas se facturan aparte de la cuenta de compraventa`,
    entity: a.unitId,
  };
}
