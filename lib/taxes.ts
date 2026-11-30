// Obligaciones tributarias y ajustes del Centro de Vencimientos (Grupo Capitel Urbano · demo).
// IMPORTANTE: no se cargaron fechas oficiales del calendario de la DNIT, del IPS ni de la municipalidad.
// Las fechas y montos son EJEMPLOS editables; el contador de la empresa debe definir cada vencimiento
// (en Paraguay muchos vencimientos dependen de la terminación del RUC).

export type TaxItem = {
  id: string;
  name: string;
  authority: string;
  period: string;
  due: string;
  /** Monto estimado (PYG), opcional. */
  amount?: number;
  status: "Pendiente" | "Presentado y pagado";
  note: string;
  /** Proyecto al que corresponde (impuestos del terreno de un proyecto); vacío = de la empresa. */
  project?: string;
  /** Etapa 12: moneda (por defecto PYG), monto liquidado por el contador (si falta, el monto es estimado), repetición y responsables. */
  currency?: "USD" | "PYG";
  final?: number;
  recurrence?: Recurrence;
  owner?: string;
  accountant?: string;
};
export type Recurrence = "Mensual" | "Trimestral" | "Anual";
export const RECURRENCES: Recurrence[] = ["Mensual", "Trimestral", "Anual"];
/** Monto a pagar: el liquidado si existe; si no, el estimado. */
export const taxDue = (t: TaxItem) => t.final ?? t.amount ?? 0;
const addMonths = (iso: string, n: number) => {
  const d = new Date(Date.parse(iso + "T00:00:00Z"));
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
};
/** Próxima ocurrencia de una obligación repetitiva (mismo nombre base, período y vencimiento siguientes). */
export function nextOccurrence(t: TaxItem): Pick<TaxItem, "period" | "due"> | null {
  if (!t.recurrence) return null;
  const step = t.recurrence === "Mensual" ? 1 : t.recurrence === "Trimestral" ? 3 : 12;
  let period = t.period;
  if (/^\d{4}-\d{2}$/.test(t.period)) period = addMonths(`${t.period}-01`, step).slice(0, 7);
  else if (/^\d{4}$/.test(t.period)) period = String(Number(t.period) + Math.max(1, step / 12));
  else if (/^\d{4}-T[1-4]$/.test(t.period)) { const y = Number(t.period.slice(0, 4)), q = Number(t.period.slice(6)); period = q === 4 ? `${y + 1}-T1` : `${y}-T${q + 1}`; }
  return { period, due: addMonths(t.due, step) };
}
export const seriesKey = (t: Pick<TaxItem, "name" | "authority">) => `${t.authority}|${t.name.replace(/\s*\((enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\)\s*$/i, "").trim().toLowerCase()}`;
/** Ajustes editables de cualquier vencimiento: fecha, responsable, días de aviso, realizado. */
export type DueMeta = { due?: string; owner?: string; lead?: number; done?: boolean };
export type TaxState = { items: TaxItem[]; meta: Record<string, DueMeta> };

const NOTE = "Fecha de ejemplo: definir con el contador según el calendario oficial vigente.";
export const seedTaxes: TaxState = {
  items: [
    { id: "IMP-001", name: "IVA · liquidación mensual (octubre)", authority: "DNIT", period: "2026-10", due: "2026-11-19", amount: 96000000, status: "Pendiente", note: NOTE },
    { id: "IMP-002", name: "Retenciones a proveedores (octubre)", authority: "DNIT", period: "2026-10", due: "2026-11-19", amount: 14500000, status: "Pendiente", note: NOTE },
    { id: "IMP-003", name: "Aporte obrero-patronal (octubre)", authority: "IPS", period: "2026-10", due: "2026-11-30", amount: 38200000, status: "Pendiente", note: NOTE },
    { id: "IMP-004", name: "Impuesto inmobiliario · terreno LUZZO", authority: "Municipalidad de Ciudad del Este", period: "2026", due: "2026-12-31", amount: 8700000, status: "Pendiente", note: NOTE, project: "luzzo" },
    { id: "IMP-005", name: "IVA · liquidación mensual (septiembre)", authority: "DNIT", period: "2026-09", due: "2026-10-19", amount: 88000000, status: "Presentado y pagado", note: NOTE },
    { id: "IMP-006", name: "IRE · anticipo (ejemplo)", authority: "DNIT", period: "2026", due: "2026-11-12", amount: 52000000, status: "Pendiente", note: NOTE },
  ],
  meta: {},
};

export type TaxAction =
  | { type: "tax-create"; record: Omit<TaxItem, "id" | "status" | "note"> & { note?: string } }
  | { type: "tax-final"; id: string; amount: number; note?: string; actor?: unknown }
  | { type: "tax-update"; id: string; patch: Partial<Pick<TaxItem, "owner" | "accountant" | "recurrence" | "project">>; actor?: unknown }
  | { type: "tax-done"; id: string; amount?: number; date?: string; account?: string; actor?: unknown }
  | { type: "due-meta"; id: string; meta: DueMeta };

const iso = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
export function applyTax(s: TaxState, a: TaxAction): { next: TaxState; message: string; entity: string } {
  if (a.type === "tax-create") {
    const r = a.record;
    if (!r.name.trim()) throw Error("El nombre de la obligación es obligatorio.");
    if (!iso(r.due)) throw Error("Fecha de vencimiento no válida.");
    if (r.amount !== undefined && (!Number.isFinite(r.amount) || r.amount < 0)) throw Error("Monto no válido.");
    if (r.currency && r.currency !== "USD" && r.currency !== "PYG") throw Error("Moneda no válida.");
    if (s.items.some((x) => seriesKey(x) === seriesKey(r) && x.period === r.period)) throw Error("Esa obligación ya existe para ese período: no se duplica.");
    let n = s.items.length + 1;
    while (s.items.some((x) => x.id === `IMP-${String(n).padStart(3, "0")}`)) n++;
    const id = `IMP-${String(n).padStart(3, "0")}`;
    const item: TaxItem = { ...r, id, name: r.name.trim(), status: "Pendiente", note: r.note?.trim() || NOTE };
    return { next: { ...s, items: [...s.items, item] }, message: `Obligación agregada: ${item.name}`, entity: id };
  }
  if (a.type === "tax-final") {
    const t = s.items.find((x) => x.id === a.id);
    if (!t) throw Error("Obligación no encontrada.");
    if (t.status !== "Pendiente") throw Error("La obligación ya está pagada.");
    if (!Number.isFinite(a.amount) || a.amount < 0 || ((t.currency ?? "PYG") === "PYG" && !Number.isInteger(a.amount))) throw Error("Monto liquidado no válido.");
    return { next: { ...s, items: s.items.map((x) => (x.id === t.id ? { ...x, final: a.amount, ...(a.note?.trim() ? { note: a.note.trim() } : {}) } : x)) }, message: `${t.name}: monto liquidado cargado (deja de ser estimado)`, entity: t.id };
  }
  if (a.type === "tax-update") {
    const t = s.items.find((x) => x.id === a.id);
    if (!t) throw Error("Obligación no encontrada.");
    const p = a.patch;
    if (p.recurrence && !RECURRENCES.includes(p.recurrence)) throw Error("Repetición no válida.");
    const clean = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "string" ? v.trim() || undefined : v]));
    return { next: { ...s, items: s.items.map((x) => (x.id === t.id ? { ...x, ...clean } : x)) }, message: `${t.name}: datos actualizados`, entity: t.id };
  }
  if (a.type === "tax-done") {
    const t = s.items.find((x) => x.id === a.id);
    if (!t) throw Error("Obligación no encontrada.");
    if (t.status !== "Pendiente") throw Error("La obligación ya figura como presentada.");
    return { next: { ...s, items: s.items.map((x) => (x.id === t.id ? { ...x, status: "Presentado y pagado" } : x)) }, message: `${t.name}: presentado y pagado`, entity: t.id };
  }
  const m = a.meta;
  if (m.due !== undefined && !iso(m.due)) throw Error("Fecha no válida.");
  if (m.lead !== undefined && (!Number.isInteger(m.lead) || m.lead < 0 || m.lead > 90)) throw Error("Los días de aviso deben estar entre 0 y 90.");
  const prev = s.meta[a.id] ?? {};
  return { next: { ...s, meta: { ...s.meta, [a.id]: { ...prev, ...m } } }, message: "Vencimiento actualizado", entity: a.id };
}
