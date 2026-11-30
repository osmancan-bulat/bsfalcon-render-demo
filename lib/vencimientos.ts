// Centro de Vencimientos (Grupo Capitel Urbano · demo): reúne en una sola lista los vencimientos de cuotas de
// clientes, impuestos, vehículos, proveedores, contratos, gastos y expensas del edificio, mantenimiento y
// recordatorios. Cada vencimiento conserva su moneda (USD o PYG); los montos no se suman entre monedas.
// Fecha, responsable y días de aviso se pueden ajustar (taxes.meta). No se envían mensajes externos.
import { SNAPSHOT, paymentRows, requestList, requestStatus, netPayable, requestRemaining, contractCurrency, pname, customerList } from "./enterprise.ts";
import type { EnterpriseState } from "./enterprise.ts";
import { seedFleet } from "./fleet.ts";
import { seedBuildings, feeBalance } from "./buildings.ts";
import { seedTaxes, type DueMeta } from "./taxes.ts";
import { curOf, type Currency } from "./currency.ts";
import { operatingTime } from "./operating-clock.ts";
import type { ReminderRepeat } from "./reminder-schedule.ts";
import { unitById } from "./units.ts";

export const DUE_CATEGORIES = [
  "Cuotas de clientes",
  "Impuestos",
  "Vehículos · patente",
  "Vehículos · seguro",
  "Vehículos · mantenimiento",
  "Proveedores",
  "Contratos",
  "Gastos del edificio",
  "Expensas",
  "Mantenimiento y servicios",
  "Recordatorios",
] as const;
export type DueCategory = (typeof DUE_CATEGORIES)[number];
export type DueItem = {
  id: string;
  /** Contrato del comprador (solo cuotas de clientes): permite cobrar y contactar desde el vencimiento. */
  contractId?: string;
  cat: DueCategory;
  title: string;
  detail: string;
  due: string;
  time?: string;
  repeat?: ReminderRepeat;
  amount?: number;
  currency?: Currency;
  /** Monto liquidado y exigible, distinto de una previsión. */
  finalized?: boolean;
  owner: string;
  /** Días de anticipación del aviso. */
  lead: number;
  href: string;
  /** Proyecto del vencimiento (para filtrar por proyecto asignado y alcance). */
  project?: string;
  done: boolean;
  /** true si la fecha o el responsable fueron ajustados por el usuario. */
  edited: boolean;
};
export type DueBucket = "Vencidos" | "Hoy" | "Próximos 7 días" | "Próximos 30 días" | "Más adelante";
export const DUE_BUCKETS: DueBucket[] = ["Vencidos", "Hoy", "Próximos 7 días", "Próximos 30 días", "Más adelante"];

const DEFAULTS: Record<DueCategory, { owner: string; lead: number }> = {
  "Cuotas de clientes": { owner: "Cobranzas", lead: 3 },
  Impuestos: { owner: "Administración y Finanzas", lead: 7 },
  "Vehículos · patente": { owner: "Administración", lead: 15 },
  "Vehículos · seguro": { owner: "Administración", lead: 15 },
  "Vehículos · mantenimiento": { owner: "Administración", lead: 7 },
  Proveedores: { owner: "Administración y Finanzas", lead: 5 },
  Contratos: { owner: "Ventas", lead: 3 },
  "Gastos del edificio": { owner: "Administración de edificios", lead: 5 },
  Expensas: { owner: "Administración de edificios", lead: 3 },
  "Mantenimiento y servicios": { owner: "Administración de edificios", lead: 7 },
  Recordatorios: { owner: "Dirección", lead: 1 },
};

/**
 * Naturaleza financiera de un vencimiento. Solo "Deuda" (aprobada) y "Estimado" (monto informado, aún no liquidado)
 * entran en los pagos previstos de caja; un "Recordatorio" no es dinero. "Cobro condicional" (contrato sin firmar) no se
 * proyecta como ingreso. Los vencimientos del edificio pertenecen a otra administración.
 */
export type DueNature = "Cobro" | "Cobro condicional" | "Deuda" | "Estimado" | "Recordatorio" | "Edificio";
export function dueNature(d: Pick<DueItem, "cat" | "amount" | "finalized">): DueNature {
  if (d.cat === "Cuotas de clientes") return "Cobro";
  if (d.cat === "Contratos") return "Cobro condicional";
  if (d.cat === "Proveedores") return "Deuda";
  if (d.cat === "Impuestos" && d.finalized) return "Deuda";
  if (d.cat === "Impuestos" || d.cat.startsWith("Vehículos")) return d.amount ? "Estimado" : "Recordatorio";
  if (d.cat === "Recordatorios") return "Recordatorio";
  return "Edificio";
}
export const isCompanyPayable = (d: Pick<DueItem, "cat" | "amount" | "finalized">) => dueNature(d) === "Deuda" || dueNature(d) === "Estimado";

export const dayDiff = (iso: string, from = SNAPSHOT) =>
  Math.round((Date.parse(iso + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86400000);
export function bucketOfDue(d: Pick<DueItem, "due">, today = SNAPSHOT): DueBucket {
  const n = dayDiff(d.due, today);
  if (n < 0) return "Vencidos";
  if (n === 0) return "Hoy";
  if (n <= 7) return "Próximos 7 días";
  if (n <= 30) return "Próximos 30 días";
  return "Más adelante";
}

/** Todos los vencimientos pendientes (y los marcados como realizados) con los ajustes del usuario aplicados. */
export function dueItems(s: EnterpriseState, horizon = 120, includeCompleted = false): DueItem[] {
  const out: Omit<DueItem, "owner" | "lead" | "edited">[] = [];
  const meta: Record<string, DueMeta> = (s.taxes ?? seedTaxes).meta;
  const limit = (iso: string) => dayDiff(iso) <= horizon;

  // Cuotas, anticipos y pagos intermedios de clientes (cada uno en la moneda de su contrato)
  const buyer = new Map(customerList(s).map((c) => [c.id, c.name]));
  for (const r of paymentRows(s)) {
    if ((!includeCompleted && r.remaining <= 0) || !limit(r.due)) continue;
    const u = unitById(r.customerId);
    out.push({
      id: `CLI:${r.id}`,
      cat: "Cuotas de clientes",
      title: `${r.label} · Depto. ${u?.label ?? r.customerId}`,
      detail: `${buyer.get(r.customerId) ?? ""} · ${pname(r.project)} · ${r.status}`,
      due: r.due,
      amount: r.remaining,
      currency: contractCurrency(s, r.customerId),
      href: `/clientes/?abrir=customer:${encodeURIComponent(r.customerId)}`,
      project: r.project,
      contractId: r.customerId,
      done: r.remaining <= 0,
    });
  }
  // Impuestos (fechas de ejemplo definidas por el usuario)
  for (const t of (s.taxes ?? seedTaxes).items)
    out.push({ id: `IMP:${t.id}`, cat: "Impuestos", title: t.name, detail: `${t.authority} · período ${t.period} · fecha de ejemplo`, due: t.due, amount: t.final ?? t.amount, finalized: t.final !== undefined, currency: t.currency ?? "PYG", href: `/impuestos/?abrir=tax:${t.id}`, project: t.project, done: t.status !== "Pendiente" });
  // Vehículos
  const fleet = s.fleet ?? seedFleet;
  for (const o of fleet.obligations) {
    if ((!includeCompleted && o.status !== "Abierto") || !limit(o.due)) continue;
    const v = fleet.vehicles.find((x) => x.id === o.vehicleId);
    const cat: DueCategory = o.kind === "Patente municipal" ? "Vehículos · patente" : o.kind === "Seguro" ? "Vehículos · seguro" : "Vehículos · mantenimiento";
    out.push({ id: `VEH:${o.id}`, cat, title: `${o.kind} · ${v?.plate ?? o.vehicleId}`, detail: `${v ? `${v.brand} ${v.model}` : ""}${o.provider ? ` · ${o.provider}` : ""}`, due: o.due, amount: o.amount, currency: "PYG", href: `/vehiculos/?abrir=vehicle:${o.vehicleId}&islem=${encodeURIComponent(o.kind)}`, project: v?.project, done: o.status !== "Abierto" });
  }
  // Proveedores: certificados y compras aprobados pendientes de pago
  for (const r of requestList(s)) {
    const status = requestStatus(s, r);
    if ((status !== "Aprobado" && !(includeCompleted && status === "Pagada")) || !limit(r.due)) continue;
    out.push({ id: `PRV:${r.id}`, cat: "Proveedores", title: `${r.id} · ${r.company}`, detail: `${r.type} · ${r.name}`, due: r.due, amount: requestRemaining(s, r), currency: curOf(r, "PYG"), href: `/${r.type === "Compra" ? "compras" : r.type === "Gasto de obra" ? "presupuestos" : "certificaciones"}/?abrir=request:${r.id}`, project: r.project, done: status === "Pagada" });
  }
  // Contratos: anticipos y firmas pendientes
  for (const d of s.drafts) {
    const due = d.plan?.deposits[0]?.due ?? d.depositDue;
    if (!due) continue;
    out.push({ id: `CTR:${d.id}`, cat: "Contratos", title: `Firma y anticipo · Depto. ${unitById(d.id)?.label ?? d.unit}`, detail: `${d.name} · ${s.contractMeta[d.id]?.status ?? "Borrador"}`, due, amount: d.depositExpected, currency: curOf(d), href: `/contratos/?abrir=draft:${d.id}`, project: d.project, done: false });
  }
  // Edificio: servicios, gastos comunes impagos, expensas y mantenimiento
  const b = s.buildings ?? seedBuildings;
  for (const v of b.services)
    out.push({ id: `SVC:${v.id}`, cat: "Gastos del edificio", title: v.name, detail: `${v.provider} · simulación`, due: v.due, amount: v.amount, currency: "PYG", href: `/edificios/?tab=servicios&abrir=service:${v.id}`, project: "luzzo", done: v.status === "Pagado" });
  for (const e of b.expenses.filter((x) => includeCompleted || !x.paid))
    out.push({ id: `GC:${e.id}`, cat: "Gastos del edificio", title: e.concept, detail: `${e.provider} · simulación`, due: e.date, amount: e.amount, currency: "PYG", href: `/edificios/?tab=gastos&abrir=bexpense:${e.id}`, project: "luzzo", done: e.paid });
  const periods = [...new Set(b.fees.map((f) => f.period))];
  for (const p of periods) {
    const fs = b.fees.filter((f) => f.period === p);
    const open = fs.filter((f) => feeBalance(b, f) > 0);
    if (!open.length && !includeCompleted) continue;
    out.push({ id: `EXP:${p}`, cat: "Expensas", title: `Expensas ${p.slice(5)}/${p.slice(0, 4)} · ${open.length} unidades con saldo`, detail: "Consorcio LUZZO · simulación", due: (open[0] ?? fs[0]).due, amount: fs.reduce((a, f) => a + feeBalance(b, f), 0), currency: "PYG", href: `/edificios/?tab=expensas#expensas-${p}`, project: "luzzo", done: !open.length });
  }
  for (const o of b.orders.filter((x) => includeCompleted || x.status !== "Resuelto"))
    out.push({ id: `OT:${o.id}`, cat: "Mantenimiento y servicios", title: o.title, detail: `${o.area} · ${o.provider} · simulación`, due: o.due, amount: o.cost, currency: "PYG", href: `/edificios/?tab=mantenimiento&abrir=order:${o.id}`, project: "luzzo", done: o.status === "Resuelto" });
  // Recordatorios
  for (const r of s.reminders)
    out.push({ id: `REM:${r.id}`, cat: "Recordatorios", title: r.title, detail: r.project === "all" ? "General" : pname(r.project), due: r.due, time: r.time, repeat: r.repeat, href: `/vencimientos/?abrir=REM:${encodeURIComponent(r.id)}`, project: r.project === "all" ? undefined : r.project, done: r.done });

  return out
    .map((x) => {
      const m = meta[x.id] ?? {};
      const d = DEFAULTS[x.cat];
      const reminder = x.cat === "Recordatorios" ? s.reminders.find((r) => `REM:${r.id}` === x.id) : undefined;
      const owner = m.owner ?? (reminder ? reminder.owner ?? "" : d.owner);
      return { ...x, due: m.due ?? x.due, owner, lead: m.lead ?? reminder?.lead ?? d.lead, done: x.done || !!m.done, edited: !!(m.due || m.owner || m.lead !== undefined) };
    })
    .sort((a, b2) => a.due.localeCompare(b2.due) || (a.time ?? "").localeCompare(b2.time ?? "") || a.cat.localeCompare(b2.cat));
}

export function isDueAlert(item: DueItem, today = SNAPSHOT, time = operatingTime.slice(11)) {
  const days = dayDiff(item.due, today);
  return !item.done && (days < item.lead || (days === item.lead && (!item.time || time >= item.time)));
}

export function dueSummary(items: DueItem[], today = SNAPSHOT) {
  const open = items.filter((x) => !x.done);
  const by = (b: DueBucket) => open.filter((x) => bucketOfDue(x, today) === b);
  return {
    open,
    overdue: by("Vencidos"),
    today: by("Hoy"),
    week: by("Próximos 7 días"),
    month: by("Próximos 30 días"),
    later: by("Más adelante"),
    /** Avisos activos: vencidos + los que entraron en su período de aviso. */
    alerts: open.filter((x) => isDueAlert(x, today)),
  };
}
/** Suma por moneda (nunca mezcla monedas). */
export function totalsByCurrency(items: DueItem[]) {
  const t: Partial<Record<Currency, number>> = {};
  for (const x of items) if (x.amount && x.currency) t[x.currency] = (t[x.currency] ?? 0) + x.amount;
  return t;
}
