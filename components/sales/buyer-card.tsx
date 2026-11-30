"use client";
// Tarjeta del comprador: quién es, cómo contactarlo y cómo está su cuenta, con las acciones más frecuentes.
// Se usa en la unidad, en vencimientos y donde haga falta. Todo sale del motor (cartera, caja); respeta permisos.
import { useState } from "react";
import Link from "next/link";
import { Phone, MessageCircle, Mail, UserRound, Wallet, FileText, CalendarDays, Plus, ShieldCheck } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useViewer } from "../security/use-viewer";
import { clientById, clientPortfolio, contractClientOf, lastCollection } from "@/lib/enterprise";
import { canOpenFile } from "@/lib/access";
import { waPhone } from "@/lib/collections";
import { date } from "@/lib/data";
import { fmt, useSalesAccess } from "./common";

export default function BuyerCard({ contractId, onPay }: { contractId: string; onPay?: () => void }) {
  const { state, act } = useApp();
  const acc = useSalesAccess();
  const viewer = useViewer();
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ phone: "", email: "" });
  const clientId = contractClientOf(state)[contractId];
  const cl = clientId ? clientById(state, clientId) : undefined;
  const k = cl ? clientPortfolio(state, cl.id).contracts.find((x) => x.id === contractId) : undefined;
  if (!acc.sales) return <p className="muted small"><ShieldCheck size={13} aria-hidden /> Los datos del comprador requieren permiso de ventas.</p>;
  if (!cl || !k) return null;
  const signed = k.status === "Activo" || k.status === "Finalizado";
  const fileOk = viewer === undefined || canOpenFile(viewer, { type: signed ? "customer" : "draft", id: k.id });
  const fileHref = `/${signed ? "clientes" : "ventas"}/?abrir=${signed ? "customer" : "draft"}:${k.id}`;
  const a = k.account;
  const last = acc.money ? lastCollection(state, k.id) : null;
  const wa = waPhone(cl.whatsapp || cl.phone || "");
  const cur = k.currency;
  const initials = cl.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <section className="bc-card" aria-label="Comprador">
      <header className="bc-head">
        <span className="sl-avatar bc-av" aria-hidden>{initials || <UserRound size={20} />}</span>
        <div className="bc-id">
          <b className="bc-name">{cl.name}</b>
          <small>{`${k.number} · ${k.status}`}{cl.doc ? ` · CI/RUC ${cl.doc}` : ""}</small>
        </div>
      </header>
      <div className="bc-contact">
        {cl.phone ? <a className="btn small" href={`tel:${cl.phone.replace(/[^\d+]/g, "")}`}><Phone size={15} /> {cl.phone}</a> : <span className="bc-miss">Sin teléfono registrado</span>}
        {wa && <a className="btn small" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle size={15} /> WhatsApp</a>}
        {cl.email ? <a className="btn small ghost" href={`mailto:${cl.email}`}><Mail size={15} /> {cl.email}</a> : <span className="bc-miss">Sin correo registrado</span>}
        {(!cl.phone || !cl.email) && acc.salesEdit && !adding && <button className="btn small ghost" onClick={() => { setF({ phone: cl.phone ?? "", email: cl.email ?? "" }); setAdding(true); }}><Plus size={14} /> Agregar contacto</button>}
      </div>
      {adding && (
        <form className="sl-noteform bc-add" onSubmit={(e) => { e.preventDefault(); if (act({ type: "client-update", id: cl.id, patch: { ...(f.phone.trim() ? { phone: f.phone } : {}), ...(f.email.trim() ? { email: f.email } : {}) } })) setAdding(false); }}>
          <input type="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Teléfono (ej. 0981 123 456)" aria-label="Teléfono" />
          <input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Correo electrónico" aria-label="Correo electrónico" />
          <button className="btn small primary" disabled={!f.phone.trim() && !f.email.trim()}>Guardar</button>
          <button type="button" className="btn small ghost" onClick={() => setAdding(false)}>Cancelar</button>
        </form>
      )}
      {acc.money && a ? (
        <dl className="bc-money">
          <div><dt>Precio de venta</dt><dd>{fmt(k.price, cur)}</dd></div>
          <div><dt>Cobrado</dt><dd>{fmt(a.collected, cur)}</dd></div>
          <div><dt>Saldo por cobrar</dt><dd>{fmt(a.balance, cur)}</dd></div>
          <div className={k.overdue > 0 ? "bad" : ""}><dt>Vencido</dt><dd>{k.overdue > 0 ? fmt(k.overdue, cur) : "Al día"}</dd>{a.overdueCount > 0 && <small>{`${a.overdueCount} cuota(s) · desde ${date(a.oldestOverdue ?? "")}`}</small>}</div>
          <div><dt>Último cobro</dt><dd>{last ? fmt(last.amount, last.currency) : "—"}</dd>{last ? <small>{date(last.date)}</small> : a.collected > 0 ? <small>cobros previos a la carga del sistema</small> : <small>sin cobros</small>}</div>
          <div><dt>Próximo vencimiento</dt><dd>{a.next ? fmt(a.next.remaining, cur) : "—"}</dd>{a.next && <small>{date(a.next.due)}</small>}</div>
        </dl>
      ) : acc.money ? (
        <p className="muted small">Contrato en firma: el plan de pagos y los cobros empiezan al firmar.</p>
      ) : (
        <p className="muted small"><ShieldCheck size={13} aria-hidden /> Cobros y saldo: requieren permiso de cobranzas.</p>
      )}
      <div className="bc-actions">
        {onPay && acc.moneyEdit && signed && a && a.balance > 0 && <button className="btn primary" onClick={onPay}><Wallet size={15} /> Registrar cobro</button>}
        {fileOk && <Link className="btn" href={fileHref}><UserRound size={15} /> Ficha del cliente</Link>}
        {acc.money && signed && <Link className="btn ghost" href={`/cobros/?abrir=customer:${k.id}`}><CalendarDays size={15} /> Plan de pagos</Link>}
        {acc.docs && <Link className="btn ghost" href={`/documento/?tipo=contrato&id=${k.id}`}><FileText size={15} /> Contrato</Link>}
      </div>
    </section>
  );
}

/** Accesos rápidos de contacto del comprador de un contrato (llamar y WhatsApp). Sin datos, no muestra nada inventado. */
export function QuickContact({ contractId }: { contractId: string }) {
  const { state } = useApp();
  const acc = useSalesAccess();
  if (!acc.sales) return null;
  const id = contractClientOf(state)[contractId];
  const cl = id ? clientById(state, id) : undefined;
  if (!cl) return null;
  const wa = waPhone(cl.whatsapp || cl.phone || "");
  if (!cl.phone && !wa) return <small className="bc-miss">Sin teléfono</small>;
  return (
    <span className="bc-quick">
      {cl.phone && <a className="icon-button" href={`tel:${cl.phone.replace(/[^\d+]/g, "")}`} aria-label={`Llamar a ${cl.name}`} title={`Llamar · ${cl.phone}`}><Phone size={15} /></a>}
      {wa && <a className="icon-button" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${cl.name}`} title="WhatsApp"><MessageCircle size={15} /></a>}
    </span>
  );
}
