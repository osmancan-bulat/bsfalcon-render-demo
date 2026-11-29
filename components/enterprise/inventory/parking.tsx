"use client";
// Cocheras como registros propios: grilla por nivel, lista y ficha con cambio de vinculación (con motivo e historial).
// Una cochera incluida en una reserva o contrato no se cambia sin adenda. Venta independiente: deshabilitada por defecto.
import { useMemo, useState } from "react";
import { Car, LayoutGrid, List } from "lucide-react";
import { useApp } from "../context";
import { Drawer } from "../shared";
import { useViewer } from "../../security/use-viewer";
import { useInventory, StatusTag, STATUS_META } from "./common";
import { AuditList } from "./unit-detail";
import { inventorySettingsOf, reservationsOf, pname } from "@/lib/enterprise";
import { reservationHolds } from "@/lib/inventory-model";
import { canSeeAudit } from "@/lib/inventory-access";
import { unitShort } from "@/lib/units";
import type { UnitStatus } from "@/lib/panel";

export function ParkingInventory({ project, onOpenUnit, onOpenParking, initialFree }: { project: string; onOpenUnit: (id: string) => void; onOpenParking: (id: string) => void; initialFree?: boolean }) {
  const { state } = useApp();
  const inv = useInventory(project);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [only, setOnly] = useState<"" | "libres" | "vinculadas" | "comprometidas">(initialFree ? "libres" : "");
  const settings = inventorySettingsOf(state);
  const rows = inv.parking.rows.filter((r) =>
    only === "libres" ? !r.parking.unitId && r.status === "Disponible" : only === "vinculadas" ? !!r.parking.unitId : only === "comprometidas" ? r.status !== "Disponible" : true,
  );
  const levels = [...new Set(rows.map((r) => r.parking.level))];
  const unitLabel = (id?: string) => (id ? inv.list.find((x) => x.unit.id === id)?.unit.label ?? id : "");
  const anyDemo = inv.parking.rows.some((r) => r.parking.demo);
  return (
    <section className="inv-panel">
      <div className="inv-kpis small">
        <div><span>Cocheras</span><b>{inv.parking.total}</b></div>
        <div><span>Vinculadas a unidad</span><b>{inv.parking.assigned}</b></div>
        <div><span>Sin unidad</span><b>{inv.parking.total - inv.parking.assigned}</b></div>
        <div><span>Comprometidas</span><b>{inv.parking.linked}</b><small>reserva, firma, venta o canje</small></div>
      </div>
      <div className="inv-toolbar">
        <div className="inv-seg" role="group" aria-label="Vista de cocheras">
          <button className={view === "grid" ? "on" : ""} onClick={() => setView("grid")} aria-pressed={view === "grid"}><LayoutGrid size={14} /> Grilla</button>
          <button className={view === "list" ? "on" : ""} onClick={() => setView("list")} aria-pressed={view === "list"}><List size={14} /> Lista</button>
        </div>
        <label>Mostrar<select value={only} onChange={(e) => setOnly(e.target.value as typeof only)}>
          <option value="">Todas</option><option value="libres">Libres (sin unidad)</option><option value="vinculadas">Vinculadas a una unidad</option><option value="comprometidas">Comprometidas</option>
        </select></label>
        <span className="inv-count">{rows.length} cochera(s)</span>
      </div>
      <p className="muted small">
        {settings.parkingIndependentSale ? "Venta independiente de cocheras: habilitada por la empresa." : "Venta independiente de cocheras: deshabilitada (política a confirmar por la empresa). Las cocheras se reservan y venden junto con su unidad."}
        {anyDemo ? " Numeración, niveles y asignación de cocheras: de ejemplo, no confirmados por la empresa." : ""}
      </p>
      {view === "grid" ? (
        levels.map((lv) => (
          <div key={lv} className="inv-pk-level">
            <h4>{lv} <small>{rows.filter((r) => r.parking.level === lv).length}</small></h4>
            <div className="inv-pk-grid">
              {rows.filter((r) => r.parking.level === lv).map((r) => {
                const I = STATUS_META[r.status].icon;
                return (
                  <button key={r.parking.id} className={`inv-pk ${STATUS_META[r.status].cls}`} onClick={() => onOpenParking(r.parking.id)} aria-label={`Cochera ${r.parking.code}, ${r.status}${r.parking.unitId ? `, depto. ${unitLabel(r.parking.unitId)}` : ", sin unidad"}`}>
                    <b>{r.parking.code}</b>
                    <small>{r.parking.unitId ? `Depto. ${unitLabel(r.parking.unitId)}` : "Sin unidad"}</small>
                    <span><I size={11} aria-hidden /> {STATUS_META[r.status].short}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))
      ) : (
        <div className="table-wrap">
          <table className="data inv-table">
            <caption className="sr-only">Cocheras de {pname(project)}</caption>
            <thead><tr><th>Cochera</th><th>Torre</th><th>Nivel</th><th>Unidad</th><th>Estado</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.parking.id}>
                  <td><button className="link" onClick={() => onOpenParking(r.parking.id)}>{r.parking.code}</button></td>
                  <td>{r.parking.block ?? "—"}</td>
                  <td>{r.parking.level}</td>
                  <td>{r.parking.unitId ? <button className="link" onClick={() => onOpenUnit(r.parking.unitId!)}>Depto. {unitLabel(r.parking.unitId)}</button> : "Sin unidad"}</td>
                  <td><StatusTag status={r.status} small /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ParkingDetail({ id, onClose, onOpenUnit }: { id: string | null; onClose: () => void; onOpenUnit?: (id: string) => void }) {
  const { state, act } = useApp();
  const viewer = useViewer();
  const project = id ? id.split(":")[0] : "";
  const inv = useInventory(project);
  const row = inv.parking.rows.find((r) => r.parking.id === id);
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const history = useMemo(() => state.audit.filter((e) => e.entity === id && canSeeAudit(viewer, e)), [state, id, viewer]);
  if (!id) return null;
  if (!row)
    return (
      <Drawer open onClose={onClose} title="Cochera"><p className="drawer-intro">La cochera no existe o no pertenece a sus proyectos.</p></Drawer>
    );
  const p = row.parking;
  const unit = inv.list.find((x) => x.unit.id === p.unitId);
  const res = inv.acc.client ? reservationsOf(state).find((r) => reservationHolds(r) && r.parkings.includes(p.id)) : undefined;
  const locked = row.status !== "Disponible" && row.status !== "Propietario del terreno";
  const candidates = inv.list.filter((x) => x.status === "Disponible" && x.unit.id !== p.unitId);
  return (
    <Drawer open onClose={onClose} title={`Cochera ${p.code}`} eyebrow={`${pname(p.project)}${p.block ? ` · Torre ${p.block}` : ""} · ${p.level}`}>
      <div className="inv-head">
        <div className="inv-head-tags"><Car size={16} aria-hidden /> <StatusTag status={row.status as UnitStatus} /></div>
        <dl className="inv-facts">
          <div><dt>Código</dt><dd>{p.code}</dd></div>
          <div><dt>Nivel</dt><dd>{p.level}</dd></div>
          <div><dt>Unidad</dt><dd>{unit ? <button className="link" onClick={() => onOpenUnit?.(unit.unit.id)}>Depto. {unit.unit.label}</button> : "Sin unidad"}</dd></div>
          {res && <div><dt>Reserva</dt><dd>{res.id}</dd></div>}
          {inv.acc.client && unit?.customer && <div><dt>Cliente</dt><dd>{unit.customer}</dd></div>}
          <div><dt>Identificador</dt><dd className="muted small">{p.id}</dd></div>
        </dl>
        {p.demo && <p className="muted small">Numeración y asignación de ejemplo (no confirmadas por la empresa).</p>}
      </div>
      {locked && <p className="callout">Incluida en una reserva, un contrato o un canje. Cambiarla requiere una adenda del contrato o modificar la reserva; la demo no permite cambiarla.</p>}
      {inv.acc.editInventory && !locked && !editing && (
        <div className="form-actions start"><button className="btn" onClick={() => setEditing(true)}>Cambiar vinculación</button></div>
      )}
      {editing && (
        <form className="e-form" onSubmit={(e) => { e.preventDefault(); if (act({ type: "parking-assign", parkingId: p.id, unitId: target || null, reason })) { setEditing(false); setReason(""); } }}>
          <label>Vincular a
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Sin unidad (libre)</option>
              {candidates.map((x) => <option key={x.unit.id} value={x.unit.id}>{unitShort(x.unit.id)} · {x.unit.type}</option>)}
            </select>
          </label>
          <small className="muted">Solo unidades disponibles. Una unidad puede tener varias cocheras; una cochera, una sola unidad.</small>
          <label>Motivo (obligatorio)<input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={120} /></label>
          <div className="form-actions"><button type="button" className="btn" onClick={() => setEditing(false)}>Cancelar</button><button className="btn primary">Guardar cambio</button></div>
        </form>
      )}
      <h4 className="inv-sub">Historial</h4>
      {history.length ? <AuditList rows={history} /> : <p className="muted small">Sin cambios registrados en este navegador.</p>}
    </Drawer>
  );
}
