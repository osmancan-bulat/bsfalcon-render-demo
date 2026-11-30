// Modelo de inventario (DEMO): reservas con ciclo de vida, cocheras como registros propios, ajustes de la empresa
// y el plan de una torre nueva (pisos, unidades por piso, tipologías, numeración y cocheras) con su validación.
// Sin dependencias del motor: lo usan el motor, la interfaz y las pruebas.
import type { Currency } from "./currency.ts";

import { operatingTime as DEMO_NOW } from "./operating-clock.ts";
export { DEMO_NOW };

export type ReservationStatus = "Activa" | "Vencida" | "Cancelada" | "Convertida en venta" | "Liberada";
export type ReservationEvent = { at: string; by: string; action: string; detail?: string };
export type Reservation = {
  id: string;
  project: string;
  unitId: string;
  /** Cocheras incluidas (ids de registros de cochera). */
  parkings: string[];
  customer: { name: string; doc?: string; phone?: string; email?: string };
  seller: { id: string; name: string };
  createdAt: string;
  expiresAt: string;
  /** Precio conversado (opcional) y su moneda; no genera movimientos de dinero. */
  price?: number;
  currency: Currency;
  notes?: string;
  /** Estado guardado; "Vencida" se calcula con la fecha de la demo. */
  status: "Activa" | "Cancelada" | "Convertida en venta" | "Liberada";
  closedAt?: string;
  closedBy?: string;
  reason?: string;
  history: ReservationEvent[];
  /** Registro de ejemplo o migrado de una versión anterior. */
  origin?: "ejemplo" | "migrada";
};

export type Parking = {
  /** Identificador técnico único en todo el sistema (proyecto:torre:código). */
  id: string;
  project: string;
  block?: string;
  /** Número visible, único dentro del proyecto y la torre. */
  code: string;
  level: string;
  /** Unidad a la que está vinculada (0 o 1 unidad por cochera; una unidad puede tener varias). */
  unitId?: string;
  /** Precio de venta independiente: solo si la empresa habilita la política. */
  price?: number;
  currency?: Currency;
  archived?: boolean;
  /** Numeración y asignación de ejemplo (no confirmadas por la empresa). */
  demo?: boolean;
};

export type InventorySettings = {
  /** Duración por defecto de una reserva, en horas (la define la empresa). */
  reservationHours: number;
  /** Venta independiente de cocheras: deshabilitada hasta que la empresa confirme su política. */
  parkingIndependentSale: boolean;
};
/** Desvío del precio conversado frente a la lista (0,12 = 12 % por encima; −0,3 = 30 % por debajo). Si las monedas
 *  difieren se compara con el tipo de cambio que definió la empresa: solo para el aviso, nada se convierte ni se guarda. */
export function priceDeviation(list: number, listCur: Currency, price: number, cur: Currency, pygPerUsd: number) {
  const inList = cur === listCur ? price : cur === "PYG" ? price / pygPerUsd : price * pygPerUsd;
  return list > 0 ? inList / list - 1 : 0;
}
/** Más de ±10 %: requiere confirmar que es un precio especial. Más de ±25 %: solo un responsable (dirección o aprobación). */
export const PRICE_WARN = 0.1;
export const PRICE_MANAGER = 0.25;
export const pct = (x: number) => `${x > 0 ? "+" : ""}${Math.round(x * 100)} %`;

/** La venta independiente de cocheras queda bloqueada hasta que la empresa confirme su política y exista el flujo de venta
 *  propio (precio, contrato y cobro de la cochera). Mientras sea false, ningún usuario puede habilitarla. */
export const PARKING_SALE_FLOW_READY = false;
export const DEFAULT_INVENTORY_SETTINGS: InventorySettings = { reservationHours: 72, parkingIndependentSale: false };

/** Estado efectivo de una reserva a la fecha/hora de la demo. */
export function reservationStatus(r: Pick<Reservation, "status" | "expiresAt">, now = DEMO_NOW): ReservationStatus {
  if (r.status === "Activa" && r.expiresAt < now) return "Vencida";
  return r.status;
}
/** ¿La reserva todavía bloquea la unidad? (activa o vencida sin liberar) */
export const reservationHolds = (r: Pick<Reservation, "status">) => r.status === "Activa";

export const addHours = (iso: string, h: number) => {
  const d = new Date(iso + ":00Z");
  d.setUTCHours(d.getUTCHours() + h);
  return d.toISOString().slice(0, 16);
};
export const fmtDateTime = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 16)}`;
/** Horas que faltan (negativo si venció). */
export const hoursLeft = (iso: string, now = DEMO_NOW) => Math.round((Date.parse(iso + ":00Z") - Date.parse(now + ":00Z")) / 3600000);

export function validateReservationInput(x: { customer: { name: string; email?: string }; expiresAt: string; price?: number }, now = DEMO_NOW) {
  if (x.customer.name.trim().length < 3) throw Error("Ingrese el nombre del cliente (mínimo 3 letras).");
  if (x.customer.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.customer.email)) throw Error("El correo del cliente no es válido.");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(x.expiresAt)) throw Error("Indique fecha y hora de vencimiento.");
  if (x.expiresAt <= now) throw Error("El vencimiento debe ser posterior a la fecha de la demo.");
  if (hoursLeft(x.expiresAt, now) > 24 * 60) throw Error("Una reserva no puede durar más de 60 días.");
  if (x.price !== undefined && !(x.price > 0)) throw Error("El precio conversado debe ser mayor que cero.");
}

/* ------------------------------------------------------------------ */
/* Plan de una torre nueva                                             */
/* ------------------------------------------------------------------ */
export type FloorPlanRow = { floor: number; units: { type: string; gross: number; listPrice: number }[] };
export type BlockPlanInput = {
  block: string;
  rows: FloorPlanRow[];
  /** Plantilla de numeración: {piso} {n} (orden en el piso, 2 dígitos) {torre} {seq} (correlativo, 2 dígitos). */
  numbering: string;
  currency: Currency;
  facade: string;
  /** Cocheras por unidad (0, 1, 2…) y cocheras sin vincular adicionales. */
  parkingPerUnit: number;
  parkingExtra: number;
  parkingTemplate: string;
  parkingLevel: string;
};
export type PlannedUnit = { label: string; floor: number; type: string; gross: number; listPrice: number };
export type PlannedParking = { code: string; level: string; unitLabel?: string };

const pad = (n: number) => String(n).padStart(2, "0");
export function floorName(f: number) {
  return f === 0 ? "Planta baja" : f < 0 ? `Subsuelo ${-f}` : `Piso ${f}`;
}
/** Genera la vista previa (unidades y cocheras) a partir de la configuración del asistente. */
export function buildBlockPlan(x: BlockPlanInput): { units: PlannedUnit[]; parkings: PlannedParking[] } {
  const units: PlannedUnit[] = [];
  let seq = 0;
  for (const row of [...x.rows].sort((a, b) => a.floor - b.floor))
    row.units.forEach((u, i) => {
      seq++;
      const label = x.numbering
        .replaceAll("{piso}", row.floor < 0 ? `S${-row.floor}` : row.floor === 0 ? "PB" : String(row.floor))
        .replaceAll("{n}", pad(i + 1))
        .replaceAll("{torre}", x.block)
        .replaceAll("{seq}", pad(seq));
      units.push({ label, floor: row.floor, type: u.type, gross: u.gross, listPrice: u.listPrice });
    });
  const parkings: PlannedParking[] = [];
  let k = 0;
  const code = () => x.parkingTemplate.replaceAll("{torre}", x.block).replaceAll("{n}", pad(++k));
  for (const u of units) for (let j = 0; j < x.parkingPerUnit; j++) parkings.push({ code: code(), level: x.parkingLevel, unitLabel: u.label });
  for (let j = 0; j < x.parkingExtra; j++) parkings.push({ code: code(), level: x.parkingLevel });
  return { units, parkings };
}

/** Problemas del plan antes de guardar: numeración repetida o en uso, datos faltantes y límites. */
export function planProblems(x: BlockPlanInput, plan: { units: PlannedUnit[]; parkings: PlannedParking[] }, existing: { unitLabels: string[]; parkingCodes: string[]; blocks: string[] }) {
  const out: string[] = [];
  if (!/^[A-ZÑ0-9]{1,4}$/.test(x.block)) out.push("El nombre de la torre debe tener 1–4 letras o números.");
  if (existing.blocks.includes(x.block)) out.push(`La torre ${x.block} ya existe en este proyecto.`);
  if (!plan.units.length) out.push("Agregue al menos una unidad.");
  if (plan.units.length > 400) out.push("Máximo 400 unidades por torre.");
  const floors = x.rows.map((r) => r.floor);
  if (new Set(floors).size !== floors.length) out.push("Hay pisos repetidos.");
  if (floors.some((f) => !Number.isInteger(f) || f < -5 || f > 60)) out.push("Los pisos van de −5 (subsuelo) a 60.");
  const seen = new Set<string>();
  for (const u of plan.units) {
    if (!u.label.trim()) out.push("Hay unidades sin número.");
    else if (seen.has(u.label)) out.push(`Número repetido: ${u.label}.`);
    else if (existing.unitLabels.includes(u.label)) out.push(`El número ${u.label} ya existe en el proyecto.`);
    seen.add(u.label);
    if (!u.type.trim()) out.push(`La unidad ${u.label} no tiene tipología.`);
    if (!(u.gross > 0 && u.gross < 2000)) out.push(`Superficie no válida en ${u.label}.`);
    if (!(u.listPrice > 0)) out.push(`Precio no válido en ${u.label}.`);
  }
  const pk = new Set<string>();
  for (const p of plan.parkings) {
    if (pk.has(p.code)) out.push(`Cochera repetida: ${p.code}.`);
    else if (existing.parkingCodes.includes(p.code)) out.push(`La cochera ${p.code} ya existe en el proyecto.`);
    pk.add(p.code);
  }
  if (!Number.isInteger(x.parkingPerUnit) || x.parkingPerUnit < 0 || x.parkingPerUnit > 4) out.push("Cocheras por unidad: de 0 a 4.");
  return [...new Set(out)];
}
