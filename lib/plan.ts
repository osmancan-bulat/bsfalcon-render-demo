// Esnek ödeme planı. Tüm hesaplar kuruş cinsinden tam sayı ile yapılır;
// taksitler tam TL'ye yuvarlanır ve kalan kuruş farkı son taksite eklenir.
export type DepositPart = { amount: number; due: string };
export type InterimPayment = { amount: number; due: string; label: string };
export type PlanSpec = {
  deposits: DepositPart[];
  /** Cantidad de cuotas: 0 (venta al contado: anticipo + pagos intermedios = precio) a 120. */
  count: number;
  firstDue: string;
  interim: InterimPayment[];
  /** Meses entre cuotas (1 = mensual, 3 = trimestral…). Por defecto 1. */
  every?: number;
  /** Montos propios de cada cuota (plan a medida). Deben sumar exactamente el saldo a financiar. */
  amounts?: number[];
  /** Fechas propias de cada cuota (plan a medida). */
  dues?: string[];
};
/** Precisión de la moneda: el guaraní no tiene decimales; el dólar admite centavos. */
export type PlanCurrency = "USD" | "PYG";
export type ScheduleRow = {
  seq: string;
  kind: "Cuota" | "Pago intermedio";
  label: string;
  due: string;
  amount: number;
};

export const toKurus = (tl: number) => Math.round(tl * 100);
export const fromKurus = (k: number) => k / 100;
/** İki ondalığa güvenli yuvarlama: kayan nokta artıklarını temizler. */
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const sumTL = (values: number[]) =>
  fromKurus(values.reduce((a, v) => a + toKurus(v), 0));

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (d: string) =>
  ISO.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z"));

/** Aynı gün, n ay sonrası (gün 1–28 aralığında tutulduğu için ay taşması olmaz). */
export function addMonths(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const unitName = (cur?: PlanCurrency) => (cur === "PYG" ? "₲ 1" : "US$ 1");
const fmt = (k: number, cur?: PlanCurrency) =>
  `${cur === "PYG" ? "₲" : "US$"} ${fromKurus(k).toLocaleString("es-PY", { maximumFractionDigits: cur === "PYG" ? 0 : 2 })}`;

/** Totales del plan sin lanzar errores (para mostrar en vivo mientras se arma el plan). */
export function planTotals(price: number, spec: PlanSpec) {
  const P = toKurus(Number.isFinite(price) ? price : 0);
  const D = spec.deposits.reduce((a, d) => a + toKurus(Number(d.amount) || 0), 0);
  const I = spec.interim.reduce((a, p) => a + toKurus(Number(p.amount) || 0), 0);
  const rest = P - D - I;
  const custom = spec.amounts?.length ? spec.amounts.reduce((a, v) => a + toKurus(Number(v) || 0), 0) : null;
  const planned = D + I + (custom ?? Math.max(0, rest));
  return {
    price: fromKurus(P),
    deposits: fromKurus(D),
    interim: fromKurus(I),
    /** Saldo a financiar en cuotas. */
    financed: fromKurus(rest),
    planned: fromKurus(planned),
    /** Positivo: falta asignar; negativo: el plan supera el precio. */
    unassigned: fromKurus(P - planned),
  };
}

/** Ajusta la última cuota de un plan a medida para que el total sea exactamente el precio (diferencia controlada). */
export function fitLastAmount(price: number, spec: PlanSpec): number[] | null {
  if (!spec.amounts?.length) return null;
  const t = planTotals(price, spec);
  const k = spec.amounts.map((v) => toKurus(Number(v) || 0));
  k[k.length - 1] += toKurus(t.unassigned);
  return k[k.length - 1] > 0 ? k.map(fromKurus) : null;
}

export function validatePlan(price: number, spec: PlanSpec, cur?: PlanCurrency) {
  const P = toKurus(price);
  if (!Number.isFinite(price) || P <= 0)
    throw Error("El precio del contrato debe ser positivo.");
  if (!Number.isInteger(spec.count) || spec.count < 0 || spec.count > 120)
    throw Error("La cantidad de cuotas debe estar entre 0 (contado) y 120.");
  const every = spec.every ?? 1;
  if (!Number.isInteger(every) || every < 1 || every > 12)
    throw Error("El intervalo entre cuotas debe ser de 1 a 12 meses.");
  if (spec.count > 0 && !spec.dues?.length && (!isIsoDate(spec.firstDue) || Number(spec.firstDue.slice(8)) > 28))
    throw Error(
      "La fecha de la primera cuota debe ser válida; el día de pago debe estar entre 1 y 28.",
    );
  if (!spec.deposits.length)
    throw Error("Se requiere al menos una línea de anticipo (puede ser 0).");
  for (const d of spec.deposits)
    if (!Number.isFinite(d.amount) || d.amount < 0 || !isIsoDate(d.due))
      throw Error("El monto y la fecha del anticipo deben ser válidos.");
  for (const p of spec.interim)
    if (
      !Number.isFinite(p.amount) ||
      p.amount <= 0 ||
      !isIsoDate(p.due) ||
      !p.label.trim()
    )
      throw Error(
        "Los pagos intermedios requieren descripción, monto y fecha válidos.",
      );
  if (cur === "PYG") {
    const all = [...spec.deposits.map((d) => d.amount), ...spec.interim.map((p) => p.amount), ...(spec.amounts ?? []), price];
    if (all.some((v) => !Number.isInteger(v))) throw Error("En guaraníes los montos no llevan decimales.");
  }
  const D = spec.deposits.reduce((a, d) => a + toKurus(d.amount), 0);
  const I = spec.interim.reduce((a, p) => a + toKurus(p.amount), 0);
  if (spec.count === 0) {
    if (D + I !== P)
      throw Error(`Venta al contado: el anticipo y los pagos deben sumar exactamente el precio (diferencia ${fmt(P - D - I, cur)}).`);
    return;
  }
  if (D + I >= P)
    throw Error("El anticipo y los pagos intermedios deben ser menores al precio del contrato (o elija venta al contado, 0 cuotas).");
  if (spec.dues?.length) {
    if (spec.dues.length !== spec.count) throw Error("Cada cuota necesita su fecha.");
    if (spec.dues.some((d) => !isIsoDate(d))) throw Error("Hay fechas de cuota no válidas.");
  }
  if (spec.amounts?.length) {
    if (spec.amounts.length !== spec.count) throw Error("Cada cuota necesita su monto.");
    if (spec.amounts.some((v) => !Number.isFinite(v) || toKurus(v) < 100))
      throw Error(`Cada cuota debe ser de al menos ${unitName(cur)}.`);
    const A = spec.amounts.reduce((a, v) => a + toKurus(v), 0);
    if (A !== P - D - I)
      throw Error(
        A < P - D - I
          ? `El plan no cubre el precio: faltan ${fmt(P - D - I - A, cur)} por asignar.`
          : `El plan supera el precio en ${fmt(A - (P - D - I), cur)}.`,
      );
  } else if (P - D - I < spec.count * 100)
    throw Error(`Cada cuota debe ser de al menos ${unitName(cur)}.`);
}

/** Planın taksit satırlarını üretir. Toplam, kuruşu kuruşuna sözleşme bedeline eşittir. */
export function buildSchedule(price: number, spec: PlanSpec, cur?: PlanCurrency) {
  validatePlan(price, spec, cur);
  const P = toKurus(price);
  const D = spec.deposits.reduce((a, d) => a + toKurus(d.amount), 0);
  const I = spec.interim.reduce((a, p) => a + toKurus(p.amount), 0);
  const rest = P - D - I;
  const n = spec.count;
  // Cuotas iguales en unidades enteras; la diferencia de redondeo (centavos) va a la última cuota.
  const base = n ? Math.floor(rest / n / 100) * 100 : 0;
  const last = n ? rest - base * (n - 1) : 0;
  const every = spec.every ?? 1;
  const rows: ScheduleRow[] = Array.from({ length: n }, (_, i) => ({
    seq: String(i + 1),
    kind: "Cuota" as const,
    label: `Cuota ${i + 1}`,
    due: spec.dues?.[i] ?? addMonths(spec.firstDue, i * every),
    amount: fromKurus(spec.amounts?.length ? toKurus(spec.amounts[i]) : i === n - 1 ? last : base),
  }));
  spec.interim.forEach((p, i) =>
    rows.push({
      seq: `A${i + 1}`,
      kind: "Pago intermedio",
      label: p.label.trim(),
      due: p.due,
      amount: fromKurus(toKurus(p.amount)),
    }),
  );
  rows.sort(
    (a, b) => a.due.localeCompare(b.due) || (a.kind === "Pago intermedio" ? -1 : 1),
  );
  const custom = !!spec.amounts?.length;
  return {
    rows,
    depositTotal: fromKurus(D),
    interimTotal: fromKurus(I),
    installment: custom ? fromKurus(Math.max(0, ...spec.amounts!.map(toKurus))) : fromKurus(base),
    lastInstallment: custom ? fromKurus(toKurus(spec.amounts![n - 1])) : fromKurus(last),
    total: fromKurus(D + I + rest),
  };
}

/** Kademeli peşinatın hangi kısmının ödendiğini sırayla (önce en eski vade) dağıtır. */
export function depositStatus(parts: DepositPart[], paid: number) {
  let left = toKurus(paid);
  return [...parts]
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((p) => {
      const k = toKurus(p.amount),
        used = Math.min(k, Math.max(0, left));
      left -= used;
      return { ...p, paid: fromKurus(used), remaining: fromKurus(k - used) };
    });
}
