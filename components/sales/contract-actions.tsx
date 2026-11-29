"use client";
// Cambios sobre contratos firmados. Nada se modifica en silencio: comprador, vencimientos, plan, precio, cocheras y
// condiciones cambian solo con una adenda aprobada por un responsable (valor anterior, nuevo, motivo, quién pidió y quién
// aprobó). La rescisión muestra la situación completa, requiere aprobación y no calcula devoluciones automáticamente.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, X, TriangleAlert, FileText } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer } from "../enterprise/shared";
import {
  adendasOf, rescissionsOf, accountsOf, customerList, contractMoney, installmentList, outstanding, activeReceipts, parkingsOf, parkingHeld, contractNumber, pname, SNAPSHOT, signedContractById,
} from "@/lib/enterprise";
import { setCurrencyView, currencyView, type Currency } from "@/lib/currency";
import { unitShort } from "@/lib/units";
import { date } from "@/lib/data";
import type { AdendaType } from "@/lib/sales-model";
import { fmt, SlStatus, useSalesAccess } from "./common";

const TYPES: [AdendaType, string][] = [
  ["Vencimientos", "Cambiar fechas de cuotas pendientes"],
  ["Plan de pagos", "Reestructurar cuotas sin cobros (mismo precio)"],
  ["Precio y plan", "Cambiar el precio y reestructurar el saldo"],
  ["Comprador", "Cesión: cambiar el comprador"],
  ["Cocheras", "Cambiar las cocheras del contrato"],
  ["Condiciones", "Cambiar condiciones o cláusulas"],
];
const allRows = <T,>(fn: () => T): T => {
  const prev = currencyView();
  setCurrencyView(null);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
};

export function AdendaForm({ contractId, onDone }: { contractId: string; onDone: () => void }) {
  const { state, act } = useApp();
  const c = customerList(state).find((x) => x.id === contractId) ?? signedContractById(state, contractId);
  const cur = (c?.currency ?? "USD") as Currency;
  const [type, setType] = useState<AdendaType>("Vencimientos");
  const [reason, setReason] = useState("");
  const [name, setName] = useState("");
  const [dues, setDues] = useState<Record<string, string>>({});
  const [terms, setTerms] = useState("");
  const [parks, setParks] = useState<string[]>(state.contractParkings?.[contractId] ?? []);
  const [price, setPrice] = useState(c?.price ?? 0);
  const [replace, setReplace] = useState<string[]>([]);
  const [rows, setRows] = useState<{ due: string; amount: number }[]>([{ due: "2027-01-15", amount: 0 }]);
  const inst = useMemo(() => allRows(() => installmentList(state).filter((i) => i.customerId === contractId)), [state, contractId]);
  const unpaid = inst.filter((i) => outstanding(state, i) > 0);
  const free = inst.filter((i) => !activeReceipts(state).some((r) => r.installmentId === i.id));
  if (!c) return null;
  const R = inst.reduce((a, i) => a + i.amount, 0);
  const nonRow = c.price - R;
  const kept = R - free.filter((i) => replace.includes(i.id)).reduce((a, i) => a + i.amount, 0);
  const need = Math.round(((type === "Precio y plan" ? price : c.price) - nonRow - kept) * 100) / 100;
  const got = Math.round(rows.reduce((a, r) => a + r.amount, 0) * 100) / 100;
  const pks = parkingsOf(state).filter((p) => p.project === c.project && !p.archived && (parks.includes(p.id) || !parkingHeld(state, p.id)));
  const submit = () => {
    const change =
      type === "Comprador" ? { name } : type === "Vencimientos" ? { dues } : type === "Cocheras" ? { parkings: parks } : type === "Condiciones" ? { terms } : { replace, rows: rows.map((r, i) => ({ ...r, label: `Cuota reprogramada ${i + 1}`, id: "" })), ...(type === "Precio y plan" ? { price } : {}) };
    if (act({ type: "adenda-create", contractId, adendaType: type, reason, change })) onDone();
  };
  return (
    <div className="sl-stack sl-adenda">
      <p className="callout info">El contrato firmado no se modifica directamente. La adenda guarda el valor anterior y el nuevo, y se aplica cuando un responsable la aprueba. El documento firmado original se conserva.</p>
      <div className="sl-options">
        {TYPES.map(([t, d]) => (
          <label key={t} className={`sl-option ${type === t ? "on" : ""}`}><input type="radio" name="adt" checked={type === t} onChange={() => setType(t)} /><span><b>{t}</b><small>{d}</small></span></label>
        ))}
      </div>
      {type === "Comprador" && <label className="sl-field">Nuevo comprador (cesionario)<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre y apellido o razón social" /></label>}
      {type === "Vencimientos" && (
        <div className="sl-table-wrap">
          <table className="sl-table sl-plain">
            <thead><tr><th>Cuota</th><th>Vence</th><th className="r">Saldo</th><th>Nuevo vencimiento</th></tr></thead>
            <tbody>
              {unpaid.slice(0, 24).map((i) => (
                <tr key={i.id}>
                  <td>{i.label ?? "Cuota"}</td><td>{date(i.due)}</td><td className="r">{fmt(outstanding(state, i), cur)}</td>
                  <td><input type="date" min={SNAPSHOT} aria-label={`Nuevo vencimiento de ${i.label}`} value={dues[i.id] ?? ""} onChange={(e) => { const d = { ...dues }; if (e.target.value) d[i.id] = e.target.value; else delete d[i.id]; setDues(d); }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {type === "Cocheras" && (
        <fieldset className="sl-fs"><legend>Cocheras del contrato</legend>
          <div className="sl-chips">{pks.map((p) => <label key={p.id} className="sl-check"><input type="checkbox" checked={parks.includes(p.id)} onChange={(e) => setParks(e.target.checked ? [...parks, p.id] : parks.filter((x) => x !== p.id))} /> {p.code}</label>)}</div>
        </fieldset>
      )}
      {type === "Condiciones" && <label className="sl-field">Condiciones nuevas<textarea rows={4} value={terms} onChange={(e) => setTerms(e.target.value)} /></label>}
      {(type === "Plan de pagos" || type === "Precio y plan") && (
        <>
          {type === "Precio y plan" && <label className="sl-field">Precio nuevo del contrato ({cur})<input inputMode="decimal" value={price || ""} onChange={(e) => setPrice(Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0)} /></label>}
          <fieldset className="sl-fs"><legend>Cuotas sin cobros que se reemplazan</legend>
            <div className="sl-chips sl-wrap">
              <button type="button" className="btn small ghost" onClick={() => setReplace(replace.length === free.length ? [] : free.map((i) => i.id))}>{replace.length === free.length ? "Ninguna" : "Todas"}</button>
              {free.map((i) => <label key={i.id} className="sl-check"><input type="checkbox" checked={replace.includes(i.id)} onChange={(e) => setReplace(e.target.checked ? [...replace, i.id] : replace.filter((x) => x !== i.id))} /> {i.label} · {date(i.due)} · {fmt(i.amount, cur)}</label>)}
            </div>
            <p className="muted small">Las cuotas con cobros y los cobros registrados no cambian.</p>
          </fieldset>
          <fieldset className="sl-fs"><legend>Cuotas nuevas</legend>
            {rows.map((r, i) => (
              <div className="sl-row" key={i}>
                <label>Vence<input type="date" min={SNAPSHOT} value={r.due} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, due: e.target.value } : x)))} /></label>
                <label>Monto<input inputMode="decimal" value={r.amount || ""} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, amount: Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0 } : x)))} /></label>
                {rows.length > 1 && <button type="button" className="icon-button" aria-label="Quitar" onClick={() => setRows(rows.filter((_, k) => k !== i))}><X size={14} /></button>}
              </div>
            ))}
            <div className="sl-inline">
              <button type="button" className="btn small ghost" onClick={() => setRows([...rows, { due: rows.at(-1)?.due ?? "2027-01-15", amount: 0 }])}>Agregar cuota</button>
              <button type="button" className="btn small ghost" disabled={!rows.length} onClick={() => { const each = Math.floor((need / rows.length) * (cur === "PYG" ? 1 : 100)) / (cur === "PYG" ? 1 : 100); setRows(rows.map((r, i) => ({ ...r, amount: i === rows.length - 1 ? Math.round((need - each * (rows.length - 1)) * 100) / 100 : each }))); }}>Repartir el saldo</button>
            </div>
            <div className={`sl-totals ${Math.abs(need - got) < 0.005 ? "ok" : "off"}`}>
              <div><span>Saldo a reestructurar</span><b>{fmt(need, cur)}</b></div>
              <div><span>Cuotas nuevas</span><b>{fmt(got, cur)}</b></div>
              <div><span>Diferencia</span><b>{fmt(Math.abs(need - got), cur)}</b></div>
            </div>
          </fieldset>
        </>
      )}
      <label className="sl-field">Motivo de la adenda (obligatorio)<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="sl-wizard-foot">
        <button type="button" className="btn ghost" onClick={onDone}>Cancelar</button>
        <button type="button" className="btn primary" disabled={!reason.trim()} onClick={submit}>Enviar a aprobación</button>
      </div>
    </div>
  );
}

export function AdendaDecision({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, act } = useApp();
  const acc = useSalesAccess();
  const a = adendasOf(state).find((x) => x.id === id);
  const [note, setNote] = useState("");
  const [doc, setDoc] = useState("");
  if (!a) return null;
  return (
    <Drawer open title={`Adenda ${a.id} · ${a.type}`} eyebrow={`CONTRATO ${contractNumber(a.contractId)} · ${unitShort(a.contractId)}`} onClose={onClose}>
      <div className="sl-stack">
        <div className="inv-head-tags"><SlStatus s={a.status} /><span className="muted small">Pedida por {a.requestedBy} · {date(a.requestedAt.slice(0, 10))}</span></div>
        <dl className="sl-diff">
          <div><dt>Antes</dt><dd>{a.before}</dd></div>
          <div><dt>Después</dt><dd>{a.after}</dd></div>
          <div><dt>Motivo</dt><dd>{a.reason}</dd></div>
          {a.decidedBy && <div><dt>Decidió</dt><dd>{a.decidedBy} · {date((a.decidedAt ?? "").slice(0, 10))}{a.decisionNote ? ` · ${a.decisionNote}` : ""}</dd></div>}
        </dl>
        {a.status === "Pendiente de aprobación" && acc.approve && (
          <>
            <label className="sl-field">Nota de la decisión<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Obligatoria para rechazar" /></label>
            <label className="sl-field">Documento firmado de la adenda (opcional)<input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="Nombre del archivo cargado en Documentos" /></label>
            <div className="sl-inline">
              <button className="btn primary" onClick={() => { if (act({ type: "adenda-decide", id: a.id, approve: true, note, document: doc })) onClose(); }}><Check size={15} /> Aprobar y aplicar</button>
              <button className="btn" disabled={!note.trim()} onClick={() => { if (act({ type: "adenda-decide", id: a.id, approve: false, note })) onClose(); }}><X size={15} /> Rechazar</button>
            </div>
          </>
        )}
        {a.status === "Pendiente de aprobación" && !acc.approve && <p className="callout info">La decide un responsable.</p>}
        {a.status === "Aprobada" && acc.docs && <Link className="btn small" href={`/documento/?tipo=adenda&id=${a.id}`} target="_blank"><FileText size={14} /> Documento de la adenda</Link>}
      </div>
    </Drawer>
  );
}

export function RescissionRequest({ contractId, onDone }: { contractId: string; onDone: () => void }) {
  const { state, act } = useApp();
  const c = customerList(state).find((x) => x.id === contractId);
  const acc = contractMoney(state, contractId);
  const [reason, setReason] = useState("");
  if (!c || !acc) return null;
  const cur = (c.currency ?? "USD") as Currency;
  const parks = state.contractParkings?.[contractId] ?? [];
  const delivered = !!state.aftersales?.handover[contractId]?.llaves;
  return (
    <div className="sl-stack">
      <p className="callout warn"><TriangleAlert size={15} /> La rescisión no borra el contrato ni sus cobros. Requiere aprobación de un responsable; si hubo cobros, la unidad no vuelve a la venta hasta registrar la devolución.</p>
      <dl className="inv-facts">
        <div><dt>Precio del contrato</dt><dd>{fmt(c.price, cur)}</dd></div>
        <div><dt>Cobrado</dt><dd>{fmt(acc.collected, cur)}</dd></div>
        <div><dt>Saldo pendiente</dt><dd>{fmt(acc.balance, cur)}</dd></div>
        <div><dt>Cocheras</dt><dd>{parks.map((p) => parkingsOf(state).find((x) => x.id === p)?.code ?? p).join(", ") || "Sin cochera"}</dd></div>
        <div><dt>Entrega</dt><dd>{delivered ? "Llaves entregadas" : "Sin entrega"}</dd></div>
        <div><dt>Devolución posible</dt><dd>A definir según la política de la empresa (no se calcula)</dd></div>
      </dl>
      <label className="sl-field">Motivo de la rescisión (obligatorio)<textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="sl-wizard-foot">
        <button className="btn ghost" onClick={onDone}>Cancelar</button>
        <button className="btn primary" disabled={!reason.trim()} onClick={() => { if (act({ type: "rescission-create", contractId, reason })) onDone(); }}>Solicitar rescisión</button>
      </div>
    </div>
  );
}

export function RescissionPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, act } = useApp();
  const acc = useSalesAccess();
  const r = rescissionsOf(state).find((x) => x.id === id);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState(0);
  const [d, setD] = useState(SNAPSHOT);
  const [ref, setRef] = useState("");
  const [refAcc, setRefAcc] = useState("");
  if (!r) return null;
  const s = r.snapshot;
  return (
    <Drawer open title={`Rescisión ${r.id}`} eyebrow={`${pname(r.project)} · ${unitShort(r.contractId)} · ${contractNumber(r.contractId)}`} onClose={onClose}>
      <div className="sl-stack">
        <div className="inv-head-tags"><SlStatus s={r.status} /><span className="muted small">Pedida por {r.requestedBy} · {date(r.requestedAt.slice(0, 10))}</span></div>
        <dl className="inv-facts">
          <div><dt>Comprador</dt><dd>{s.buyer}</dd></div>
          <div><dt>Precio</dt><dd>{fmt(s.price, s.currency)}</dd></div>
          <div><dt>Cobrado</dt><dd>{acc.money ? fmt(s.collected, s.currency) : "—"}</dd></div>
          <div><dt>Saldo al pedir</dt><dd>{acc.money ? fmt(s.balance, s.currency) : "—"}</dd></div>
          <div><dt>Cocheras</dt><dd>{s.parkings.join(", ") || "—"}</dd></div>
          <div><dt>Entrega</dt><dd>{s.delivered ? "Llaves entregadas" : "Sin entrega"}</dd></div>
          <div><dt>Motivo</dt><dd>{r.reason}</dd></div>
          {r.decisionNote && <div><dt>Decisión</dt><dd>{r.decidedBy} · {r.decisionNote}</dd></div>}
          {r.refund && <div><dt>Devolución</dt><dd>{fmt(r.refund.amount, s.currency)} · {date(r.refund.date)} · {r.refund.reference}</dd></div>}
        </dl>
        {r.status === "Pendiente de aprobación" && acc.approve && (
          <>
            {s.delivered && <p className="callout warn">La unidad ya fue entregada: revise la situación con la asesoría legal antes de aprobar.</p>}
            <label className="sl-field">Decisión y condiciones (obligatorio)<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></label>
            <div className="sl-inline">
              <button className="btn primary" disabled={!note.trim()} onClick={() => { if (act({ type: "rescission-decide", id: r.id, approve: true, note })) onClose(); }}>Aprobar rescisión</button>
              <button className="btn" disabled={!note.trim()} onClick={() => { if (act({ type: "rescission-decide", id: r.id, approve: false, note })) onClose(); }}>Rechazar</button>
            </div>
          </>
        )}
        {r.status === "Aprobada · devolución pendiente" && (
          <>
            <p className="callout info">La devolución la define la empresa según su política; aquí solo se registra la que efectivamente se realizó. Hasta entonces el cobrado sigue en caja y la unidad no se vende.</p>
            {acc.moneyEdit ? (
              <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); if (act({ type: "rescission-refund", id: r.id, amount, date: d, reference: ref, ...(refAcc ? { account: refAcc } : {}) })) onClose(); }}>
                <label>Monto devuelto ({s.currency})<input inputMode="decimal" value={amount || ""} onChange={(e) => setAmount(Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0)} /></label>
                <label>Fecha<input type="date" max={SNAPSHOT} value={d} onChange={(e) => setD(e.target.value)} /></label>
                <label className="span2">Comprobante o acta<input value={ref} onChange={(e) => setRef(e.target.value)} required /></label>
                <label className="span2">Cuenta de salida<select value={refAcc} onChange={(e) => setRefAcc(e.target.value)}><option value="">Cuenta por defecto ({s.currency})</option>{accountsOf(state).filter((a) => !a.archived && a.currency === s.currency).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
                <div className="sl-inline span2"><button className="btn primary" disabled={!ref.trim()}>Registrar devolución y cerrar</button></div>
              </form>
            ) : (
              <p className="muted small">La devolución la registra Administración y Finanzas.</p>
            )}
          </>
        )}
      </div>
    </Drawer>
  );
}
