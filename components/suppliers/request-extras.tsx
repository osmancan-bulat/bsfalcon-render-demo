"use client";
// Etapa 9 · dentro de cada solicitud: pedido / recibido / facturado / pagado, descuentos del certificado, facturas,
// recepciones parciales y comparación de cotizaciones. Usa el motor central y los mismos permisos.
import { useState } from "react";
import { Building2 } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer } from "../enterprise/shared";
import Attachments from "../treasury/attachments";
import { SupplierFile, SupplierPayForm, useSupplierAccess } from "./supplier-file";
import {
  requestStatus, requestRemaining, requestPaidCash, netPayable, receivedAmount, invoicedAmount, supplierOfName, offsetFor, SNAPSHOT, type RequestRecord,
} from "@/lib/enterprise";
import { curOf } from "@/lib/currency";
import { moneyIn, date } from "@/lib/data";

const num = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;

export function RequestExtras({ r }: { r: RequestRecord }) {
  const { state, act } = useApp();
  const acc = useSupplierAccess();
  const c = curOf(r, "PYG");
  const st = requestStatus(state, r);
  const approved = ["Aprobado", "Pagada", "Compensado"].includes(st);
  const sp = supplierOfName(state, r.company);
  const ded = state.certDeductions?.[r.id];
  const paid = state.paidOrders.includes(r.id) ? netPayable(state, r) : requestPaidCash(state, r.id);
  const got = receivedAmount(state, r);
  const inv = invoicedAmount(state, r.id);
  const invs = (state.invoices ?? []).filter((x) => x.requestId === r.id);
  const quotes = state.supplierQuotes?.[r.id] ?? [];
  const [mode, setMode] = useState<"" | "pay" | "recv" | "inv" | "quote" | "file">("");
  const [f, setF] = useState({ amount: "", note: "", number: "", net: "", tax: "", total: "", day: SNAPSHOT, supplier: "" });
  const m = (n: number) => moneyIn(n, c);
  return (
    <section className="sp-req">
      {approved && (
        <dl className="bc-money">
          <div><dt>{r.type === "Compra" ? "Pedido" : "Monto aprobado"}</dt><dd>{m(r.amount)}</dd></div>
          {r.type === "Compra" && <div><dt>Recibido</dt><dd>{m(got)}</dd>{got < r.amount && <small>{`falta ${m(r.amount - got)}`}</small>}</div>}
          <div><dt>Facturado</dt><dd>{m(inv)}</dd>{inv < r.amount && <small>{`sin facturar ${m(r.amount - inv)}`}</small>}</div>
          <div><dt>Pagado</dt><dd>{m(paid)}</dd></div>
          <div className={requestRemaining(state, r) > 0 && r.due < SNAPSHOT ? "bad" : ""}><dt>Saldo a pagar</dt><dd>{m(requestRemaining(state, r))}</dd>{requestRemaining(state, r) > 0 && <small>{`vence ${date(r.due)}`}</small>}</div>
          {(ded || offsetFor(state, r.id) > 0) && <div><dt>Descuentos</dt><dd>{m((ded?.amort ?? 0) + (ded?.retention ?? 0) + offsetFor(state, r.id))}</dd><small>{[ded?.amort ? `anticipo ${m(ded.amort)}` : "", ded?.retention ? `fondo de reparo ${m(ded.retention)}` : "", offsetFor(state, r.id) ? `canje ${m(offsetFor(state, r.id))}` : ""].filter(Boolean).join(" · ")}</small></div>}
        </dl>
      )}
      <div className="sl-inline">
        {sp && <button className="btn small ghost" onClick={() => setMode("file")}><Building2 size={14} /> Ficha del proveedor</button>}
        {acc.pay && st === "Aprobado" && requestRemaining(state, r) > 0 && sp && <button className="btn small primary" onClick={() => setMode("pay")}>Pagar (total o parcial)</button>}
        {acc.edit && r.type === "Compra" && ["Aprobado", "Pagada"].includes(st) && !state.delivered.includes(r.id) && <button className="btn small" onClick={() => { setF({ ...f, amount: String(r.amount - got) }); setMode(mode === "recv" ? "" : "recv"); }}>Registrar recepción</button>}
        {acc.edit && approved && inv < r.amount && <button className="btn small" onClick={() => { setF({ ...f, total: String(r.amount - inv) }); setMode(mode === "inv" ? "" : "inv"); }}>Registrar factura</button>}
        {acc.edit && st === "Pendiente de aprobación" && <button className="btn small" onClick={() => setMode(mode === "quote" ? "" : "quote")}>Agregar cotización</button>}
      </div>
      {mode === "recv" && (
        <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "reception-create", requestId: r.id, amount: num(f.amount), date: f.day, note: f.note })) setMode(""); }}>
          <input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} aria-label={`Valor recibido (${c})`} placeholder={`Valor recibido (${c})`} />
          <input type="date" max={SNAPSHOT} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} aria-label="Fecha" />
          <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Remito o detalle (ej. 12 t de 32 t)" aria-label="Detalle" />
          <button className="btn small primary">Guardar recepción</button>
        </form>
      )}
      {mode === "inv" && (
        <form className="sl-grid sp-inv" onSubmit={(e) => { e.preventDefault(); if (act({ type: "invoice-create", record: { requestId: r.id, number: f.number, date: f.day, net: num(f.net), tax: num(f.tax), total: num(f.total) } })) setMode(""); }}>
          <label>N.º de factura<input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} placeholder="001-001-0001234" required /></label>
          <label>Fecha<input type="date" max={SNAPSHOT} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></label>
          <label>{`Neto (${c})`}<input inputMode="decimal" value={f.net} onChange={(e) => setF({ ...f, net: e.target.value })} required /></label>
          <label>{`Impuesto según factura (${c})`}<input inputMode="decimal" value={f.tax} onChange={(e) => setF({ ...f, tax: e.target.value })} required /></label>
          <label>{`Total (${c})`}<input inputMode="decimal" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} required /></label>
          <p className="muted small span2">Se copian los importes de la factura; el sistema no calcula IVA ni retenciones y no está conectado a la SET (SIFEN). La factura respalda el costo; no lo suma de nuevo.</p>
          <div className="sl-wizard-foot span2"><button type="button" className="btn ghost" onClick={() => setMode("")}>Cancelar</button><button className="btn primary">Guardar factura</button></div>
        </form>
      )}
      {mode === "quote" && (
        <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "quote-add", requestId: r.id, supplier: f.supplier, amount: num(f.amount), note: f.note })) { setMode(""); setF({ ...f, supplier: "", amount: "", note: "" }); } }}>
          <input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} placeholder="Proveedor" aria-label="Proveedor" list="sp-names" />
          <input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder={`Monto (${c})`} aria-label="Monto" />
          <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Plazo, condiciones" aria-label="Condiciones" />
          <button className="btn small primary">Agregar</button>
        </form>
      )}
      {quotes.length > 0 && (
        <table className="sl-table sl-plain sp-quotes">
          <thead><tr><th>Cotización</th><th className="r">Monto</th><th>Condiciones</th><th /></tr></thead>
          <tbody>
            {[...quotes].map((q, i) => ({ q, i })).sort((a, b) => a.q.amount - b.q.amount).map(({ q, i }, k) => (
              <tr key={i} className={q.picked ? "on" : ""}>
                <td data-label="Proveedor">{q.supplier}{k === 0 && <small className="muted"> · menor precio</small>}</td>
                <td className="r" data-label="Monto">{m(q.amount)}</td>
                <td data-label="Condiciones">{q.note || "—"}</td>
                <td>{q.picked ? "Elegida" : acc.pay && st === "Pendiente de aprobación" && <button className="btn small" onClick={() => act({ type: "quote-pick", requestId: r.id, index: i })}>Elegir</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {invs.length > 0 && (
        <ul className="inv-mini">
          {invs.map((x) => <li key={x.id}>{`Factura ${x.number} · ${date(x.date)} · neto ${m(x.net)} · impuesto ${m(x.tax)} · total ${m(x.total)}${x.voided ? ` · ANULADA: ${x.voided.reason}` : ""}`}</li>)}
        </ul>
      )}
      <Attachments record={r.id} project={r.project} module="hakedis" kind="Factura o remito" />
      {mode === "pay" && sp && (
        <Drawer open title={`Pago a ${sp.name}`} eyebrow="PAGOS A PROVEEDORES" onClose={() => setMode("")}>
          <SupplierPayForm supplierId={sp.id} preselect={[r.id]} onDone={() => setMode("")} />
        </Drawer>
      )}
      {mode === "file" && sp && <SupplierFile id={sp.id} onClose={() => setMode("")} onOpenRequest={() => setMode("")} />}
    </section>
  );
}
