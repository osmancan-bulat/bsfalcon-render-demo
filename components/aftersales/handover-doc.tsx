// Etapa 11 · Acta de entrega imprimible: datos de la unidad, del comprador, checklist, medidores, llaves, cochera y
// observaciones del comprador completados desde el sistema. Se firma en papel; no hay firma electrónica.
import type { ReactNode } from "react";
import { pname, type EnterpriseState } from "@/lib/enterprise";
import { handoverRows } from "@/lib/handover";
import { checklistOf, seedAftersales } from "@/lib/aftersales";
import { unitById } from "@/lib/units";
import { date } from "@/lib/data";
import type { Currency } from "@/lib/currency";

const Kv = ({ rows }: { rows: [string, ReactNode][] }) => (
  <table className="doc-kv"><tbody>{rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
);

export function handoverDocument(state: EnterpriseState, id: string): { title: string; cur: Currency; body: ReactNode } | null {
  const row = handoverRows(state).find((r) => r.id === id);
  const u = unitById(id);
  if (!row || !u) return null;
  const a = state.aftersales ?? seedAftersales;
  const meta = a.meta?.[id] ?? {};
  const checks = a.checks?.[id] ?? {};
  const items = checklistOf(a);
  const obs = a.tickets.filter((t) => t.unitId === id && (t.category === "Observación de entrega" || t.origin === "Cliente"));
  const keyDate = a.handover[id]?.llaves;
  const snap = meta.acta;
  if (snap) {
    // Acta emitida: se muestra tal como quedó al entregar las llaves (no cambia con datos posteriores).
    return {
      title: "Acta de entrega de unidad",
      cur: row.currency,
      body: (
        <>
          <Kv rows={[["Proyecto", snap.project], ["Unidad", snap.unit], ["Comprador", snap.buyer], ["Contrato", snap.contract], ["Cochera", snap.parkings.length ? `${snap.parkings.join(", ")}${snap.parkingDelivered ? ` · entregada ${date(snap.parkingDelivered)}` : ""}` : "Sin cochera"], ["Fecha de entrega", date(snap.date)], ["Responsable por la empresa", snap.responsible ?? "_______________"], ["Acta emitida", `${date(snap.generatedAt)} · ${snap.by}`]]} />
          <h3 className="doc-h">Lectura de medidores</h3>
          <Kv rows={[["Electricidad", snap.meters?.electricidad || "—"], ["Agua", snap.meters?.agua || "—"], ["Gas", snap.meters?.gas || "No corresponde"]]} />
          <h3 className="doc-h">Llaves y dispositivos entregados</h3>
          <table className="doc-table"><thead><tr><th>Ítem</th><th className="r">Cantidad</th></tr></thead><tbody>{(snap.keys ?? []).map((k, i) => <tr key={i}><td>{k.item}</td><td className="r">{k.qty}</td></tr>)}</tbody></table>
          <h3 className="doc-h">Control de la unidad</h3>
          <table className="doc-table"><thead><tr><th>Grupo</th><th>Ítem</th><th>Estado</th><th>Observación</th></tr></thead><tbody>{snap.checks.map((c, i) => <tr key={i}><td>{c.group}</td><td>{c.label}</td><td>{c.status}</td><td>{c.note ?? ""}</td></tr>)}</tbody></table>
          <h3 className="doc-h">Observaciones informadas por el comprador o en la inspección</h3>
          {snap.observations.length ? <table className="doc-table"><thead><tr><th>N.º</th><th>Detalle</th><th>Estado al entregar</th></tr></thead><tbody>{snap.observations.map((o) => <tr key={o.id}><td>{o.id}</td><td>{o.title}</td><td>{o.status}{o.closed ? ` · ${date(o.closed)}` : ""}</td></tr>)}</tbody></table> : <p className="doc-small">Sin observaciones registradas al entregar.</p>}
          <div className="doc-signatures doc-sign3">
            <div><span>Por Grupo Capitel Urbano S.A.</span><i /><small>Firma, aclaración y cargo</small></div>
            <div><span>{`Comprador · ${snap.buyer}`}</span><i /><small>Firma y aclaración</small></div>
            <div><span>Lugar y fecha</span><i /><small>&nbsp;</small></div>
          </div>
          <p className="doc-legal">Acta emitida por el sistema con los datos vigentes al momento de la entrega; cambios posteriores de la ficha no la modifican. El texto y su validez deben ser revisados por la asesoría legal de la empresa. Se firma en papel; el sistema no tiene firma electrónica.</p>
        </>
      ),
    };
  }
  return {
    title: "Acta de entrega de unidad",
    cur: row.currency,
    body: (
      <>
        <Kv rows={[
          ["Proyecto", pname(row.project)],
          ["Unidad", `Depto. ${u.label} · ${u.floorLabel} · ${u.type} · ${u.gross} m²`],
          ["Comprador", row.buyer],
          ["Contrato", row.contract],
          ["Cochera", row.parkings.length ? `${row.parkings.join(", ")}${meta.parkingDelivered ? ` · entregada ${date(meta.parkingDelivered)}` : ""}` : "Sin cochera"],
          ["Fecha de entrega", keyDate ? date(keyDate) : "_______________"],
          ["Responsable por la empresa", meta.responsible ?? "_______________"],
        ]} />
        <h3 className="doc-h">Lectura de medidores</h3>
        <Kv rows={[["Electricidad", meta.meters?.electricidad || "__________"], ["Agua", meta.meters?.agua || "__________"], ["Gas", meta.meters?.gas || "No corresponde / __________"]]} />
        <h3 className="doc-h">Llaves y dispositivos entregados</h3>
        <table className="doc-table"><thead><tr><th>Ítem</th><th className="r">Cantidad</th></tr></thead><tbody>
          {(meta.keys?.length ? meta.keys : [{ item: "__________________________", qty: 0 }]).map((k, i) => <tr key={i}><td>{k.item}</td><td className="r">{k.qty || "____"}</td></tr>)}
        </tbody></table>
        <h3 className="doc-h">Control de la unidad</h3>
        <table className="doc-table"><thead><tr><th>Grupo</th><th>Ítem</th><th>Estado</th><th>Observación</th></tr></thead><tbody>
          {items.map((i) => <tr key={i.id}><td>{i.group}</td><td>{i.label}</td><td>{checks[i.id]?.status ?? "Sin revisar"}</td><td>{checks[i.id]?.note ?? ""}</td></tr>)}
        </tbody></table>
        <h3 className="doc-h">Observaciones informadas por el comprador o en la inspección</h3>
        {obs.length ? (
          <table className="doc-table"><thead><tr><th>N.º</th><th>Detalle</th><th>Estado</th></tr></thead><tbody>
            {obs.map((t) => <tr key={t.id}><td>{t.id}</td><td>{t.title}</td><td>{t.status}{t.closed ? ` · ${date(t.closed)}` : ""}</td></tr>)}
          </tbody></table>
        ) : <p className="doc-small">Sin observaciones registradas. Otras observaciones: ____________________________________________</p>}
        <div className="doc-signatures doc-sign3">
          <div><span>Por Grupo Capitel Urbano S.A.</span><i /><small>Firma, aclaración y cargo</small></div>
          <div><span>{`Comprador · ${row.buyer}`}</span><i /><small>Firma y aclaración</small></div>
          <div><span>Lugar y fecha</span><i /><small>&nbsp;</small></div>
        </div>
        <p className="doc-legal">Modelo de demostración generado con los datos del sistema. El texto y su validez deben ser revisados por la asesoría legal de la empresa. Se firma en papel; el sistema no tiene firma electrónica. El acta firmada se adjunta escaneada en la ficha de la entrega.</p>
      </>
    ),
  };
}
