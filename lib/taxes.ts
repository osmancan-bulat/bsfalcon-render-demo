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
};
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
  | { type: "tax-done"; id: string; amount?: number; date?: string; account?: string; actor?: unknown }
  | { type: "due-meta"; id: string; meta: DueMeta };

const iso = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
export function applyTax(s: TaxState, a: TaxAction): { next: TaxState; message: string; entity: string } {
  if (a.type === "tax-create") {
    const r = a.record;
    if (!r.name.trim()) throw Error("El nombre de la obligación es obligatorio.");
    if (!iso(r.due)) throw Error("Fecha de vencimiento no válida.");
    if (r.amount !== undefined && (!Number.isFinite(r.amount) || r.amount < 0)) throw Error("Monto no válido.");
    let n = s.items.length + 1;
    while (s.items.some((x) => x.id === `IMP-${String(n).padStart(3, "0")}`)) n++;
    const id = `IMP-${String(n).padStart(3, "0")}`;
    const item: TaxItem = { ...r, id, name: r.name.trim(), status: "Pendiente", note: r.note?.trim() || NOTE };
    return { next: { ...s, items: [...s.items, item] }, message: `Obligación agregada: ${item.name}`, entity: id };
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
