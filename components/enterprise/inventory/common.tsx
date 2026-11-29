"use client";
// Inventario: datos comunes (estado de cada unidad, contratos y permisos). Todo sale del motor central
// (projectInventory, contractList); esta capa solo agrega lo que cada usuario puede ver.
import { useMemo } from "react";
import { Circle, Clock, PenLine, CheckCircle2, Repeat, Landmark, KeyRound, AlertTriangle, type LucideIcon } from "lucide-react";
import { useApp } from "../context";
import { useViewer } from "../../security/use-viewer";
import { useAuthOptional } from "../../security/auth";
import { projectInventory, withView, type UnitStatus } from "@/lib/panel";
import { contractList, contractCurrency, type ContractView } from "@/lib/enterprise";
import { inventoryAccess } from "@/lib/inventory-access";
import { moneyIn } from "@/lib/data";
import type { Currency } from "@/lib/currency";

export const STATUS_META: Record<UnitStatus, { short: string; icon: LucideIcon; cls: string }> = {
  Disponible: { short: "Disponible", icon: Circle, cls: "st-disp" },
  Reservada: { short: "Reservada", icon: Clock, cls: "st-res" },
  "En firma": { short: "En firma", icon: PenLine, cls: "st-firma" },
  Vendida: { short: "Vendida", icon: CheckCircle2, cls: "st-vend" },
  Canje: { short: "Canje", icon: Repeat, cls: "st-canje" },
  "Propietario del terreno": { short: "Propietario", icon: Landmark, cls: "st-prop" },
};
export const SALE_STATUSES: UnitStatus[] = ["Disponible", "Reservada", "En firma", "Vendida", "Canje", "Propietario del terreno"];
export { KeyRound as DeliveredIcon, AlertTriangle as OverdueIcon };

export function StatusTag({ status, small }: { status: UnitStatus; small?: boolean }) {
  const m = STATUS_META[status];
  const I = m.icon;
  return (
    <span className={`inv-tag ${m.cls} ${small ? "small" : ""}`}>
      <I size={small ? 12 : 14} aria-hidden /> {m.short}
    </span>
  );
}

export const typeShort = (t: string) =>
  t.replace(/ dormitorios?/i, " dorm.").replace(/monoambiente/i, "Monoamb.").replace(/^(\d) dorm\.$/, "$1 dorm.");
export const money = (n: number, c: Currency) => moneyIn(n, c);

export type InvItem = ReturnType<typeof projectInventory>["list"][number] & {
  contract?: ContractView & { currency: Currency };
  /** Cliente (solo si el usuario tiene permiso de ventas). */
  customer?: string;
};

/** Inventario del proyecto con lo que el usuario puede ver (los datos del cliente y del contrato se omiten sin permiso). */
export function useInventory(projectId: string) {
  const { state } = useApp();
  const viewer = useViewer();
  const auth = useAuthOptional();
  const acc = inventoryAccess(viewer);
  const data = useMemo(() => {
    const inv = projectInventory(state, projectId);
    const contracts = withView(null, () => contractList(state).filter((c) => c.project === projectId && c.status !== "Anulado"));
    const byUnit = new Map(contracts.map((c) => [c.unitId, { ...c, currency: contractCurrency(state, c.id) }]));
    const list: InvItem[] = inv.list.map((x) => {
      const c = byUnit.get(x.unit.id);
      return {
        ...x,
        overdue: acc.collections ? x.overdue : false,
        reservation: acc.client ? x.reservation : undefined,
        contract: acc.client ? c : undefined,
        customer: acc.client ? (c?.name ?? x.reservation?.customer.name) : undefined,
      };
    });
    return { ...inv, list, overdue: acc.collections ? inv.overdue : 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, projectId, acc.client, acc.collections]);
  return { ...data, acc, user: auth?.user ?? null };
}
