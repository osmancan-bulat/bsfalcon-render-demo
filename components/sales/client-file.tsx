"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Building2, CalendarDays, ChevronRight, FileText, KeyRound, Landmark, MessageCircle, Pencil, Phone, Plus, ReceiptText, Wallet } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import CustomerPanel from "../enterprise/customer-panel";
import DraftPanel from "../enterprise/draft-panel";
import PaymentForm from "../collections/payment-form";
import { clientById, clientPortfolio, installmentList, parkingsOf, paymentRows, paymentsOf, pname, SNAPSHOT } from "@/lib/enterprise";
import { currencyView, setCurrencyView } from "@/lib/currency";
import { waPhone } from "@/lib/collections";
import { unitShort } from "@/lib/units";
import { date } from "@/lib/data";
import { useViewer } from "../security/use-viewer";
import { canOpenFile } from "@/lib/access";
import type { Client } from "@/lib/sales-model";
import { fmt, SlStatus, useSalesAccess } from "./common";
import SaleWizard from "./sale-wizard";
import { csvDownload } from "@/lib/export";

export default function ClientFile({ id, onClose, initialTab }: { id: string; onClose: () => void; initialTab?: "Finanzas" }) {
  const { state, act, currency, setCurrency } = useApp();
  const acc = useSalesAccess();
  const viewer = useViewer();
  const [selected, setSelected] = useState("");
  const [phoneEdit, setPhoneEdit] = useState(false);
  const [phoneValue, setPhoneValue] = useState("");
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState<{ id: string; draft: boolean; full?: boolean } | null>(null);
  const [wizard, setWizard] = useState(false);
  const [paying, setPaying] = useState<{ id: string; target?: string } | null>(null);
  const [details, setDetails] = useState<"receipts" | "documents" | null>(null);
  const c = clientById(state, id);
  if (!c || !acc.sales) return <Drawer open title="Cliente" onClose={onClose}><Empty title="Cliente no encontrado" /></Drawer>;
  const pf = clientPortfolio(state, c.id);
  const visible = pf.contracts.filter((k) => !acc.projects.length || acc.projects.includes(k.project));
  if (pf.contracts.length && !visible.length) return <Drawer open title="Cliente" onClose={onClose}><Empty title="Cliente no encontrado" /></Drawer>;

  const confirmed = visible.filter((k) => k.status === "Activo" || k.status === "Finalizado");
  const k = visible.find((entry) => entry.id === selected) ?? (initialTab === "Finanzas" ? confirmed.find((entry) => entry.currency === currency) : undefined) ?? confirmed[0] ?? visible[0];
  const a = acc.money ? k?.account : undefined;
  const prev = currencyView();
  let rows: ReturnType<typeof paymentRows> = [];
  if (a) {
    setCurrencyView(null);
    try { rows = paymentRows(state).filter((r) => r.customerId === k.id); }
    finally { setCurrencyView(prev); }
  }
  const installments = rows.filter((r) => r.kind === "Cuota");
  const importedPaid = a?.customer.paidMonths ?? 0;
  const paid = importedPaid + installments.filter((r) => !r.remaining).length;
  const pending = rows.filter((r) => r.remaining > 0);
  const next = pending.find((r) => r.due >= SNAPSHOT && r.kind === "Cuota") ?? pending.find((r) => r.due >= SNAPSHOT);
  const delivery = pending.find((r) => r.kind === "Pago intermedio" && /(?:contra |de )entrega/i.test(r.label));
  const plan = pending.filter((r) => r.id !== delivery?.id);
  const planRows = [...plan.filter((r) => r.due < SNAPSHOT), ...plan.filter((r) => r.due >= SNAPSHOT).slice(0, 3)];
  const firstPayment = pending.find((r) => r.due < SNAPSHOT) ?? next ?? pending[0];
  const wa = waPhone(c.whatsapp || c.phone || "");
  const dial = waPhone(c.phone || "");
  const parkingRecords = parkingsOf(state);
  const contractPayments = paymentsOf(state).filter((p) => p.contractId === k?.id);
  const paymentHistory = contractPayments.filter((p) => !p.reversal).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const selectedReceipts = pf.receipts.filter((r) => k && r.installmentId.startsWith(k.id + "-") && !r.paymentId);
  const canOpen = (type: "unit" | "parking" | "customer" | "draft", key: string) => viewer === undefined || canOpenFile(viewer, { type, id: key });
  const canOpenContract = k && !["Anulado", "Rescindido"].includes(k.status) && (!k.account || acc.money) && canOpen(k.account ? "customer" : "draft", k.id);
  const openContract = (full = false) => {
    if (!canOpenContract) return;
    if (k.currency !== currency) setCurrency(k.currency);
    setOpen({ id: k.id, draft: !k.account, full });
  };
  const startPayment = () => {
    if (!a || !acc.moneyEdit || !firstPayment) return;
    setPaying({ id: k.id, target: firstPayment.installmentId ?? (firstPayment.kind === "Anticipo" ? "deposit" : undefined) });
  };
  const propertyLinks = (item: (typeof visible)[number]) => <>
    {canOpen("unit", item.id) && <Link href={`/unidades/?abrir=unit:${encodeURIComponent(item.id)}`} onClick={onClose}><span>Ver unidad</span> <ArrowUpRight size={14} /></Link>}
                  {item.parkings.map((code) => {
                    const snapshot = state.contractParkings?.[item.id];
                    const matches = parkingRecords.filter((p) => p.project === item.project && p.code === code && (snapshot ? snapshot.includes(p.id) : p.unitId === item.id));
                    const parking = matches.length === 1 ? matches[0] : undefined;
                    return parking && canOpen("parking", parking.id) && <Link key={parking.id} href={`/unidades/?abrir=parking:${encodeURIComponent(parking.id)}`} onClick={onClose}>{code} <ArrowUpRight size={14} /></Link>;
                  })}
  </>;


  return (
    <Drawer open wide className="cf-drawer" eyebrow={`CLIENTE · ${c.id}`} title={c.name} onClose={onClose}
      headingAside={<p className="cf-heading-meta">{k && <>{pname(k.project)} <span aria-hidden>·</span> <SlStatus s={k.status} /></>}</p>}>
      <div className="cf-contact">
        <span className="cf-phone"><Phone size={19} /> {c.phone || "Sin teléfono registrado"}</span>
        {acc.salesEdit && !phoneEdit && <button className="btn small" onClick={() => { setPhoneValue(c.phone ?? ""); setPhoneEdit(true); }}>{c.phone ? <Pencil size={14} /> : <Plus size={14} />}{c.phone ? "Editar teléfono" : "Agregar teléfono"}</button>}
        <div className="cf-contact-actions">
          {dial.length >= 7 && <a className="btn" href={`tel:+${dial}`}><Phone size={16} /> Llamar</a>}
          {wa.length >= 7 && <a className="btn cf-whatsapp" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle size={17} /> WhatsApp</a>}
          {acc.salesEdit && <button className="btn small ghost" onClick={() => setEdit((v) => !v)}>Editar ficha</button>}
        </div>
      </div>
      {phoneEdit && acc.salesEdit && <form className="sl-noteform cf-phone-form" onSubmit={(e) => { e.preventDefault(); if (waPhone(phoneValue).length >= 7 && act({ type: "client-update", id: c.id, patch: { phone: phoneValue.trim() } })) setPhoneEdit(false); }}>
        <label className="cf-phone-field">Teléfono<input type="tel" autoFocus required value={phoneValue} onChange={(e) => setPhoneValue(e.target.value)} placeholder="+595" /></label>
        <button className="btn primary" disabled={waPhone(phoneValue).length < 7}>Guardar</button>
        <button type="button" className="btn ghost" onClick={() => setPhoneEdit(false)}>Cancelar</button>
      </form>}
      {edit && acc.salesEdit && <ClientEdit c={c} onDone={() => setEdit(false)} />}
      {visible.length > 1 && <label className="cf-select">Contrato<select value={k.id} onChange={(e) => setSelected(e.target.value)}>{visible.map((item) => <option value={item.id} key={item.id}>{item.number} · {pname(item.project)} · {unitShort(item.id)} · {item.currency}</option>)}</select></label>}

      {k && <nav className="cf-mobile-properties" aria-label="Inmuebles adquiridos">{propertyLinks(k)}</nav>}
      {a && <section className="cf-finance">
        <div className="cf-finance-main">
          <header><h3><Landmark size={20} /> Resumen de venta y cobros</h3><b className="cf-currency">{k.currency}</b></header>
          <dl>
            <div><dt>Precio de venta</dt><dd>{fmt(k.price, k.currency)}</dd><small>{k.number}</small></div>
            <div><dt>Cobrado</dt><dd>{fmt(a.collected, k.currency)}</dd>{k.price > 0 && <small>{Math.round(a.collected * 100 / k.price)} % <span>cobrado</span></small>}</div>
            <div><dt>Saldo por cobrar</dt><dd>{fmt(a.balance, k.currency)}</dd><small className={k.overdue ? "cf-overdue" : ""}>{k.overdue ? <><span>Vencido</span> · {fmt(k.overdue, k.currency)}</> : "Sin deuda vencida"}</small></div>
          </dl>
        </div>
        <div className="cf-next">
          <h4><CalendarDays size={16} /> Próxima cuota</h4>
          {next ? <><strong>{fmt(next.remaining, k.currency)}</strong><small>{date(next.due)} · <span>{next.label}</span></small></> : <small>Sin próximas cuotas</small>}
          {firstPayment && acc.moneyEdit && <button className="btn primary" onClick={startPayment}><Wallet size={17} /> {firstPayment.due < SNAPSHOT ? "Registrar cobro vencido" : "Registrar cobro"}</button>}
        </div>
      </section>}

      {k ? <div className={`cf-columns ${a ? "" : "cf-single"}`}>
        {a && <div className="cf-stack">
          <section className="cf-card">
            <header><h3><CalendarDays size={20} /> Plan de pagos</h3>{canOpenContract && <button className="cf-link" onClick={() => openContract(true)}>Ver plan completo <ChevronRight size={16} /></button>}</header>
            <div className="cf-plan-meta"><span>{paid} / {installments.length + importedPaid} <span>cuotas pagadas</span></span><span>{a.depositExpected > 0 && (a.depositRemaining === 0 ? "Anticipo pagado" : <><span>Anticipo pendiente</span> · {fmt(a.depositRemaining, k.currency)}</>)}</span></div>
            <ul className="cf-plan">
              {planRows.map((r) => <li key={r.id} className={r.id === firstPayment?.id ? "cf-current" : ""}><div><b>{r.label}</b><small>{date(r.due)}</small></div><b>{fmt(r.remaining, k.currency)}</b><span className={r.due < SNAPSHOT ? "cf-overdue" : ""}>{r.status}</span></li>)}
            </ul>
            {!planRows.length && !delivery && <p className="muted">Sin pagos pendientes</p>}
            {delivery && <div className="cf-delivery"><KeyRound size={18} /><span><b>Saldo contra entrega</b><small>{/confirmar/i.test(delivery.label) ? "Fecha de entrega por confirmar" : date(delivery.due)}</small></span><b>{fmt(delivery.remaining, k.currency)}</b></div>}
            {acc.moneyEdit && canOpenContract && <button className="cf-link" onClick={() => openContract()}>Modificar plan de pagos <Pencil size={14} /></button>}
          </section>
          <section className="cf-card">
            <header><h3><Wallet size={20} /> Cobros</h3><div className="cf-ledger-actions">
              {a.balance > 0 && acc.moneyEdit && <button className="btn small" onClick={() => setPaying({ id: k.id })}>Otro cobro</button>}
              <button className="cf-link" onClick={() => setDetails("receipts")}>Historial de cobros <ChevronRight size={16} /></button>
            </div></header>
            <ul className="cf-ledger">
              {paymentHistory.slice(0, 2).map((p) => <li key={p.id}><span><b>{p.id}</b><small>{date(p.date)}</small></span>{acc.docs && <Link href={`/documento/?tipo=cobro&id=${p.id}`} target="_blank">Recibo</Link>}<b>{fmt(p.amount, p.currency)}</b></li>)}
              <li><span>Anticipo cobrado</span><b>{fmt(a.depositPaid, k.currency)}</b></li>
              <li><span>Cobrado en cuotas y otros pagos</span><b>{fmt(a.collected - a.depositPaid, k.currency)}</b></li>
            </ul>
          </section>
        </div>}

        <div className="cf-stack">
          <section className="cf-card">
            <header><h3><Building2 size={20} /> Inmuebles adquiridos</h3></header>
            <ul className="cf-properties">{(confirmed.length ? confirmed : visible).map((item) => <li key={item.id}>
              {item.project === "luzzo" && <img src="/images/capitel/fachada-hum-1.webp" alt="LUZZO" />}
              <div><small>{pname(item.project)}</small><h4>{unitShort(item.id)}</h4>
                {item.parkings.length > 0 && <p><span>Cocheras</span> · {item.parkings.join(", ")}</p>}
                <div className="cf-property-links">
                  {propertyLinks(item)}
                </div>
              </div>
            </li>)}</ul>
          </section>
          {acc.docs && <section className="cf-card">
            <header><h3><FileText size={20} /> Contrato y documentos</h3></header>
            <ul className="cf-documents">
              <li><Link href={`/documento/?tipo=contrato&id=${k.id}`} target="_blank"><FileText size={19} /><span><b>Contrato de compraventa</b><small>{k.number}</small></span><ChevronRight size={16} /></Link></li>
              {a && <>
                <li><Link href={`/documento/?tipo=plan&id=${k.id}`} target="_blank"><CalendarDays size={19} /><span>Plan de pagos</span><ChevronRight size={16} /></Link></li>
                <li><Link href={`/documento/?tipo=estado&id=${k.id}`} target="_blank"><Landmark size={19} /><span>Estado de cuenta</span><ChevronRight size={16} /></Link></li>
                <li><button onClick={() => setDetails("receipts")}><ReceiptText size={19} /><span>Recibos</span><ChevronRight size={16} /></button></li>
              </>}
            </ul>
            <button className="cf-link" onClick={() => setDetails("documents")}>Abrir archivo de documentos <ChevronRight size={16} /></button>
          </section>}
          {canOpenContract && <button className="cf-link cf-contract-link" onClick={() => openContract()}>Abrir contrato <ArrowUpRight size={15} /></button>}
        </div>
      </div> : <Empty title="Sin contratos todavía" />}
      {acc.salesEdit && <button className="btn small ghost" onClick={() => setWizard(true)}><Plus size={15} /> Nueva venta</button>}

      {open && !open.draft && <CustomerPanel key={open.id} id={open.id} initialFullPlan={open.full} onClose={() => setOpen(null)} />}
      {open && open.draft && <DraftPanel id={open.id} onClose={() => setOpen(null)} onSigned={(id) => setOpen({ id, draft: false })} />}
      {wizard && acc.salesEdit && <Drawer open wide eyebrow="NUEVA VENTA" title={`Venta para ${c.name}`} onClose={() => setWizard(false)}><SaleWizard start={{ clientId: c.id }} onCancel={() => setWizard(false)} onDone={() => setWizard(false)} /></Drawer>}
      {paying && acc.money && acc.moneyEdit && <Drawer open title={`Cobro de ${c.name}`} eyebrow="COBRANZAS" onClose={() => setPaying(null)}><PaymentForm contractId={paying.id} initialTarget={paying.target} clientId={c.id} onDone={() => setPaying(null)} /></Drawer>}
      {details === "receipts" && acc.money && k && <Drawer open wide title="Historial de cobros" onClose={() => setDetails(null)}>
        <PaymentList ids={[k.id]} />
        {(!contractPayments.length || selectedReceipts.length > 0) && <Receipts list={selectedReceipts} contracts={[k]} />}
      </Drawer>}
      {details === "documents" && acc.docs && k && <Drawer open title="Contrato y documentos" onClose={() => setDetails(null)}>
        <ul className="sl-docs">
          {visible.map((item) => <li key={item.id}><FileText size={16} /><span>{item.number} · {unitShort(item.id)}</span><Link href={`/documento/?tipo=contrato&id=${item.id}`} target="_blank">Contrato</Link>
            {item.account && acc.money && <Link href={`/documento/?tipo=plan&id=${item.id}`} target="_blank">Plan de pagos</Link>}
            {item.adendas.filter((a) => a.status === "Aprobada").map((a) => <Link key={a.id} href={`/documento/?tipo=adenda&id=${a.id}`} target="_blank">Adenda {a.id}</Link>)}
          </li>)}
        </ul>
        {a && <div className="sl-inline">
          <Link className="btn small" href={`/documento/?tipo=estado-cliente&id=${c.id}`} target="_blank">Estado de cuenta (imprimir / PDF)</Link>
          <button className="btn small ghost" onClick={() => csvDownload([["Contrato", "Unidad", "Moneda", "Precio", "Cobrado", "Saldo", "Vencido"], ...visible.flatMap((item) => item.account ? [[item.number, unitShort(item.id), item.currency, item.price, item.account.collected, item.account.balance, item.overdue]] : [])], `estado-${c.id}.csv`)}>CSV</button>
        </div>}
      </Drawer>}
    </Drawer>
  );
}

function Receipts({ list, contracts }: { list: ReturnType<typeof clientPortfolio>["receipts"]; contracts: ReturnType<typeof clientPortfolio>["contracts"] }) {
  const { state } = useApp();
  const acc = useSalesAccess();
  const prev = currencyView();
  setCurrencyView(null);
  const rows = installmentList(state);
  setCurrencyView(prev);
  if (!list.length) return <Empty title="Sin cobros registrados" detail="Los anticipos cobrados en la firma figuran en el contrato." />;
  return (
    <div className="sl-table-wrap">
      <table className="sl-table">
        <thead><tr><th>Fecha</th><th>Contrato</th><th>Pago</th><th className="r">Monto</th><th>Medio · comprobante</th><th /></tr></thead>
        <tbody>
          {list.map((r) => {
            const i = rows.find((x) => x.id === r.installmentId);
            const k = contracts.find((x) => r.installmentId.startsWith(x.id + "-"));
            return (
              <tr key={r.id}>
                <td data-label="Fecha">{date(r.date)}</td>
                <td data-label="Contrato">{k?.number ?? "—"}</td>
                <td data-label="Pago">{i?.label ?? "Cuota"}</td>
                <td className="r" data-label="Monto">{k ? fmt(r.amount, k.currency) : r.amount}</td>
                <td data-label="Medio">{r.method} · {r.reference}</td>
                <td>{acc.docs && <Link className="btn small ghost" href={`/documento/?tipo=recibo&id=${r.id}`} target="_blank"><ReceiptText size={14} /> Recibo</Link>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function ClientEdit({ c, onDone }: { c: Client; onDone: () => void }) {
  const { act } = useApp();
  const [f, setF] = useState<Partial<Client>>({ kind: c.kind, name: c.name, doc: c.doc, phone: c.phone, whatsapp: c.whatsapp, email: c.email, address: c.address, seller: c.seller, notes: c.notes });
  const set = (p: Partial<Client>) => setF({ ...f, ...p });
  return (
    <form className="sl-grid sl-edit" onSubmit={(e) => { e.preventDefault(); if (act({ type: "client-update", id: c.id, patch: f })) onDone(); }}>
      <label>Tipo<select value={f.kind} onChange={(e) => set({ kind: e.target.value as Client["kind"] })}><option value="Persona">Persona</option><option value="Empresa">Empresa</option></select></label>
      <label className="span2">{f.kind === "Empresa" ? "Razón social" : "Nombre y apellido"}<input value={f.name ?? ""} onChange={(e) => set({ name: e.target.value })} required /></label>
      <label>Documento<input value={f.doc ?? ""} onChange={(e) => set({ doc: e.target.value })} /></label>
      <label>Teléfono<input type="tel" value={f.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} /></label>
      <label>WhatsApp<input type="tel" value={f.whatsapp ?? ""} onChange={(e) => set({ whatsapp: e.target.value })} /></label>
      <label>Correo<input type="email" value={f.email ?? ""} onChange={(e) => set({ email: e.target.value })} /></label>
      <label className="span2">Dirección<input value={f.address ?? ""} onChange={(e) => set({ address: e.target.value })} /></label>
      <label>Responsable de ventas<input value={f.seller ?? ""} onChange={(e) => set({ seller: e.target.value })} /></label>
      <label className="span2">Notas<textarea rows={2} value={f.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} /></label>
      <p className="muted small span2">Cambiar la ficha no modifica el comprador de contratos firmados: eso se hace con una adenda.</p>
      <div className="sl-inline span2"><button className="btn primary">Guardar ficha</button><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button></div>
    </form>
  );
}
export { SNAPSHOT };

/** Cobros (operaciones COB) de los contratos del cliente: recibo y anulación con motivo. */
function PaymentList({ ids }: { ids: string[] }) {
  const { state, act } = useApp();
  const acc = useSalesAccess();
  const [rev, setRev] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const list = paymentsOf(state).filter((p) => ids.includes(p.contractId)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  if (!list.length) return null;
  return (
    <ul className="sl-ops">
      {list.map((p) => (
        <li key={p.id} className="cb-pay">
          <div className={`cb-pay-row ${p.reversal ? "rev" : ""}`}>
            <span className="sl-op-main"><b>{p.id} · {fmt(p.amount, p.currency)}</b><small>{date(p.date)} · {p.method} · {p.reference} · {p.lines.map((l) => (l.target === "deposit" ? "Anticipo" : l.label)).join(", ")}</small></span>
            <span className="sl-inline">
              {p.reversal ? <span className="sl-status st-off">Anulado</span> : <span className="sl-status st-ok">Registrado</span>}
              {acc.docs && <Link className="btn small ghost" href={`/documento/?tipo=cobro&id=${p.id}`} target="_blank"><ReceiptText size={14} /> Recibo</Link>}
              {acc.moneyEdit && !p.reversal && <button className="btn small ghost" onClick={() => { setRev(rev === p.id ? null : p.id); setReason(""); }}>Anular</button>}
            </span>
          </div>
          {rev === p.id && (
            <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "payment-reverse", id: p.id, reason })) setRev(null); }}>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo de la anulación (queda registrado)" aria-label="Motivo de la anulación" />
              <button className="btn small" disabled={!reason.trim()}>Confirmar anulación</button>
            </form>
          )}
        </li>
      ))}
    </ul>
  );
}
