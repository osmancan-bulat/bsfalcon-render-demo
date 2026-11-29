"use client";
// Piezas comunes del módulo comercial: permisos (misma regla que el motor y la búsqueda), formatos por moneda y estados.
import { useAuthOptional } from "../security/auth";
import { moneyIn } from "@/lib/data";
import type { Currency } from "@/lib/currency";
import { CONTRACT_STATUS_LABEL } from "@/lib/sales-model";

export function useSalesAccess() {
  const auth = useAuthOptional();
  const can = (m: Parameters<NonNullable<typeof auth>["can"]>[0], l: "view" | "edit" = "view") => !auth || auth.can(m, l);
  const role = auth?.user?.role;
  return {
    /** Ver clientes, cotizaciones, reservas y contratos. */
    sales: can("satis"),
    salesEdit: can("satis", "edit"),
    /** Montos cobrados, saldos y cuotas (permiso de cobranzas). */
    money: can("tahsilat"),
    moneyEdit: can("tahsilat", "edit"),
    /** Responsable: aprueba precios, contratos, adendas y rescisiones. */
    approve: !auth || role === "admin" || !!auth.perms?.flags.approve,
    admin: !auth || role === "admin",
    me: auth?.user ? { id: auth.user.id, name: auth.user.name } : null,
    projects: auth?.user?.projects ?? [],
    /** Documentos sensibles (cotización, contrato) y su impresión. */
    docs: !auth || !!auth.perms?.flags.sensitiveDocs,
    /** Cotizaciones para el cliente: ver e imprimir/guardar en PDF (permiso propio). */
    quotes: !auth || !!auth.perms?.flags.quotes || (!!auth.perms?.flags.sensitiveDocs && !!auth.perms?.flags.download),
  };
}

export const fmt = (n: number, c: Currency) => moneyIn(n, c);
export const pctText = (x: number) => `${x > 0 ? "+" : ""}${(Math.round(x * 1000) / 10).toLocaleString("es-PY")} %`;

const TONE: Record<string, string> = {
  Borrador: "st-neutral",
  "Pendiente de aprobación": "st-warn",
  Aprobado: "st-info",
  "Pendiente de firma": "st-warn",
  Activo: "st-ok",
  Finalizado: "st-ok",
  Anulado: "st-off",
  Rescindido: "st-off",
  Vigente: "st-ok",
  Vencida: "st-off",
  Convertida: "st-info",
  Anulada: "st-off",
  Abierta: "st-info",
  Perdida: "st-off",
  Aprobada: "st-ok",
  Rechazada: "st-off",
  "Aprobada · devolución pendiente": "st-warn",
  Cerrada: "st-neutral",
  Activa: "st-info",
};
export function SlStatus({ s, label }: { s: string; label?: string }) {
  return <span className={`sl-status ${TONE[s] ?? "st-neutral"}`}>{label ?? CONTRACT_STATUS_LABEL[s] ?? s}</span>;
}

export const today = "2026-11-15";
