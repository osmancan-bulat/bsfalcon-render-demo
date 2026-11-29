// Centro de proyecto: inventario, métricas por proyecto y permisos por bloque. Fuente única para el panel general
// (estado de LUZZO) y para el centro de cada proyecto. USD y PYG siempre por separado.
import {
  customerList,
  requestList,
  requestStatus,
  netPayable,
  workList,
  progressInfo,
  contractNumber,
  contractCurrency,
  paymentRows,
  pname,
  documents,
  SNAPSHOT,
  type EnterpriseState,
} from "./enterprise.ts";
import type { Unit } from "./units.ts";
import { curOf, type Currency, CURRENCIES } from "./currency.ts";
import { budgetReport } from "./falcon-reports.ts";
import { withView, currencySummary, spaceDues, type CurrencySummary } from "./panel.ts";
import { can, type ModuleId } from "./security.ts";
import { canProject } from "./security.ts";
import type { Viewer } from "./access.ts";
import { profileOf, typologyForUnit } from "./project-profile.ts";
import { dayDiff } from "./vencimientos.ts";

export { projectInventory, UNIT_STATUSES, type UnitStatus } from "./panel.ts";
import { projectInventory } from "./panel.ts";

/** Permisos por bloque del centro de proyecto (reglas de lib/security; null/undefined = sin capa de seguridad). */
export function centerAccess(v: Viewer | undefined) {
  const a = (m: ModuleId, l: "view" | "edit" = "view") => v === undefined || v === null || can(v, m, l);
  return {
    inventory: a("projeler"),
    clients: a("satis"),
    collections: a("tahsilat"),
    cash: a("finans"),
    works: a("santiye"),
    certs: a("hakedis"),
    budget: a("presupuesto"),
    docs: a("belge"),
    taxes: a("impuesto"),
    calendar: a("takvim"),
    editProfile: a("projeler", "edit"),
    sell: a("satis", "edit"),
    collect: a("tahsilat", "edit"),
  };
}
export type CenterAccess = ReturnType<typeof centerAccess>;
export const visibleTabs = (x: CenterAccess) =>
  [
    { id: "resumen", label: "Resumen", show: true },
    { id: "comercial", label: "Comercial", show: x.inventory || x.clients },
    { id: "finanzas", label: "Finanzas", show: x.collections || x.cash },
    { id: "obra", label: "Obra", show: x.works || x.certs || x.budget },
    { id: "documentos", label: "Documentos y obligaciones", show: x.docs || x.certs || x.taxes || x.calendar },
  ].filter((t) => t.show);

/** Comercial: tipologías con su inventario; clientes y contratos solo con permiso de ventas. */
export function commercial(s: EnterpriseState, project: string, x: CenterAccess) {
  const inv = projectInventory(s, project);
  const p = { id: project };
  const pr = profileOf(s, p);
  const byType = pr.typologies.map((t) => {
    const us = inv.list.filter((i) => typologyForUnit(pr, i.unit)?.id === t.id);
    return { typology: t, total: us.length, available: us.filter((i) => i.status === "Disponible").length, sold: us.filter((i) => i.status === "Vendida" || i.status === "Entregada").length };
  });
  const untyped = inv.list.filter((i) => !typologyForUnit(pr, i.unit)).length;
  const clients = x.clients
    ? withView(null, () => customerList(s))
        .filter((c) => c.project === project)
        .map((c) => ({ id: c.id, name: c.name, contract: contractNumber(c.id), unit: c.unit, price: c.price, currency: contractCurrency(s, c.id) }))
    : [];
  const signing = x.clients
    ? (s.drafts ?? []).filter((d) => d.project === project).map((d) => ({ id: d.id, name: d.name, contract: contractNumber(d.id), unit: d.unit, price: d.price, currency: curOf(d), status: s.contractMeta[d.id]?.status ?? "Borrador" }))
    : [];
  return { inventory: inv, byType, untyped, clients, signing };
}

/** Finanzas del proyecto por moneda (nunca se suman); caja solo con permiso de caja. */
export function projectFinance(s: EnterpriseState, project: string, x: CenterAccess) {
  if (!x.collections && !x.cash) return { rows: [] as (CurrencySummary & { showCash: boolean })[], upcoming: [] };
  const rows = CURRENCIES.map((c) => ({ ...currencySummary(s, c, project), showCash: x.cash })).filter((r) => r.contracts > 0 || r.cash !== 0);
  const people = new Map(withView(null, () => customerList(s)).map((c) => [c.id, c.name]));
  const upcoming = x.collections
    ? withView(null, () => paymentRows(s))
        .filter((r) => r.project === project && r.remaining > 0 && dayDiff(r.due) >= 0 && dayDiff(r.due) <= 30)
        .slice(0, 12)
        .map((r) => ({ id: r.id, customerId: r.customerId, name: people.get(r.customerId) ?? "", label: r.label, due: r.due, amount: r.remaining, currency: contractCurrency(s, r.customerId) as Currency }))
    : [];
  return { rows, upcoming };
}

/** Obra: avance ponderado (mismo motor que el panel), rubros, presupuesto y certificados/compras. */
export function projectWorks(s: EnterpriseState, project: string, x: CenterAccess) {
  const progress = progressInfo(s, project);
  const packages = workList(s).filter((w) => w.project === project).map((w) => ({ id: w.id, name: w.name, company: w.company, progress: w.progress, weight: w.weight, status: w.status }));
  const budget = x.budget ? withView("PYG", () => budgetReport(s, project)) : null;
  const requests = x.certs
    ? withView(null, () => requestList(s))
        .filter((r) => r.project === project)
        .map((r) => ({ id: r.id, type: r.type, company: r.company, name: r.name, status: requestStatus(s, r), amount: netPayable(s, r), currency: curOf(r, "PYG") as Currency, due: r.due }))
    : [];
  return { progress, packages, budget: budget && { budget: budget.budget, spent: budget.spent, committed: budget.committed, usedRate: budget.usedRate, pendingApproval: budget.pendingApproval }, requests };
}

/** Documentos del proyecto (catálogo de la demo) y obligaciones (vencimientos filtrados por permiso). */
export function projectObligations(s: EnterpriseState, project: string, viewer: Viewer | undefined, x: CenterAccess) {
  const docs = x.docs ? documents.filter((d) => d.project === project) : [];
  // Solo obligaciones propias del proyecto (impuestos del terreno, proveedores, contratos, recordatorios)
  const dues = spaceDues(s, "obra", { viewer, project }).filter((d) => !d.done && d.project === project && d.cat !== "Cuotas de clientes");
  return { docs, dues };
}

/** ¿Puede este usuario ver el proyecto? (proyectos asignados). */
export const canSeeProject = (v: Viewer | undefined, project: string) => v === undefined || v === null || canProject(v, project);

export const SNAP = SNAPSHOT;
export { pname };
export type { Unit };
