// Reglas de acceso centrales (DEMO · se evalúan en el navegador). Las usan el menú, la barra inferior, la búsqueda
// global, el centro de notificaciones, el Centro de Vencimientos, el panel y la apertura de registros y ventanas.
// No reemplazan la seguridad del servidor: en producción las mismas reglas se aplican en Firestore/Cloud Functions.
import { can, canProject, canSection, type ModuleId, type User } from "./security.ts";

/** Usuario evaluado; null = sin capa de seguridad (pruebas del motor). */
export type Viewer = Pick<User, "role" | "overrides" | "flagOverrides" | "projects"> | null;

/** Tipos de registro que se pueden buscar y abrir. */
export type RecordKind =
  | "project" | "unit" | "parking" | "customer" | "contract" | "draft" | "installment" | "receipt"
  | "supplier" | "request" | "expense" | "workcontract" | "vehicle" | "tax" | "document"
  | "bunit" | "resident" | "fee" | "bexpense" | "order" | "incident" | "bprovider" | "service" | "booking" | "bdoc";

/** Módulo requerido por cada tipo de registro (la fuente única de la regla). */
export const RECORD_MODULE: Record<RecordKind, ModuleId> = {
  project: "genel",
  unit: "projeler",
  parking: "projeler",
  customer: "satis",
  contract: "satis",
  draft: "satis",
  installment: "tahsilat",
  receipt: "tahsilat",
  supplier: "hakedis",
  request: "hakedis",
  expense: "presupuesto",
  workcontract: "hakedis",
  vehicle: "arac",
  tax: "impuesto",
  document: "belge",
  bunit: "edificio",
  resident: "edificio",
  fee: "edificio",
  bexpense: "edificio",
  order: "edificio",
  incident: "edificio",
  bprovider: "edificio",
  service: "edificio",
  booking: "edificio",
  bdoc: "edificio",
};

const allow = (v: Viewer, m: ModuleId) => v === null || can(v, m, "view");
const inProject = (v: Viewer, project?: string) => v === null || !project || project === "all" || canProject(v, project);

/** ¿Puede ver este registro? Módulo del tipo + proyectos asignados al usuario. */
export function canSeeRecord(v: Viewer, kind: RecordKind, project?: string) {
  return allow(v, RECORD_MODULE[kind]) && inProject(v, project);
}

/** ¿Puede abrir esta pantalla? (menú, barra inferior y acceso directo por URL usan la misma regla). */
export const canOpenSection = (v: Viewer, section: string) => v === null || canSection(v, section);

/** Categorías del Centro de Vencimientos → módulo requerido. */
const DUE_MODULE: Record<string, ModuleId> = {
  "Cuotas de clientes": "tahsilat",
  Contratos: "satis",
  Impuestos: "impuesto",
  "Vehículos · patente": "arac",
  "Vehículos · seguro": "arac",
  "Vehículos · mantenimiento": "arac",
  Proveedores: "hakedis",
  Recordatorios: "takvim",
  "Gastos del edificio": "edificio",
  Expensas: "edificio",
  "Mantenimiento y servicios": "edificio",
};
/** ¿Puede ver este vencimiento / aviso? (categoría + proyecto). */
export function canSeeDue(v: Viewer, d: { cat: string; project?: string }) {
  return allow(v, DUE_MODULE[d.cat] ?? "takvim") && inProject(v, d.project);
}

/** Paneles de detalle existentes (ficha de cliente, contrato en firma, solicitud, unidad, canje). */
export function canOpenFile(v: Viewer, f: { type: string; id: string }, project?: string) {
  const kind: RecordKind | null = f.type === "customer" ? "customer" : f.type === "draft" ? "draft" : f.type === "request" ? "request" : f.type === "unit" ? "unit" : f.type === "parking" ? "parking" : f.type === "barter" ? "request" : null;
  const pid = f.type === "parking" ? f.id.split(":")[0] : f.type === "unit" || f.type === "customer" || f.type === "draft" ? f.id.split("-")[0] : undefined;
  return kind !== null && canSeeRecord(v, kind, project ?? pid);
}
