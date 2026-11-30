// Etapa 11 · Entregas: estado de cada unidad vendida y lo que impide entregarla, a partir del motor central
// (contratos, cuenta del comprador, avance de obra, checklist, observaciones). Sin datos nuevos ni segundo cálculo.
import { allCustomersRaw, clientPortfolio, contractClientOf, clientById, contractParkingCodes, progressInfo, projects, SNAPSHOT, type EnterpriseState } from "./enterprise.ts";
import { seedAftersales, checklistGaps, openBlocking, type AftersalesState } from "./aftersales.ts";
import { unitById } from "./units.ts";
import type { Currency } from "./currency.ts";

export type HandoverStatus = "Entregada" | "Turno agendado" | "Con observaciones" | "Lista para entregar" | "Pendiente";
export const HANDOVER_STATUSES: HandoverStatus[] = ["Lista para entregar", "Turno agendado", "Con observaciones", "Pendiente", "Entregada"];

const aft = (s: EnterpriseState): AftersalesState => s.aftersales ?? seedAftersales;

/** Una fila por unidad vendida (contrato firmado): estado, motivos que impiden entregar y datos para actuar. */
export function handoverRows(s: EnterpriseState, project = "all") {
  const a = aft(s);
  const ccl = contractClientOf(s);
  return allCustomersRaw(s)
    .filter((c) => project === "all" || c.project === project)
    .map((c) => {
      const h = a.handover[c.id] ?? {};
      const meta = a.meta?.[c.id] ?? {};
      const cl = clientById(s, ccl[c.id] ?? "");
      const k = cl ? clientPortfolio(s, cl.id).contracts.find((x) => x.id === c.id) : undefined;
      const parkings = contractParkingCodes(s, c.id);
      const gaps = checklistGaps(a, c.id);
      const blocking = openBlocking(a, c.id);
      const works = progressInfo(s, c.project).value;
      const blockers: string[] = [];
      // Financiero (Cobranzas) y técnico (dirección de obra) por separado; el avance general del proyecto es solo referencia.
      if (!h.saldo) blockers.push(k?.overdue ? "Cuotas vencidas" : "Sin control financiero");
      if (blocking.length) blockers.push(`${blocking.length} observación(es) abiertas`);
      if (gaps.pending.length || gaps.observed.length) blockers.push(`Checklist ${gaps.total - gaps.pending.length - gaps.observed.length}/${gaps.total}`);
      if (!meta.meters || !Object.values(meta.meters).some(Boolean)) blockers.push("Sin lectura de medidores");
      if (!meta.keys?.length) blockers.push("Sin lista de llaves");
      if (parkings.length && !meta.parkingDelivered) blockers.push("Cochera sin entregar");
      if (!meta.techApproval) blockers.push("Sin aprobación técnica");
      const delivered = !!h.llaves;
      const status: HandoverStatus = delivered ? "Entregada" : blocking.length || gaps.observed.length ? "Con observaciones" : meta.appointment ? "Turno agendado" : blockers.length === 0 ? "Lista para entregar" : "Pendiente";
      const u = unitById(c.id);
      return {
        id: c.id,
        project: c.project,
        unit: u?.label ?? c.id,
        floor: u?.floorLabel ?? "",
        buyer: cl?.name ?? c.name,
        clientId: cl?.id,
        contract: k?.number ?? c.id,
        phone: cl?.phone,
        whatsapp: cl?.whatsapp,
        currency: (k?.currency ?? "USD") as Currency,
        balance: k?.account?.balance ?? 0,
        overdue: k?.overdue ?? 0,
        parkings,
        status,
        blockers: delivered ? [] : blockers,
        planned: meta.planned,
        appointment: meta.appointment,
        responsible: meta.responsible,
        deliveredOn: h.llaves,
        stepsDone: Object.keys(h).length,
        openTickets: a.tickets.filter((t) => t.unitId === c.id && t.status !== "Resuelto").length,
        works,
        techApproval: meta.techApproval,
        financeCheck: meta.financeCheck,
      };
    })
    .sort((x, y) => x.unit.localeCompare(y.unit, "es", { numeric: true }));
}

export function handoverCounts(rows: ReturnType<typeof handoverRows>) {
  const out = Object.fromEntries([...new Set(rows.map((r) => r.status))].map((k) => [k, 0])) as Record<HandoverStatus, number>;
  for (const r of rows) out[r.status] = (out[r.status] ?? 0) + 1;
  return out;
}

/**
 * Datos que pasan a Administración de edificios al transferir una unidad entregada: no se vuelven a cargar.
 * La cuenta de compraventa (saldo del boleto) NO pasa: las expensas del consorcio son otra cuenta.
 */
export function transferPacket(s: EnterpriseState, unitId: string) {
  const row = handoverRows(s).find((r) => r.id === unitId);
  const u = unitById(unitId);
  if (!row || !u) return null;
  const cl = row.clientId ? clientById(s, row.clientId) : undefined;
  return {
    unitId,
    label: u.label,
    m2: u.gross,
    owner: row.buyer,
    resident: row.buyer,
    residentType: "Propietario" as const,
    phone: cl?.phone,
    email: cl?.email,
    parkings: row.parkings,
    deliveredOn: row.deliveredOn,
    project: projects.find((p) => p.id === row.project)?.name ?? row.project,
  };
}

export const today = () => SNAPSHOT;
