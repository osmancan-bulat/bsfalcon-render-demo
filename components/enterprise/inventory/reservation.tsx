"use client";
// Reservas: alta (cliente, vendedor, vencimiento, precio conversado, notas, cocheras), ficha con extensión,
// cancelación con motivo, liberación por vencimiento y conversión en venta. No genera movimientos de dinero.
import { useMemo, useState } from "react";
import { Clock, Settings2 } from "lucide-react";
import { useApp } from "../context";
import { salesPolicyOf } from "@/lib/enterprise";
import { Drawer } from "../shared";
import { useAuthOptional } from "../../security/auth";
import { useInventory } from "./common";
import { allCustomers, reservationsOf, inventorySettingsOf, parkingsOf, parkingHeld, pname, type Actor } from "@/lib/enterprise";
import { DEMO_NOW, addHours, fmtDateTime, hoursLeft, reservationStatus, priceDeviation, pct, PRICE_WARN, PRICE_MANAGER, PARKING_SALE_FLOW_READY, type Reservation, type ReservationStatus } from "@/lib/inventory-model";
import { DEFAULT_FX } from "@/lib/currency";
import { CURRENCIES, type Currency } from "@/lib/currency";
import { moneyIn } from "@/lib/data";
import { unitShort, type Unit } from "@/lib/units";
import { units } from "@/lib/units";

export const RES_CLASS: Record<ReservationStatus, string> = {
  Activa: "st-res",
  Vencida: "st-late",
  Cancelada: "st-none",
  "Convertida en venta": "st-vend",
  Liberada: "st-none",
};

export function ReservationCreate({ unit: u, onDone, onCancel }: { unit: Unit; onDone: () => void; onCancel: () => void }) {
  const { act, state } = useApp();
  const auth = useAuthOptional();
  const settings = inventorySettingsOf(state);
  const names = useMemo(() => [...new Set([...allCustomers(state).map((c) => c.name), ...reservationsOf(state).map((r) => r.customer.name)])].sort(), [state]);
  const free = settings.parkingIndependentSale ? parkingsOf(state).filter((p) => p.project === u.project && !p.unitId && !p.archived && !parkingHeld(state, p.id)) : [];
  const [f, setF] = useState({ name: "", doc: "", phone: "", email: "", expiresAt: addHours(DEMO_NOW, settings.reservationHours), price: "", currency: (u.currency ?? "USD") as Currency, notes: "" });
  const [extra, setExtra] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const { acc } = useInventory(u.project);
  const listCur = (u.currency ?? "USD") as Currency;
  const dev = f.price ? priceDeviation(u.listPrice, listCur, Number(f.price), f.currency, (state.fx ?? DEFAULT_FX).PYG) : 0;
  const pol = salesPolicyOf(state);
  const warn = Math.abs(dev) * 100 > pol.warnPct;
  const blocked = Math.abs(dev) * 100 > pol.managerPct && !acc.manager;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="e-form"
      onSubmit={(e) => {
        e.preventDefault();
        const ok = act({
          type: "reservation-create",
          unitId: u.id,
          customer: { name: f.name, doc: f.doc, phone: f.phone, email: f.email },
          expiresAt: f.expiresAt,
          price: f.price ? Number(f.price) : undefined,
          currency: f.currency,
          notes: f.notes,
          parkings: extra,
          priceConfirmed: warn ? confirmed : undefined,
        });
        if (ok) onDone();
      }}
    >
      <h3 className="inv-form-title"><Clock size={16} /> Reservar Depto. {u.label}</h3>
      <p className="drawer-intro">
        Vendedor: <b>{auth?.user?.name ?? "Usuario de la demo"}</b>. Duración por defecto: {settings.reservationHours} h (la define la empresa). La reserva no registra pagos: si hay una seña, se registra según la política contable que confirme la empresa.
      </p>
      <label>
        Cliente (nuevo o existente)
        <input value={f.name} onChange={set("name")} required minLength={3} maxLength={80} list="inv-customers" autoComplete="off" />
        <datalist id="inv-customers">{names.map((n) => <option key={n} value={n} />)}</datalist>
      </label>
      <div className="form-row">
        <label>Documento<input value={f.doc} onChange={set("doc")} maxLength={20} /></label>
        <label>Teléfono<input value={f.phone} onChange={set("phone")} maxLength={24} inputMode="tel" /></label>
        <label>Correo<input value={f.email} onChange={set("email")} maxLength={80} type="email" /></label>
      </div>
      <div className="form-row">
        <label>Vence (fecha y hora)<input type="datetime-local" value={f.expiresAt} onChange={set("expiresAt")} required min={DEMO_NOW} /></label>
        <label>Precio conversado (opcional)<input type="number" min={1} step="0.01" value={f.price} onChange={set("price")} /></label>
        <label>
          Moneda
          <select value={f.currency} onChange={set("currency")}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
        </label>
      </div>
      {acc.listPrice && <p className="muted small">Precio de lista: {moneyIn(u.listPrice, listCur)}.{listCur !== f.currency ? ` El precio conversado se guarda en ${f.currency}; para el aviso se compara con el tipo de cambio de la empresa, sin convertir nada.` : ""}</p>}
      {warn && (
        <div className={`callout ${blocked ? "danger" : ""}`} role="alert">
          <b>El precio conversado difiere {pct(dev)} del precio de lista.</b>{" "}
          {blocked
            ? `Un desvío mayor a ${pol.managerPct} % solo lo registra un responsable (dirección o permiso de aprobación). Revise el monto o pida autorización.`
            : "Verifique que no sea un error de tipeo. Si es un precio especial acordado, confírmelo."}
          {!blocked && (
            <label className="check-row"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> Confirmo que es un precio especial acordado</label>
          )}
        </div>
      )}
      {settings.parkingIndependentSale ? (
        free.length > 0 && (
          <fieldset className="inv-checks">
            <legend>Cocheras adicionales (venta independiente habilitada)</legend>
            {free.slice(0, 30).map((p) => (
              <label key={p.id} className="check-row">
                <input type="checkbox" checked={extra.includes(p.id)} onChange={(e) => setExtra(e.target.checked ? [...extra, p.id] : extra.filter((x) => x !== p.id))} /> {p.code} · {p.level}
              </label>
            ))}
          </fieldset>
        )
      ) : (
        <p className="muted small">Incluye las cocheras vinculadas a la unidad. La venta independiente de cocheras está deshabilitada.</p>
      )}
      <label>Notas<textarea value={f.notes} onChange={set("notes")} maxLength={300} rows={2} /></label>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button className="btn primary" disabled={blocked || (warn && !confirmed)}>Crear reserva</button>
      </div>
    </form>
  );
}

/** Ficha de la reserva activa (dentro de la pestaña Comercial). */
export function ReservationBox({ r, onConvert }: { r: Reservation & { state: ReservationStatus }; onConvert?: (id: string) => void }) {
  const { act } = useApp();
  const { acc, user } = useInventory(r.project);
  const [mode, setMode] = useState<"" | "extend" | "cancel">("");
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState(addHours(r.expiresAt < DEMO_NOW ? DEMO_NOW : r.expiresAt, 48));
  const mine = !user || acc.manager || r.seller.id === user.id;
  const h = hoursLeft(r.expiresAt);
  const canAct = acc.reserve && mine;
  return (
    <section className="inv-card">
      <h4>
        Reserva {r.id} <span className={`inv-tag small ${RES_CLASS[r.state]}`}>{r.state}</span>
        {r.origin === "ejemplo" && <small className="muted"> · registro de ejemplo</small>}
      </h4>
      <dl className="file-summary cols-3">
        <div><dt>Cliente</dt><dd>{r.customer.name}</dd></div>
        <div><dt>Vendedor</dt><dd>{r.seller.name}</dd></div>
        <div><dt>Creada</dt><dd>{fmtDateTime(r.createdAt)}</dd></div>
        <div><dt>Vence</dt><dd className={h < 0 ? "neg" : h <= 48 ? "warn" : ""}>{fmtDateTime(r.expiresAt)} · {h < 0 ? `vencida hace ${-h} h` : `faltan ${h} h`}</dd></div>
        {acc.listPrice && r.price !== undefined && <div><dt>Precio conversado</dt><dd className="num">{moneyIn(r.price, r.currency)}</dd></div>}
        {r.parkings.length > 0 && <div><dt>Cocheras</dt><dd>{r.parkings.map((p) => p.split(":").pop()).join(", ")}</dd></div>}
        {r.notes && <div className="wide"><dt>Notas</dt><dd>{r.notes}</dd></div>}
      </dl>
      {r.state === "Vencida" && <p className="callout">La reserva venció el {fmtDateTime(r.expiresAt)}. La unidad sigue bloqueada hasta que se libere (paso separado) o se extienda.</p>}
      {mode === "extend" && (
        <form className="e-form" onSubmit={(e) => { e.preventDefault(); if (act({ type: "reservation-extend", id: r.id, expiresAt: until, reason })) { setMode(""); setReason(""); } }}>
          <div className="form-row">
            <label>Nuevo vencimiento<input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} required /></label>
            <label>Motivo<input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={120} /></label>
          </div>
          <div className="form-actions"><button type="button" className="btn" onClick={() => setMode("")}>Volver</button><button className="btn primary">Extender</button></div>
        </form>
      )}
      {mode === "cancel" && (
        <form className="e-form" onSubmit={(e) => { e.preventDefault(); if (act({ type: "reservation-cancel", id: r.id, reason })) { setMode(""); setReason(""); } }}>
          <label>Motivo de la cancelación (obligatorio)<input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={160} /></label>
          <div className="form-actions"><button type="button" className="btn" onClick={() => setMode("")}>Volver</button><button className="btn danger">Cancelar reserva</button></div>
        </form>
      )}
      {mode === "" && canAct && (
        <div className="form-actions start">
          {onConvert && r.state === "Activa" && <button className="btn primary small" onClick={() => onConvert(r.id)}>Convertir en venta</button>}
          <button className="btn small" onClick={() => setMode("extend")}>Extender</button>
          {r.state === "Vencida" && <button className="btn small" onClick={() => act({ type: "reservation-release", id: r.id })}>Liberar unidad</button>}
          <button className="btn small ghost" onClick={() => setMode("cancel")}>Cancelar</button>
        </div>
      )}
      {mode === "" && acc.reserve && !mine && <p className="muted small">Reserva de otro vendedor: solo el vendedor o un responsable puede extenderla, cancelarla o convertirla.</p>}
      <details className="inv-res-hist">
        <summary>Historial de la reserva ({r.history.length})</summary>
        <ul className="inv-mini">{r.history.map((h, i) => <li key={i}>{fmtDateTime(h.at)} · {h.action}{h.detail ? ` · ${h.detail}` : ""} <small>{h.by}</small></li>)}</ul>
      </details>
    </section>
  );
}

/** Lista de reservas del proyecto: estado, vendedor, vencimiento. */
export function ReservationsTab({ project, onOpenUnit }: { project: string; onOpenUnit: (id: string) => void }) {
  const { state } = useApp();
  const { acc } = useInventory(project);
  const [st, setSt] = useState<"" | ReservationStatus>("");
  const [seller, setSeller] = useState("");
  const all = reservationsOf(state).filter((r) => r.project === project).map((r) => ({ ...r, state: reservationStatus(r) }));
  const sellers = [...new Set(all.map((r) => r.seller.name))];
  const rows = all.filter((r) => (!st || r.state === st) && (!seller || r.seller.name === seller)).sort((a, b) => (a.state === "Activa" || a.state === "Vencida" ? 0 : 1) - (b.state === "Activa" || b.state === "Vencida" ? 0 : 1) || a.expiresAt.localeCompare(b.expiresAt));
  if (!acc.client) return <p className="muted">Las reservas requieren permiso de ventas.</p>;
  return (
    <section className="inv-panel">
      <div className="inv-toolbar">
        <label>Estado<select value={st} onChange={(e) => setSt(e.target.value as ReservationStatus | "")}><option value="">Todos</option>{(["Activa", "Vencida", "Cancelada", "Convertida en venta", "Liberada"] as const).map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Vendedor<select value={seller} onChange={(e) => setSeller(e.target.value)}><option value="">Todos</option>{sellers.map((x) => <option key={x}>{x}</option>)}</select></label>
        <span className="inv-count">{rows.length} reserva(s)</span>
      </div>
      <div className="table-wrap">
        <table className="data inv-table">
          <caption className="sr-only">Reservas de {pname(project)}</caption>
          <thead><tr><th>Reserva</th><th>Unidad</th><th>Cliente</th><th>Vendedor</th><th>Creada</th><th>Vence</th><th>Estado</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const h = hoursLeft(r.expiresAt);
              return (
                <tr key={r.id}>
                  <td>{r.id}</td>
                  <td><button className="link" onClick={() => onOpenUnit(r.unitId)}>{units.some((u) => u.id === r.unitId) ? unitShort(r.unitId) : r.unitId}</button></td>
                  <td>{r.customer.name}</td>
                  <td>{r.seller.name}</td>
                  <td>{fmtDateTime(r.createdAt)}</td>
                  <td>{fmtDateTime(r.expiresAt)}{r.state === "Activa" && <small className={h <= 48 ? "warn" : "muted"}> · {h} h</small>}</td>
                  <td><span className={`inv-tag small ${RES_CLASS[r.state]}`}>{r.state}</span>{r.reason && <small className="muted"> {r.reason}</small>}</td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={7} className="muted">Sin reservas con ese filtro.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Políticas de inventario (solo administrador general). */
export function InventorySettingsDrawer({ onClose }: { onClose: () => void }) {
  const { act, state } = useApp();
  const s = inventorySettingsOf(state);
  const [hours, setHours] = useState(String(s.reservationHours));
  const [pk, setPk] = useState(s.parkingIndependentSale);
  const pol = salesPolicyOf(state);
  const [warnPct, setWarnPct] = useState(String(pol.warnPct));
  const [mgrPct, setMgrPct] = useState(String(pol.managerPct));
  const [days, setDays] = useState(String(pol.quoteDays));
  return (
    <Drawer open onClose={onClose} title="Políticas de inventario" eyebrow="Configuración de la empresa">
      <form className="e-form" onSubmit={(e) => {
        e.preventDefault();
        const changed = Number(warnPct) !== pol.warnPct || Number(mgrPct) !== pol.managerPct || Number(days) !== pol.quoteDays;
        if (changed && !act({ type: "sales-policy", policy: { warnPct: Number(warnPct), managerPct: Number(mgrPct), quoteDays: Number(days) } })) return;
        if (act({ type: "inventory-settings", settings: { reservationHours: Number(hours), parkingIndependentSale: pk } })) onClose();
      }}>
        <p className="drawer-intro"><Settings2 size={14} /> Valores que define la empresa. Se aplican a las reservas nuevas; las existentes conservan su vencimiento.</p>
        <label>Duración por defecto de una reserva (horas)<input type="number" min={1} max={1440} value={hours} onChange={(e) => setHours(e.target.value)} required /></label>
        <label className="check-row">
          <input type="checkbox" checked={pk} onChange={(e) => setPk(e.target.checked)} disabled={!PARKING_SALE_FLOW_READY} /> Habilitar venta independiente de cocheras
        </label>
        <p className="callout">
          Bloqueado: la venta de cocheras sin unidad se habilitará cuando la empresa confirme su política comercial y contable y esté terminado su flujo de venta (precio, contrato y cobro propios). Hoy las cocheras se reservan y venden junto con su unidad.
        </p>
        <fieldset className="sl-fs">
          <legend>Reglas de precio (demo, editables)</legend>
          <p className="muted small">No son la política de la empresa: valores de ejemplo para la demostración. Se aplican a reservas, cotizaciones y ventas nuevas.</p>
          <label>Aviso por desvío frente a la lista (%)<input type="number" min={1} max={99} value={warnPct} onChange={(e) => setWarnPct(e.target.value)} required /></label>
          <label>Requiere un responsable desde (%)<input type="number" min={2} max={100} value={mgrPct} onChange={(e) => setMgrPct(e.target.value)} required /></label>
          <label>Validez de las cotizaciones (días)<input type="number" min={1} max={90} value={days} onChange={(e) => setDays(e.target.value)} required /></label>
        </fieldset>
        <div className="form-actions"><button type="button" className="btn" onClick={onClose}>Cancelar</button><button className="btn primary">Guardar</button></div>
      </form>
    </Drawer>
  );
}

export type { Actor };
