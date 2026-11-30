"use client";
// Impuestos: obligaciones tributarias y aportes con fecha, responsable y estado. Las fechas son EJEMPLOS editables;
// no se cargaron calendarios oficiales de la DNIT, del IPS ni de la municipalidad sin verificación.
import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, Plus } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { Badge, Panel, Drawer } from "../enterprise/shared";
import { SNAPSHOT, accountsOf } from "@/lib/enterprise";
import Attachments from "../treasury/attachments";
import { date, moneyIn } from "@/lib/data";
import { seedTaxes, taxDue } from "@/lib/taxes";
import { dayDiff } from "@/lib/vencimientos";

export default function TaxesView({ focusTaxId = null }: { focusTaxId?: string | null }) {
  const { state, act } = useApp();
  const auth = useAuthOptional();
  const editable = !auth || auth.can("impuesto", "edit");
  const [pay, setPay] = useState<string | null>(null);
  const [finalizing, setFinalizing] = useState<string | null>(null);
  const [finalAmount, setFinalAmount] = useState("");
  const [filter, setFilter] = useState<"pending" | "overdue" | "upcoming" | "paid">("pending");
  const [adding, setAdding] = useState(false);
  const [amt, setAmt] = useState("");
  const [payDate, setPayDate] = useState(SNAPSHOT);
  const [acct, setAcct] = useState("");
  const t = state.taxes ?? seedTaxes;
  const items = [...t.items].map((x) => ({ ...x, due: t.meta[`IMP:${x.id}`]?.due ?? x.due, owner: t.meta[`IMP:${x.id}`]?.owner ?? "Administración y Finanzas" })).sort((a, b) => a.due.localeCompare(b.due));
  const focused = t.items.find((x) => x.id === focusTaxId);
  useEffect(() => {
    if (!focused) return;
    setFilter(focused.status === "Pendiente" ? "pending" : "paid");
    const scroll = requestAnimationFrame(() => document.getElementById(`tax-${focused.id}`)?.scrollIntoView({ block: "center" }));
    return () => cancelAnimationFrame(scroll);
  }, [focused?.id, focused?.status]);
  const pending = items.filter((x) => x.status === "Pendiente");
  const filtered = items.filter((x) => filter === "paid" ? x.status !== "Pendiente" : x.status === "Pendiente" && (filter === "overdue" ? dayDiff(x.due) < 0 : filter === "upcoming" ? dayDiff(x.due) >= 0 && dayDiff(x.due) <= 30 : true));
  const [f, setF] = useState({ name: "", authority: "DNIT", period: "2026-11", due: "2026-12-19", amount: "" });
  return (
    <div className="fc-page cu-taxes">
      <header className="fc-head">
        <div>
          <span className="eyebrow">Impuestos · {date(SNAPSHOT)}</span>
          <h1>Obligaciones tributarias</h1>
          <p>IVA, retenciones, aportes al IPS, impuesto inmobiliario y otras obligaciones con responsable y aviso. Montos en guaraníes.</p>
        </div>
        <div className="sl-inline">
          <Link className="btn" href="/vencimientos">Ver en el Centro de Vencimientos</Link>
          {editable && <button type="button" className="btn primary" onClick={() => setAdding(true)}><Plus size={15} /> Agregar obligación</button>}
        </div>
      </header>
      <p className="callout"><AlertTriangle size={15} /> <b>Fechas de ejemplo.</b> En Paraguay muchos vencimientos dependen de la terminación del RUC y del calendario vigente. La empresa y su contador deben cargar las fechas reales; la demo no las define automáticamente.</p>
      <section className="fc-kpis">
        <div className="fc-kpi warn"><span>Pendientes</span><b>{pending.length}</b><small>{moneyIn(pending.reduce((a, x) => a + (x.amount ?? 0), 0), "PYG")} estimados</small></div>
        <div className="fc-kpi"><span>Vencen en 7 días</span><b>{pending.filter((x) => dayDiff(x.due) >= 0 && dayDiff(x.due) <= 7).length}</b><small>según fechas cargadas</small></div>
        <div className="fc-kpi"><span>Vencidas</span><b>{pending.filter((x) => dayDiff(x.due) < 0).length}</b><small>requieren atención</small></div>
      </section>
      <div className="fl-buckets" role="tablist" aria-label="Estado de impuestos">
        {([["pending", "A pagar", pending.length], ["overdue", "Vencidas", pending.filter((x) => dayDiff(x.due) < 0).length], ["upcoming", "Próximos 30 días", pending.filter((x) => dayDiff(x.due) >= 0 && dayDiff(x.due) <= 30).length], ["paid", "Pagadas", items.length - pending.length]] as const).map(([key, label, count]) => <button key={key} role="tab" aria-selected={filter === key} className={filter === key ? "on" : ""} onClick={() => setFilter(key)}>{label}<b>{count}</b></button>)}
      </div>
      <div className="fc-grid cu-tax-grid">
        <Panel title="Obligaciones" subtitle="Ordenadas por vencimiento">
          <div className="e-table-wrap">
            <table className="cu-due-table">
              <thead><tr><th>Vence</th><th>Obligación</th><th>Organismo</th><th>Responsable</th><th className="numeric">Monto</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {filtered.map((x) => {
                  const d = dayDiff(x.due);
                  return (
                    <tr key={x.id} id={`tax-${x.id}`} className={`${x.status === "Pendiente" && d < 0 ? "late" : ""} ${focusTaxId === x.id ? "tx-focused" : ""}`}>
                      <td data-label="Vence"><b>{date(x.due)}</b><small>{x.status !== "Pendiente" ? "" : d < 0 ? `${-d} días de atraso` : d === 0 ? "hoy" : `en ${d} días`}</small></td>
                      <td data-label="Obligación">{x.name}<small>Período {x.period} · {x.note}</small></td>
                      <td data-label="Organismo">{x.authority}</td>
                      <td data-label="Responsable">{x.owner}</td>
                      <td data-label="Monto" className="numeric">{taxDue(x) ? moneyIn(taxDue(x), x.currency ?? "PYG") : "—"}<small>{x.final !== undefined ? "Deuda confirmada" : x.amount !== undefined ? "Gasto estimado" : "Solo recordatorio"}</small></td>
                      <td data-label="Estado"><Badge tone={x.status === "Pendiente" ? (d < 0 ? "red" : "amber") : "green"}>{x.status}</Badge></td>
                      <td>{editable && x.status === "Pendiente" && <><button className="btn small" onClick={() => { setFinalizing(x.id); setFinalAmount(String(x.final ?? x.amount ?? "")); setPay(null); }}>Confirmar monto</button> <button className="btn small" disabled={(x.currency ?? "PYG") !== "PYG"} onClick={() => { setPay(x.id); setAmt(String(taxDue(x))); setFinalizing(null); }}><Check size={13} /> Pagar</button></>}
                        {finalizing === x.id && <form className="sl-noteform tx-pay" onSubmit={(e) => { e.preventDefault(); if (act({ type: "tax-final", id: x.id, amount: Number(finalAmount.replace(/\./g, "")) })) setFinalizing(null); }}><input inputMode="numeric" value={finalAmount} onChange={(e) => setFinalAmount(e.target.value)} aria-label="Monto confirmado" required placeholder="Monto confirmado" /><button className="btn small primary">Guardar</button></form>}
                        {pay === x.id && (
                          <form className="sl-noteform tx-pay" onSubmit={(e) => { e.preventDefault(); if (act({ type: "tax-done", id: x.id, amount: Number(amt.replace(/\./g, "")) || 0, date: payDate, ...(acct ? { account: acct } : {}) })) setPay(null); }}>
                            <input inputMode="numeric" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Monto pagado (₲)" placeholder="Monto pagado (₲)" readOnly={x.final !== undefined} />
                            <input type="date" max={SNAPSHOT} value={payDate} onChange={(e) => setPayDate(e.target.value)} aria-label="Fecha de pago" />
                            <select value={acct} onChange={(e) => setAcct(e.target.value)} aria-label="Cuenta de pago"><option value="">Cuenta por defecto (₲)</option>{accountsOf(state).filter((a) => a.currency === "PYG" && !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
                            <button className="btn small primary">Registrar pago</button>
                          </form>
                        )}
                        {x.status !== "Pendiente" && <details className="tx-att"><summary>Comprobantes</summary><Attachments record={x.id} module="impuesto" kind="Comprobante de pago" /></details>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
      {editable && <Drawer open={adding} title="Agregar obligación" onClose={() => setAdding(false)}>
            <p className="drawer-intro">Defina la fecha con su contador</p>
            <form
              className="bg-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (act({ type: "tax-create", record: { name: f.name, authority: f.authority, period: f.period, due: f.due, amount: f.amount ? Number(f.amount.replace(/[.\s]/g, "")) : undefined } })) {
                  setF({ ...f, name: "", amount: "" });
                  setAdding(false);
                }
              }}
            >
              <label>Obligación<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ej.: IVA · liquidación de noviembre" /></label>
              <label>Organismo<select value={f.authority} onChange={(e) => setF({ ...f, authority: e.target.value })}><option>DNIT</option><option>IPS</option><option>Municipalidad de Ciudad del Este</option><option>Otro</option></select></label>
              <label>Período<input value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} required /></label>
              <label>Vencimiento<input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} required /></label>
              <label>Monto estimado (₲, opcional)<input inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
              <button className="btn primary" type="submit"><Plus size={15} /> Agregar</button>
            </form>
      </Drawer>}
    </div>
  );
}
