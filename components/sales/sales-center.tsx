"use client";
import { useSticky } from "../use-sticky";
// Centro comercial: resumen compacto de la cartera (interesados, cotizaciones, reservas, aprobaciones, firmas y ventas),
// una lista única de operaciones con filtros, y las colas de trabajo. Montos por moneda (USD y PYG nunca se suman).
// El vendedor ve primero lo suyo; un responsable ve todo el equipo.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, FileText, UserPlus, ArrowUpRight, Check, X, PhoneCall, CalendarClock } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import CustomerPanel from "../enterprise/customer-panel";
import DraftPanel from "../enterprise/draft-panel";
import {
  projects, pname, clientsOf, clientById, contractClientOf, leadsOf, quotesOf, reservationsOf, adendasOf, rescissionsOf, customerList, contractNumber, SNAPSHOT,
} from "@/lib/enterprise";
import { reservationStatus, DEMO_NOW, hoursLeft } from "@/lib/inventory-model";
import { quoteStatus, type Lead, type Quote } from "@/lib/sales-model";
import { CURRENCIES, setCurrencyView, currencyView, type Currency } from "@/lib/currency";
import { unitShort } from "@/lib/units";
import { date } from "@/lib/data";
import { fmt, SlStatus, useSalesAccess, today } from "./common";
import SaleWizard, { type WizardStart } from "./sale-wizard";
import QuoteForm from "./quote-form";
import ClientFile from "./client-file";
import { AdendaDecision, RescissionPanel } from "./contract-actions";

type Kind = "Interesado" | "Cotización" | "Reserva" | "Contrato" | "Adenda" | "Rescisión";
type Op = { key: string; kind: Kind; id: string; client: string; clientId?: string; project: string; unit?: string; seller: string; sellerId?: string; status: string; amount?: { v: number; cur: Currency }; date: string; due?: string; hot?: boolean; approve?: boolean; sign?: boolean; signed?: boolean };
const TABS = ["Operaciones", "Interesados", "Cotizaciones", "Por aprobar"] as const;
const plusDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

export default function SalesCenter() {
  const { state, project } = useApp();
  const acc = useSalesAccess();
  const [tab, setTab] = useSticky<(typeof TABS)[number]>("ventas:tab", "Operaciones");
  const [who, setWho] = useState<"mine" | "team">(acc.approve || !acc.me || !acc.salesEdit ? "team" : "mine");
  const [q, setQ] = useSticky("ventas:q", "");
  const [kind, setKind] = useSticky<Kind | "">("ventas:kind", "");
  const [status, setStatus] = useSticky("ventas:status", "");
  const [proj, setProj] = useSticky("ventas:proj", "");
  const [seller, setSeller] = useSticky("ventas:seller", "");
  const [from, setFrom] = useSticky("ventas:from", "");
  const [to, setTo] = useSticky("ventas:to", "");
  const [focus, setFocus] = useState<string>("");
  const [wizard, setWizard] = useState<WizardStart | null>(null);
  const [quoting, setQuoting] = useState<{ clientId?: string; leadId?: string } | null>(null);
  const [lead, setLead] = useState<string | null>(null);
  const [newLead, setNewLead] = useState(false);
  const [quote, setQuote] = useState<string | null>(null);
  const [client, setClient] = useState<string | null>(null);
  const [contract, setContract] = useState<{ id: string; draft: boolean } | null>(null);
  const [adenda, setAdenda] = useState<string | null>(null);
  const [resc, setResc] = useState<string | null>(null);

  const scope = project && project !== "all" ? project : proj;
  const inScope = (p: string) => (!scope || p === scope) && (!acc.projects.length || acc.projects.includes(p));
  const cmap = contractClientOf(state);
  const ops = useMemo<Op[]>(() => {
    const prev = currencyView();
    setCurrencyView(null);
    try {
      const nameOf = (cid?: string) => (cid ? clientById(state, cid)?.name : undefined);
      const out: Op[] = [];
      for (const l of leadsOf(state).filter((l) => l.status === "Abierta"))
        out.push({ key: l.id, kind: "Interesado", id: l.id, client: l.name, clientId: l.clientId, project: l.project, seller: l.seller, sellerId: l.sellerId, status: l.nextContact && l.nextContact <= today ? "Contactar" : "Abierta", ...(l.budget ? { amount: { v: l.budget, cur: l.currency } } : {}), date: l.lastContact, due: l.nextContact, hot: !!l.nextContact && l.nextContact <= today });
      for (const x of quotesOf(state)) {
        const st = quoteStatus(x, today);
        if (st === "Convertida" || st === "Anulada") continue;
        out.push({ key: x.id, kind: "Cotización", id: x.id, client: nameOf(x.clientId) ?? "—", clientId: x.clientId, project: x.project, unit: x.unitId, seller: x.seller, sellerId: x.sellerId, status: st, amount: { v: x.price, cur: x.currency }, date: x.created, due: x.validUntil, hot: st === "Vigente" && x.validUntil <= plusDays(today, 3), approve: st === "Pendiente de aprobación" });
      }
      for (const r of reservationsOf(state)) {
        const st = reservationStatus(r);
        if (st !== "Activa" && st !== "Vencida") continue;
        out.push({ key: r.id, kind: "Reserva", id: r.id, client: r.customer.name, project: r.project, unit: r.unitId, seller: r.seller.name, sellerId: r.seller.id, status: st === "Vencida" ? "Vencida" : "Activa", ...(r.price !== undefined ? { amount: { v: r.price, cur: r.currency } } : {}), date: r.createdAt.slice(0, 10), due: r.expiresAt.slice(0, 10), hot: st === "Vencida" || hoursLeft(r.expiresAt) <= 72 });
      }
      for (const d of state.drafts ?? []) {
        const m = state.contractMeta[d.id];
        const w = state.contractWorkflow?.[d.id];
        out.push({ key: d.id, kind: "Contrato", id: d.id, client: d.name, clientId: cmap[d.id], project: d.project, unit: d.id, seller: w?.seller ?? clientById(state, cmap[d.id] ?? "")?.seller ?? "—", sellerId: w?.sellerId, status: m?.status ?? "Borrador", amount: { v: d.price, cur: (d.currency ?? "USD") as Currency }, date: m?.created ?? SNAPSHOT, approve: m?.status === "Pendiente de aprobación", sign: m?.status === "Pendiente de firma" || m?.status === "Aprobado" });
      }
      for (const c of customerList(state)) {
        const m = state.contractMeta[c.id];
        const w = state.contractWorkflow?.[c.id];
        out.push({ key: c.id, kind: "Contrato", id: c.id, client: c.name, clientId: cmap[c.id], project: c.project, unit: c.id, seller: w?.seller ?? clientById(state, cmap[c.id] ?? "")?.seller ?? "—", sellerId: w?.sellerId, status: "Activo", amount: { v: c.price, cur: (c.currency ?? "USD") as Currency }, date: m?.signedAt ?? m?.created ?? "2025-11-15", signed: true });
      }
      for (const a of adendasOf(state).filter((a) => a.status === "Pendiente de aprobación")) {
        const c = customerList(state).find((x) => x.id === a.contractId);
        out.push({ key: a.id, kind: "Adenda", id: a.id, client: c?.name ?? "—", clientId: cmap[a.contractId], project: a.contractId.split("-")[0], unit: a.contractId, seller: a.requestedBy, status: a.status, date: a.requestedAt.slice(0, 10), approve: true });
      }
      for (const r of rescissionsOf(state).filter((r) => r.status === "Pendiente de aprobación" || r.status === "Aprobada · devolución pendiente"))
        out.push({ key: r.id, kind: "Rescisión", id: r.id, client: r.snapshot.buyer, clientId: cmap[r.contractId], project: r.project, unit: r.contractId, seller: r.requestedBy, status: r.status, amount: { v: r.snapshot.collected, cur: r.snapshot.currency }, date: r.requestedAt.slice(0, 10), approve: r.status === "Pendiente de aprobación", hot: r.status !== "Pendiente de aprobación" });
      return out;
    } finally {
      setCurrencyView(prev);
    }
  }, [state, cmap]);

  const mine = (o: Op) => !acc.me || o.sellerId === acc.me.id || o.seller === acc.me.name || o.seller.includes(acc.me.name);
  const base = ops.filter((o) => inScope(o.project) && (who === "team" || mine(o)) && (!seller || o.seller === seller));
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const filtered = base
    .filter((o) => (!kind || o.kind === kind) && (!status || o.status === status) && (!from || o.date >= from) && (!to || o.date <= to))
    .filter((o) => !q || norm(`${o.client} ${o.id} ${o.unit ? unitShort(o.unit) : ""} ${o.unit && o.kind === "Contrato" ? contractNumber(o.id) : ""} ${pname(o.project)} ${o.seller}`).includes(norm(q)))
    .filter((o) => focus !== "hot" || o.hot)
    .filter((o) => focus !== "approve" || o.approve)
    .filter((o) => focus !== "sign" || (o.kind === "Contrato" && !o.signed))
    .filter((o) => focus !== "signed" || o.signed)
    .filter((o) => focus === "signed" || kind === "Contrato" || status === "Activo" || !o.signed || !!q)
    .sort((a, b) => Number(!!b.hot) - Number(!!a.hot) || Number(!!b.approve) - Number(!!a.approve) || b.date.localeCompare(a.date));
  const per = (xs: Op[]) => CURRENCIES.map((c) => ({ c, v: xs.filter((o) => o.amount?.cur === c).reduce((a, o) => a + o.amount!.v, 0) })).filter((x) => x.v > 0);
  const k = {
    leads: base.filter((o) => o.kind === "Interesado"),
    quotes: base.filter((o) => o.kind === "Cotización" && o.status === "Vigente"),
    res: base.filter((o) => o.kind === "Reserva"),
    approve: base.filter((o) => o.approve),
    sign: base.filter((o) => o.sign),
    unsigned: base.filter((o) => o.kind === "Contrato" && !o.signed),
    signed: base.filter((o) => o.signed),
    hot: base.filter((o) => o.hot),
  };
  const sellers = [...new Set(ops.map((o) => o.seller))].filter((s) => s && s !== "—").sort();
  const openOp = (o: Op) => {
    if (o.kind === "Interesado") setLead(o.id);
    else if (o.kind === "Cotización") setQuote(o.id);
    else if (o.kind === "Reserva") setWizard({ reservationId: o.id });
    else if (o.kind === "Contrato") setContract({ id: o.id, draft: !o.signed });
    else if (o.kind === "Adenda") setAdenda(o.id);
    else setResc(o.id);
  };
  const Metric = ({ id, label, n, sub }: { id: string; label: string; n: number; sub?: string }) => (
    <button type="button" className={focus === id ? "on" : ""} aria-pressed={focus === id} onClick={() => { setFocus(focus === id ? "" : id); setTab("Operaciones"); setKind(id === "leads" ? "Interesado" : id === "quotes" ? "Cotización" : id === "res" ? "Reserva" : id === "signed" ? "Contrato" : ""); setStatus(""); }}>
      <dt>{label}</dt>
      <dd>{n}</dd>
      {sub && <small>{sub}</small>}
    </button>
  );
  const curText = (xs: Op[]) => per(xs).map((x) => fmt(x.v, x.c)).join(" · ");

  return (
    <section className="sl-page">
      <header className="sl-page-head">
        <div>
          <h1>Ventas y clientes</h1>
          <p>Interesados, cotizaciones, reservas, contratos y aprobaciones en un solo lugar.</p>
        </div>
        {acc.salesEdit && (
          <div className="sl-inline">
            <button className="btn" onClick={() => setNewLead(true)}><UserPlus size={15} /> Interesado</button>
            <button className="btn" onClick={() => setQuoting({})}><FileText size={15} /> Cotización</button>
            <button className="btn primary" onClick={() => setWizard({})}><Plus size={15} /> Nueva venta</button>
          </div>
        )}
      </header>

      <div className="sl-summary">
        <div className="sl-who-toggle inv-seg" role="group" aria-label="Alcance">
          {acc.me && <button type="button" className={who === "mine" ? "on" : ""} onClick={() => setWho("mine")}>Mis operaciones</button>}
          <button type="button" className={who === "team" ? "on" : ""} onClick={() => setWho("team")}>Todo el equipo</button>
        </div>
        <dl className="sl-metrics">
          <Metric id="leads" label="Interesados activos" n={k.leads.length} sub={`${k.leads.filter((o) => o.hot).length} para contactar`} />
          <Metric id="quotes" label="Cotizaciones vigentes" n={k.quotes.length} sub={curText(k.quotes) || undefined} />
          <Metric id="res" label="Reservas" n={k.res.length} sub={`${k.res.filter((o) => o.status === "Activa").length} activas · ${k.res.filter((o) => o.status === "Vencida").length} vencidas (bloquean)`} />
          <Metric id="approve" label="Por aprobar" n={k.approve.length} sub="contratos, precios, adendas" />
          <Metric id="sign" label="Contratos sin firmar" n={k.unsigned.length} sub={`${k.unsigned.filter((o) => o.status === "Pendiente de firma").length} por firmar · ${k.unsigned.filter((o) => o.status === "Aprobado").length} aprobados · ${k.unsigned.filter((o) => o.status === "Pendiente de aprobación").length} en aprobación · ${k.unsigned.filter((o) => o.status === "Borrador").length} borradores`} />
          <Metric id="signed" label="Ventas firmadas" n={k.signed.length} sub={curText(k.signed) || undefined} />
          <Metric id="hot" label="Vencen pronto" n={k.hot.length} sub="72 h · 3 días · contactos" />
        </dl>
        <p className="sl-sum-note">Montos por moneda: USD y PYG no se suman. Cotizaciones y borradores no son ventas ni cuentas por cobrar.</p>
      </div>

      <div className="inv-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}{t === "Por aprobar" && k.approve.length ? ` (${k.approve.length})` : ""}
          </button>
        ))}
        <span className="inv-tabs-end"><Link className="btn small ghost" href="/clientes/">Clientes</Link><Link className="btn small ghost" href="/contratos/">Contratos</Link></span>
      </div>

      {tab === "Operaciones" && (
        <div className="inv-tabpanel sl-stack">
          <div className="inv-toolbar sl-filters">
            <label className="sl-search grow"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cliente, contrato, unidad o vendedor…" aria-label="Buscar operación" /></label>
            <select value={kind} onChange={(e) => setKind(e.target.value as Kind | "")} aria-label="Tipo">
              <option value="">Todas las operaciones</option>
              {(["Interesado", "Cotización", "Reserva", "Contrato", "Adenda", "Rescisión"] as Kind[]).map((x) => <option key={x}>{x}</option>)}
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Estado">
              <option value="">Todos los estados</option>
              {[...new Set(ops.map((o) => o.status))].map((x) => <option key={x} value={x}>{x === "Activo" ? "Firmado" : x}</option>)}
            </select>
            {(!project || project === "all") && (
              <select value={proj} onChange={(e) => setProj(e.target.value)} aria-label="Proyecto"><option value="">Todos los proyectos</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            )}
            {who === "team" && <select value={seller} onChange={(e) => setSeller(e.target.value)} aria-label="Vendedor"><option value="">Todos los vendedores</option>{sellers.map((s) => <option key={s}>{s}</option>)}</select>}
            <label className="sl-date">Desde<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="sl-date">Hasta<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            {(q || kind || status || proj || seller || from || to || focus) && <button className="btn small ghost" onClick={() => { setQ(""); setKind(""); setStatus(""); setProj(""); setSeller(""); setFrom(""); setTo(""); setFocus(""); }}>Limpiar</button>}
            <span className="inv-count">{filtered.length} operaciones</span>
          </div>
          {filtered.length ? (
            <ul className="sl-ops">
              {filtered.slice(0, 80).map((o) => (
                <li key={o.key}>
                  <button type="button" onClick={() => openOp(o)} className={o.hot ? "hot" : ""}>
                    <span className={`sl-kind k-${o.kind.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()}`}>{o.kind}</span>
                    <span className="sl-op-main">
                      <b>{o.client}</b>
                      <small>{o.kind === "Contrato" ? contractNumber(o.id) : o.id} · {pname(o.project)}{o.unit ? ` · ${unitShort(o.unit)}` : ""} · {o.seller}</small>
                    </span>
                    <span className="sl-op-amt">{o.amount ? fmt(o.amount.v, o.amount.cur) : ""}</span>
                    <span className="sl-op-st"><SlStatus s={o.status} /><small>{o.due ? (o.kind === "Interesado" ? `contacto ${date(o.due)}` : `vence ${date(o.due)}`) : date(o.date)}</small></span>
                    <ArrowUpRight size={15} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Sin operaciones con estos filtros" detail={who === "mine" ? "Cambie a “Todo el equipo” para ver las demás operaciones." : undefined} />
          )}
          {filtered.length > 80 && <p className="muted small">Se muestran las primeras 80. Use los filtros para acotar.</p>}
        </div>
      )}

      {tab === "Interesados" && (
        <div className="inv-tabpanel sl-stack">
          {acc.salesEdit && <button className="btn small" onClick={() => setNewLead(true)}><UserPlus size={14} /> Nuevo interesado</button>}
          <LeadList leads={leadsOf(state).filter((l) => inScope(l.project) && (who === "team" || !acc.me || l.sellerId === acc.me.id || l.seller.includes(acc.me.name)))} onOpen={setLead} />
        </div>
      )}

      {tab === "Cotizaciones" && (
        <div className="inv-tabpanel sl-stack">
          {acc.salesEdit && <button className="btn small" onClick={() => setQuoting({})}><FileText size={14} /> Nueva cotización</button>}
          <QuoteList quotes={quotesOf(state).filter((x) => inScope(x.project) && (who === "team" || !acc.me || x.sellerId === acc.me.id))} onOpen={setQuote} />
        </div>
      )}

      {tab === "Por aprobar" && (
        <div className="inv-tabpanel sl-stack">
          {!acc.approve && <p className="callout info">Las aprobaciones las decide un responsable. Aquí ve el estado de lo que envió.</p>}
          {k.approve.length ? (
            <ul className="sl-ops">
              {k.approve.map((o) => (
                <li key={o.key}>
                  <button type="button" onClick={() => openOp(o)}>
                    <span className={`sl-kind k-${o.kind.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()}`}>{o.kind}</span>
                    <span className="sl-op-main"><b>{o.client}</b><small>{o.id} · {pname(o.project)}{o.unit ? ` · ${unitShort(o.unit)}` : ""} · pedido por {o.seller}</small></span>
                    <span className="sl-op-amt">{o.amount ? fmt(o.amount.v, o.amount.cur) : ""}</span>
                    <span className="sl-op-st"><SlStatus s={o.status} /></span>
                    <ArrowUpRight size={15} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty title="Nada pendiente de aprobación" />
          )}
        </div>
      )}

      {wizard && (
        <Drawer open wide eyebrow="NUEVA VENTA" title={wizard.reservationId ? `Convertir la reserva ${wizard.reservationId} en venta` : wizard.quoteId ? `Venta desde la cotización ${wizard.quoteId}` : "Nueva venta"} onClose={() => setWizard(null)}>
          <SaleWizard start={wizard} onCancel={() => setWizard(null)} onDone={(id) => { setWizard(null); setContract({ id, draft: !!state.drafts.some((d) => d.id === id) || true }); }} />
        </Drawer>
      )}
      {quoting && (
        <Drawer open wide eyebrow="COTIZACIÓN" title="Nueva cotización" onClose={() => setQuoting(null)}>
          <QuoteForm clientId={quoting.clientId} leadId={quoting.leadId} onDone={() => { setQuoting(null); setTab("Cotizaciones"); }} onCancel={() => setQuoting(null)} />
        </Drawer>
      )}
      {newLead && <LeadNew onClose={() => setNewLead(false)} />}
      {lead && <LeadDrawer id={lead} onClose={() => setLead(null)} onQuote={(l) => { setLead(null); setQuoting({ clientId: l.clientId, leadId: l.id }); }} onClient={(id) => { setLead(null); setClient(id); }} />}
      {quote && <QuoteDrawer id={quote} onClose={() => setQuote(null)} onSale={(qid) => { setQuote(null); setWizard({ quoteId: qid }); }} onClient={(id) => { setQuote(null); setClient(id); }} />}
      {client && <ClientFile id={client} onClose={() => setClient(null)} />}
      {contract && contract.draft && state.drafts.some((d) => d.id === contract.id) && <DraftPanel id={contract.id} onClose={() => setContract(null)} onSigned={(x) => setContract({ id: x, draft: false })} />}
      {contract && (!contract.draft || !state.drafts.some((d) => d.id === contract.id)) && <CustomerPanel key={contract.id} id={contract.id} onClose={() => setContract(null)} />}
      {adenda && <AdendaDecision id={adenda} onClose={() => setAdenda(null)} />}
      {resc && <RescissionPanel id={resc} onClose={() => setResc(null)} />}
    </section>
  );
}

function LeadList({ leads, onOpen }: { leads: Lead[]; onOpen: (id: string) => void }) {
  if (!leads.length) return <Empty title="Sin interesados" />;
  return (
    <ul className="sl-ops">
      {[...leads].sort((a, b) => (a.status === "Abierta" ? 0 : 1) - (b.status === "Abierta" ? 0 : 1) || (a.nextContact ?? "9").localeCompare(b.nextContact ?? "9")).map((l) => (
        <li key={l.id}>
          <button type="button" onClick={() => onOpen(l.id)} className={l.status === "Abierta" && l.nextContact && l.nextContact <= today ? "hot" : ""}>
            <span className="sl-kind k-interesado">Interesado</span>
            <span className="sl-op-main"><b>{l.name}</b><small>{l.id} · {pname(l.project)} · {l.typology ?? "tipología a definir"} · {l.seller}</small></span>
            <span className="sl-op-amt">{l.budget ? fmt(l.budget, l.currency) : ""}</span>
            <span className="sl-op-st"><SlStatus s={l.status} /><small>{l.status === "Abierta" ? (l.nextContact ? `contacto ${date(l.nextContact)}` : `último ${date(l.lastContact)}`) : l.lostReason ?? ""}</small></span>
            <ArrowUpRight size={15} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function QuoteList({ quotes, onOpen }: { quotes: Quote[]; onOpen: (id: string) => void }) {
  const { state } = useApp();
  if (!quotes.length) return <Empty title="Sin cotizaciones" detail="Prepare una cotización desde la ficha del cliente o con el botón Cotización." />;
  return (
    <ul className="sl-ops">
      {[...quotes].reverse().map((x) => (
        <li key={x.id}>
          <button type="button" onClick={() => onOpen(x.id)}>
            <span className="sl-kind k-cotizacion">Cotización</span>
            <span className="sl-op-main"><b>{clientById(state, x.clientId)?.name ?? "—"}</b><small>{x.id} · {pname(x.project)} · {unitShort(x.unitId)} · {x.seller}</small></span>
            <span className="sl-op-amt">{fmt(x.price, x.currency)}</span>
            <span className="sl-op-st"><SlStatus s={quoteStatus(x, today)} /><small>válida hasta {date(x.validUntil)}</small></span>
            <ArrowUpRight size={15} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function LeadNew({ onClose }: { onClose: () => void }) {
  const { act, project } = useApp();
  const [f, setF] = useState({ name: "", phone: "", email: "", project: project && project !== "all" ? project : "luzzo", typology: "", budget: "", currency: "USD" as Currency, notes: "", nextContact: "" });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  return (
    <Drawer open title="Nuevo interesado" eyebrow="SEGUIMIENTO COMERCIAL" onClose={onClose}>
      <form
        className="sl-grid"
        onSubmit={(e) => {
          e.preventDefault();
          if (act({ type: "lead-create", lead: { name: f.name, phone: f.phone || undefined, email: f.email || undefined, project: f.project, typology: f.typology || undefined, budget: f.budget ? Number(f.budget.replace(/\./g, "")) : undefined, currency: f.currency, notes: f.notes, lastContact: today, nextContact: f.nextContact || undefined } })) onClose();
        }}
      >
        <label className="span2">Nombre o empresa<input value={f.name} onChange={(e) => set({ name: e.target.value })} required /></label>
        <label>Teléfono<input type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></label>
        <label>Correo<input type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} /></label>
        <label>Proyecto<select value={f.project} onChange={(e) => set({ project: e.target.value })}>{projects.filter((p) => p.status === "Activo").map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Tipología de interés<select value={f.typology} onChange={(e) => set({ typology: e.target.value })}><option value="">A definir</option><option>1 dormitorio</option><option>2 dormitorios</option></select></label>
        <label>Presupuesto<input inputMode="numeric" value={f.budget} onChange={(e) => set({ budget: e.target.value })} /></label>
        <label>Moneda<select value={f.currency} onChange={(e) => set({ currency: e.target.value as Currency })}><option>USD</option><option>PYG</option></select></label>
        <label>Próximo contacto<input type="date" min={today} value={f.nextContact} onChange={(e) => set({ nextContact: e.target.value })} /></label>
        <label className="span2">Notas de la conversación<textarea rows={3} value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
        <p className="muted small span2">Seguimiento simple: no es obligatorio para vender. Use solo datos ficticios.</p>
        <div className="sl-wizard-foot span2"><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={f.name.trim().length < 2}>Registrar interesado</button></div>
      </form>
    </Drawer>
  );
}

function LeadDrawer({ id, onClose, onQuote, onClient }: { id: string; onClose: () => void; onQuote: (l: Lead) => void; onClient: (id: string) => void }) {
  const { state, act } = useApp();
  const acc = useSalesAccess();
  const l = leadsOf(state).find((x) => x.id === id);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<"Llamada" | "Visita" | "WhatsApp" | "Correo" | "Nota">("Llamada");
  const [next, setNext] = useState(l?.nextContact ?? "");
  const [closing, setClosing] = useState("");
  const [showClose, setShowClose] = useState(false);
  if (!l) return null;
  return (
    <Drawer open title={l.name} eyebrow={`INTERESADO · ${l.id}`} onClose={onClose}>
      <div className="sl-stack">
        <div className="inv-head-tags"><SlStatus s={l.status} /><span className="muted small">{pname(l.project)} · {l.typology ?? "tipología a definir"} · {l.seller}</span></div>
        <dl className="inv-facts">
          <div><dt>Teléfono</dt><dd>{l.phone ?? "—"}</dd></div>
          <div><dt>Correo</dt><dd>{l.email ?? "—"}</dd></div>
          <div><dt>Presupuesto</dt><dd>{l.budget ? fmt(l.budget, l.currency) : "—"}</dd></div>
          <div><dt>Último contacto</dt><dd>{date(l.lastContact)}</dd></div>
          <div><dt>Próximo contacto</dt><dd>{l.nextContact ? date(l.nextContact) : "—"}</dd></div>
          {l.lostReason && <div><dt>Motivo de cierre</dt><dd>{l.lostReason}</dd></div>}
        </dl>
        {l.notes && <p className="sl-note">{l.notes}</p>}
        {acc.salesEdit && l.status === "Abierta" && (
          <>
            <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "lead-note", id: l.id, text, kind, nextContact: next })) setText(""); }}>
              <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Tipo de contacto">{["Llamada", "Visita", "WhatsApp", "Correo", "Nota"].map((x) => <option key={x}>{x}</option>)}</select>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Qué se conversó…" aria-label="Nota del contacto" />
              <label className="sl-date"><CalendarClock size={14} /> Próximo<input type="date" min={today} value={next} onChange={(e) => setNext(e.target.value)} /></label>
              <button className="btn small primary" disabled={!text.trim()}><PhoneCall size={14} /> Registrar</button>
            </form>
            <div className="sl-inline">
              <button className="btn small" onClick={() => { if (act({ type: "lead-convert", id: l.id, confirmDuplicate: true })) onClose(); }}><UserPlus size={14} /> Convertir en cliente</button>
              {l.clientId && <button className="btn small" onClick={() => onQuote(l)}><FileText size={14} /> Cotizar</button>}
              <button className="btn small ghost" onClick={() => setShowClose((v) => !v)}><X size={14} /> Cerrar sin venta</button>
            </div>
            {showClose && (
              <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "lead-close", id: l.id, reason: closing })) onClose(); }}>
                <select value={closing} onChange={(e) => setClosing(e.target.value)} aria-label="Motivo" required>
                  <option value="">Motivo…</option>
                  {["Presupuesto insuficiente", "Compró en otro proyecto", "Ubicación", "Plazo de entrega", "Sin respuesta", "Otro"].map((x) => <option key={x}>{x}</option>)}
                </select>
                <button className="btn small" disabled={!closing}>Confirmar cierre</button>
              </form>
            )}
          </>
        )}
        {l.clientId && <button className="btn small ghost" onClick={() => onClient(l.clientId!)}><ArrowUpRight size={14} /> Abrir ficha del cliente</button>}
        <ol className="sl-timeline">
          {l.history.map((h, i) => <li key={i}><span className="sl-status st-neutral">{h.kind ?? "Nota"}</span><p>{h.text}</p><small className="muted">{date(h.at.slice(0, 10))} · {h.by}</small></li>)}
        </ol>
      </div>
    </Drawer>
  );
}

function QuoteDrawer({ id, onClose, onSale, onClient }: { id: string; onClose: () => void; onSale: (id: string) => void; onClient: (id: string) => void }) {
  const { state, act } = useApp();
  const acc = useSalesAccess();
  const x = quotesOf(state).find((q) => q.id === id);
  const [reason, setReason] = useState("");
  if (!x) return null;
  const st = quoteStatus(x, today);
  const cl = clientById(state, x.clientId);
  return (
    <Drawer open title={`Cotización ${x.id}`} eyebrow={`${pname(x.project)} · ${unitShort(x.unitId)}`} onClose={onClose}>
      <div className="sl-stack">
        <div className="inv-head-tags"><SlStatus s={st} /><span className="muted small">Creada {date(x.created)} · válida hasta {date(x.validUntil)} · {x.seller}</span></div>
        <dl className="inv-facts">
          <div><dt>Cliente</dt><dd>{cl?.name ?? "—"}</dd></div>
          <div><dt>Precio de lista</dt><dd>{fmt(x.listPrice, x.listCurrency)}</dd></div>
          <div><dt>Precio ofrecido</dt><dd>{fmt(x.price, x.currency)}</dd></div>
          <div><dt>Plan</dt><dd>{x.plan.count ? `${x.plan.count} cuotas` : "Contado"}{x.plan.interim.length ? ` + ${x.plan.interim.length} pago(s)` : ""}</dd></div>
          {x.approval && <div><dt>Aprobada por</dt><dd>{x.approval.by}</dd></div>}
          {x.closed && <div><dt>Cierre</dt><dd>{x.closed.reason}</dd></div>}
        </dl>
        <p className="muted small">La cotización no reserva la unidad. Al convertirla se trasladan cliente, unidad, precio, moneda y plan.</p>
        <div className="sl-inline">
          {acc.quotes && <Link className="btn small" href={`/documento/?tipo=cotizacion&id=${x.id}`} target="_blank"><FileText size={14} /> Ver / imprimir</Link>}
          {cl && <button className="btn small ghost" onClick={() => onClient(cl.id)}>Ficha del cliente</button>}
          {acc.salesEdit && st === "Vigente" && <button className="btn small primary" onClick={() => onSale(x.id)}>Iniciar venta</button>}
          {acc.salesEdit && st === "Vigente" && <Link className="btn small" href={`/unidades/?unidad=${x.unitId}`}>Reservar la unidad</Link>}
          {acc.approve && st === "Pendiente de aprobación" && <button className="btn small primary" onClick={() => act({ type: "quote-approve", id: x.id })}><Check size={14} /> Aprobar precio</button>}
        </div>
        {acc.salesEdit && (st === "Vigente" || st === "Pendiente de aprobación" || st === "Vencida") && (
          <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "quote-cancel", id: x.id, reason })) onClose(); }}>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo para anular" aria-label="Motivo para anular" />
            <button className="btn small" disabled={!reason.trim()}>Anular</button>
          </form>
        )}
      </div>
    </Drawer>
  );
}
export { clientsOf };
