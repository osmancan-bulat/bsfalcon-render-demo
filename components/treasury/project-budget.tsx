"use client";
// Presupuesto por proyecto y rubro (guaraníes). Inicial, vigente (con revisiones aprobadas), comprometido, costo real,
// pagado, pendiente de pago, disponible y estimado al terminar. Cada costo se imputa a un rubro y cuenta una sola vez.
// No muestra caja ni ingresos de ventas: se puede abrir con permiso de presupuesto (p. ej. Arquitecto).
import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, TriangleAlert, ArrowUpRight } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import { projects, pname, budgetRows, budgetLinesRaw, requestList, requestStatus, lineOfRequest, accountsOf, SNAPSHOT } from "@/lib/enterprise";
import { EXPENSE_CATEGORIES } from "@/lib/falcon";
import { setCurrencyView, currencyView } from "@/lib/currency";
import { date } from "@/lib/data";
import { csvDownload } from "@/lib/export";
import { fmt, useSalesAccess } from "../sales/common";
import { useAuthOptional } from "../security/auth";
import Attachments from "./attachments";

const gs = (n: number) => fmt(n, "PYG");
const num = (v: string) => Math.round(Number(v.replace(/\./g, "").replace(",", ".")) || 0);
const allCur = <T,>(fn: () => T): T => {
  const prev = currencyView();
  setCurrencyView(null);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
};

export default function ProjectBudget() {
  const { state, project } = useApp();
  const auth = useAuthOptional();
  const acc = useSalesAccess();
  const edit = !auth || auth.can("presupuesto", "edit");
  const mine = projects.filter((p) => !acc.projects.length || acc.projects.includes(p.id));
  const [pick, setPick] = useState(project && project !== "all" ? project : mine[0]?.id ?? "luzzo");
  const pid = project && project !== "all" ? project : pick;
  const rows = useMemo(() => budgetRows(state, pid), [state, pid]);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [expense, setExpense] = useState(false);
  const t = rows.reduce(
    (a, r) => ({ initial: a.initial + r.initial, current: a.current + r.current, open: a.open + r.openCommitments, actual: a.actual + r.actual, paid: a.paid + r.paid, unpaid: a.unpaid + r.unpaid, remaining: a.remaining + r.remaining, forecast: a.forecast + r.forecast, pending: a.pending + r.pending }),
    { initial: 0, current: 0, open: 0, actual: 0, paid: 0, unpaid: 0, remaining: 0, forecast: 0, pending: 0 },
  );
  const minimum = rows.some((r) => r.forecastIsMinimum);
  const atRisk = rows.filter((r) => r.risk);
  return (
    <section className="sl-page">
      <header className="sl-page-head">
        <div>
          <h1>Presupuesto de obra</h1>
          <p>Por rubro, en guaraníes. Montos iniciales de ejemplo hasta que la empresa cargue su presupuesto.</p>
        </div>
        <div className="sl-inline">
          {(!project || project === "all") && mine.length > 1 && <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Proyecto">{mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
          <button className="btn" onClick={() => csvDownload([["Rubro", "Inicial", "Vigente", "Compromisos abiertos", "Costo real ejecutado", "Pagado", "Pendiente de pago", "Disponible", "Estimación de lo que falta", "Estimado al terminar", "Estimado es mínimo", "Alerta"], ...rows.map((r) => [r.name, r.initial, r.current, r.openCommitments, r.actual, r.paid, r.unpaid, r.remaining, r.etc ?? "", r.forecast, r.forecastIsMinimum ? "Sí" : "No", r.risk])], `presupuesto-${pid}.csv`)}>CSV</button>
          {edit && <button className="btn" onClick={() => setExpense(true)}>Registrar gasto</button>}
          {edit && <button className="btn primary" onClick={() => setAdding(true)}><Plus size={15} /> Rubro</button>}
        </div>
      </header>
      <div className="sl-summary">
        <dl className="inv-money bg-tot">
          <div><dt>Presupuesto vigente · {pname(pid)}</dt><dd>{gs(t.current)}</dd><small>inicial {gs(t.initial)}</small></div>
          <div><dt>Costo real ejecutado</dt><dd>{gs(t.actual)}</dd><small>{t.current ? Math.round((t.actual / t.current) * 100) : 0} % del vigente</small></div>
          <div><dt>Compromisos abiertos</dt><dd>{gs(t.open)}</dd><small>compras aprobadas sin recibir</small></div>
          <div><dt>Pagado</dt><dd>{gs(t.paid)}</dd></div>
          <div className={t.unpaid ? "pending" : ""}><dt>Pendiente de pago</dt><dd>{gs(t.unpaid)}</dd></div>
          <div className={t.remaining < 0 ? "pending" : ""}><dt>Saldo disponible</dt><dd>{gs(t.remaining)}</dd></div>
          <div className={t.forecast > t.current ? "pending" : ""}><dt>Estimado al terminar</dt><dd>{minimum ? `≥ ${gs(t.forecast)}` : gs(t.forecast)}</dd>{minimum && <small>mínimo: faltan estimaciones</small>}</div>
        </dl>
        <p className="sl-sum-note">Cada costo cuenta una vez: la compra aprobada es compromiso abierto; al recibirla, certificarla o pagarla pasa a costo real; pagar no la vuelve a sumar. Disponible = vigente − real − compromisos abiertos. Estimado al terminar = real + compromisos abiertos + estimación de lo que falta; sin estimación cargada se muestra como mínimo (≥). En aprobación: {gs(t.pending)} (aún no comprometido).</p>
      </div>
      {atRisk.length > 0 && <p className="callout warn"><TriangleAlert size={15} /> {atRisk.length} rubro(s) en riesgo: {atRisk.map((r) => `${r.name} (${r.risk === "Excedido" ? "excedido" : "puede excederse"})`).join(", ")}.</p>}
      {rows.length ? (
        <div className="sl-table-wrap">
          <table className="sl-table bg-table">
            <thead><tr><th>Rubro</th><th className="r">Vigente</th><th className="r">Compromisos abiertos</th><th className="r">Costo real</th><th className="r">Pagado</th><th className="r">Pendiente</th><th className="r">Saldo disponible</th><th className="r">Estimado final</th><th /></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={r.risk === "Excedido" ? "bg-over" : r.risk ? "bg-risk" : ""} tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => e.key === "Enter" && setOpen(r.id)}>
                  <td data-label="Rubro"><b>{r.name}</b>{r.risk && <small className={`bg-flag ${r.risk === "Excedido" ? "x" : ""}`}>{r.risk === "Excedido" ? "Excedido" : "En riesgo"}</small>}{r.revisions.length ? <small className="muted"> · {r.revisions.length} revisión(es)</small> : null}<div className="bg-bar"><i style={{ width: `${Math.min(100, r.current ? (r.actual / r.current) * 100 : 0)}%` }} /></div></td>
                  <td className="r" data-label="Vigente">{gs(r.current)}</td>
                  <td className="r" data-label="Compromisos">{gs(r.openCommitments)}</td>
                  <td className="r" data-label="Costo real">{gs(r.actual)}</td>
                  <td className="r" data-label="Pagado">{gs(r.paid)}</td>
                  <td className="r" data-label="Pendiente">{gs(r.unpaid)}</td>
                  <td className={`r ${r.remaining < 0 ? "ovd" : ""}`} data-label="Saldo disponible">{gs(r.remaining)}</td>
                  <td className="r" data-label="Estimado final">{r.forecastIsMinimum ? `≥ ${gs(r.forecast)}` : gs(r.forecast)}</td>
                  <td><ArrowUpRight size={14} aria-hidden /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="El proyecto todavía no tiene rubros" detail="Agregue los rubros del presupuesto (terreno, estructura, instalaciones…)." />
      )}
      {open && <LineDrawer id={open} onClose={() => setOpen(null)} />}
      {adding && (
        <Drawer open title="Nuevo rubro" eyebrow={pname(pid)} onClose={() => setAdding(false)}>
          <LineForm project={pid} onDone={() => setAdding(false)} />
        </Drawer>
      )}
      {expense && (
        <Drawer open title="Registrar gasto de obra" eyebrow={pname(pid)} onClose={() => setExpense(false)}>
          <ExpenseForm project={pid} onDone={() => setExpense(false)} />
        </Drawer>
      )}
    </section>
  );
}

function LineDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, act } = useApp();
  const auth = useAuthOptional();
  const acc = useSalesAccess();
  const edit = !auth || auth.can("presupuesto", "edit");
  const r = budgetRows(state).find((x) => x.id === id);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [etc, setEtc] = useState("");
  const [etcNote, setEtcNote] = useState("");
  const [att, setAtt] = useState<string | null>(null);
  if (!r) return null;
  const etcRec = state.budgetEtc?.[r.id];
  const reqs = allCur(() => requestList(state)).filter((q) => r.requests.includes(q.id));
  const lines = budgetLinesRaw(state).filter((l) => l.project === r.project && !l.archived);
  return (
    <Drawer open wide title={r.name} eyebrow={`PRESUPUESTO · ${pname(r.project)}`} onClose={onClose}>
      <div className="sl-stack">
        <dl className="inv-money">
          <div><dt>Inicial</dt><dd>{gs(r.initial)}</dd></div>
          <div><dt>Vigente</dt><dd>{gs(r.current)}</dd></div>
          <div><dt>Compromisos abiertos</dt><dd>{gs(r.openCommitments)}</dd></div>
          <div><dt>Costo real ejecutado</dt><dd>{gs(r.actual)}</dd>{r.prior ? <small>{`incluye costo anterior ${gs(r.prior)} (ejemplo)`}</small> : null}</div>
          <div><dt>Pagado</dt><dd>{gs(r.paid)}</dd></div>
          <div className={r.unpaid ? "pending" : ""}><dt>Pendiente de pago</dt><dd>{gs(r.unpaid)}</dd></div>
          <div className={r.remaining < 0 ? "pending" : ""}><dt>Saldo disponible</dt><dd>{gs(r.remaining)}</dd></div>
          <div><dt>Estimación de lo que falta</dt><dd>{r.etc == null ? "Sin estimación" : gs(r.etc)}</dd>{etcRec && <small>{`${etcRec.note} · ${etcRec.by} · ${date(etcRec.date)}`}</small>}</div>
          <div className={r.forecast > r.current ? "pending" : ""}><dt>Estimado al terminar</dt><dd>{r.forecastIsMinimum ? `≥ ${gs(r.forecast)}` : gs(r.forecast)}</dd>{r.forecastIsMinimum && <small>mínimo: falta la estimación de lo que resta</small>}</div>
        </dl>
        {r.risk && <p className="callout warn"><TriangleAlert size={15} /> {r.risk === "Excedido" ? "El costo real y los compromisos ya superan el presupuesto vigente." : "El estimado al terminar supera el presupuesto vigente."}</p>}
        {edit && acc.approve && (
          <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "budget-etc", id: r.id, amount: num(etc), note: etcNote })) { setEtc(""); setEtcNote(""); } }}>
            <input inputMode="numeric" value={etc} onChange={(e) => setEtc(e.target.value)} placeholder="Estimación de lo que falta (₲)" aria-label="Estimación de lo que falta" />
            <input value={etcNote} onChange={(e) => setEtcNote(e.target.value)} placeholder="Base de la estimación (cómputo, cotización…)" aria-label="Base de la estimación" />
            <button className="btn small primary" disabled={!etc || !etcNote.trim()}>Guardar estimación</button>
          </form>
        )}
        <h3>Costos imputados ({reqs.length})</h3>
        {reqs.length ? (
          <ul className="sl-ops fc-mov">
            {reqs.map((q) => (
              <li key={q.id}>
                <div className="fc-mrow">
                  <span className="sl-op-main"><b><Link href={`/${q.type === "Compra" ? "compras" : q.type === "Gasto de obra" ? "presupuestos" : "certificaciones"}/?abrir=request:${q.id}`}>{q.id} · {q.type}</Link></b><small>{q.company} · {q.name} · {date(q.due)} · {requestStatus(state, q)}</small></span>
                  <span className="sl-op-amt">{gs(q.amount)}</span>
                  <button type="button" className="btn small ghost" aria-expanded={att === q.id} onClick={() => setAtt(att === q.id ? null : q.id)}>Comprobantes</button>
                  {edit && (
                    <select aria-label={`Rubro de ${q.id}`} value={lineOfRequest(state, q)} onChange={(e) => act({ type: "budget-assign", requestId: q.id, lineId: e.target.value })}>
                      {lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                  )}
                </div>
                {att === q.id && <Attachments record={q.id} module="presupuesto" project={r.project} />}
              </li>
            ))}
          </ul>
        ) : <p className="muted small">Sin costos imputados.</p>}
        <h3>Revisiones del presupuesto</h3>
        {r.revisions.length ? (
          <ol className="sl-timeline">{[...r.revisions].reverse().map((v, i) => <li key={i}><p>{gs(v.before)} → <b>{gs(v.after)}</b> · {v.reason}</p><small className="muted">{date(v.date)} · aprobó {v.by}</small></li>)}</ol>
        ) : <p className="muted small">Sin revisiones: vigente = inicial.</p>}
        {edit && acc.approve && (
          <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "budget-revise", id: r.id, amount: num(amount), reason })) { setAmount(""); setReason(""); } }}>
            <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Nuevo presupuesto vigente (₲)" aria-label="Nuevo presupuesto" />
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo de la revisión" aria-label="Motivo" />
            <button className="btn small primary" disabled={!amount || !reason.trim()}>Aprobar revisión</button>
          </form>
        )}
        {edit && !acc.approve && <p className="muted small">Las revisiones del presupuesto las aprueba un responsable.</p>}
      </div>
    </Drawer>
  );
}

function LineForm({ project, onDone }: { project: string; onDone: () => void }) {
  const { act } = useApp();
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  return (
    <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); if (act({ type: "budget-line-create", project, name, amount: num(amount) })) onDone(); }}>
      <label className="span2">Nombre del rubro<input value={name} onChange={(e) => setName(e.target.value)} required placeholder="Ej.: Paisajismo" /></label>
      <label>Presupuesto inicial (₲)<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
      <div className="sl-wizard-foot span2"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary">Agregar rubro</button></div>
    </form>
  );
}

export function ExpenseForm({ project, onDone }: { project: string; onDone: () => void }) {
  const { state, act } = useApp();
  const auth = useAuthOptional();
  const seesCash = !auth || auth.can("finans", "view");
  const acc = useSalesAccess();
  const [payNow, setPayNow] = useState(false);
  const lines = budgetLinesRaw(state).filter((l) => l.project === project && !l.archived);
  const accs = accountsOf(state).filter((a) => a.currency === "PYG" && !a.archived);
  const [f, setF] = useState({ category: EXPENSE_CATEGORIES[0] as string, company: "", name: "", amount: "", day: SNAPSHOT, line: "", account: "" });
  return (
    <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); if (act({ type: "expense", record: { project, category: f.category, company: f.company, name: f.name, amount: num(f.amount), date: f.day }, payNow: acc.approve && payNow, ...(f.line ? { budgetLine: f.line } : {}), ...(payNow && f.account ? { account: f.account } : {}) })) onDone(); }}>
      <label className="span2">Descripción<input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Ej.: hormigón elaborado · 24 m³" /></label>
      <label>Categoría<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
      <label>Rubro<select value={f.line} onChange={(e) => setF({ ...f, line: e.target.value })}><option value="">Sugerido automáticamente</option>{lines.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      <label>Proveedor<input required value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></label>
      <label>Monto (₲)<input required inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
      <label>{payNow ? "Fecha de pago" : "Fecha del gasto"}<input type="date" required max={SNAPSHOT} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
      {acc.approve && <label className="sl-check span2"><input type="checkbox" checked={payNow} onChange={(e) => setPayNow(e.target.checked)} /> Ya está pagado: aprobar y registrar el pago ahora (sale de caja)</label>}
      {!payNow ? <p className="muted small span2">El gasto queda pendiente de aprobación. No es un pago: no sale dinero de caja hasta que se apruebe y se registre el pago.</p> : seesCash ? (
        <label>Cuenta de pago<select value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })}><option value="">Cuenta por defecto (₲)</option>{accs.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
      ) : <p className="muted small span2">Se paga desde la cuenta por defecto en guaraníes que define Administración y Finanzas.</p>}
      <div className="sl-wizard-foot span2"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary">{payNow ? "Registrar gasto pagado" : "Enviar a aprobación"}</button></div>
    </form>
  );
}
