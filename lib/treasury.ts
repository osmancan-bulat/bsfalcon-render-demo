// Caja y bancos (etapa 8): cuentas independientes por moneda, operaciones propias (transferencias, gastos bancarios,
// otros ingresos/egresos, ajustes de arqueo), arqueos, conciliación manual y cierre de períodos.
// El saldo de una cuenta = saldo de apertura (a su fecha) + movimientos desde esa fecha. Nada se suma entre monedas.
import type { Currency } from "./currency.ts";

export type AccountKind = "Banco" | "Caja";
export type CashAccount = {
  id: string;
  name: string;
  kind: AccountKind;
  currency: Currency;
  bank?: string;
  number?: string;
  /** Saldo de apertura a `openingDate` (los movimientos anteriores ya están incluidos en él). */
  opening: number;
  openingDate: string;
  archived?: boolean;
  /** Cuenta por defecto de su moneda para movimientos sin cuenta indicada (ventas y pagos anteriores). */
  isDefault?: boolean;
  created: string;
  by: string;
};

export type CashOpType = "Transferencia" | "Gasto bancario" | "Otro ingreso" | "Otro egreso" | "Ajuste de arqueo";
export type CashOp = {
  id: string;
  type: CashOpType;
  date: string;
  account: string;
  /** Monto en la moneda de `account` (siempre positivo; el signo lo da el tipo). */
  amount: number;
  /** Transferencia: cuenta de destino y monto acreditado (en su moneda). Con monedas distintas, ambos montos son explícitos. */
  toAccount?: string;
  toAmount?: number;
  /** Transferencia: comisión bancaria cobrada en la cuenta de origen (se registra como gasto aparte). */
  fee?: number;
  /** Sentido del ajuste de arqueo. */
  direction?: "in" | "out";
  project?: string;
  category?: string;
  description: string;
  document?: string;
  by: string;
  at: string;
  reversal?: { date: string; reason: string; by: string };
};

export type CashCount = { id: string; account: string; date: string; system: number; counted: number; difference: number; note: string; by: string; adjustment?: string };
export type Reconciliation = { id: string; account: string; month: string; statement: number; system: number; difference: number; matched: string[]; unmatched: string[]; note: string; by: string; at: string };
export type PeriodClose = { month: string; by: string; at: string; reopened?: { by: string; at: string; reason: string }; balances?: Record<string, number> };
export type PeriodEvent = { month: string; action: "Cierre" | "Reapertura"; by: string; at: string; reason?: string; balances?: Record<string, number> };
/** Pago de una obligación de la empresa (impuesto o vehículo) desde una cuenta: un movimiento de caja por pago. */
export type CompanyPayment = { id: string; source: "Impuesto" | "Vehículo · obligación" | "Vehículo · combustible" | "Vehículo · taller"; ref: string; label: string; project?: string; date: string; amount: number; account: string; by: string };

/** Cuentas iniciales de la demo (nombres de ejemplo; la empresa define las reales). Aperturas al 1/11/2026. */
export const OPENING_DATE = "2026-11-01";
export const SEED_ACCOUNTS: CashAccount[] = [
  { id: "CTA-01", name: "Banco · cuenta en dólares (demo)", kind: "Banco", currency: "USD", bank: "Banco de ejemplo", opening: 640000, openingDate: OPENING_DATE, isDefault: true, created: OPENING_DATE, by: "Sistema" },
  { id: "CTA-02", name: "Caja · dólares (demo)", kind: "Caja", currency: "USD", opening: 0, openingDate: OPENING_DATE, created: OPENING_DATE, by: "Sistema" },
  { id: "CTA-03", name: "Banco · cuenta en guaraníes (demo)", kind: "Banco", currency: "PYG", bank: "Banco de ejemplo", opening: 1850000000, openingDate: OPENING_DATE, isDefault: true, created: OPENING_DATE, by: "Sistema" },
  { id: "CTA-04", name: "Caja · guaraníes (demo)", kind: "Caja", currency: "PYG", opening: 0, openingDate: OPENING_DATE, created: OPENING_DATE, by: "Sistema" },
];

/** Política de la demo (ajustable): alertas de flujo de caja. No es una política de la empresa. */
export type TreasuryPolicy = { minBalanceUSD: number; minBalancePYG: number };
export const DEFAULT_TREASURY_POLICY: TreasuryPolicy = { minBalanceUSD: 50000, minBalancePYG: 300000000 };

export const monthOf = (iso: string) => iso.slice(0, 7);

/** Comprobantes adjuntos (demo, solo en este navegador): PDF, JPG o PNG hasta 5 MB. Devuelve el motivo del rechazo o null. */
export const ATTACH_TYPES = ["application/pdf", "image/jpeg", "image/png"];
export const ATTACH_MAX = 5 * 1024 * 1024;
export function attachmentError(mime: string, size: number): string | null {
  if (!ATTACH_TYPES.includes(mime)) return "Solo PDF, JPG o PNG.";
  if (!(size > 0) || size > ATTACH_MAX) return "El archivo debe pesar hasta 5 MB.";
  return null;
}
