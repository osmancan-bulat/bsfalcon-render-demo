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
export type TicketCategory = "Consulta de obra" | "Cambio de terminaciones" | "Documentación / escritura" | "Cesión o reventa" | "Garantía y reparaciones" | "Administración del edificio" | "Observación de entrega";
export const TICKET_CATEGORIES: TicketCategory[] = ["Observación de entrega", "Garantía y reparaciones", "Consulta de obra", "Cambio de terminaciones", "Documentación / escritura", "Cesión o reventa", "Administración del edificio"];
/** Categorías técnicas: las puede gestionar la dirección de obra (sin datos comerciales ni financieros). */
export const TECHNICAL: TicketCategory[] = ["Observación de entrega", "Garantía y reparaciones", "Consulta de obra"];
export type TicketStatus = "Abierto" | "En proceso" | "Espera de conformidad" | "Resuelto";
export const TICKET_STATUSES: TicketStatus[] = ["Abierto", "En proceso", "Espera de conformidad", "Resuelto"];
export type TicketPriority = "Baja" | "Normal" | "Alta" | "Urgente";
export type Ticket = {
  id: string;
  unitId: string;
  project: string;
  category: TicketCategory;
  title: string;
  opened: string;
  status: TicketStatus;
  priority: TicketPriority;
  notes: { date: string; text: string; by?: string }[];
  closed?: string;
  /** Etapa 11: responsable interno, contratista, fecha comprometida, origen y si impide la entrega. */
  assignee?: string;
  contractor?: string;
  due?: string;
  origin?: "Inspección" | "Cliente" | "Oficina";
  blocking?: boolean;
  /** Ítem del checklist que la originó. */
  checkItem?: string;
};

/* ---------------- Etapa 11 · checklist, datos de la entrega y garantías (todo editable por la empresa) ---------------- */
export type ChecklistItem = { id: string; group: string; label: string };
export const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: "el-1", group: "Electricidad", label: "Tablero, llaves y tomacorrientes funcionando" },
  { id: "el-2", group: "Electricidad", label: "Iluminación y portero eléctrico" },
  { id: "ag-1", group: "Agua y sanitarios", label: "Agua fría y caliente en todos los puntos" },
  { id: "ag-2", group: "Agua y sanitarios", label: "Desagües sin pérdidas" },
  { id: "ab-1", group: "Aberturas", label: "Puertas: apertura, cierre y cerraduras" },
  { id: "ab-2", group: "Aberturas", label: "Ventanas y vidrios sin daños" },
  { id: "pi-1", group: "Pisos, paredes y techos", label: "Pisos sin fisuras ni piezas sueltas" },
  { id: "pi-2", group: "Pisos, paredes y techos", label: "Pintura y terminaciones de paredes y cielorrasos" },
  { id: "co-1", group: "Cocina", label: "Mesada, bacha, grifería y muebles" },
  { id: "ba-1", group: "Baños", label: "Sanitarios, grifería y revestimientos" },
  { id: "me-1", group: "Medidores", label: "Lectura de medidores registrada" },
  { id: "ll-1", group: "Llaves y accesos", label: "Llaves, tarjetas y controles entregados" },
  { id: "cg-1", group: "Cochera", label: "Cochera asignada entregada" },
  { id: "fo-1", group: "Registro", label: "Fotos del estado de la unidad cargadas" },
];
export type CheckStatus = "Pendiente" | "Conforme" | "Observado" | "No aplica";
export type UnitCheck = { status: CheckStatus; responsible?: string; note?: string; date?: string; by?: string };
export type HandoverMeta = {
  planned?: string;
  appointment?: { date: string; time: string; note?: string };
  responsible?: string;
  meters?: { electricidad?: string; agua?: string; gas?: string };
  keys?: { item: string; qty: number }[];
  parkingDelivered?: string;
  history?: { date: string; text: string; by: string }[];
  /** Aprobación técnica de la unidad (dirección de obra): independiente del avance general del proyecto. */
  techApproval?: { date: string; by: string };
  /** Control financiero (cobranzas): saldo de entrega cobrado o financiación aprobada, sin cuotas vencidas. */
  financeCheck?: { date: string; by: string; note?: string };
  /** Acta congelada al entregar las llaves: no cambia si después se modifican datos del cliente o de la unidad. */
  acta?: ActaSnapshot;
};
export type ActaSnapshot = {
  generatedAt: string;
  date: string;
  project: string;
  unit: string;
  buyer: string;
  contract: string;
  currency: string;
  parkings: string[];
  parkingDelivered?: string;
  responsible?: string;
  meters?: HandoverMeta["meters"];
  keys?: HandoverMeta["keys"];
  checks: { group: string; label: string; status: string; note?: string }[];
  observations: { id: string; title: string; status: string; closed?: string }[];
  by: string;
};
/** Garantía por categoría: meses desde la entrega de llaves. La define la empresa según sus contratos (sin valores por defecto). */
export type WarrantyRule = { category: string; months: number; note: string };
export type AftersalesState = {
  /** Unidad → pasos completados y sus fechas. */
  handover: Record<string, Partial<Record<StepKey, string>>>;
  tickets: Ticket[];
  checklist?: ChecklistItem[];
  checks?: Record<string, Record<string, UnitCheck>>;
  meta?: Record<string, HandoverMeta>;
  warranty?: WarrantyRule[];
};
export const checklistOf = (a: AftersalesState | undefined) => a?.checklist ?? DEFAULT_CHECKLIST;
/** Pendientes del checklist (sin revisar u observados) de una unidad. */
export function checklistGaps(a: AftersalesState | undefined, unitId: string) {
  const items = checklistOf(a);
  const c = a?.checks?.[unitId] ?? {};
  return { pending: items.filter((i) => !c[i.id] || c[i.id].status === "Pendiente"), observed: items.filter((i) => c[i.id]?.status === "Observado"), total: items.length };
}
/** Lo técnico que falta en la unidad (checklist, observaciones, medidores, llaves, cochera). */
export function technicalGaps(a: AftersalesState | undefined, unitId: string, parkings: string[]) {
  const out: string[] = [];
  const g = checklistGaps(a, unitId);
  const blocking = (a?.tickets ?? []).filter((t) => t.unitId === unitId && t.blocking && t.status !== "Resuelto");
  const m = a?.meta?.[unitId] ?? {};
  if (blocking.length) out.push(`${blocking.length} observación(es) abiertas (${blocking.map((t) => t.id).join(", ")})`);
  if (g.pending.length || g.observed.length) out.push(`checklist incompleto (${g.pending.length} sin revisar, ${g.observed.length} observados)`);
  if (!m.meters || !Object.values(m.meters).some(Boolean)) out.push("falta la lectura de medidores");
  if (!m.keys?.length) out.push("falta la lista de llaves y dispositivos entregados");
  if (parkings.length && !m.parkingDelivered) out.push("falta registrar la entrega de la cochera");
  return out;
}
export const openBlocking = (a: AftersalesState | undefined, unitId: string) => (a?.tickets ?? []).filter((t) => t.unitId === unitId && t.blocking && t.status !== "Resuelto");
/** Vigencia de la garantía de un reclamo según la regla de su categoría y la fecha de entrega de llaves. */
export function warrantyFor(a: AftersalesState | undefined, t: Pick<Ticket, "category" | "unitId">, on: string) {
  const rule = (a?.warranty ?? []).find((w) => w.category === t.category);
  const delivered = a?.handover[t.unitId]?.llaves;
  if (!rule) return { state: "Sin regla" as const, until: null, rule: null };
  if (!delivered) return { state: "Sin entrega" as const, until: null, rule };
  const d = new Date(Date.parse(delivered + "T00:00:00Z"));
  d.setUTCMonth(d.getUTCMonth() + rule.months);
  const until = d.toISOString().slice(0, 10);
  return { state: on <= until ? ("Vigente" as const) : ("Vencida" as const), until, rule };
}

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
  | { type: "ticket-update"; id: string; status: Ticket["status"]; note?: string; date: string; assignee?: string; contractor?: string; due?: string; priority?: TicketPriority }
  | { type: "ticket-work"; id: string; status: Ticket["status"]; note?: string; date: string; assignee?: string; contractor?: string; due?: string }
  | { type: "handover-plan"; unit: string; planned?: string; responsible?: string; appointment?: { date: string; time: string; note?: string } | null }
  | { type: "handover-check"; unit: string; item: string; status: CheckStatus; responsible?: string; note?: string; date: string; defect?: boolean }
  | { type: "handover-record"; unit: string; meters?: HandoverMeta["meters"]; keys?: HandoverMeta["keys"]; parkingDelivered?: string | null }
  | { type: "checklist-set"; items: ChecklistItem[] }
  | { type: "warranty-set"; rules: WarrantyRule[] }
  | { type: "handover-saldo"; unit: string; date: string | null; note?: string }
  | { type: "handover-tech"; unit: string; approve: boolean; date: string };
export type AftersalesCtx = {
  sold: (unitId: string) => boolean; who: string; today: string; strict: boolean; parkings: (unitId: string) => string[];
  /** Vencido impago del contrato (para el control financiero) y datos para congelar el acta. */
  overdue?: (unitId: string) => number;
  snapshot?: (unitId: string) => Pick<ActaSnapshot, "project" | "unit" | "buyer" | "contract" | "currency">;
};

/** Aplica una operación de postventa; quien llama indica si la unidad está vendida (sold). */
export function applyAftersales(a: AftersalesState, act: AftersalesAction, ctxOrSold: AftersalesCtx | ((unitId: string) => boolean)): { next: AftersalesState; message: string; entity: string } {
  const ctx: AftersalesCtx = typeof ctxOrSold === "function" ? { sold: ctxOrSold, who: "Sistema", today: "2026-11-15", strict: false, parkings: () => [] } : ctxOrSold;
  const sold = ctx.sold;
  const iso = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const meta = (u: string) => a.meta?.[u] ?? {};
  const log = (u: string, text: string): HandoverMeta => ({ ...meta(u), history: [...(meta(u).history ?? []), { date: ctx.today, text, by: ctx.who }] });
  if (act.type === "checklist-set") {
    const ids = new Set<string>();
    for (const i of act.items) {
      if (!i.id || !i.group.trim() || !i.label.trim()) throw Error("Cada ítem necesita grupo y descripción.");
      if (ids.has(i.id)) throw Error("Ítems repetidos.");
      ids.add(i.id);
    }
    const used = new Set(Object.values(a.checks ?? {}).flatMap((c) => Object.keys(c)));
    const removed = checklistOf(a).filter((i) => !ids.has(i.id) && used.has(i.id));
    if (removed.length) throw Error(`No se puede quitar “${removed[0].label}”: ya tiene revisiones registradas.`);
    return { next: { ...a, checklist: act.items.map((i) => ({ id: i.id, group: i.group.trim(), label: i.label.trim() })) }, message: "Checklist de entrega actualizado", entity: "checklist" };
  }
  if (act.type === "warranty-set") {
    for (const w of act.rules) if (!w.category || !Number.isInteger(w.months) || w.months < 1 || w.months > 240 || !w.note.trim()) throw Error("Cada garantía necesita categoría, meses (1 a 240) y el respaldo del contrato.");
    return { next: { ...a, warranty: act.rules }, message: "Garantías actualizadas (según contratos de la empresa)", entity: "garantias" };
  }
  if (act.type === "handover-saldo" || act.type === "handover-tech") {
    if (!sold(act.unit)) throw Error("El proceso de entrega solo se sigue para unidades vendidas.");
    const cur = { ...(a.handover[act.unit] ?? {}) };
    if (cur.llaves) throw Error("La unidad ya fue entregada.");
    const m: HandoverMeta = { ...meta(act.unit) };
    if (act.type === "handover-saldo") {
      if (act.date === null) {
        if (cur.inspeccion) throw Error("El paso siguiente ya está completo; primero deshaga el paso siguiente.");
        delete cur.saldo;
        delete m.financeCheck;
      } else {
        if (cur.saldo) throw Error("El control de saldo ya está registrado.");
        if (!iso(act.date) || act.date > ctx.today) throw Error("Fecha no válida.");
        const od = ctx.overdue?.(act.unit) ?? 0;
        if (ctx.strict && od > 0) throw Error("El comprador tiene cuotas vencidas: no se puede aprobar el control financiero.");
        cur.saldo = act.date;
        m.financeCheck = { date: act.date, by: ctx.who, ...(act.note?.trim() ? { note: act.note.trim() } : {}) };
      }
      m.history = [...(m.history ?? []), { date: ctx.today, text: act.date ? "Control financiero aprobado" : "Control financiero deshecho", by: ctx.who }];
      return { next: { ...a, handover: { ...a.handover, [act.unit]: cur }, meta: { ...(a.meta ?? {}), [act.unit]: m } }, message: act.date ? "Control financiero aprobado" : "Control financiero deshecho", entity: act.unit };
    }
    if (act.approve) {
      if (m.techApproval) throw Error("La unidad ya tiene la aprobación técnica.");
      const gaps = technicalGaps(a, act.unit, ctx.parkings(act.unit));
      if (gaps.length) throw Error(`No se puede aprobar técnicamente: ${gaps.join("; ")}.`);
      m.techApproval = { date: act.date, by: ctx.who };
    } else delete m.techApproval;
    m.history = [...(m.history ?? []), { date: ctx.today, text: act.approve ? "Aprobación técnica de la unidad" : "Aprobación técnica retirada", by: ctx.who }];
    return { next: { ...a, meta: { ...(a.meta ?? {}), [act.unit]: m } }, message: act.approve ? "Unidad aprobada técnicamente para la entrega" : "Aprobación técnica retirada", entity: act.unit };
  }
  if (act.type === "handover-plan" || act.type === "handover-check" || act.type === "handover-record") {
    if (!sold(act.unit)) throw Error("El proceso de entrega solo se sigue para unidades vendidas.");
    if (a.handover[act.unit]?.llaves && act.type !== "handover-plan") throw Error("La unidad ya fue entregada: registre los problemas como reclamo de postventa.");
    if (act.type === "handover-plan") {
      const m: HandoverMeta = { ...meta(act.unit) };
      if (act.planned !== undefined) { if (act.planned && !iso(act.planned)) throw Error("Fecha planificada no válida."); m.planned = act.planned || undefined; }
      if (act.responsible !== undefined) m.responsible = act.responsible.trim() || undefined;
      if (act.appointment !== undefined) {
        if (act.appointment) {
          if (!iso(act.appointment.date) || !/^\d{2}:\d{2}$/.test(act.appointment.time)) throw Error("Fecha y hora del turno no válidas.");
          if (act.appointment.date < ctx.today) throw Error("El turno no puede ser en el pasado.");
          m.appointment = { date: act.appointment.date, time: act.appointment.time, ...(act.appointment.note?.trim() ? { note: act.appointment.note.trim() } : {}) };
        } else delete m.appointment;
      }
      const text = act.appointment ? `Turno de entrega: ${act.appointment.date} ${act.appointment.time}` : act.appointment === null ? "Turno cancelado" : "Planificación de la entrega actualizada";
      m.history = [...(m.history ?? []), { date: ctx.today, text, by: ctx.who }];
      return { next: { ...a, meta: { ...(a.meta ?? {}), [act.unit]: m } }, message: text, entity: act.unit };
    }
    if (act.type === "handover-check") {
      const item = checklistOf(a).find((i) => i.id === act.item);
      if (!item) throw Error("Ítem del checklist no encontrado.");
      if (!iso(act.date)) throw Error("Fecha no válida.");
      if (act.status === "Observado" && !act.note?.trim()) throw Error("Describa la observación.");
      const cur = a.checks?.[act.unit] ?? {};
      const rec: UnitCheck = { status: act.status, ...(act.responsible?.trim() ? { responsible: act.responsible.trim() } : {}), ...(act.note?.trim() ? { note: act.note.trim() } : {}), date: act.date, by: ctx.who };
      let tickets = a.tickets;
      let extra = "";
      // Una observación puede abrir una observación de entrega que impide entregar hasta resolverla.
      if (act.status === "Observado" && act.defect && !a.tickets.some((t) => t.unitId === act.unit && t.checkItem === item.id && t.status !== "Resuelto")) {
        let n = a.tickets.length + 1;
        while (a.tickets.some((t) => t.id === `PV-${String(n).padStart(3, "0")}`)) n++;
        const id = `PV-${String(n).padStart(3, "0")}`;
        tickets = [{ id, unitId: act.unit, project: act.unit.split("-")[0], category: "Observación de entrega", title: `${item.label}: ${act.note!.trim()}`, opened: act.date, status: "Abierto", priority: "Alta", notes: [], origin: "Inspección", blocking: true, checkItem: item.id, ...(act.responsible?.trim() ? { assignee: act.responsible.trim() } : {}) }, ...a.tickets];
        extra = ` · observación ${id} abierta (impide la entrega)`;
      }
      const mm = meta(act.unit);
      const metaNext = mm.techApproval ? { ...(a.meta ?? {}), [act.unit]: { ...mm, techApproval: undefined, history: [...(mm.history ?? []), { date: ctx.today, text: "Aprobación técnica retirada: cambió el checklist", by: ctx.who }] } } : a.meta;
      return { next: { ...a, tickets, checks: { ...(a.checks ?? {}), [act.unit]: { ...cur, [item.id]: rec } }, ...(metaNext ? { meta: metaNext } : {}) }, message: `${item.group} · ${item.label}: ${act.status}${extra}${mm.techApproval ? " · aprobación técnica retirada" : ""}`, entity: act.unit };
    }
    const m: HandoverMeta = { ...meta(act.unit) };
    if (act.meters) {
      for (const v of Object.values(act.meters)) if (v !== undefined && v !== "" && !/^[0-9A-Za-z.,\- ]{1,30}$/.test(v)) throw Error("Lectura de medidor no válida.");
      m.meters = { ...(m.meters ?? {}), ...Object.fromEntries(Object.entries(act.meters).filter(([, v]) => v !== undefined).map(([k, v]) => [k, (v as string).trim()])) };
    }
    if (act.keys) {
      for (const k of act.keys) if (!k.item.trim() || !Number.isInteger(k.qty) || k.qty < 1) throw Error("Cada llave o dispositivo necesita descripción y cantidad.");
      m.keys = act.keys.map((k) => ({ item: k.item.trim(), qty: k.qty }));
    }
    if (act.parkingDelivered !== undefined) {
      if (act.parkingDelivered && !ctx.parkings(act.unit).length) throw Error("La unidad no tiene cochera asignada.");
      m.parkingDelivered = act.parkingDelivered || undefined;
    }
    m.history = [...(m.history ?? []), { date: ctx.today, text: "Medidores, llaves y cochera actualizados", by: ctx.who }];
    if (m.techApproval) {
      delete m.techApproval;
      m.history.push({ date: ctx.today, text: "Aprobación técnica retirada: cambiaron medidores, llaves o cochera", by: ctx.who });
    }
    return { next: { ...a, meta: { ...(a.meta ?? {}), [act.unit]: m } }, message: "Datos de la entrega guardados", entity: act.unit };
  }
  void log;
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
      if (cur[act.key]) throw Error(act.key === "llaves" ? "La unidad ya fue entregada: no se puede entregar dos veces." : `“${step.title}” ya está completo.`);
      if (ctx.strict && act.key === "saldo") throw Error("El control de saldo lo aprueba Cobranzas (control financiero).");
      const idx = HANDOVER_STEPS.indexOf(step);
      if (idx > 0 && !cur[HANDOVER_STEPS[idx - 1].key]) throw Error(`Primero debe completarse el paso “${HANDOVER_STEPS[idx - 1].title}”.`);
      if (act.key === "llaves" && ctx.strict) {
        // Lo que impide entregar, dicho con claridad (solo en operaciones de usuarios; la carga del sistema no se bloquea).
        if (act.date > ctx.today) throw Error("La entrega no puede tener fecha futura.");
        const gaps = technicalGaps(a, act.unit, ctx.parkings(act.unit));
        if (gaps.length) throw Error(`No se puede entregar: ${gaps[0]}.`);
        if (!meta(act.unit).financeCheck && !cur.saldo) throw Error("No se puede entregar: falta el control financiero de Cobranzas.");
        if (!meta(act.unit).techApproval) throw Error("No se puede entregar: falta la aprobación técnica de la unidad (dirección de obra).");
      }
      cur[act.key] = act.date;
    }
    let m2 = act.date !== null ? log(act.unit, `${step.title}: completado ${act.date}`) : log(act.unit, `${step.title}: deshecho`);
    if (act.key === "llaves" && act.date !== null && ctx.snapshot) {
      // Acta congelada con los datos de hoy.
      const base = ctx.snapshot(act.unit);
      const c = a.checks?.[act.unit] ?? {};
      m2 = { ...m2, acta: { ...base, generatedAt: ctx.today, date: act.date, parkings: ctx.parkings(act.unit), parkingDelivered: m2.parkingDelivered, responsible: m2.responsible, meters: m2.meters, keys: m2.keys, checks: checklistOf(a).map((i) => ({ group: i.group, label: i.label, status: c[i.id]?.status ?? "Sin revisar", ...(c[i.id]?.note ? { note: c[i.id].note } : {}) })), observations: a.tickets.filter((t) => t.unitId === act.unit && (t.category === "Observación de entrega" || t.origin === "Cliente")).map((t) => ({ id: t.id, title: t.title, status: t.status, ...(t.closed ? { closed: t.closed } : {}) })), by: ctx.who } };
    }
    return {
      next: { ...a, handover: { ...a.handover, [act.unit]: cur }, ...(a.meta || ctx.strict || m2.acta ? { meta: { ...(a.meta ?? {}), [act.unit]: m2 } } : {}) },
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
    if (r.due && (!iso(r.due) || r.due < r.opened)) throw Error("La fecha comprometida debe ser posterior a la apertura.");
    if (r.blocking && a.handover[r.unitId]?.llaves) throw Error("La unidad ya fue entregada: registre un reclamo de postventa (no una observación de entrega).");
    const t: Ticket = { id, unitId: r.unitId, project: r.project, category: r.category, title: r.title.trim(), opened: r.opened, priority: r.priority, status: "Abierto", notes: r.note?.trim() ? [{ date: r.opened, text: r.note.trim(), by: ctx.who }] : [], ...(r.assignee?.trim() ? { assignee: r.assignee.trim() } : {}), ...(r.contractor?.trim() ? { contractor: r.contractor.trim() } : {}), ...(r.due ? { due: r.due } : {}), ...(r.origin ? { origin: r.origin } : {}), ...(r.blocking ? { blocking: true } : {}) };
    return { next: { ...a, tickets: [t, ...a.tickets] }, message: `Reclamo abierto: ${t.title}`, entity: id };
  }
  const t = a.tickets.find((x) => x.id === act.id);
  if (!t) throw Error("Reclamo no encontrado.");
  if (!iso(act.date)) throw Error("Fecha no válida.");
  if (act.type === "ticket-work" && !TECHNICAL.includes(t.category)) throw Error("La dirección de obra gestiona solo observaciones y reclamos técnicos.");
  const changed = t.status !== act.status || !!act.note?.trim() || (act.assignee !== undefined && act.assignee !== (t.assignee ?? "")) || (act.contractor !== undefined && act.contractor !== (t.contractor ?? "")) || (act.due !== undefined && act.due !== (t.due ?? "")) || (act.type === "ticket-update" && act.priority !== undefined && act.priority !== t.priority);
  if (!changed) throw Error("No hay cambios.");
  if (act.status === "Resuelto" && !act.note?.trim() && t.status !== "Resuelto") throw Error("Indique cómo se resolvió.");
  if (act.due && !iso(act.due)) throw Error("Fecha comprometida no válida.");
  const nt: Ticket = {
    ...t,
    status: act.status,
    closed: act.status === "Resuelto" ? act.date : undefined,
    notes: act.note?.trim() ? [...t.notes, { date: act.date, text: act.note.trim(), by: ctx.who }] : t.notes,
    ...(act.assignee !== undefined ? { assignee: act.assignee.trim() || undefined } : {}),
    ...(act.contractor !== undefined ? { contractor: act.contractor.trim() || undefined } : {}),
    ...(act.due !== undefined ? { due: act.due || undefined } : {}),
    ...(act.type === "ticket-update" && act.priority ? { priority: act.priority } : {}),
  };
  return { next: { ...a, tickets: a.tickets.map((x) => (x.id === t.id ? nt : x)) }, message: `Reclamo ${t.id}: ${act.status}`, entity: t.id };
}

/** Marca el alta en administración (lo usa la transferencia controlada a Administración de edificios). */
export function markAdministration(a: AftersalesState, unitId: string, date: string): AftersalesState {
  return { ...a, handover: { ...a.handover, [unitId]: { ...(a.handover[unitId] ?? {}), administracion: date } } };
}
