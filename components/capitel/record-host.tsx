"use client";
import { useRouter } from "next/navigation";
import { SupplierFile } from "../suppliers/supplier-file";
import { supplierById, supplierOfName } from "@/lib/enterprise";
// Apertura directa de registros (?abrir=tipo:id) para los tipos que no tienen ficha propia: vehículo, impuesto,
// documento, proveedor, contrato de obra y registros del edificio simulado. Siempre pasa por canSeeRecord: sin
// permiso no se muestra ni el nombre del registro.
import { useMemo } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer } from "../enterprise/shared";
import { useViewer } from "../security/use-viewer";
import { buildIndex } from "@/lib/search";
import { canSeeRecord, type RecordKind } from "@/lib/access";
import { moneyIn } from "@/lib/data";
import { pname } from "@/lib/enterprise";

export type RecordRef = { kind: RecordKind; id: string };

/** "vehicle:VEH-03" → { kind, id } (tipos desconocidos → null). */
export function parseRecord(v: string | null): RecordRef | null {
  if (!v) return null;
  const i = v.indexOf(":");
  if (i < 1) return null;
  return { kind: v.slice(0, i) as RecordKind, id: decodeURIComponent(v.slice(i + 1)) };
}

export default function RecordHost({ record, onClose }: { record: RecordRef | null; onClose: () => void }) {
  const { state } = useApp();
  const viewer = useViewer();
  const router = useRouter();
  const entry = useMemo(() => {
    if (!record) return null;
    const tag = `abrir=${record.kind}:${encodeURIComponent(record.id)}`;
    return buildIndex(state).find((e) => e.href.endsWith(tag)) ?? null;
  }, [state, record]);
  if (!record) return null;
  const allowed = entry ? viewer === undefined || canSeeRecord(viewer, entry.kind, entry.project) : false;
  // Proveedor: se abre su ficha completa (contacto, cuenta corriente, pagos y contratos de obra).
  const sp = entry && allowed && entry.kind === "supplier" ? supplierById(state, record.id) ?? supplierOfName(state, record.id) : undefined;
  if (sp) return <SupplierFile id={sp.id} onClose={onClose} onOpenRequest={(id) => { onClose(); router.push(`/certificaciones/?abrir=request:${id}`); }} />;
  const related =
    entry && allowed && entry.kind === "supplier"
      ? buildIndex(state).filter((e) => (e.kind === "request" || e.kind === "expense" || e.kind === "workcontract") && e.title.endsWith(`· ${record.id}`) && (viewer === undefined || canSeeRecord(viewer, e.kind, e.project)))
      : [];
  return (
    <Drawer open onClose={onClose} title={allowed && entry ? entry.category : "Registro"}>
      {!entry ? (
        <p className="drawer-intro">El registro no existe o fue eliminado.</p>
      ) : !allowed ? (
        <div className="rh-denied" role="alert">
          <ShieldAlert size={20} />
          <p><b>No tiene permiso para ver este registro.</b> El administrador general puede habilitarlo en Centro de seguridad › Usuarios y permisos.</p>
        </div>
      ) : (
        <section className="rh-card">
          <h3>{entry.title}</h3>
          <p>{entry.detail}</p>
          <dl>
            {entry.amount !== undefined && entry.currency && (<><dt>Monto</dt><dd>{moneyIn(entry.amount, entry.currency)} <small>{entry.currency}</small></dd></>)}
            {entry.project && (<><dt>Proyecto</dt><dd>{pname(entry.project)}</dd></>)}
            <dt>Tipo de registro</dt><dd>{entry.category}</dd>
          </dl>
          {related.length > 0 && (
            <>
              <h4>Certificados, compras y contratos</h4>
              <ul className="rh-related">
                {related.map((r) => (
                  <li key={r.key}><Link href={r.href}>{r.title.split(" · ")[0]} · {r.category}</Link>{r.amount !== undefined && r.currency && <em>{moneyIn(r.amount, r.currency)}</em>}<small>{r.detail}</small></li>
                ))}
              </ul>
            </>
          )}
          <button type="button" className="btn" onClick={onClose}>Ver la lista completa del módulo</button>
        </section>
      )}
    </Drawer>
  );
}
