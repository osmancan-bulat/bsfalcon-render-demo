"use client";
import { transferPacket } from "@/lib/handover";
import { useRouter } from "next/navigation";
// Administración de edificios (segundo espacio de trabajo). ESCENARIO FUTURO SIMULADO de LUZZO después de la entrega:
// unidades, propietarios y residentes, expensas, cobranzas y morosidad, gastos comunes, mantenimiento, incidencias,
// proveedores, servicios, reservas de amenities, documentos e informes. Las expensas se llevan en guaraníes y están
// separadas de las cuotas de compraventa (no se suman ni se compensan).
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Building, AlertTriangle, Plus, Check, X, Phone, MessageCircle } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { Badge, Panel, Empty, Drawer } from "../enterprise/shared";
import Attachments from "../treasury/attachments";
import { SNAPSHOT, allCustomers } from "@/lib/enterprise";
import { date, moneyIn } from "@/lib/data";
import { unitById } from "@/lib/units";
import { isDelivered } from "@/lib/aftersales";
import { AMENITIES, SLOTS, buildingCash, buildingSummary, feeBalance, feePaid, feeFor, seedBuildings, unitFeeAccount, type WorkOrder, type Incident, type BUnit } from "@/lib/buildings";

const TABS: [string, string][] = [
  ["resumen", "Resumen"], ["unidades", "Unidades"], ["propietarios", "Propietarios y residentes"], ["expensas", "Expensas"],
  ["cobranzas", "Cobranzas y morosidad"], ["gastos", "Gastos comunes"], ["mantenimiento", "Mantenimiento"], ["incidencias", "Incidencias"],
  ["proveedores", "Proveedores"], ["servicios", "Servicios"], ["reservas", "Reservas de amenities"], ["documentos", "Documentos"], ["informes", "Informes del edificio"],
];
const gs = (n: number) => moneyIn(n, "PYG");

export default function BuildingsView({ urlTab }: { urlTab?: string | null }) {
  const router = useRouter();
  const { state, act } = useApp();
  const auth = useAuthOptional();
  const editable = !auth || auth.can("edificio", "edit");
  const b = state.buildings ?? seedBuildings;
  const bld = b.buildings[0];
  const sum = buildingSummary(b, bld.id);
  // La sección sale de la dirección (?tab=): el menú lateral, la barra inferior y "Más" llevan directo a cada una.
  const tab = urlTab && TABS.some(([k]) => k === urlTab) ? urlTab : "resumen";
  const go = (t: string) => router.replace(`/edificios/?tab=${t}`, { scroll: false });
  const label = (unitId: string) => b.bunits.find((u) => u.unitId === unitId)?.label ?? unitById(unitId)?.label ?? unitId;
  const periods = [...new Set(b.fees.map((f) => f.period))].sort().reverse();
  const [selectedUnit, setSelectedUnit] = useState<string | null>(null);
  const [opening, setOpening] = useState("");
  const currentPeriod = SNAPSHOT.slice(0, 7);
  const monthFees = b.fees.filter((f) => f.building === bld.id && f.period === currentPeriod);
  const monthCharged = monthFees.reduce((n, f) => n + f.amount, 0);
  const monthPaid = monthFees.reduce((n, f) => n + feePaid(b, f.id), 0);
  const cash = buildingCash(b, bld.id);

  return (
    <div className="fc-page cu-bld">
      <header className="fc-head">
        <div>
          <span className="eyebrow">Administración de edificios · {bld.name}</span>
          <h1>Administración de edificios</h1>
          <p>Unidades, expensas, cobranzas, mantenimiento y amenities del edificio, separados de la gestión de ventas.</p>
        </div>
      </header>
      <p className="callout cu-sim"><AlertTriangle size={15} /> <b>Escenario futuro simulado.</b> LUZZO aún no fue entregado. Propietarios, expensas y gastos son datos de ejemplo para probar la administración futura.</p>

      {tab === "resumen" && (
        <>
          <section className="cu-bld-finance" aria-label="Resumen financiero del edificio">
            <div className="cu-bld-finance-main">
              <span className="eyebrow">CONSORCIO LUZZO · PYG</span>
              <h2>Saldo del edificio</h2>
              <strong>{gs(cash)}</strong>
              <small>{bld.openingBalance === undefined ? "Apertura pendiente · importe basado en movimientos registrados" : `Apertura ${gs(bld.openingBalance)} + movimientos registrados`}</small>
            </div>
            <div className="cu-bld-finance-stats">
              <div><span>Expensas del mes</span><b>{gs(monthPaid)}</b><small><span>Emitidos</span> {gs(monthCharged)} · {currentPeriod}</small></div>
              <div><span>Morosidad</span><b>{gs(sum.overdue)}</b><small>{sum.morosos} unidades con atraso</small></div>
              <div><span>Gastos comunes</span><b>{gs(sum.expenses)}</b><small>{gs(sum.expensesUnpaid)} sin pagar</small></div>
            </div>
          </section>
          {editable && bld.openingBalance === undefined && <form className="cu-bld-opening" onSubmit={(e) => { e.preventDefault(); if (act({ type: "bld-opening", building: bld.id, amount: Number(opening.replace(/[.\s]/g, "")) })) setOpening(""); }}><label>Saldo de apertura del edificio (₲)<input inputMode="numeric" value={opening} onChange={(e) => setOpening(e.target.value)} required placeholder="0" /></label><button className="btn small" type="submit">Registrar apertura</button><small>Una sola vez · cuenta separada de la constructora</small></form>}
          <div className="cu-bld-actions">
            <button className="btn primary" onClick={() => go("cobranzas")}>Cobrar expensa</button>
            <button className="btn" onClick={() => go("gastos")}>Registrar gasto</button>
            <button className="btn" onClick={() => go("unidades")}>Abrir unidad</button>
            <button className="btn" onClick={() => go("incidencias")}>Ver incidencias</button>
          </div>
          <div className="fc-grid">
            <Panel title="Pendientes del edificio" subtitle="Mantenimiento, incidencias y reservas próximas">
              <ul className="fh-list">
                {b.orders.filter((o) => o.status !== "Resuelto").map((o) => (
                  <li key={o.id} onClick={() => go("mantenimiento")} className="cu-bld-link"><span className={`fh-date ${o.due < SNAPSHOT ? "red" : ""}`}>{date(o.due).replace(/ \d{4}$/, "")}</span><span><b>{o.title}</b><small>{o.id} · {o.area} · <span>{o.status}</span></small></span><em>{gs(o.cost)}</em></li>
                ))}
                {b.incidents.filter((i) => i.status !== "Cerrada").map((i) => (
                  <li key={i.id} onClick={() => go("incidencias")} className="cu-bld-link"><span className="fh-date">{i.priority === "Alta" ? "!" : "·"}</span><span><b>{i.title}</b><small>{i.id} · {i.reportedBy} · <span>{i.status}</span></small></span></li>
                ))}
                {b.bookings.filter((x) => x.status === "Confirmada" && x.date >= SNAPSHOT).map((x) => (
                  <li key={x.id}><span className="fh-date">{date(x.date).replace(/ \d{4}$/, "")}</span><span><b>{x.amenity}</b><small>Depto. {label(x.unitId)} · {x.slot}</small></span></li>
                ))}
              </ul>
            </Panel>
            <Panel title="Cuentas del edificio" subtitle="Separadas de la desarrolladora">
              <div className="cu-bld-mini"><span>Expensas por cobrar</span><b>{gs(sum.balance)}</b></div>
              <div className="cu-bld-mini"><span>Gastos comunes pendientes</span><b>{gs(sum.expensesUnpaid)}</b></div>
              <div className="cu-bld-mini"><span>Trabajos · incidencias</span><b>{sum.openOrders} · {sum.openIncidents}</b></div>
              <p className="fc-note">Los cobros del edificio no reducen las cuotas de compraventa. La transferencia se realiza tras la entrega de llaves.</p>
            </Panel>
          </div>
        </>
      )}

      {tab === "unidades" && <UnitsTab editable={editable} onOpen={setSelectedUnit} />}

      {tab === "propietarios" && (
        <Panel title="Propietarios y residentes" subtitle={`${b.bunits.length} unidades`}>
          <div className="e-table-wrap">
            <table className="cu-due-table">
              <thead><tr><th>Unidad</th><th>Propietario</th><th>Residente</th><th>Tipo</th><th>Desde</th><th>Origen</th></tr></thead>
              <tbody>
                {b.bunits.map((u) => (
                  <tr key={u.unitId}>
                    <td data-label="Unidad"><button className="cu-bld-unit-button" onClick={() => setSelectedUnit(u.unitId)}>Depto. {u.label}</button><small>{u.m2} m²</small></td>
                    <td data-label="Propietario">{u.owner}</td>
                    <td data-label="Residente">{u.resident}</td>
                    <td data-label="Tipo"><Badge tone={u.residentType === "Inquilino" ? "info" : u.residentType === "Desocupada" ? "neutral" : "green"}>{u.residentType}</Badge></td>
                    <td data-label="Desde">{date(u.since)}</td>
                    <td data-label="Origen">{u.sim ? <Badge tone="neutral">Simulación</Badge> : <Badge tone="green">Transferida</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === "expensas" && (
        <div className="fc-grid">
          <Panel title="Expensas por período" subtitle={`Expensa ordinaria = m² × ${gs(bld.feePerM2)} (valor de ejemplo)`}>
            {periods.map((p) => {
              const fs = b.fees.filter((f) => f.period === p);
              const ch = fs.reduce((a, f) => a + f.amount, 0), pd = fs.reduce((a, f) => a + feePaid(b, f.id), 0);
              return (
                <div key={p} id={`expensas-${p}`} className="cu-period">
                  <b>{p.slice(5)}/{p.slice(0, 4)}</b>
                  <span>{fs.length} unidades · vence {date(fs[0].due)}</span>
                  <span>Emitido {gs(ch)} · cobrado {gs(pd)} · saldo <b className={ch - pd > 0 ? "neg" : ""}>{gs(ch - pd)}</b></span>
                </div>
              );
            })}
          </Panel>
          {editable && <GenerateFees />}
        </div>
      )}

      {tab === "cobranzas" && <Collections editable={editable} />}

      {tab === "gastos" && (
        <div className="fc-grid">
          <Panel title="Gastos comunes" subtitle={`Total ${gs(sum.expenses)} · sin pagar ${gs(sum.expensesUnpaid)}`}>
            <ul className="fh-list">
              {b.expenses.map((e) => (
                <li key={e.id}><span className="fh-date">{date(e.date).replace(/ \d{4}$/, "")}</span><span><b>{e.concept}</b><small>{e.id} · {e.category} · {e.provider}</small></span><em>{gs(e.amount)}</em><Badge tone={e.paid ? "green" : "amber"}>{e.paid ? "Pagado" : "Pendiente"}</Badge></li>
              ))}
            </ul>
          </Panel>
          {editable && (
            <Panel title="Registrar gasto común" subtitle="Se imputa al consorcio, no a la obra">
              <form
                className="bg-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  if (act({ type: "bld-expense", record: { building: bld.id, date: String(f.get("date")), concept: String(f.get("concept")), category: String(f.get("category")), provider: String(f.get("provider")), amount: Number(String(f.get("amount")).replace(/[.\s]/g, "")), paid: f.get("paid") === "on" } }))
                    e.currentTarget.reset();
                }}
              >
                <label>Concepto<input name="concept" required placeholder="Ej.: reparación de portón de cocheras" /></label>
                <label>Categoría<select name="category">{["Mantenimiento", "Limpieza", "Seguridad", "Servicios", "Insumos", "Administración"].map((c) => <option key={c}>{c}</option>)}</select></label>
                <label>Proveedor<input name="provider" required /></label>
                <label>Fecha<input name="date" type="date" defaultValue={SNAPSHOT} required /></label>
                <label>Monto (₲)<input name="amount" inputMode="numeric" required /></label>
                <label className="cu-check"><input name="paid" type="checkbox" defaultChecked /> Pagado</label>
                <button className="btn primary" type="submit"><Plus size={15} /> Registrar</button>
              </form>
            </Panel>
          )}
        </div>
      )}

      {tab === "mantenimiento" && <Orders editable={editable} />}
      {tab === "incidencias" && <Incidents editable={editable} />}

      {tab === "proveedores" && (
        <Panel title="Proveedores del edificio" subtitle="Contratos de servicio (ejemplos)">
          <ul className="fh-list">
            {b.providers.map((p) => (
              <li key={p.id}><span className="fh-date">{p.id.slice(4)}</span><span><b>{p.name}</b><small>{p.service}{p.contractEnd ? ` · contrato hasta ${date(p.contractEnd)}` : ""}</small></span><em>{p.monthly ? `${gs(p.monthly)}/mes` : "—"}</em></li>
            ))}
          </ul>
        </Panel>
      )}

      {tab === "servicios" && (
        <Panel title="Servicios del edificio" subtitle="Facturas de áreas comunes (montos de ejemplo)">
          <ul className="fh-list">
            {b.services.map((v) => (
              <li key={v.id}>
                <span className={`fh-date ${v.status === "Pendiente" && v.due < SNAPSHOT ? "red" : ""}`}>{date(v.due).replace(/ \d{4}$/, "")}</span>
                <span><b>{v.name}</b><small>{v.provider} · {v.account}</small></span>
                <em>{gs(v.amount)}</em>
                {v.status === "Pagado" ? <Badge tone="green">Pagado</Badge> : editable ? <button className="btn small" onClick={() => act({ type: "bld-service-pay", id: v.id })}>Registrar pago</button> : <Badge tone="amber">Pendiente</Badge>}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {tab === "reservas" && <Bookings editable={editable} />}

      {tab === "documentos" && (
        <Panel title="Documentos del edificio" subtitle="Reglamentos y actas (ejemplos)">
          <ul className="fh-list">
            {b.docs.map((d) => (
              <li key={d.id}><span className="fh-date">{d.kind.slice(0, 3)}</span><span><b>{d.title}</b><small>{d.id} · {date(d.date)}</small></span><Badge tone="neutral">{d.status}</Badge></li>
            ))}
          </ul>
          <Attachments record={`edificio:${bld.id}`} project="luzzo" module="edificio" kind="Documento del edificio" sensitive={false} />
        </Panel>
      )}

      {tab === "informes" && <BuildingReport />}
      <UnitFile unit={b.bunits.find((u) => u.unitId === selectedUnit)} editable={editable} onClose={() => setSelectedUnit(null)} go={(t) => { setSelectedUnit(null); go(t); }} />
    </div>
  );
}

function UnitsTab({ editable, onOpen }: { editable: boolean; onOpen: (id: string) => void }) {
  const { state, act } = useApp();
  const b = state.buildings ?? seedBuildings;
  const sold = allCustomers(state).filter((c) => c.project === "luzzo");
  const pendingTransfer = sold.filter((c) => isDelivered(state.aftersales, c.id) && !b.bunits.some((u) => u.unitId === c.id && !u.sim));
  return (
    <div className="fc-grid">
      <Panel title="Unidades en administración" subtitle="Expensa mensual según m² · saldo de expensas (independiente de la compraventa)">
        <div className="e-table-wrap">
          <table className="cu-due-table">
            <thead><tr><th>Unidad</th><th>m²</th><th className="numeric">Expensa mensual</th><th className="numeric">Saldo expensas</th><th>Origen</th></tr></thead>
            <tbody>
              {b.bunits.map((u) => {
                const a = unitFeeAccount(b, u.unitId);
                return (
                  <tr key={u.unitId} className={a.overdue > 0 ? "late" : ""}>
                    <td data-label="Unidad"><button className="cu-bld-unit-button" onClick={() => onOpen(u.unitId)}>Depto. {u.label}</button><small>{u.owner}</small></td>
                    <td data-label="m²">{u.m2}</td>
                    <td data-label="Expensa" className="numeric">{moneyIn(feeFor(u.m2, b.buildings[0].feePerM2), "PYG")}</td>
                    <td data-label="Saldo" className="numeric">{a.balance ? <b className={a.overdue ? "neg" : ""}>{moneyIn(a.balance, "PYG")}</b> : "—"}</td>
                    <td data-label="Origen">{u.sim ? <Badge tone="neutral">Simulación</Badge> : <Badge tone="green">Transferida</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Transferencia desde Entregas" subtitle="Solo unidades vendidas con llaves entregadas">
        {pendingTransfer.length === 0 ? (
          <Empty title="Sin unidades para transferir" detail="Hoy ninguna unidad de LUZZO tiene la entrega de llaves registrada. Registre los pasos en Entregas y postventa para probar la transferencia." />
        ) : (
          <ul className="fh-list">
            {pendingTransfer.map((c) => {
              const u = unitById(c.id);
              return (
                <li key={c.id}>
                  <span className="fh-date">{u?.label}</span>
                  <span><b>{c.name}</b><small>{u?.type} · {u?.gross} m²</small></span>
                  {editable && <button className="btn primary small" onClick={() => { const pk = transferPacket(state, c.id); if (pk) act({ type: "bld-transfer", ...pk, date: SNAPSHOT }); }}>Transferir</button>}
                </li>
              );
            })}
          </ul>
        )}
        <Link className="e-text-link" href="/postventa">Ir a Entregas y postventa</Link>
      </Panel>
    </div>
  );
}

function UnitFile({ unit, editable, onClose, go }: { unit?: BUnit; editable: boolean; onClose: () => void; go: (tab: string) => void }) {
  const { state, act } = useApp();
  const b = state.buildings ?? seedBuildings;
  const [payId, setPayId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [editPhone, setEditPhone] = useState(false);
  const [phoneValue, setPhoneValue] = useState("");
  const account = unit ? unitFeeAccount(b, unit.unitId) : null;
  const next = account?.fees.find((f) => feeBalance(b, f) > 0);
  const phone = unit?.phone?.replace(/\D/g, "") ?? "";
  return <Drawer open={!!unit} title={`Depto. ${unit?.label ?? ""}`} eyebrow="LUZZO · EXPEDIENTE DE LA UNIDAD" onClose={onClose} wide className="cf-drawer cu-bld-drawer">
    {unit && account && <div className="cu-bld-file">
      <div className="cu-bld-file-meta"><b>{unit.owner}</b><span>{unit.sim ? "Simulación futura" : "Transferida tras entrega"} · {unit.m2} m²{unit.parkings?.length ? ` · Cochera ${unit.parkings.join(", ")}` : ""}</span></div>
      <div className="cf-contact cu-bld-contact-row">
        <div><small>Propietario / residente</small><strong>{unit.residentType === "Inquilino" ? `${unit.owner} · ${unit.resident}` : unit.residentType === "Desocupada" ? `${unit.owner} · Unidad desocupada` : unit.owner}</strong></div>
        <div className="cf-contact-actions">
          <b className="cf-phone"><Phone size={17} />{unit.phone || "Teléfono no registrado"}</b>
          {phone && <><a className="btn small" href={`tel:${unit.phone}`}>Llamar</a><a className="btn small cf-whatsapp" href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={15} /> WhatsApp</a></>}
          {editable && <button className="btn small" onClick={() => { setPhoneValue(unit.phone ?? ""); setEditPhone(!editPhone); }}>{phone ? "Editar teléfono" : "Agregar teléfono"}</button>}
        </div>
        {editPhone && <form className="cu-bld-phone-edit" onSubmit={(e) => { e.preventDefault(); if (act({ type: "bld-unit-contact", unitId: unit.unitId, phone: phoneValue })) setEditPhone(false); }}><input type="tel" value={phoneValue} onChange={(e) => setPhoneValue(e.target.value)} placeholder="+595…" aria-label="Teléfono del propietario" required /><button className="btn primary" type="submit">Guardar</button></form>}
      </div>
      <section className="cf-finance cu-bld-finance-file">
        <div className="cf-finance-main"><header><h3><Building size={19} /> Expensas de la unidad</h3><span className="cf-currency">PYG</span></header><dl><div><dt>Expensa mensual</dt><dd>{gs(feeFor(unit.m2, b.buildings[0].feePerM2))}</dd></div><div><dt>Cobrado</dt><dd>{gs(account.paid)}</dd></div><div><dt>Saldo de expensas</dt><dd>{gs(account.balance)}</dd></div></dl><small>Vencido {gs(account.overdue)} · separado de la compraventa</small></div>
        <div className="cf-next"><h4>Próxima expensa</h4>{next ? <><strong>{gs(feeBalance(b, next))}</strong><small>{date(next.due)} · {next.period}</small>{editable && <button className="btn primary small" onClick={() => { setPayId(next.id); setAmount(String(feeBalance(b, next))); }}>Cobrar expensa</button>}</> : <strong>Sin saldo pendiente</strong>}</div>
      </section>
      <div className="cf-columns cu-bld-columns"><section className="cf-card"><header><h3>Expensas y cobros</h3><button className="cf-link" onClick={() => go("cobranzas")}>Todas las cobranzas</button></header>{account.fees.length ? <ul className="fh-list">{account.fees.map((f) => { const left = feeBalance(b, f); return <li key={f.id} className={payId === f.id ? "open" : ""}><span className="fh-date">{f.period.slice(5)}/{f.period.slice(2,4)}</span><span><b>{gs(f.amount)}</b><small>Vence {date(f.due)} · cobrado {gs(feePaid(b, f.id))}</small></span><em className={left && f.due < SNAPSHOT ? "neg" : ""}>{left ? gs(left) : "Pagado"}</em>{editable && left > 0 && <button className="btn small" onClick={() => { setPayId(f.id); setAmount(String(left)); }}>Cobrar</button>}{payId === f.id && <form className="cu-inline-pay" onSubmit={(e) => { e.preventDefault(); if (act({ type: "bld-fee-pay", feeId: f.id, amount: Number(amount.replace(/[.\s]/g, "")), date: SNAPSHOT, method: "Transferencia bancaria" })) setPayId(null); }}><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Monto a cobrar (₲)" /><button className="btn primary small" type="submit">Registrar ₲</button><button className="icon-button" type="button" onClick={() => setPayId(null)} aria-label="Cancelar"><X size={14}/></button></form>}</li>; })}</ul> : <p className="muted">No hay expensas emitidas para esta unidad.</p>}</section>
      <div className="cf-stack"><section className="cf-card"><header><h3>Unidad y áreas comunes</h3></header><p>{unit.residentType === "Inquilino" ? `Inquilino: ${unit.resident}` : unit.residentType === "Desocupada" ? "Unidad desocupada" : "Reside el propietario"}</p><div className="cu-bld-actions"><button className="cf-link" onClick={() => go("incidencias")}>Incidencias</button><button className="cf-link" onClick={() => go("reservas")}>Áreas comunes</button></div>{b.incidents.filter((i) => i.unitId === unit.unitId && i.status !== "Cerrada").map((i) => <p key={i.id} className="fc-note">Incidencia pendiente: {i.title}</p>)}</section><section className="cf-card"><header><h3>Documentos</h3><button className="cf-link" onClick={() => go("documentos")}>Archivo del edificio</button></header><Attachments record={`edificio:unidad:${unit.unitId}`} project="luzzo" module="edificio" kind="Documento de unidad" sensitive={false} /></section></div></div>
    </div>}
  </Drawer>;
}

function GenerateFees() {
  const { state, act } = useApp();
  const b = state.buildings ?? seedBuildings;
  const [period, setPeriod] = useState("2026-12");
  const [due, setDue] = useState("2026-12-10");
  const preview = b.bunits.reduce((a, u) => a + feeFor(u.m2, b.buildings[0].feePerM2), 0);
  return (
    <Panel title="Generar expensas" subtitle="Crea un cargo por unidad para el período">
      <form className="bg-form" onSubmit={(e) => { e.preventDefault(); act({ type: "bld-fee-generate", building: b.buildings[0].id, period, due }); }}>
        <label>Período (AAAA-MM)<input value={period} onChange={(e) => setPeriod(e.target.value)} pattern="\d{4}-\d{2}" required /></label>
        <label>Vencimiento<input type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></label>
        <p className="fc-note">{b.bunits.length} unidades · total estimado {moneyIn(preview, "PYG")}. Un período ya generado no se duplica.</p>
        <button className="btn primary" type="submit"><Plus size={15} /> Generar expensas</button>
      </form>
    </Panel>
  );
}

function Collections({ editable }: { editable: boolean }) {
  const { state, act } = useApp();
  const b = state.buildings ?? seedBuildings;
  const [sel, setSel] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const open = useMemo(() => b.fees.filter((f) => feeBalance(b, f) > 0).sort((x, y) => x.due.localeCompare(y.due)), [b]);
  const label = (id: string) => b.bunits.find((u) => u.unitId === id)?.label ?? id;
  const morosos = b.bunits.map((u) => ({ u, a: unitFeeAccount(b, u.unitId) })).filter((x) => x.a.overdue > 0);
  return (
    <div className="fc-grid">
      <Panel title="Expensas pendientes" subtitle={`${open.length} cargos con saldo · elija uno para registrar el cobro`}>
        <ul className="fh-list">
          {open.map((f) => {
            const left = feeBalance(b, f);
            return (
              <li key={f.id} className={sel === f.id ? "open" : ""}>
                <span className={`fh-date ${f.due < SNAPSHOT ? "red" : ""}`}>{f.period.slice(5)}/{f.period.slice(2, 4)}</span>
                <span><b>Depto. {label(f.unitId)}</b><small>{f.concept} · vence {date(f.due)}{feePaid(b, f.id) ? ` · pagado ${moneyIn(feePaid(b, f.id), "PYG")}` : ""}</small></span>
                <em className={f.due < SNAPSHOT ? "neg" : ""}>{moneyIn(left, "PYG")}</em>
                {editable && <button className="btn small" onClick={() => { setSel(sel === f.id ? null : f.id); setAmount(String(left)); }}>Cobrar</button>}
                {sel === f.id && (
                  <form className="cu-inline-pay" onSubmit={(e) => { e.preventDefault(); if (act({ type: "bld-fee-pay", feeId: f.id, amount: Number(amount.replace(/[.\s]/g, "")), date: SNAPSHOT, method: "Transferencia bancaria" })) setSel(null); }}>
                    <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Monto a cobrar (₲)" />
                    <button className="btn primary small" type="submit"><Check size={13} /> Registrar</button>
                    <button className="icon-button" type="button" aria-label="Cancelar" onClick={() => setSel(null)}><X size={14} /></button>
                  </form>
                )}
              </li>
            );
          })}
          {open.length === 0 && <li className="muted">No hay expensas pendientes.</li>}
        </ul>
      </Panel>
      <Panel title="Morosidad" subtitle={`${morosos.length} unidades con expensas vencidas`}>
        <ul className="fh-list">
          {morosos.map(({ u, a }) => (
            <li key={u.unitId}><span className="fh-date red">{u.label}</span><span><b>{u.owner}</b><small>{a.fees.filter((f) => feeBalance(b, f) > 0 && f.due < SNAPSHOT).length} períodos vencidos</small></span><em className="neg">{moneyIn(a.overdue, "PYG")}</em></li>
          ))}
          {morosos.length === 0 && <li className="muted">Sin morosidad.</li>}
        </ul>
        <p className="fc-note">La morosidad de expensas no se mezcla con las cuotas de compraventa de la Desarrolladora.</p>
      </Panel>
    </div>
  );
}

function Orders({ editable }: { editable: boolean }) {
  const { state, act } = useApp();
  const b = state.buildings ?? seedBuildings;
  const next: Record<WorkOrder["status"], WorkOrder["status"] | null> = { Pendiente: "En curso", "En curso": "Resuelto", Resuelto: null };
  return (
    <div className="fc-grid">
      <Panel title="Órdenes de mantenimiento" subtitle="Preventivo y correctivo">
        <ul className="fh-list">
          {b.orders.map((o) => (
            <li key={o.id}>
              <span className={`fh-date ${o.status !== "Resuelto" && o.due < SNAPSHOT ? "red" : ""}`}>{date(o.due).replace(/ \d{4}$/, "")}</span>
              <span><b>{o.title}</b><small>{o.id} · {o.kind} · {o.area} · {o.provider}</small></span>
              <em>{moneyIn(o.cost, "PYG")}</em>
              <Badge tone={o.status === "Resuelto" ? "green" : o.status === "En curso" ? "info" : "amber"}>{o.status}</Badge>
              {editable && next[o.status] && <button className="btn small" onClick={() => act({ type: "bld-order-status", id: o.id, status: next[o.status]! })}>{next[o.status] === "En curso" ? "Iniciar" : "Resolver"}</button>}
            </li>
          ))}
        </ul>
      </Panel>
      {editable && (
        <Panel title="Nueva orden de mantenimiento" subtitle="Se agrega al Centro de Vencimientos">
          <form
            className="bg-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (act({ type: "bld-order", record: { building: b.buildings[0].id, title: String(f.get("title")), area: String(f.get("area")), kind: String(f.get("kind")) as WorkOrder["kind"], provider: String(f.get("provider")), due: String(f.get("due")), cost: Number(String(f.get("cost") || "0").replace(/[.\s]/g, "")) } }))
                e.currentTarget.reset();
            }}
          >
            <label>Trabajo<input name="title" required placeholder="Ej.: limpieza de filtros de la piscina" /></label>
            <label>Área<input name="area" required placeholder="Terraza · piscina" /></label>
            <label>Tipo<select name="kind"><option>Preventivo</option><option>Correctivo</option></select></label>
            <label>Proveedor<input name="provider" required /></label>
            <label>Fecha programada<input name="due" type="date" defaultValue={SNAPSHOT} required /></label>
            <label>Costo estimado (₲)<input name="cost" inputMode="numeric" /></label>
            <button className="btn primary" type="submit"><Plus size={15} /> Crear orden</button>
          </form>
        </Panel>
      )}
    </div>
  );
}

function Incidents({ editable }: { editable: boolean }) {
  const { state, act } = useApp();
  const b = state.buildings ?? seedBuildings;
  const next: Record<Incident["status"], Incident["status"] | null> = { Abierta: "En curso", "En curso": "Cerrada", Cerrada: null };
  return (
    <div className="fc-grid">
      <Panel title="Incidencias" subtitle="Reclamos de propietarios, residentes y portería">
        <ul className="fh-list">
          {b.incidents.map((i) => (
            <li key={i.id}>
              <span className="fh-date">{date(i.date).replace(/ \d{4}$/, "")}</span>
              <span><b>{i.title}</b><small>{i.id} · {i.reportedBy}{i.unitId ? ` · Depto. ${b.bunits.find((u) => u.unitId === i.unitId)?.label ?? ""}` : ""}</small></span>
              <Badge tone={i.status === "Cerrada" ? "green" : i.priority === "Alta" ? "red" : "amber"}>{i.status}</Badge>
              {editable && next[i.status] && <button className="btn small" onClick={() => act({ type: "bld-incident-status", id: i.id, status: next[i.status]! })}>{next[i.status] === "En curso" ? "Tomar" : "Cerrar"}</button>}
            </li>
          ))}
        </ul>
      </Panel>
      {editable && (
        <Panel title="Registrar incidencia">
          <form
            className="bg-form"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (act({ type: "bld-incident", record: { building: b.buildings[0].id, title: String(f.get("title")), reportedBy: String(f.get("by")), unitId: String(f.get("unit")) || undefined, date: SNAPSHOT, priority: String(f.get("priority")) as Incident["priority"] } }))
                e.currentTarget.reset();
            }}
          >
            <label>Descripción<input name="title" required /></label>
            <label>Reportado por<input name="by" required placeholder="Residente, portería…" /></label>
            <label>Unidad (opcional)<select name="unit"><option value="">Área común</option>{b.bunits.map((u) => <option key={u.unitId} value={u.unitId}>Depto. {u.label}</option>)}</select></label>
            <label>Prioridad<select name="priority"><option>Normal</option><option>Alta</option></select></label>
            <button className="btn primary" type="submit"><Plus size={15} /> Registrar</button>
          </form>
        </Panel>
      )}
    </div>
  );
}

function Bookings({ editable }: { editable: boolean }) {
  const { state, act } = useApp();
  const b = state.buildings ?? seedBuildings;
  const [f, setF] = useState({ amenity: AMENITIES[0] as string, unitId: b.bunits[0]?.unitId ?? "", date: "2026-11-21", slot: SLOTS[2] as string });
  const upcoming = [...b.bookings].sort((x, y) => x.date.localeCompare(y.date) || x.slot.localeCompare(y.slot));
  return (
    <div className="fc-grid">
      <Panel title="Reservas de amenities" subtitle="Quinchos, SUM, piscina y sala de reuniones">
        <ul className="fh-list">
          {upcoming.map((x) => (
            <li key={x.id}>
              <span className="fh-date">{date(x.date).replace(/ \d{4}$/, "")}</span>
              <span><b>{x.amenity}</b><small>{x.id} · Depto. {b.bunits.find((u) => u.unitId === x.unitId)?.label ?? x.unitId} · {x.slot}</small></span>
              <Badge tone={x.status === "Confirmada" ? "green" : "neutral"}>{x.status}</Badge>
              {editable && x.status === "Confirmada" && <button className="btn small" onClick={() => act({ type: "bld-booking-cancel", id: x.id })}>Cancelar</button>}
            </li>
          ))}
        </ul>
      </Panel>
      {editable && (
        <Panel title="Nueva reserva" subtitle="No se permite reservar el mismo espacio y horario dos veces">
          <form className="bg-form" onSubmit={(e) => { e.preventDefault(); act({ type: "bld-booking", record: { building: b.buildings[0].id, amenity: f.amenity, unitId: f.unitId, date: f.date, slot: f.slot } }); }}>
            <label>Espacio<select value={f.amenity} onChange={(e) => setF({ ...f, amenity: e.target.value })}>{AMENITIES.map((a) => <option key={a}>{a}</option>)}</select></label>
            <label>Unidad<select value={f.unitId} onChange={(e) => setF({ ...f, unitId: e.target.value })}>{b.bunits.map((u) => <option key={u.unitId} value={u.unitId}>Depto. {u.label} · {u.resident}</option>)}</select></label>
            <label>Fecha<input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></label>
            <label>Horario<select value={f.slot} onChange={(e) => setF({ ...f, slot: e.target.value })}>{SLOTS.map((s) => <option key={s}>{s}</option>)}</select></label>
            <button className="btn primary" type="submit"><Building size={15} /> Reservar</button>
          </form>
        </Panel>
      )}
    </div>
  );
}

function BuildingReport() {
  const { state } = useApp();
  const b = state.buildings ?? seedBuildings;
  const periods = [...new Set(b.fees.map((f) => f.period))].sort();
  const cats = [...new Set(b.expenses.map((e) => e.category))];
  const maxCh = Math.max(1, ...periods.map((p) => b.fees.filter((f) => f.period === p).reduce((a, f) => a + f.amount, 0)));
  return (
    <div className="fc-grid">
      <Panel title="Expensas: emitido y cobrado" subtitle="Por período · guaraníes">
        <div className="bg-bars">
          {periods.map((p) => {
            const fs = b.fees.filter((f) => f.period === p);
            const ch = fs.reduce((a, f) => a + f.amount, 0), pd = fs.reduce((a, f) => a + feePaid(b, f.id), 0);
            return (
              <div key={p} className="bg-bars-row">
                <b>{p.slice(5)}/{p.slice(0, 4)}</b>
                <div className="bg-bars-track"><i className="c" style={{ width: `${(ch / maxCh) * 100}%` }} /><i className="k" style={{ width: `${(pd / maxCh) * 100}%` }} /></div>
                <span className="num">{moneyIn(pd, "PYG")} / {moneyIn(ch, "PYG")} · {ch ? Math.round((pd / ch) * 100) : 0} %</span>
              </div>
            );
          })}
        </div>
        <div className="bg-legend"><span><i className="c" /> Emitido</span><span><i className="k" /> Cobrado</span></div>
      </Panel>
      <Panel title="Gastos comunes por categoría" subtitle="Registros de la simulación">
        <table className="cu-due-table">
          <thead><tr><th>Categoría</th><th className="numeric">Monto</th></tr></thead>
          <tbody>
            {cats.map((c) => <tr key={c}><td>{c}</td><td className="numeric">{moneyIn(b.expenses.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0), "PYG")}</td></tr>)}
          </tbody>
        </table>
        <p className="fc-note">Los informes se calculan con los mismos registros de expensas, cobros y gastos de esta sección.</p>
      </Panel>
    </div>
  );
}
