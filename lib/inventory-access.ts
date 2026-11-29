// Permisos del inventario (DEMO · se evalúan en el navegador, no en un servidor). Separan datos técnicos,
// comerciales, del cliente y financieros. La pantalla, la ficha de unidad, las cocheras, la búsqueda, el historial
// y las exportaciones usan esta única regla. En producción las mismas reglas deben aplicarse en el servidor.
import { can, effectivePermissions, type ModuleId } from "./security.ts";
import type { Viewer } from "./access.ts";

export function inventoryAccess(v: Viewer | undefined) {
  const open = v === undefined || v === null;
  const a = (m: ModuleId, l: "view" | "edit" = "view") => open || can(v, m, l);
  const flags = open ? { sensitiveDocs: true, download: true, approve: true } : effectivePermissions(v).flags;
  return {
    /** Datos técnicos: ubicación, tipología, superficie, plano, entrega. */
    technical: a("projeler"),
    /** Precio de lista (dato comercial). */
    listPrice: a("satis"),
    /** Nombre y datos del cliente, reservas y contratos. */
    client: a("satis"),
    /** Precio efectivo de venta (contrato): ventas + documentos sensibles, o cobranzas. */
    saleAmount: (a("satis") && flags.sensitiveDocs) || a("tahsilat"),
    /** Cobros, saldo y atrasos del cliente. */
    collections: a("tahsilat"),
    reserve: a("satis", "edit"),
    sell: a("satis", "edit"),
    /** Editar unidades, cocheras y torres. */
    editInventory: a("projeler", "edit"),
    /** Responsable: extiende o cancela reservas de otros vendedores. */
    manager: open || v!.role === "admin" || flags.approve,
    /** Políticas de inventario (duración de reservas, venta independiente de cocheras). */
    settings: open || v!.role === "admin",
    exportCsv: flags.download,
  };
}
export type InventoryAccess = ReturnType<typeof inventoryAccess>;

/** ¿Puede ver este registro del historial? Cada entrada guarda el módulo que se requiere para verla. */
export function canSeeAudit(v: Viewer | undefined, e: { module?: ModuleId }) {
  if (v === undefined || v === null) return true;
  return can(v, e.module ?? "genel", "view");
}
