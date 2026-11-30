// Etapa 9 · Gastos y proveedores: tipos y reglas puras. Los cálculos que leen el estado viven en enterprise.ts
// (un solo motor). Lo fiscal (IVA, retenciones, fondo de reparo) se registra como lo indica el documento o como lo
// configure la empresa con su contador: el sistema no calcula impuestos por su cuenta ni está conectado a SIFEN/SET.
import type { Currency } from "./currency.ts";

export type SupplierKind = "Proveedor" | "Contratista";
export type Supplier = {
  id: string;
  kind: SupplierKind;
  /** Razón social tal como figura en las solicitudes (clave para vincularlas). */
  name: string;
  ruc?: string;
  contact?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  bank?: string;
  bankAccount?: string;
  bankHolder?: string;
  notes?: string;
  /** Ficha creada a partir de las solicitudes existentes: faltan datos que debe completar la empresa. */
  migrated?: boolean;
  created: string;
  updated: string;
};

/** Pago a proveedor: una transferencia/cheque puede cubrir varias solicitudes (pago agrupado) de la misma moneda. */
export type SupplierPaymentKind = "Pago" | "Anticipo" | "Devolución de fondo de reparo";
export type SupplierPayment = {
  id: string;
  kind: SupplierPaymentKind;
  supplierId: string;
  /** Solicitudes pagadas (Pago) o contrato de obra (Anticipo / devolución). */
  lines: { requestId?: string; workId?: string; amount: number }[];
  currency: Currency;
  account: string;
  date: string;
  method: string;
  reference: string;
  by: string;
  at: string;
  reversal?: { date: string; reason: string; by: string };
};

/** Factura del proveedor: documento de respaldo. No agrega costo (el costo es la solicitud aprobada). */
export type SupplierInvoice = {
  id: string;
  supplierId: string;
  requestId: string;
  /** Número tal como figura en la factura (ej. 001-001-0001234). */
  number: string;
  date: string;
  currency: Currency;
  /** Importes copiados de la factura; el impuesto no se calcula. */
  net: number;
  tax: number;
  total: number;
  by: string;
  voided?: { reason: string; by: string; date: string };
};

/** Recepción (parcial o total) de una compra aprobada: lo recibido pasa de compromiso a costo real. */
export type Reception = { id: string; requestId: string; date: string; amount: number; note: string; by: string };

/** Cotización comparada para una solicitud pendiente. */
export type Quote = { supplier: string; amount: number; note: string; by: string; picked?: boolean };

/**
 * Condiciones del contrato de obra (por contrato IS-…). Porcentajes que define la empresa con su contador; por
 * defecto 0 (sin descuento ni retención) hasta que se configuren.
 */
export type WorkTerms = { advanceAmortPct: number; retentionPct: number; note: string; by: string; date: string };

/** Descuentos fijados al aprobar un certificado (no cambian si después se modifican las condiciones). */
export type CertDeduction = { amort: number; retention: number };

/** Política de compras: límite de aprobación por moneda para aprobadores que no son administradores. */
export type ProcurementPolicy = { approvalLimitPYG: number | null; approvalLimitUSD: number | null };
export const DEFAULT_PROCUREMENT_POLICY: ProcurementPolicy = { approvalLimitPYG: null, approvalLimitUSD: null };

export const PAY_METHODS_SUPPLIER = ["Transferencia bancaria", "Cheque", "Efectivo", "Débito bancario"] as const;

/** Razón social normalizada para detectar duplicados: sin tildes, mayúsculas ni puntuación ni forma societaria. */
export const supplierKey = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(s\.?\s?a\.?|s\.?\s?r\.?\s?l\.?|e\.?\s?i\.?\s?r\.?\s?l\.?|sociedad anonima|ltda\.?)\b/g, " ")
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim();
/** RUC normalizado (solo dígitos y dígito verificador). */
export const rucKey = (ruc: string) => ruc.replace(/[^0-9kK]/g, "").toUpperCase();

/** Montos en guaraníes enteros; en dólares con centavos. */
export const roundIn = (n: number, cur: Currency) => (cur === "PYG" ? Math.round(n) : Math.round(n * 100) / 100);
