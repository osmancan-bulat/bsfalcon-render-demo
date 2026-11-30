// Vehículos de la empresa (Grupo Capitel Urbano · demo). Vehículos, asignaciones, kilometraje, obligaciones
// (patente municipal, seguro, inspección técnica), mantenimiento, neumáticos, combustible, averías y documentos.
// TODOS LOS REGISTROS SON DE DEMOSTRACIÓN: chapas, personas, pólizas y montos son ejemplos (montos en PYG).
// Las fechas de vencimiento son de ejemplo: no se cargaron calendarios oficiales de la municipalidad ni de la DNIT.
// Los recordatorios se calculan dentro de la aplicación; no se envían correos, SMS ni WhatsApp.

import { operatingDay as FLEET_SNAPSHOT } from "./operating-clock.ts";
export { FLEET_SNAPSHOT };
export type VehicleType = "Automóvil" | "Utilitario" | "Camioneta" | "Camión" | "Maquinaria";
export type ObligationKind = "Patente municipal" | "Seguro" | "Inspección técnica" | "Mantenimiento periódico" | "Cambio de neumáticos";
export const OBLIGATION_KINDS: ObligationKind[] = ["Patente municipal", "Seguro", "Inspección técnica", "Mantenimiento periódico", "Cambio de neumáticos"];
export type Vehicle = {
  id: string;
  plate: string;
  brand: string;
  model: string;
  year: number;
  type: VehicleType;
  fuel: "Diésel" | "Nafta" | "Híbrido" | "Eléctrico";
  project: string;
  assignee: string;
  km: number;
  kmDate: string;
  status: "Activo" | "En taller" | "Inactivo";
  note?: string;
  /** Etapa 12: número de chasis, compra y fotos/documentos (en este navegador). */
  vin?: string;
  purchaseDate?: string;
  purchasePrice?: number;
  purchaseCurrency?: "USD" | "PYG";
  example?: boolean;
};
/** Intervalos sugeridos por categoría (editables por la empresa; no son plazos legales). */
export type ServiceInterval = { kind: string; months?: number; km?: number };
export const DEFAULT_INTERVALS: ServiceInterval[] = [
  { kind: "Mantenimiento periódico", months: 6, km: 10000 },
  { kind: "Cambio de aceite", months: 6, km: 10000 },
  { kind: "Cambio de neumáticos", months: 24, km: 40000 },
  { kind: "Frenos", months: 12, km: 20000 },
  { kind: "Inspección técnica", months: 12 },
  { kind: "Seguro", months: 12 },
  { kind: "Patente municipal", months: 12 },
];
export const MAINTENANCE = new Set(["Mantenimiento periódico", "Cambio de aceite", "Cambio de neumáticos", "Frenos"]);
export const isMaintenance = (kind: string, f?: Pick<FleetState, "settings">) => MAINTENANCE.has(kind) || !!f?.settings?.intervals?.some((i) => i.kind === kind && !["Seguro", "Patente municipal", "Inspección técnica"].includes(kind));
export type Obligation = {
  id: string;
  vehicleId: string;
  kind: ObligationKind;
  due: string;
  /** Monto estimado o liquidado (PYG). */
  amount?: number;
  provider?: string;
  reference?: string;
  /** Kilometraje objetivo para el mantenimiento. */
  kmDue?: number;
  status: "Abierto" | "Completado";
  completedAt?: string;
  paid?: number;
  note?: string;
};
export type FuelLog = { id: string; vehicleId: string; date: string; liters: number; amount: number; km: number; station: string };
export type ServiceRecord = { id: string; vehicleId: string; date: string; kind: "Avería" | "Service" | "Siniestro"; km: number; cost: number; provider: string; description: string; status: "Abierto" | "Cerrado" };
export type VehicleDoc = { id: string; vehicleId: string; title: string; kind: "Cédula del vehículo" | "Póliza" | "Inspección" | "Factura" | "Acta de asignación"; date: string; expiry?: string };
export type FleetEvent = { id: string; date: string; vehicleId: string; text: string };
export type FleetState = {
  vehicles: Vehicle[];
  obligations: Obligation[];
  fuel: FuelLog[];
  services: ServiceRecord[];
  docs: VehicleDoc[];
  history: FleetEvent[];
  settings?: { intervals: ServiceInterval[] };
};
export const intervalsOf = (f: Pick<FleetState, "settings">) => f.settings?.intervals ?? DEFAULT_INTERVALS;
/** Próximo vencimiento sugerido al completar una obligación (fecha y, si corresponde, kilometraje). */
export function suggestNext(f: Pick<FleetState, "settings">, kind: string, date: string, km?: number) {
  const it = intervalsOf(f).find((i) => i.kind === kind);
  if (!it) return { due: null as string | null, kmDue: null as number | null };
  const d = new Date(Date.parse(date + "T00:00:00Z"));
  if (it.months) d.setUTCMonth(d.getUTCMonth() + it.months);
  return { due: it.months ? d.toISOString().slice(0, 10) : null, kmDue: it.km && km !== undefined ? km + it.km : null };
}
/** Gasto del vehículo en un período (combustible, taller cerrado y obligaciones pagadas), en guaraníes. */
export function vehicleCosts(f: FleetState, vehicleId: string, prefix: string) {
  const fuel = f.fuel.filter((x) => x.vehicleId === vehicleId && x.date.startsWith(prefix)).reduce((a, x) => a + x.amount, 0);
  const shop = f.services.filter((x) => x.vehicleId === vehicleId && x.status === "Cerrado" && x.date.startsWith(prefix)).reduce((a, x) => a + x.cost, 0);
  const obl = f.obligations.filter((x) => x.vehicleId === vehicleId && x.status === "Completado" && (x.completedAt ?? "").startsWith(prefix)).reduce((a, x) => a + (x.paid ?? 0), 0);
  return { fuel, shop, obligations: obl, total: fuel + shop + obl };
}
/** Documentos que faltan o están vencidos: cédula del vehículo y póliza vigente. */
export function missingDocs(f: FleetState, vehicleId: string, today = FLEET_SNAPSHOT) {
  const docs = f.docs.filter((d) => d.vehicleId === vehicleId);
  const out: string[] = [];
  if (!docs.some((d) => d.kind === "Cédula del vehículo")) out.push("Falta la cédula del vehículo");
  const pol = docs.filter((d) => d.kind === "Póliza");
  if (!pol.length) out.push("Falta la póliza de seguro");
  else if (!pol.some((d) => !d.expiry || d.expiry >= today)) out.push("Póliza vencida");
  return out;
}

const v = (id: string, plate: string, brand: string, model: string, year: number, type: VehicleType, fuel: Vehicle["fuel"], project: string, assignee: string, km: number, status: Vehicle["status"] = "Activo"): Vehicle =>
  ({ id, plate, brand, model, year, type, fuel, project, assignee, km, kmDate: "2026-11-12", status });
const o = (id: string, vehicleId: string, kind: ObligationKind, due: string, amount?: number, extra: Partial<Obligation> = {}): Obligation =>
  ({ id, vehicleId, kind, due, amount, status: "Abierto", ...extra });

export const seedFleet: FleetState = {
  vehicles: [
    v("VEH-01", "AAEX 101", "Toyota", "Hilux 2.8 SRV 4x4", 2023, "Camioneta", "Diésel", "general", "Dirección general (ejemplo)", 48250),
    v("VEH-02", "AAFK 214", "Toyota", "Hiace furgón", 2021, "Utilitario", "Diésel", "luzzo", "Jefe de obra · LUZZO (ejemplo)", 126480),
    v("VEH-03", "AACB 377", "Volkswagen", "Saveiro 1.6", 2020, "Utilitario", "Nafta", "luzzo", "Técnico de obra (ejemplo)", 154920),
    v("VEH-04", "AADL 452", "Hyundai", "HD78 volquete", 2019, "Camión", "Diésel", "luzzo", "Logística de materiales (ejemplo)", 211700, "En taller"),
    v("VEH-05", "AAGP 618", "Kia", "Picanto 1.2", 2024, "Automóvil", "Nafta", "general", "Ventas (ejemplo)", 21340),
  ],
  obligations: [
    // Vencidos
    o("OBL-001", "VEH-03", "Inspección técnica", "2026-11-08", 180000, { provider: "Centro de inspección (ejemplo)" }),
    o("OBL-002", "VEH-04", "Mantenimiento periódico", "2026-11-12", 3200000, { provider: "Concesionario (ejemplo)", kmDue: 210000 }),
    // Próximos 7 días
    o("OBL-003", "VEH-02", "Seguro", "2026-11-20", 6800000, { provider: "Aseguradora (ejemplo)", reference: "POL-EJEMPLO-2214" }),
    o("OBL-004", "VEH-01", "Cambio de neumáticos", "2026-11-21", 5600000, { provider: "Gomería (ejemplo)", note: "Juego de 4 neumáticos AT" }),
    // Próximos 15 días
    o("OBL-005", "VEH-01", "Seguro", "2026-11-28", 7900000, { provider: "Aseguradora (ejemplo)", reference: "POL-EJEMPLO-0101" }),
    o("OBL-006", "VEH-05", "Mantenimiento periódico", "2026-11-26", 950000, { kmDue: 22000 }),
    // Próximos 30 días
    o("OBL-007", "VEH-04", "Seguro", "2026-12-12", 9400000, { provider: "Aseguradora (ejemplo)", reference: "POL-EJEMPLO-4452" }),
    o("OBL-008", "VEH-02", "Inspección técnica", "2026-12-09", 180000),
    // Más adelante (fechas de ejemplo: verificar con la municipalidad)
    o("OBL-009", "VEH-01", "Patente municipal", "2027-03-31", 1450000, { note: "Habilitación 2027 · fecha de ejemplo" }),
    o("OBL-010", "VEH-02", "Patente municipal", "2027-03-31", 1180000, { note: "Habilitación 2027 · fecha de ejemplo" }),
    o("OBL-011", "VEH-03", "Patente municipal", "2027-03-31", 690000, { note: "Habilitación 2027 · fecha de ejemplo" }),
    o("OBL-012", "VEH-04", "Patente municipal", "2027-03-31", 1720000, { note: "Habilitación 2027 · fecha de ejemplo" }),
    o("OBL-013", "VEH-05", "Patente municipal", "2027-03-31", 540000, { note: "Habilitación 2027 · fecha de ejemplo" }),
    o("OBL-014", "VEH-03", "Seguro", "2027-02-14", 3100000),
    o("OBL-015", "VEH-05", "Seguro", "2027-04-18", 2600000),
    // Completados
    o("OBL-016", "VEH-01", "Patente municipal", "2026-03-31", 1400000, { status: "Completado", completedAt: "2026-03-20", paid: 1400000, note: "Habilitación 2026" }),
    o("OBL-017", "VEH-04", "Seguro", "2026-10-30", 9100000, { status: "Completado", completedAt: "2026-10-28", paid: 9100000, reference: "POL-EJEMPLO-0452" }),
  ],
  fuel: [
    { id: "CMB-001", vehicleId: "VEH-02", date: "2026-11-03", liters: 62, amount: 492000, km: 125980, station: "Estación de servicio (ejemplo)" },
    { id: "CMB-002", vehicleId: "VEH-02", date: "2026-11-11", liters: 58, amount: 460000, km: 126470, station: "Estación de servicio (ejemplo)" },
    { id: "CMB-003", vehicleId: "VEH-01", date: "2026-11-06", liters: 71, amount: 563000, km: 48010, station: "Estación de servicio (ejemplo)" },
    { id: "CMB-004", vehicleId: "VEH-05", date: "2026-11-09", liters: 31, amount: 248000, km: 21210, station: "Estación de servicio (ejemplo)" },
    { id: "CMB-005", vehicleId: "VEH-04", date: "2026-11-02", liters: 95, amount: 753000, km: 211520, station: "Estación de servicio (ejemplo)" },
  ],
  services: [
    { id: "SRV-001", vehicleId: "VEH-04", date: "2026-11-13", kind: "Avería", km: 211700, cost: 0, provider: "Concesionario (ejemplo)", description: "Ruido en el sistema de frenos; repuesto en espera", status: "Abierto" },
    { id: "SRV-002", vehicleId: "VEH-03", date: "2026-09-18", kind: "Service", km: 150100, cost: 1150000, provider: "Concesionario (ejemplo)", description: "Cambio de aceite, filtros y pastillas", status: "Cerrado" },
    { id: "SRV-003", vehicleId: "VEH-02", date: "2026-08-04", kind: "Siniestro", km: 118900, cost: 2400000, provider: "Chapería (ejemplo)", description: "Golpe en puerta lateral en el acceso a obra · denuncia al seguro", status: "Cerrado" },
  ],
  docs: [
    { id: "DVE-001", vehicleId: "VEH-01", title: "Cédula del vehículo (copia de demostración)", kind: "Cédula del vehículo", date: "2023-03-14" },
    { id: "DVE-002", vehicleId: "VEH-02", title: "Póliza de seguro 2025–2026 (demostración)", kind: "Póliza", date: "2025-11-20", expiry: "2026-11-20" },
    { id: "DVE-003", vehicleId: "VEH-03", title: "Informe de inspección 2025 (demostración)", kind: "Inspección", date: "2025-11-08", expiry: "2026-11-08" },
    { id: "DVE-004", vehicleId: "VEH-04", title: "Póliza de seguro 2026–2027 (demostración)", kind: "Póliza", date: "2026-10-28", expiry: "2027-10-28" },
    { id: "DVE-005", vehicleId: "VEH-02", title: "Acta de asignación (demostración)", kind: "Acta de asignación", date: "2026-02-01" },
  ],
  history: [
    { id: "HVE-001", date: "2026-11-13", vehicleId: "VEH-04", text: "Avería registrada: sistema de frenos · vehículo en taller" },
    { id: "HVE-002", date: "2026-11-12", vehicleId: "VEH-02", text: "Kilometraje actualizado: 126.480 km" },
    { id: "HVE-003", date: "2026-10-28", vehicleId: "VEH-04", text: "Seguro renovado · ₲ 9.100.000 pagados · nuevo vencimiento 2027-10-28" },
    { id: "HVE-004", date: "2026-03-20", vehicleId: "VEH-01", text: "Patente municipal 2026 pagada · ₲ 1.400.000" },
  ],
};

const dayDiff = (iso: string, from = FLEET_SNAPSHOT) =>
  Math.round((Date.parse(iso + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86400000);
export type Bucket = "Vencido" | "7 días" | "15 días" | "30 días" | "Más adelante" | "Completado";
export const BUCKETS: Bucket[] = ["Vencido", "7 días", "15 días", "30 días", "Más adelante", "Completado"];
export function bucketOf(ob: Obligation, today = FLEET_SNAPSHOT): Bucket {
  if (ob.status === "Completado") return "Completado";
  const d = dayDiff(ob.due, today);
  if (d < 0) return "Vencido";
  if (d <= 7) return "7 días";
  if (d <= 15) return "15 días";
  if (d <= 30) return "30 días";
  return "Más adelante";
}
export const daysLeft = (ob: Obligation, today = FLEET_SNAPSHOT) => dayDiff(ob.due, today);

export function fleetReminders(f: FleetState, today = FLEET_SNAPSHOT) {
  const open = f.obligations.filter((x) => x.status === "Abierto").map((x) => ({ ...x, bucket: bucketOf(x, today), days: daysLeft(x, today) }))
    .sort((a, b) => a.due.localeCompare(b.due));
  const count = (b: Bucket) => open.filter((x) => x.bucket === b).length;
  return {
    open,
    overdue: open.filter((x) => x.bucket === "Vencido"),
    within30: open.filter((x) => x.days >= 0 && x.days <= 30),
    counts: { "Vencido": count("Vencido"), "7 días": count("7 días"), "15 días": count("15 días"), "30 días": count("30 días"), "Más adelante": count("Más adelante"), "Completado": f.obligations.filter((x) => x.status === "Completado").length } as Record<Bucket, number>,
  };
}

export function vehicleSummary(f: FleetState, id: string) {
  const fuel = f.fuel.filter((x) => x.vehicleId === id);
  const svc = f.services.filter((x) => x.vehicleId === id);
  const obs = f.obligations.filter((x) => x.vehicleId === id);
  const next = obs.filter((x) => x.status === "Abierto").sort((a, b) => a.due.localeCompare(b.due))[0];
  const sorted = [...fuel].sort((a, b) => a.km - b.km);
  const dist = sorted.length > 1 ? sorted.at(-1)!.km - sorted[0].km : 0;
  const litres = sorted.slice(1).reduce((a, x) => a + x.liters, 0);
  return {
    fuelCost: fuel.reduce((a, x) => a + x.amount, 0),
    fuelLiters: fuel.reduce((a, x) => a + x.liters, 0),
    consumption: dist > 0 ? Math.round((litres / dist) * 1000) / 10 : null, // L/100 km
    serviceCost: svc.reduce((a, x) => a + x.cost, 0),
    obligationPaid: obs.reduce((a, x) => a + (x.paid ?? 0), 0),
    openServices: svc.filter((x) => x.status === "Abierto").length,
    next,
  };
}

export type FleetAction =
  | { type: "vehicle-create"; record: Omit<Vehicle, "id" | "kmDate"> & { kmDate?: string } }
  | { type: "vehicle-update"; id: string; patch: Partial<Omit<Vehicle, "id" | "km">> }
  | { type: "vehicle-km"; id: string; km: number; date: string }
  | { type: "vehicle-obligation-add"; record: Omit<Obligation, "id" | "status"> }
  | { type: "vehicle-obligation-complete"; id: string; date: string; paid: number; nextDue: string; note?: string; reference?: string; account?: string }
  | { type: "vehicle-fuel"; record: Omit<FuelLog, "id">; account?: string }
  | { type: "vehicle-service"; record: Omit<ServiceRecord, "id"> }
  | { type: "vehicle-service-close"; id: string; cost: number; date: string; account?: string }
  | { type: "vehicle-doc"; record: Omit<VehicleDoc, "id"> }
  | { type: "vehicle-settings"; intervals: ServiceInterval[] };

const iso = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const nextId = (prefix: string, ids: string[], pad = prefix === "VEH" ? 2 : 3) => {
  let n = ids.filter((x) => x.startsWith(prefix + "-")).length + 1;
  while (ids.includes(`${prefix}-${String(n).padStart(pad, "0")}`)) n++;
  return `${prefix}-${String(n).padStart(pad, "0")}`;
};
const normPlate = (p: string) => p.toLocaleUpperCase("es").replace(/\s+/g, " ").trim();
/** Chapa Mercosur (AAAA 123) o formato anterior (ABC 123). */
const PLATE = /^([A-Z]{4} \d{3}|[A-Z]{3} \d{3})$/;
const gs = (n: number) => `₲ ${n.toLocaleString("es-PY")}`;

/** Aplica una operación de vehículos. Ante datos no válidos lanza un error en español. */
export function applyFleetAction(f: FleetState, a: FleetAction): { fleet: FleetState; message: string; entity: string } {
  if (a.type === "vehicle-settings") {
    for (const it of a.intervals) {
      if (!it.kind.trim()) throw Error("Cada intervalo necesita una categoría.");
      if ((it.months !== undefined && (!Number.isInteger(it.months) || it.months < 1 || it.months > 120)) || (it.km !== undefined && (!Number.isInteger(it.km) || it.km < 100))) throw Error("Intervalo no válido (meses 1–120, km desde 100).");
    }
    if (new Set(a.intervals.map((x) => x.kind.trim().toLowerCase())).size !== a.intervals.length) throw Error("Categorías repetidas.");
    return { fleet: { ...f, settings: { intervals: a.intervals.map((x) => ({ ...x, kind: x.kind.trim() })) } }, message: "Intervalos de mantenimiento actualizados (sugerencias de la empresa)", entity: "flota" };
  }
  const veh = (id: string) => {
    const x = f.vehicles.find((v) => v.id === id);
    if (!x) throw Error("Vehículo no encontrado.");
    return x;
  };
  const log = (vehicleId: string, text: string, date = FLEET_SNAPSHOT): FleetEvent[] =>
    [{ id: nextId("HVE", f.history.map((h) => h.id)), date, vehicleId, text }, ...f.history].slice(0, 300);
  if (a.type === "vehicle-create") {
    const r = a.record;
    const plate = normPlate(r.plate);
    if (!PLATE.test(plate)) throw Error("Formato de chapa no válido (ej.: AAAA 123).");
    if (f.vehicles.some((x) => normPlate(x.plate) === plate)) throw Error("Esta chapa ya está registrada.");
    if (!r.brand.trim() || !r.model.trim()) throw Error("Marca y modelo son obligatorios.");
    if (!Number.isInteger(r.year) || r.year < 1990 || r.year > 2027) throw Error("Año de fabricación no válido.");
    if (!Number.isFinite(r.km) || r.km < 0) throw Error("Kilometraje no válido.");
    const id = nextId("VEH", f.vehicles.map((x) => x.id));
    const rec: Vehicle = { ...r, id, plate, brand: r.brand.trim(), model: r.model.trim(), assignee: r.assignee.trim(), kmDate: r.kmDate ?? FLEET_SNAPSHOT };
    return { fleet: { ...f, vehicles: [...f.vehicles, rec], history: log(id, `Vehículo agregado: ${plate} · ${rec.brand} ${rec.model}`) }, message: `Vehículo agregado: ${plate}`, entity: id };
  }
  if (a.type === "vehicle-update") {
    const x = veh(a.id);
    const patch = { ...a.patch };
    if (patch.plate !== undefined) {
      const plate = normPlate(patch.plate);
      if (!PLATE.test(plate)) throw Error("Formato de chapa no válido (ej.: AAAA 123).");
      if (f.vehicles.some((y) => y.id !== x.id && normPlate(y.plate) === plate)) throw Error("Esta chapa ya está registrada.");
      patch.plate = plate;
    }
    const changes = Object.entries(patch).filter(([k, val]) => (x as Record<string, unknown>)[k] !== val).map(([k]) => k);
    if (!changes.length) throw Error("No hay cambios.");
    const next = { ...x, ...patch };
    const text = patch.assignee !== undefined && patch.assignee !== x.assignee
      ? `Cambio de asignación: ${x.assignee} → ${patch.assignee}`
      : `Datos del vehículo actualizados (${changes.join(", ")})`;
    return { fleet: { ...f, vehicles: f.vehicles.map((y) => (y.id === x.id ? next : y)), history: log(x.id, text) }, message: `${x.plate} · ${text}`, entity: x.id };
  }
  if (a.type === "vehicle-km") {
    const x = veh(a.id);
    if (!Number.isFinite(a.km) || a.km < x.km) throw Error(`El nuevo kilometraje no puede ser menor que el actual (${x.km.toLocaleString("es-PY")} km).`);
    if (!iso(a.date)) throw Error("Fecha no válida.");
    return {
      fleet: { ...f, vehicles: f.vehicles.map((y) => (y.id === x.id ? { ...y, km: Math.round(a.km), kmDate: a.date } : y)), history: log(x.id, `Kilometraje actualizado: ${Math.round(a.km).toLocaleString("es-PY")} km`, a.date) },
      message: `${x.plate} · kilometraje actualizado`,
      entity: x.id,
    };
  }
  if (a.type === "vehicle-obligation-add") {
    const r = a.record;
    veh(r.vehicleId);
    if (!iso(r.due)) throw Error("Fecha de vencimiento no válida.");
    if (r.amount !== undefined && (!Number.isFinite(r.amount) || r.amount < 0)) throw Error("Monto no válido.");
    const id = nextId("OBL", f.obligations.map((x) => x.id));
    const plate = veh(r.vehicleId).plate;
    return {
      fleet: { ...f, obligations: [...f.obligations, { ...r, id, status: "Abierto" }], history: log(r.vehicleId, `${r.kind} agregado · vence el ${r.due}`) },
      message: `${plate} · ${r.kind} en seguimiento`,
      entity: id,
    };
  }
  if (a.type === "vehicle-obligation-complete") {
    const ob = f.obligations.find((x) => x.id === a.id);
    if (!ob) throw Error("Registro no encontrado.");
    if (ob.status === "Completado") throw Error("Esta obligación ya fue completada.");
    if (!iso(a.date) || a.date > "2027-12-31") throw Error("Fecha de la operación no válida.");
    if (!Number.isFinite(a.paid) || a.paid < 0) throw Error("Monto pagado no válido.");
    if (!iso(a.nextDue) || a.nextDue <= a.date) throw Error("El nuevo vencimiento debe ser posterior a la fecha de la operación.");
    const plate = veh(ob.vehicleId).plate;
    const done: Obligation = { ...ob, status: "Completado", completedAt: a.date, paid: Math.round(a.paid * 100) / 100, note: a.note?.trim() || ob.note, reference: a.reference?.trim() || ob.reference };
    const id = nextId("OBL", f.obligations.map((x) => x.id));
    const renewed: Obligation = { id, vehicleId: ob.vehicleId, kind: ob.kind, due: a.nextDue, amount: ob.amount, provider: ob.provider, status: "Abierto", kmDue: ob.kmDue };
    return {
      fleet: {
        ...f,
        obligations: [...f.obligations.map((x) => (x.id === ob.id ? done : x)), renewed],
        history: log(ob.vehicleId, `${ob.kind} completado · ${gs(done.paid ?? 0)} pagados · nuevo vencimiento ${a.nextDue}`, a.date),
      },
      message: `${plate} · ${ob.kind} completado; próximo vencimiento ${a.nextDue}`,
      entity: ob.id,
    };
  }
  if (a.type === "vehicle-fuel") {
    const r = a.record;
    const x = veh(r.vehicleId);
    if (!iso(r.date)) throw Error("Fecha no válida.");
    if (!(r.liters > 0) || !(r.amount > 0)) throw Error("Litros y monto deben ser positivos.");
    if (!Number.isFinite(r.km) || r.km < 0) throw Error("Kilometraje no válido.");
    const id = nextId("CMB", f.fuel.map((y) => y.id));
    const km = Math.max(x.km, Math.round(r.km));
    return {
      fleet: { ...f, fuel: [...f.fuel, { ...r, id }], vehicles: f.vehicles.map((y) => (y.id === x.id ? { ...y, km, kmDate: r.date > y.kmDate ? r.date : y.kmDate } : y)), history: log(x.id, `Combustible: ${r.liters} L · ${gs(r.amount)}`, r.date) },
      message: `${x.plate} · carga de combustible registrada`,
      entity: id,
    };
  }
  if (a.type === "vehicle-service") {
    const r = a.record;
    const x = veh(r.vehicleId);
    if (!iso(r.date)) throw Error("Fecha no válida.");
    if (!r.description.trim()) throw Error("La descripción es obligatoria.");
    if (!Number.isFinite(r.cost) || r.cost < 0) throw Error("Monto no válido.");
    const id = nextId("SRV", f.services.map((y) => y.id));
    const status = r.status === "Abierto" && r.kind !== "Service" ? "En taller" : x.status;
    return {
      fleet: { ...f, services: [...f.services, { ...r, id, description: r.description.trim() }], vehicles: f.vehicles.map((y) => (y.id === x.id ? { ...y, status } : y)), history: log(x.id, `${r.kind}: ${r.description.trim()}`, r.date) },
      message: `${x.plate} · ${r.kind} registrado`,
      entity: id,
    };
  }
  if (a.type === "vehicle-service-close") {
    const s = f.services.find((x) => x.id === a.id);
    if (!s) throw Error("Registro no encontrado.");
    if (s.status === "Cerrado") throw Error("El registro ya está cerrado.");
    if (!Number.isFinite(a.cost) || a.cost < 0) throw Error("Monto no válido.");
    const x = veh(s.vehicleId);
    const stillOpen = f.services.some((y) => y.vehicleId === x.id && y.id !== s.id && y.status === "Abierto");
    return {
      fleet: {
        ...f,
        services: f.services.map((y) => (y.id === s.id ? { ...y, status: "Cerrado", cost: a.cost } : y)),
        vehicles: f.vehicles.map((y) => (y.id === x.id && y.status === "En taller" && !stillOpen ? { ...y, status: "Activo" } : y)),
        history: log(x.id, `${s.kind} cerrado · ${gs(a.cost)}`, a.date),
      },
      message: `${x.plate} · registro de taller cerrado`,
      entity: s.id,
    };
  }
  if (a.type === "vehicle-doc") {
    const r = a.record;
    veh(r.vehicleId);
    if (!r.title.trim() || !iso(r.date)) throw Error("Nombre y fecha del documento son obligatorios.");
    if (r.expiry && (!iso(r.expiry) || r.expiry < r.date)) throw Error("El vencimiento no puede ser anterior a la fecha del documento.");
    const id = nextId("DVE", f.docs.map((y) => y.id));
    return { fleet: { ...f, docs: [...f.docs, { ...r, id, title: r.title.trim() }], history: log(r.vehicleId, `Documento agregado: ${r.title.trim()}`, r.date) }, message: "Documento del vehículo agregado", entity: id };
  }
  throw Error("Operación de vehículos desconocida.");
}
