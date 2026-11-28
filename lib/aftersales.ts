// Entregas y postventa (Grupo Capitel Urbano · demo): proceso de entrega y escrituración, reclamos y consultas.
// Los pasos son un flujo de trabajo general para venta en pozo en Paraguay; no constituyen asesoramiento legal.
// LUZZO está en obra: en el escenario inicial ninguna unidad fue entregada. Todos los registros son DE DEMOSTRACIÓN.
// No se envían correos, SMS ni WhatsApp.

export const HANDOVER_STEPS = [
  { key: "saldo", title: "Control de saldo", detail: "Saldo contra entrega cobrado o financiación aprobada" },
  { key: "inspeccion", title: "Inspección con el comprador", detail: "Recorrida y lista de observaciones" },
  { key: "llaves", title: "Entrega de llaves", detail: "Acta de entrega y lectura de medidores" },
  { key: "escritura", title: "Escrituración", detail: "Escribanía · régimen de propiedad horizontal" },
  { key: "administracion", title: "Alta en administración del edificio", detail: "Propietario y unidad en el consorcio" },
] as const;
export type StepKey = (typeof HANDOVER_STEPS)[number]["key"];
export type TicketCategory = "Consulta de obra" | "Cambio de terminaciones" | "Documentación / escritura" | "Cesión o reventa" | "Garantía y reparaciones" | "Administración del edificio";
export const TICKET_CATEGORIES: TicketCategory[] = ["Consulta de obra", "Cambio de terminaciones", "Documentación / escritura", "Cesión o reventa", "Garantía y reparaciones", "Administración del edificio"];
export type Ticket = {
  id: string;
  unitId: string;
  project: string;
  category: TicketCategory;
  title: string;
  opened: string;
  status: "Abierto" | "En proceso" | "Resuelto";
  priority: "Normal" | "Alta";
  notes: { date: string; text: string }[];
  closed?: string;
};
export type AftersalesState = {
  /** Unidad → pasos completados y sus fechas. */
  handover: Record<string, Partial<Record<StepKey, string>>>;
  tickets: Ticket[];
};

export const seedAftersales: AftersalesState = {
  // LUZZO en obra: solo un control de saldo anticipado de ejemplo
  handover: { "luzzo-1": { saldo: "2026-11-02" } },
  tickets: [
    { id: "PV-001", unitId: "luzzo-4", project: "luzzo", category: "Consulta de obra", title: "Consulta sobre el avance de la estructura y fecha estimada de entrega", opened: "2026-11-11", status: "En proceso", priority: "Normal", notes: [{ date: "2026-11-12", text: "Se enviará el informe mensual de obra (demo: no se envía)" }] },
    { id: "PV-002", unitId: "luzzo-7", project: "luzzo", category: "Cambio de terminaciones", title: "Solicita cambio de revestimiento en baño principal", opened: "2026-11-05", status: "Abierto", priority: "Normal", notes: [] },
    { id: "PV-003", unitId: "luzzo-12", project: "luzzo", category: "Documentación / escritura", title: "Constancia de saldo para trámite de crédito bancario", opened: "2026-11-09", status: "En proceso", priority: "Alta", notes: [{ date: "2026-11-10", text: "Estado de cuenta preparado por Administración" }] },
    { id: "PV-004", unitId: "luzzo-21", project: "luzzo", category: "Cesión o reventa", title: "Consulta por cesión del boleto de compraventa a un familiar", opened: "2026-10-28", status: "Abierto", priority: "Normal", notes: [] },
    { id: "PV-005", unitId: "luzzo-2", project: "luzzo", category: "Documentación / escritura", title: "Copia del contrato firmado", opened: "2026-10-14", status: "Resuelto", priority: "Normal", notes: [{ date: "2026-10-15", text: "Copia entregada en oficina" }], closed: "2026-10-15" },
  ],
};

/** Unidad entregada = llaves entregadas. */
export const isDelivered = (a: AftersalesState | undefined, unitId: string) => !!a?.handover[unitId]?.llaves;
export const handoverProgress = (a: AftersalesState | undefined, unitId: string) => {
  const h = a?.handover[unitId] ?? {};
  const doneCount = HANDOVER_STEPS.filter((s) => h[s.key]).length;
  const next = HANDOVER_STEPS.find((s) => !h[s.key]);
  return { done: doneCount, total: HANDOVER_STEPS.length, next, steps: HANDOVER_STEPS.map((s) => ({ ...s, date: h[s.key] })) };
};

export type AftersalesAction =
  | { type: "handover-step"; unit: string; key: StepKey; date: string | null }
  | { type: "ticket-create"; record: Omit<Ticket, "id" | "status" | "notes" | "closed"> & { note?: string } }
  | { type: "ticket-update"; id: string; status: Ticket["status"]; note?: string; date: string };

/** Aplica una operación de postventa; quien llama indica si la unidad está vendida (sold). */
export function applyAftersales(a: AftersalesState, act: AftersalesAction, sold: (unitId: string) => boolean): { next: AftersalesState; message: string; entity: string } {
  const iso = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  if (act.type === "handover-step") {
    if (!sold(act.unit)) throw Error("El proceso de entrega solo se sigue para unidades vendidas.");
    const step = HANDOVER_STEPS.find((s) => s.key === act.key);
    if (!step) throw Error("Paso del proceso no encontrado.");
    if (act.key === "administracion") throw Error("El alta en administración se realiza desde Administración de edificios › Transferir unidad.");
    const cur = { ...(a.handover[act.unit] ?? {}) };
    if (act.date === null) {
      if (cur[HANDOVER_STEPS[HANDOVER_STEPS.indexOf(step) + 1]?.key as StepKey])
        throw Error("El paso siguiente ya está completo; primero deshaga el paso siguiente.");
      delete cur[act.key];
    } else {
      if (!iso(act.date)) throw Error("Fecha no válida.");
      const idx = HANDOVER_STEPS.indexOf(step);
      if (idx > 0 && !cur[HANDOVER_STEPS[idx - 1].key]) throw Error(`Primero debe completarse el paso “${HANDOVER_STEPS[idx - 1].title}”.`);
      cur[act.key] = act.date;
    }
    return {
      next: { ...a, handover: { ...a.handover, [act.unit]: cur } },
      message: act.date === null ? `${step.title}: deshecho` : `${step.title}: completado${act.key === "llaves" ? " · unidad entregada" : ""}`,
      entity: act.unit,
    };
  }
  if (act.type === "ticket-create") {
    const r = act.record;
    if (!r.title.trim()) throw Error("La descripción del reclamo es obligatoria.");
    if (!sold(r.unitId)) throw Error("Los reclamos solo se abren para unidades vendidas.");
    if (!iso(r.opened)) throw Error("Fecha no válida.");
    let n = a.tickets.length + 1;
    while (a.tickets.some((t) => t.id === `PV-${String(n).padStart(3, "0")}`)) n++;
    const id = `PV-${String(n).padStart(3, "0")}`;
    const t: Ticket = { id, unitId: r.unitId, project: r.project, category: r.category, title: r.title.trim(), opened: r.opened, priority: r.priority, status: "Abierto", notes: r.note?.trim() ? [{ date: r.opened, text: r.note.trim() }] : [] };
    return { next: { ...a, tickets: [t, ...a.tickets] }, message: `Reclamo abierto: ${t.title}`, entity: id };
  }
  const t = a.tickets.find((x) => x.id === act.id);
  if (!t) throw Error("Reclamo no encontrado.");
  if (!iso(act.date)) throw Error("Fecha no válida.");
  if (t.status === act.status && !act.note?.trim()) throw Error("No hay cambios.");
  const nt: Ticket = {
    ...t,
    status: act.status,
    closed: act.status === "Resuelto" ? act.date : undefined,
    notes: act.note?.trim() ? [...t.notes, { date: act.date, text: act.note.trim() }] : t.notes,
  };
  return { next: { ...a, tickets: a.tickets.map((x) => (x.id === t.id ? nt : x)) }, message: `Reclamo ${t.id}: ${act.status}`, entity: t.id };
}

/** Marca el alta en administración (lo usa la transferencia controlada a Administración de edificios). */
export function markAdministration(a: AftersalesState, unitId: string, date: string): AftersalesState {
  return { ...a, handover: { ...a.handover, [unitId]: { ...(a.handover[unitId] ?? {}), administracion: date } } };
}
