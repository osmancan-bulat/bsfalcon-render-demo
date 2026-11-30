"use client";
// Ficha unificada del cliente: toda la relación con la empresa en un lugar. Cada compra es un contrato propio (con su
// plan y su estado de cuenta); los totales se muestran por moneda (USD y PYG nunca se suman). Montos, cobros y saldos
// solo con permiso de cobranzas; la regla es la misma en pantalla, búsqueda, documentos y exportación.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Phone, Mail, MessageCircle, MapPin, Pencil, Plus, FileText, Building2, UserRound, ReceiptText, ArrowUpRight, StickyNote } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import CustomerPanel from "../enterprise/customer-panel";
import DraftPanel from "../enterprise/draft-panel";
import {
  clientById, clientPortfolio, pname, leadsOf, quotesOf, reservationsOf, contractClientOf, installmentList, SNAPSHOT,
} from "@/lib/enterprise";
import { setCurrencyView, currencyView, type Currency } from "@/lib/currency";
import { quoteStatus, type Client } from "@/lib/sales-model";
import { unitShort } from "@/lib/units";
import { date } from "@/lib/data";
import { fmt, SlStatus, useSalesAccess, today } from "./common";
import SaleWizard from "./sale-wizard";
import QuoteForm from "./quote-form";
import PaymentForm from "../collections/payment-form";
import { paymentsOf, lastCollection } from "@/lib/enterprise";
import { waPhone } from "@/lib/collections";
import { csvDownload } from "@/lib/export";
import { Wallet } from "lucide-react";

const TABS = ["Resumen", "Contratos", "Finanzas", "Cobros", "Documentos", "Actividad"] as const;

export default function ClientFile({ id, onClose, initialTab }: { id: string; onClose: () => void; initialTab?: (typeof TABS)[number] }) {
  const { state, act, currency, setCurrency } = useApp();
  const acc = useSalesAccess();
  const c = clientById(state, id);
  // El panel del contrato se calcula en su moneda: si el encabezado muestra la otra, se cambia antes de abrirlo.
  const openContract = (k: { id: string; currency: Currency }, draft: boolean) => {
    if (k.currency !== currency) setCurrency(k.currency);
    setOpen({ id: k.id, draft });
  };
  const [tab, setTab] = useState<(typeof TABS)[number]>(initialTab ?? "Resumen");
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState<{ id: string; draft: boolean } | null>(null);
  const [wizard, setWizard] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [paying, setPaying] = useState(false);
  const pf = useMemo(() => (c ? clientPortfolio(state, c.id) : null), [state, c]);
  if (!c || !pf) return <Drawer open title="Cliente" onClose={onClose}><Empty title="Cliente no encontrado" /></Drawer>;
  const visible = pf.contracts.filter((k) => acc.projects.length === 0 || acc.projects.includes(k.project));
  const tabs = TABS.filter((t) => (t === "Finanzas" || t === "Cobros" ? acc.money : true));
  const quotes = quotesOf(state).filter((q) => q.clientId === c.id);
  const leads = leadsOf(state).filter((l) => l.clientId === c.id);
  const ids = new Set(visible.map((k) => k.id));
  const reservations = reservationsOf(state).filter((r) => (c.doc && r.customer.doc === c.doc) || ids.has(r.unitId) && Object.values(state.contractWorkflow ?? {}).some((w) => w.reservationId === r.id));
  const activity = [
    ...c.interactions.map((n) => ({ at: n.at, by: n.by, text: n.text, kind: n.kind ?? "Nota" })),
    ...leads.flatMap((l) => l.history.map((h) => ({ at: h.at, by: h.by, text: `${l.id} · ${h.text}`, kind: h.kind ?? "Interesado" }))),
    ...quotes.map((q) => ({ at: `${q.created}T09:00`, by: q.seller, text: `Cotización ${q.id} · ${unitShort(q.unitId)} · ${fmt(q.price, q.currency)}`, kind: "Cotización" })),
    ...reservations.map((r) => ({ at: r.createdAt, by: r.seller.name, text: `Reserva ${r.id} · ${unitShort(r.unitId)}`, kind: "Reserva" })),
    ...visible.flatMap((k) => (state.contractMeta[k.id]?.history ?? []).map((h) => ({ at: `${h.date}T12:00`, by: "", text: `${k.number} · ${h.status}: ${h.note}`, kind: "Contrato" }))),
  ].sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  const wa = waPhone(c.whatsapp || c.phone || "");
  const lastBy = (cur: string) => visible.filter((k) => k.currency === cur).map((k) => lastCollection(state, k.id)).filter((x) => x !== null).sort((a, b) => b!.date.localeCompare(a!.date))[0] ?? null;

  return (
    <Drawer open wide eyebrow={`CLIENTE · ${c.id}`} title={c.name} onClose={onClose}>
      <header className="sl-file-head">
        <span className="sl-avatar" aria-hidden>{c.kind === "Empresa" ? <Building2 size={22} /> : <UserRound size={22} />}</span>
        <div className="sl-file-id">
          <div className="inv-head-tags">
            <span className="sl-status st-neutral">{c.kind === "Empresa" ? "Empresa" : "Persona"}</span>
            {c.doc && <span className="muted small">{c.kind === "Empresa" ? "RUC" : "CI/RUC"} {c.doc}</span>}
            <span className="muted small">Responsable: {c.seller ?? "—"}</span>
            {c.migrated && <span className="sl-status st-warn">Ficha migrada · completar datos</span>}
          </div>
          <div className="bc-contact">
            {c.phone ? <a className="btn small" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}><Phone size={15} /> {c.phone}</a> : <span className="bc-miss">Sin teléfono registrado</span>}
            {wa && <a className="btn small" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle size={15} /> WhatsApp</a>}
            {c.email ? <a className="btn small ghost" href={`mailto:${c.email}`}><Mail size={15} /> {c.email}</a> : <span className="bc-miss">Sin correo registrado</span>}
            {(!c.phone || !c.email) && acc.salesEdit && !edit && <button className="btn small ghost" onClick={() => setEdit(true)}><Plus size={14} /> Agregar contacto</button>}
          </div>
          {c.address && <p className="muted small"><MapPin size={13} /> {c.address}</p>}
        </div>
        {acc.salesEdit && (
          <div className="sl-file-actions">
            <button className="btn small" onClick={() => setEdit((v) => !v)}><Pencil size={14} /> Editar ficha</button>
            <button className="btn small" onClick={() => setQuoting(true)}><FileText size={14} /> Cotizar</button>
            <button className="btn small primary" onClick={() => setWizard(true)}><Plus size={14} /> Nueva venta</button>
          </div>
        )}
      </header>
      {edit && <ClientEdit c={c} onDone={() => setEdit(false)} />}

      <div className="inv-tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}{t === "Contratos" ? ` (${visible.length})` : ""}
          </button>
        ))}
      </div>

      <div className="inv-tabpanel">
        {tab === "Resumen" && (
          <div className="sl-stack">
            {acc.money && pf.totals.length > 0 && <Totals totals={pf.totals} />}
            <div className="bc-actions">
              {acc.money && acc.moneyEdit && visible.some((k) => k.account && k.account.balance > 0) && <button className="btn primary" onClick={() => setPaying(true)}><Wallet size={15} /> Registrar cobro</button>}
              {acc.money && pf.totals.length > 0 && <button className="btn" onClick={() => setTab("Cobros")}><ReceiptText size={15} /> Cobros y recibos</button>}
              {acc.docs && acc.money && pf.totals.length > 0 && <Link className="btn ghost" href={`/documento/?tipo=estado-cliente&id=${c.id}`} target="_blank"><FileText size={15} /> Estado de cuenta</Link>}
              {acc.docs && visible.length > 0 && <button className="btn ghost" onClick={() => setTab("Documentos")}><FileText size={15} /> Contratos y planes</button>}
            </div>
            <p className="muted small">{`Ficha creada ${date(c.created)} · actualizada ${date(c.updated)} · cotizaciones vigentes: ${quotes.filter((q) => quoteStatus(q, today) === "Vigente").length}`}</p>
            <div className="sl-units">
              {visible.map((k) => (
                <div key={k.id} className="inv-card sl-unit-card">
                  <button type="button" className="sl-unit-main" onClick={() => openContract(k, !k.account && k.status !== "Anulado" && k.status !== "Rescindido")}>
                    <h4>{pname(k.project)} · {unitShort(k.id)} <SlStatus s={k.status} /></h4>
                    <p className="muted small">{k.number}{k.parkings.length ? ` · cocheras ${k.parkings.join(", ")}` : ""}</p>
                    {acc.money && k.account && <p className="small">Saldo {fmt(k.account.balance, k.currency)}{k.overdue > 0 ? <b className="ovd"> · vencido {fmt(k.overdue, k.currency)}</b> : ""}</p>}
                  </button>
                  <Link className="btn small ghost" href={`/unidades/?abrir=unit:${encodeURIComponent(k.id)}`}><ArrowUpRight size={14} /> Ver unidad</Link>
                </div>
              ))}
              {!visible.length && <Empty title="Sin contratos todavía" detail="Cree una cotización o inicie una venta desde esta ficha." />}
            </div>
            {c.notes && <p className="sl-note"><StickyNote size={14} /> {c.notes}</p>}
            <section className="cf-notes">
              <h4>Notas y contactos</h4>
              {acc.salesEdit && <NoteForm id={c.id} />}
              <ol className="sl-timeline">
                {activity.slice(0, 3).map((a, i) => <li key={i}><span className="sl-status st-neutral">{a.kind}</span><p>{a.text}</p><small className="muted">{a.at ? date(a.at.slice(0, 10)) : ""}{a.by ? ` · ${a.by}` : ""}</small></li>)}
                {!activity.length && <li className="muted">Sin actividad registrada.</li>}
              </ol>
              {activity.length > 3 && <button className="btn small ghost" onClick={() => setTab("Actividad")}>{`Ver toda la actividad (${activity.length})`}</button>}
            </section>
          </div>
        )}

        {tab === "Contratos" && (
          <div className="sl-stack">
            {visible.map((k) => (
              <article key={k.id} className="inv-card">
                <h4>{k.number} · {pname(k.project)} · {unitShort(k.id)} <SlStatus s={k.status} /></h4>
                <dl className="inv-facts">
                  <div><dt>Comprador en el contrato</dt><dd>{k.buyer}</dd></div>
                  <div><dt>Precio</dt><dd>{fmt(k.price, k.currency)}</dd></div>
                  <div><dt>Moneda</dt><dd>{k.currency}</dd></div>
                  <div><dt>Cocheras</dt><dd>{k.parkings.join(", ") || "Sin cochera"}</dd></div>
                  {k.adendas.length > 0 && <div><dt>Adendas</dt><dd>{k.adendas.map((a) => `${a.id} (${a.status.toLowerCase()})`).join(", ")}</dd></div>}
                  {k.rescission && <div><dt>Rescisión</dt><dd>{k.rescission.id} · {k.rescission.status}</dd></div>}
                </dl>
                <div className="sl-inline">
                  {k.status !== "Anulado" && k.status !== "Rescindido" && (
                    <button className="btn small" onClick={() => openContract(k, !k.account)}><ArrowUpRight size={14} /> Abrir contrato</button>
                  )}
                  {acc.docs && <Link className="btn small ghost" href={`/documento/?tipo=contrato&id=${k.id}`} target="_blank"><FileText size={14} /> Documento</Link>}
                </div>
              </article>
            ))}
            {!visible.length && <Empty title="Sin contratos" />}
          </div>
        )}

        {tab === "Finanzas" && acc.money && (
          <div className="sl-stack">
            <Totals totals={pf.totals} />
            <div className="sl-inline">
              {acc.docs && <Link className="btn small" href={`/documento/?tipo=estado-cliente&id=${c.id}`} target="_blank"><FileText size={14} /> Estado de cuenta (imprimir / PDF)</Link>}
              <button className="btn small ghost" onClick={() => csvDownload([["Contrato", "Unidad", "Moneda", "Precio", "Cobrado", "Saldo", "Vencido"], ...visible.filter((k) => k.account).map((k) => [k.number, unitShort(k.id), k.currency, k.price, k.account!.collected, k.account!.balance, k.overdue])], `estado-${c.id}.csv`)}>CSV</button>
            </div>
            <div className="sl-table-wrap">
              <table className="sl-table">
                <thead><tr><th>Contrato</th><th>Moneda</th><th className="r">Precio</th><th className="r">Cobrado</th><th className="r">Saldo</th><th className="r">Vencido</th><th>Próximo pago</th></tr></thead>
                <tbody>
                  {visible.filter((k) => k.account).map((k) => (
                    <tr key={k.id}>
                      <td data-label="Contrato">{k.number}<br /><small className="muted">{unitShort(k.id)}</small></td>
                      <td data-label="Moneda">{k.currency}</td>
                      <td className="r" data-label="Precio">{fmt(k.price, k.currency)}</td>
                      <td className="r" data-label="Cobrado">{fmt(k.account!.collected, k.currency)}</td>
                      <td className="r" data-label="Saldo">{fmt(k.account!.balance, k.currency)}</td>
                      <td className={`r ${k.overdue > 0 ? "ovd" : ""}`} data-label="Vencido">{fmt(k.overdue, k.currency)}</td>
                      <td data-label="Próximo pago">{k.account!.next ? `${date(k.account!.next.due)} · ${fmt(k.account!.next.remaining, k.currency)}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">Contratos sin firmar no figuran: no son cuenta por cobrar. Cada contrato conserva su propio plan y estado de cuenta.</p>
          </div>
        )}

        {tab === "Cobros" && acc.money && (
          <div className="sl-stack">
            {acc.moneyEdit && visible.some((k) => k.account) && <button className="btn small primary" onClick={() => setPaying(true)}><Wallet size={14} /> Registrar cobro</button>}
            <PaymentList ids={visible.map((k) => k.id)} />
            <Receipts list={pf.receipts.filter((r) => !r.paymentId)} contracts={visible} />
          </div>
        )}

        {tab === "Documentos" && (
          <ul className="sl-docs">
            {acc.docs ? (
              <>
                {visible.map((k) => (
                  <li key={k.id}>
                    <FileText size={15} /> <span>{k.number} · {unitShort(k.id)}</span>
                    <Link href={`/documento/?tipo=contrato&id=${k.id}`} target="_blank">Contrato</Link>
                    {k.account && <Link href={`/documento/?tipo=plan&id=${k.id}`} target="_blank">Plan de pagos</Link>}
                    {k.account && acc.money && <Link href={`/documento/?tipo=estado&id=${k.id}`} target="_blank">Estado de cuenta</Link>}
                    {k.adendas.filter((a) => a.status === "Aprobada").map((a) => <Link key={a.id} href={`/documento/?tipo=adenda&id=${a.id}`} target="_blank">Adenda {a.id}</Link>)}
                  </li>
                ))}

                {!visible.length && !quotes.length && <li className="muted">Sin documentos.</li>}
              </>
            ) : (
              <li className="muted">Su perfil no abre documentos sensibles.</li>
            )}
            {acc.quotes && quotes.map((q) => (
              <li key={q.id}><FileText size={15} /> <span>Cotización {q.id} · {unitShort(q.unitId)}</span><Link href={`/documento/?tipo=cotizacion&id=${q.id}`} target="_blank">Ver / PDF</Link></li>
            ))}
          </ul>
        )}

        {tab === "Actividad" && (
          <div className="sl-stack">
            {acc.salesEdit && <NoteForm id={c.id} />}
            <ol className="sl-timeline">
              {activity.map((a, i) => (
                <li key={i}>
                  <span className="sl-status st-neutral">{a.kind}</span>
                  <p>{a.text}</p>
                  <small className="muted">{a.at ? date(a.at.slice(0, 10)) : ""}{a.by ? ` · ${a.by}` : ""}</small>
                </li>
              ))}
              {!activity.length && <li className="muted">Sin actividad registrada.</li>}
            </ol>
          </div>
        )}
      </div>

      {open && !open.draft && <CustomerPanel key={open.id} id={open.id} onClose={() => setOpen(null)} />}
      {open && open.draft && <DraftPanel id={open.id} onClose={() => setOpen(null)} onSigned={(x) => setOpen({ id: x, draft: false })} />}
      {wizard && (
        <Drawer open wide eyebrow="NUEVA VENTA" title={`Venta para ${c.name}`} onClose={() => setWizard(false)}>
          <SaleWizard start={{ clientId: c.id }} onCancel={() => setWizard(false)} onDone={() => setWizard(false)} />
        </Drawer>
      )}
      {paying && (
        <Drawer open title={`Cobro de ${c.name}`} eyebrow="COBRANZAS" onClose={() => setPaying(false)}>
          <PaymentForm clientId={c.id} onDone={() => setPaying(false)} />
        </Drawer>
      )}
      {quoting && (
        <Drawer open wide eyebrow="COTIZACIÓN" title={`Cotización para ${c.name}`} onClose={() => setQuoting(false)}>
          <QuoteForm clientId={c.id} onDone={() => setQuoting(false)} onCancel={() => setQuoting(false)} />
        </Drawer>
      )}
    </Drawer>
  );

  function Totals({ totals }: { totals: ReturnType<typeof clientPortfolio>["totals"] }) {
    return (
      <div className="sl-totals-cur">
        {totals.map((t) => (
          <dl key={t.currency} className="inv-money">
            <div><dt>Contratado · {t.currency}</dt><dd>{fmt(t.price, t.currency)}</dd></div>
            <div><dt>Cobrado</dt><dd>{fmt(t.collected, t.currency)}</dd></div>
            <div><dt>Saldo</dt><dd>{fmt(t.balance, t.currency)}</dd></div>
            <div className={t.overdue > 0 ? "pending" : ""}><dt>Vencido</dt><dd>{fmt(t.overdue, t.currency)}</dd></div>
            <div><dt>Próximo vencimiento</dt><dd>{t.next ? `${date(t.next.due)} · ${fmt(t.next.remaining, t.currency)}` : "—"}</dd></div>
            <div><dt>Último cobro</dt><dd>{(() => { const l = lastBy(t.currency); return l ? `${date(l.date)} · ${fmt(l.amount, l.currency)}` : t.collected > 0 ? "previo a la carga del sistema" : "—"; })()}</dd></div>
          </dl>
        ))}
      </div>
    );
  }
}

function Receipts({ list, contracts }: { list: ReturnType<typeof clientPortfolio>["receipts"]; contracts: ReturnType<typeof clientPortfolio>["contracts"] }) {
  const { state } = useApp();
  const acc = useSalesAccess();
  const prev = currencyView();
  setCurrencyView(null);
  const rows = installmentList(state);
  setCurrencyView(prev);
  const cmap = contractClientOf(state);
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
                <td data-label="Contrato">{k?.number ?? "—"}{k && !cmap[k.id] ? "" : ""}</td>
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

function NoteForm({ id }: { id: string }) {
  const { act } = useApp();
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"Nota" | "Llamada" | "Visita" | "WhatsApp" | "Correo">("Llamada");
  return (
    <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "client-note", id, text, kind })) setText(""); }}>
      <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Tipo de contacto">
        {["Llamada", "Visita", "WhatsApp", "Correo", "Nota"].map((k) => <option key={k}>{k}</option>)}
      </select>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Qué se conversó, próximos pasos…" aria-label="Nota" />
      <button className="btn small primary" disabled={!text.trim()}>Agregar</button>
    </form>
  );
}

export function ClientEdit({ c, onDone }: { c: Client; onDone: () => void }) {
  const { act } = useApp();
  const [f, setF] = useState<Partial<Client>>({ kind: c.kind, name: c.name, doc: c.doc, phone: c.phone, whatsapp: c.whatsapp, email: c.email, address: c.address, seller: c.seller, notes: c.notes });
  const set = (p: Partial<Client>) => setF({ ...f, ...p });
  return (
    <form className="sl-grid sl-edit" onSubmit={(e) => { e.preventDefault(); if (act({ type: "client-update", id: c.id, patch: f })) onDone(); }}>
      <label>Tipo<select value={f.kind} onChange={(e) => set({ kind: e.target.value as Client["kind"] })}><option>Persona</option><option>Empresa</option></select></label>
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
