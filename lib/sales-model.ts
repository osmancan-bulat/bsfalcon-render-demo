// Modelo comercial: cliente único (ficha maestra), interesados (seguimiento simple), cotizaciones, adendas y
// rescisiones de contratos firmados. Solo tipos, reglas puras y datos de ejemplo: el estado y las operaciones viven en
// lib/enterprise.ts (applyAction), que reutiliza el motor de planes (lib/plan.ts) y el de cobranzas existente.
import type { Currency } from "./currency.ts";
import type { PlanSpec } from "./plan.ts";

export type ClientKind = "Persona" | "Empresa";
export type ClientNote = { at: string; by: string; text: string; kind?: "Llamada" | "Visita" | "WhatsApp" | "Correo" | "Nota" };
export type Client = {
  id: string;
  kind: ClientKind;
  /** Nombre y apellido, o razón social. */
  name: string;
  /** Cédula de identidad o RUC. */
  doc?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  /** Responsable de ventas (nombre visible) y su usuario, si lo tiene. */
  seller?: string;
  sellerId?: string;
  notes?: string;
  interactions: ClientNote[];
  created: string;
  updated: string;
  /** Ficha generada al migrar ventas anteriores (sin datos de contacto cargados todavía). */
  migrated?: boolean;
};

export type LeadStatus = "Abierta" | "Convertida" | "Perdida";
export type Lead = {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  project: string;
  typology?: string;
  budget?: number;
  currency: Currency;
  notes: string;
  lastContact: string;
  nextContact?: string;
  seller: string;
  sellerId?: string;
  status: LeadStatus;
  lostReason?: string;
  clientId?: string;
  created: string;
  history: ClientNote[];
};

export type QuoteStatus = "Vigente" | "Pendiente de aprobación" | "Vencida" | "Convertida" | "Anulada";
export type Quote = {
  id: string;
  clientId: string;
  leadId?: string;
  project: string;
  unitId: string;
  parkings: string[];
  currency: Currency;
  /** Precio de lista de la unidad, en su moneda de lista, al cotizar. */
  listPrice: number;
  listCurrency: Currency;
  price: number;
  plan: PlanSpec;
  validUntil: string;
  notes: string;
  seller: string;
  sellerId?: string;
  created: string;
  status: Exclude<QuoteStatus, "Vencida">;
  /** Desvío respecto de la lista al cotizar (fracción). */
  deviation: number;
  approval?: { by: string; at: string };
  closed?: { at: string; by: string; reason: string };
};

export type AdendaType = "Comprador" | "Vencimientos" | "Plan de pagos" | "Precio y plan" | "Cocheras" | "Condiciones";
export type AdendaStatus = "Pendiente de aprobación" | "Aprobada" | "Rechazada";
/** Cuota nueva de una reestructuración del saldo (reemplaza cuotas sin cobros). */
export type RestructureRow = { id: string; due: string; amount: number; label: string };
export type Adenda = {
  id: string;
  contractId: string;
  type: AdendaType;
  reason: string;
  /** Texto legible del valor anterior y del nuevo (lo que firma el cliente). */
  before: string;
  after: string;
  /** Datos para aplicar el cambio al aprobarse. */
  change: {
    name?: string;
    dues?: Record<string, string>;
    parkings?: string[];
    price?: number;
    replace?: string[];
    rows?: RestructureRow[];
    terms?: string;
  };
  requestedBy: string;
  requestedAt: string;
  status: AdendaStatus;
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  /** Documento firmado de la adenda (nombre del archivo cargado en Documentos), si existe. */
  document?: string;
};

export type RescissionStatus = "Pendiente de aprobación" | "Aprobada · devolución pendiente" | "Cerrada" | "Rechazada";
export type Rescission = {
  id: string;
  contractId: string;
  project: string;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  status: RescissionStatus;
  /** Situación al pedir la rescisión (no cambia después). */
  snapshot: {
    buyer: string;
    unit: string;
    currency: Currency;
    price: number;
    collected: number;
    balance: number;
    parkings: string[];
    delivered: boolean;
  };
  decidedBy?: string;
  decidedAt?: string;
  decisionNote?: string;
  /** Devolución: el monto lo define la empresa según su política; nada se calcula automáticamente. */
  refund?: { amount: number; date: string; reference: string; by: string; account?: string };
  closedAt?: string;
};

/** Instantánea del contrato al firmarse: el documento firmado no cambia aunque luego haya adendas. */
export type ContractSnapshot = {
  at: string;
  buyer: string;
  doc?: string;
  unit: string;
  project: string;
  currency: Currency;
  price: number;
  listPrice?: number;
  parkings: string[];
  rows: { label: string; due: string; amount: number }[];
  deposit: number;
  terms?: string;
};

/** Reglas comerciales de la demo (editables por el administrador; no son la política de la empresa). */
export type SalesPolicy = { warnPct: number; managerPct: number; quoteDays: number };
export const DEFAULT_SALES_POLICY: SalesPolicy = { warnPct: 10, managerPct: 25, quoteDays: 15 };

/** Normaliza para comparar sin tildes, mayúsculas ni espacios repetidos. */
export const norm = (s = "") =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const digits = (s = "") => s.replace(/\D/g, "");
/** Teléfono comparable: últimos 9 dígitos (ignora +595 / 0 inicial). */
export const phoneKey = (s = "") => digits(s).slice(-9);
export const docKey = (s = "") => digits(s) || norm(s).replace(/[^a-z0-9]/g, "");

export type DuplicateHit = { client: Client; reasons: string[]; strong: boolean };
/**
 * Posibles duplicados de una ficha nueva. Documento, teléfono o correo iguales = coincidencia fuerte; nombre parecido =
 * solo aviso. Nunca se fusionan fichas automáticamente: el usuario decide.
 */
export function findDuplicates(list: Client[], c: Partial<Client>, exceptId?: string): DuplicateHit[] {
  const out: DuplicateHit[] = [];
  const n = norm(c.name);
  const nTokens = n.split(" ").filter((t) => t.length > 2);
  for (const x of list) {
    if (x.id === exceptId) continue;
    const r: string[] = [];
    if (c.doc && x.doc && docKey(c.doc) && docKey(c.doc) === docKey(x.doc)) r.push("mismo documento");
    for (const p of [c.phone, c.whatsapp]) {
      if (p && phoneKey(p).length >= 6 && [x.phone, x.whatsapp].some((q) => q && phoneKey(q) === phoneKey(p))) {
        r.push("mismo teléfono");
        break;
      }
    }
    if (c.email && x.email && norm(c.email) === norm(x.email)) r.push("mismo correo");
    const strong = r.length > 0;
    const xn = norm(x.name);
    if (n && (xn === n || (nTokens.length >= 2 && nTokens.every((t) => xn.includes(t))))) r.push("nombre parecido");
    if (r.length) out.push({ client: x, reasons: r, strong });
  }
  return out.sort((a, b) => Number(b.strong) - Number(a.strong));
}

/** Búsqueda de clientes por nombre, documento, teléfono o correo (sin tildes). */
export function matchClient(c: Client, q: string) {
  const t = norm(q);
  if (!t) return true;
  if (norm(`${c.name} ${c.email ?? ""} ${c.address ?? ""} ${c.id}`).includes(t)) return true;
  const d = digits(q);
  return d.length >= 3 && [c.doc, c.phone, c.whatsapp].some((v) => v && digits(v).includes(d));
}

export const nextId = (prefix: string, ids: string[], width = 4) => {
  const max = Math.max(0, ...ids.map((id) => Number(new RegExp(`^${prefix}-(\\d+)$`).exec(id)?.[1] ?? 0)));
  return `${prefix}-${String(max + 1).padStart(width, "0")}`;
};

/** Estado efectivo de una cotización a la fecha de la demo. */
export const quoteStatus = (q: Pick<Quote, "status" | "validUntil">, today: string): QuoteStatus =>
  q.status === "Vigente" && q.validUntil < today ? "Vencida" : q.status;

/** Nombres visibles de los estados del contrato (el motor conserva los nombres internos anteriores). */
export const CONTRACT_STATUS_LABEL: Record<string, string> = {
  Borrador: "Borrador",
  "Pendiente de aprobación": "Pendiente de aprobación",
  Aprobado: "Aprobado",
  "Pendiente de firma": "Pendiente de firma",
  Activo: "Firmado",
  Finalizado: "Firmado · finalizado",
  Anulado: "Cancelado",
  Rescindido: "Cancelado (rescindido)",
};

/** Interesados de ejemplo (seguimiento comercial; no son personas reales). */
export const SEED_LEADS: Lead[] = [
  {
    id: "INT-001", name: "Lorena Riquelme", phone: "+595 984 000 411", project: "luzzo", typology: "2 dormitorios", budget: 140000, currency: "USD",
    notes: "Busca piso alto con vista; pidió el plan con pago contra entrega.", lastContact: "2026-11-12", nextContact: "2026-11-16",
    seller: "Ventas · Laura Gómez (ejemplo)", status: "Abierta", created: "2026-11-05",
    history: [{ at: "2026-11-05T10:00", by: "Ventas · Laura Gómez (ejemplo)", text: "Consulta por WhatsApp desde la publicación.", kind: "WhatsApp" }, { at: "2026-11-12T17:30", by: "Ventas · Laura Gómez (ejemplo)", text: "Visitó la sala de ventas con su pareja.", kind: "Visita" }],
  },
  {
    id: "INT-002", name: "Constructora Amambay S.A. (ejemplo)", email: "compras@ejemplo.com.py", project: "luzzo", typology: "1 dormitorio", budget: 650000000, currency: "PYG",
    notes: "Inversión en dos unidades de 1 dormitorio para alquiler.", lastContact: "2026-11-10", nextContact: "2026-11-14",
    seller: "Ventas · Diego Acosta (ejemplo)", status: "Abierta", created: "2026-10-28",
    history: [{ at: "2026-11-10T11:00", by: "Ventas · Diego Acosta (ejemplo)", text: "Envió consulta por correo; pide precio en guaraníes.", kind: "Correo" }],
  },
  {
    id: "INT-003", name: "Hugo Ferreira", phone: "+595 985 000 512", project: "luzzo", typology: "2 dormitorios", budget: 110000, currency: "USD",
    notes: "Presupuesto menor al precio de lista.", lastContact: "2026-11-02", seller: "Ventas · Laura Gómez (ejemplo)", status: "Perdida",
    lostReason: "Presupuesto insuficiente", created: "2026-10-20",
    history: [{ at: "2026-11-02T09:00", by: "Ventas · Laura Gómez (ejemplo)", text: "Decidió esperar; se cierra la consulta.", kind: "Llamada" }],
  },
];
