// Cobranzas (etapa 7): un cobro = una operación (COB-####) que se distribuye entre anticipo, cuotas y pagos intermedios
// del mismo contrato. Cada línea se registra con las estructuras existentes (Receipt / depositPayments) para que los saldos,
// informes y estados de cuenta sigan usando el mismo motor; la caja muestra UN movimiento por cobro.
// Sin conversiones de moneda, sin intereses ni recargos, sin excedentes sin política definida.
import { r2, toKurus } from "./plan.ts";
import type { Currency } from "./currency.ts";

export const PAY_METHODS = ["Transferencia bancaria", "Efectivo", "Cheque", "Tarjeta de débito", "Tarjeta de crédito", "Depósito bancario"] as const;
/** Cuentas de la demo (la empresa define las reales). Cada cobro entra en una sola cuenta. */
export const ACCOUNTS: Record<Currency, string[]> = {
  USD: ["Banco · cuenta en dólares (demo)", "Caja · dólares (demo)"],
  PYG: ["Banco · cuenta en guaraníes (demo)", "Caja · guaraníes (demo)"],
};

export type PaymentLine = { target: string; label: string; due: string; amount: number; /** Saldo de la partida tras este cobro (fijo en el recibo). */ remainingAfter?: number };
export type Payment = {
  id: string;
  contractId: string;
  project: string;
  currency: Currency;
  amount: number;
  date: string;
  method: string;
  account: string;
  reference: string;
  note?: string;
  mode: "auto" | "manual";
  lines: PaymentLine[];
  by: string;
  at: string;
  reversal?: { date: string; reason: string; by: string };
  /** Saldo del contrato inmediatamente después del cobro: el recibo no cambia con operaciones posteriores. */
  balanceAfter?: number;
};

/** Partida abierta de un contrato: "deposit" (anticipo) o el id de la cuota / pago intermedio. */
export type OpenItem = { target: string; label: string; due: string; remaining: number };

/** Reparte un monto: automático (más antiguo primero) o manual (montos indicados por partida). */
export function allocate(items: OpenItem[], amount: number, manual?: { target: string; amount: number }[]): PaymentLine[] {
  const A = toKurus(amount);
  if (manual) {
    const lines: PaymentLine[] = [];
    let sum = 0;
    for (const m of manual) {
      const k = toKurus(m.amount);
      if (!k) continue;
      if (k < 0) throw Error("Los montos por cuota deben ser positivos.");
      const open = items.filter((i) => i.target === m.target);
      if (!open.length) throw Error("Una de las partidas elegidas no tiene saldo.");
      const max = open.reduce((a, i) => a + toKurus(i.remaining), 0);
      if (k > max) throw Error(`${open[0].label}: el monto supera el saldo pendiente.`);
      sum += k;
      lines.push({ target: m.target, label: open[0].label, due: open[0].due, amount: r2(k / 100) });
    }
    if (sum !== A) throw Error(sum < A ? "Falta asignar parte del cobro a cuotas." : "La suma asignada supera el monto cobrado.");
    return lines;
  }
  let left = A;
  const out = new Map<string, PaymentLine>();
  for (const i of [...items].sort((a, b) => a.due.localeCompare(b.due) || (a.target === "deposit" ? -1 : 1))) {
    if (left <= 0) break;
    const use = Math.min(left, toKurus(i.remaining));
    if (use <= 0) continue;
    left -= use;
    const prev = out.get(i.target);
    out.set(i.target, prev ? { ...prev, amount: r2(prev.amount + use / 100) } : { target: i.target, label: i.label, due: i.due, amount: r2(use / 100) });
  }
  if (left > 0) throw Error("El cobro supera la deuda total del contrato.");
  return [...out.values()];
}

export const nextPaymentId = (ps: { id: string }[]) => {
  const max = Math.max(0, ...ps.map((p) => Number(/^COB-(\d+)$/.exec(p.id)?.[1] ?? 0)));
  return `COB-${String(max + 1).padStart(4, "0")}`;
};

/** Mensaje de recordatorio para copiar o abrir en WhatsApp (el usuario lo envía; la demo no envía mensajes). */
/** Teléfono en formato internacional para WhatsApp (Paraguay por defecto: 09xx → 5959xx). */
export function waPhone(raw: string) {
  const d = raw.replace(/\D/g, "");
  if (d.startsWith("595")) return d;
  if (d.startsWith("0")) return `595${d.slice(1)}`;
  if (d.length === 9 && d.startsWith("9")) return `595${d}`;
  return d;
}

export function reminderText(o: { name: string; unit: string; project: string; items: { label: string; due: string; amount: string }[]; overdue: boolean; total?: string }) {
  const first = o.name.split(" ")[0];
  const list = o.items.map((i) => `• ${i.label}: ${i.amount} (vence ${i.due})`).join("\n");
  return o.overdue
    ? `Hola ${first}, ¿cómo está? Le escribimos de Grupo Capitel Urbano por su departamento ${o.unit} en ${o.project}. Según nuestros registros tiene estos pagos vencidos:\n${list}${o.total ? `\nTotal vencido: ${o.total}` : ""}
Si ya realizó el pago, por favor envíenos el comprobante para registrarlo. Cualquier consulta, estamos a disposición. ¡Muchas gracias!`
    : `Hola ${first}, ¿cómo está? Le recordamos desde Grupo Capitel Urbano el próximo pago de su departamento ${o.unit} en ${o.project}:\n${list}\nSi necesita los datos para transferir o tiene alguna consulta, con gusto le ayudamos. ¡Muchas gracias!`;
}
