"use client";
import { useSticky } from "../use-sticky";
// Centro de cobranzas: vencidos, hoy, próximos, futuros, parciales y pagados; totales por moneda; prioridades;
// registro rápido de cobros y recordatorio por WhatsApp (el usuario envía el mensaje).
import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { Search, Wallet, MessageCircle, ArrowUpRight, Copy } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import { paymentRows, customerList, contractClientOf, clientById, contractCurrency, pname, projects, contractNumber, SNAPSHOT } from "@/lib/enterprise";
import { setCurrencyView, currencyView, CURRENCIES, type Currency } from "@/lib/currency";
import { reminderText, waPhone } from "@/lib/collections";
import { unitShort } from "@/lib/units";
import { date } from "@/lib/data";
import { csvDownload } from "@/lib/export";
import { fmt, useSalesAccess } from "../sales/common";
import PaymentForm from "./payment-form";
import ClientFile from "../sales/client-file";

type Row = { id: string; cid: string; name: string; client?: string; phone?: string; project: string; unit: string; label: string; due: string; amount: number; remaining: number; paid: number; cur: Currency; st: string; days: number };
const STATES = ["Vencida", "Vence hoy", "Próxima", "Futura", "Pago parcial", "Pagada"] as const;

export default function CollectionsCenter() {
  const { state, project } = useApp();
  const acc = useSalesAccess();
  const [q, setQ] = useSticky("cobros:q", "");
  const [st, setSt] = useSticky<string>("cobros:st", "pendientes");
  const [cur, setCur] = useSticky<Currency | "">("cobros:cur", "");
  const [proj, setProj] = useSticky("cobros:proj", "");
  const [from, setFrom] = useSticky("cobros:from", "");
  const [to, setTo] = useSticky("cobros:to", "");
  const [paying, setPaying] = useState<string | null | "">(null);
  const [wa, setWa] = useState<string | null>(null);
  const [client, setClient] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const dq = useDeferredValue(q);
  const PAGE = 50;
  const rows = useMemo<Row[]>(() => {
    const prev = currencyView();
    setCurrencyView(null);
    try {
      const names = new Map(customerList(state).map((c) => [c.id, c.name]));
      const map = contractClientOf(state);
      return paymentRows(state).map((r) => {
        const cl = clientById(state, map[r.customerId] ?? "");
        const stName = r.remaining > 0 && r.due === SNAPSHOT ? "Vence hoy" : r.status;
        return { id: r.id, cid: r.customerId, name: names.get(r.customerId) ?? "", client: cl?.id, phone: cl?.whatsapp ?? cl?.phone, project: r.project, unit: unitShort(r.customerId), label: r.label, due: r.due, amount: r.amount, remaining: r.remaining, paid: r.paid, cur: contractCurrency(state, r.customerId), st: stName, days: r.days };
      });
    } finally {
      setCurrencyView(prev);
    }
  }, [state]);
  const scope = project && project !== "all" ? project : proj;
  const inScope = rows.filter((r) => (!scope || r.project === scope) && (!acc.projects.length || acc.projects.includes(r.project)) && (!cur || r.cur === cur));
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const list = useMemo(
    () =>
      inScope
        .filter((r) => (st === "pendientes" ? r.remaining > 0 : st === "" || r.st === st) && (!from || r.due >= from) && (!to || r.due <= to))
        .filter((r) => !dq || norm(`${r.name} ${r.unit} ${contractNumber(r.cid)} ${pname(r.project)}`).includes(norm(dq)))
        .sort((a, b) => (a.st === "Pagada" ? 1 : 0) - (b.st === "Pagada" ? 1 : 0) || a.due.localeCompare(b.due)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, scope, cur, st, from, to, dq, acc.projects],
  );
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const tot = (pred: (r: Row) => boolean, field: "remaining" | "amount" = "remaining") =>
    CURRENCIES.map((c) => ({ c, n: inScope.filter((r) => r.cur === c && pred(r)).length, v: inScope.filter((r) => r.cur === c && pred(r)).reduce((a, r) => a + r[field], 0) })).filter((x) => x.n);
  const blocks: [string, string, ReturnType<typeof tot>][] = [
    ["Vencida", "Vencido", tot((r) => r.st === "Vencida")],
    ["Vence hoy", "Vence hoy", tot((r) => r.st === "Vence hoy")],
    ["Próxima", "Próximos 30 días", tot((r) => r.st === "Próxima")],
    ["Pago parcial", "Pagos parciales", tot((r) => r.st === "Pago parcial")],
    ["Futura", "Futuro", tot((r) => r.st === "Futura")],
  ];
  // Prioridades: contratos con más deuda vencida (por moneda, sin sumar monedas)
  const prio = [...new Map(inScope.filter((r) => r.st === "Vencida").map((r) => [r.cid, r])).keys()]
    .map((cid) => {
      const rs = inScope.filter((r) => r.cid === cid && r.st === "Vencida");
      const next = inScope.filter((r) => r.cid === cid && r.remaining > 0 && r.due >= SNAPSHOT).sort((a, b) => a.due.localeCompare(b.due))[0];
      return { cid, r: rs[0], overdue: rs.reduce((a, r) => a + r.remaining, 0), days: Math.max(...rs.map((r) => -r.days)), count: rs.length, next };
    })
    .sort((a, b) => b.days - a.days)
    .slice(0, 6);
  const waRow = wa ? inScope.find((r) => r.cid === wa) : undefined;
  const waText = waRow
    ? reminderText({
        name: waRow.name,
        unit: waRow.unit.replace("Depto. ", ""),
        project: pname(waRow.project),
        overdue: inScope.some((r) => r.cid === wa && r.st === "Vencida"),
        items: (inScope.some((r) => r.cid === wa && r.st === "Vencida") ? inScope.filter((r) => r.cid === wa && r.st === "Vencida") : inScope.filter((r) => r.cid === wa && r.remaining > 0).slice(0, 1)).slice(0, 6).map((r) => ({ label: r.label, due: date(r.due), amount: fmt(r.remaining, r.cur) })),
        total: inScope.some((r) => r.cid === wa && r.st === "Vencida") ? fmt(inScope.filter((r) => r.cid === wa && r.st === "Vencida").reduce((a, r) => a + r.remaining, 0), waRow.cur) : undefined,
      })
    : "";
  const exportCsv = () =>
    csvDownload([["Contrato", "Cliente", "Proyecto", "Unidad", "Pago", "Vencimiento", "Moneda", "Monto", "Cobrado", "Saldo", "Estado", "Días de atraso"], ...list.map((r) => [contractNumber(r.cid), r.name, pname(r.project), r.unit, r.label, r.due, r.cur, r.amount, r.paid, r.remaining, r.st, r.days < 0 ? -r.days : 0])], "cobranzas.csv");

  return (
    <section className="sl-page cb-page">
      <header className="sl-page-head">
        <div>
          <h1>Cuotas y cobranzas</h1>
          <p>Vencidos, próximos y pagos parciales de todos los contratos firmados. Cada monto en su moneda.</p>
        </div>
        <div className="sl-inline">
          <button className="btn" onClick={exportCsv}>CSV</button>
          {acc.moneyEdit && <button className="btn primary" onClick={() => setPaying("")}><Wallet size={15} /> Registrar cobro</button>}
        </div>
      </header>

      <div className="sl-summary">
        <dl className="sl-metrics cb-metrics">
          {blocks.map(([k, l, xs]) => (
            <button key={k} type="button" className={st === k ? "on" : ""} aria-pressed={st === k} onClick={() => { setSt(st === k ? "pendientes" : k); setPage(0); }}>
              <dt>{l}</dt>
              <dd>{xs.reduce((a, x) => a + x.n, 0)}</dd>
              <small>{xs.map((x) => fmt(x.v, x.c)).join(" · ") || "—"}</small>
            </button>
          ))}
        </dl>
        <p className="sl-sum-note">Cantidades de pagos y saldo pendiente por moneda; USD y PYG nunca se suman.</p>
      </div>

      {prio.length > 0 && (
        <section className="cb-prio">
          <h2>Cobrar primero</h2>
          <ul>
            {prio.map((p) => (
              <li key={p.cid}>
                <div>
                  <b>{p.r.name}</b>
                  <small>{p.r.unit} · {pname(p.r.project)} · {p.count} pago(s) · {p.days} días de atraso</small>
                </div>
                <span className="ovd">{fmt(p.overdue, p.r.cur)}</span>
                <div className="sl-inline">
                  {acc.moneyEdit && <button className="btn small primary" onClick={() => setPaying(p.cid)}>Cobrar</button>}
                  <button className="btn small" onClick={() => setWa(p.cid)} aria-label={`Recordatorio por WhatsApp a ${p.r.name}`}><MessageCircle size={14} /></button>
                  {p.r.client && <button className="btn small ghost" onClick={() => setClient(p.r.client!)} aria-label="Ficha del cliente"><ArrowUpRight size={14} /></button>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="inv-toolbar sl-filters">
        <label className="sl-search grow"><Search size={15} aria-hidden /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Cliente, departamento o contrato…" aria-label="Buscar" /></label>
        <select value={st} onChange={(e) => { setSt(e.target.value); setPage(0); }} aria-label="Estado"><option value="pendientes">Pendientes</option><option value="">Todos</option>{STATES.map((x) => <option key={x}>{x}</option>)}</select>
        <select value={cur} onChange={(e) => setCur(e.target.value as Currency | "")} aria-label="Moneda"><option value="">USD y PYG</option><option>USD</option><option>PYG</option></select>
        {(!project || project === "all") && <select value={proj} onChange={(e) => setProj(e.target.value)} aria-label="Proyecto"><option value="">Todos los proyectos</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        <label className="sl-date">Desde<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="sl-date">Hasta<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <span className="inv-count">{list.length} pagos</span>
      </div>

      {list.length ? (
        <ul className="sl-ops cb-rows">
          {list.slice(pg * PAGE, pg * PAGE + PAGE).map((r) => (
            <li key={r.id}>
              <button type="button" className={r.st === "Vencida" ? "hot" : ""} onClick={() => (acc.moneyEdit && r.remaining > 0 ? setPaying(r.cid) : r.client && setClient(r.client))}>
                <span className="sl-op-main"><b>{r.name}</b><small>{r.label} · {r.unit} · {contractNumber(r.cid)}</small></span>
                <span className="sl-op-amt">{fmt(r.remaining > 0 ? r.remaining : r.amount, r.cur)}{r.paid > 0 && r.remaining > 0 ? <small className="muted"> de {fmt(r.amount, r.cur)}</small> : null}</span>
                <span className="sl-op-st"><span className={`sl-status ${r.st === "Vencida" ? "st-off cb-late-tag" : r.st === "Pagada" ? "st-ok" : r.st === "Vence hoy" || r.st === "Pago parcial" ? "st-warn" : "st-info"}`}>{r.st}</span><small>{date(r.due)}{r.days < 0 && r.remaining > 0 ? ` · ${-r.days} días` : ""}</small></span>
                <ArrowUpRight size={15} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="No hay pagos con estos filtros" />
      )}
      {pages > 1 && (
        <nav className="sl-inline ca-pages" aria-label="Páginas">
          <button className="btn small ghost" disabled={pg === 0} onClick={() => setPage(pg - 1)}>Anterior</button>
          <span className="muted small">{`Página ${pg + 1} de ${pages} · ${list.length} pagos`}</span>
          <button className="btn small ghost" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Siguiente</button>
        </nav>
      )}

      {paying !== null && (
        <Drawer open title="Registrar cobro" eyebrow="COBRANZAS" onClose={() => setPaying(null)}>
          <PaymentForm contractId={paying || undefined} onDone={() => setPaying(null)} />
        </Drawer>
      )}
      {wa && waRow && (
        <Drawer open title="Recordatorio de pago" eyebrow={`${waRow.name} · ${waRow.unit}`} onClose={() => setWa(null)}>
          <div className="sl-stack">
            <textarea className="cb-wa" rows={9} defaultValue={waText} aria-label="Mensaje" id="cb-wa-text" />
            <p className="muted small">La demo no envía mensajes: copie el texto o ábralo en WhatsApp y envíelo usted.</p>
            <div className="sl-inline">
              <button className="btn" onClick={() => navigator.clipboard?.writeText((document.getElementById("cb-wa-text") as HTMLTextAreaElement).value)}><Copy size={14} /> Copiar</button>
              {waRow.phone ? (
                <a className="btn primary" target="_blank" rel="noreferrer" href={`https://wa.me/${waPhone(waRow.phone)}?text=${encodeURIComponent(waText)}`}><MessageCircle size={14} /> Abrir en WhatsApp</a>
              ) : (
                <span className="muted small">El cliente no tiene teléfono en su ficha.</span>
              )}
            </div>
          </div>
        </Drawer>
      )}
      {client && <ClientFile id={client} onClose={() => setClient(null)} />}
    </section>
  );
}
