"use client";
// Cuentas corrientes por cliente: una fila por persona o empresa con todos sus contratos (en cualquier proyecto).
// Cada moneda en su propia columna de saldo: USD y PYG nunca se suman. Abre la ficha del cliente en Finanzas.
import { useDeferredValue, useMemo, useState } from "react";
import { Search, Download } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Empty } from "../enterprise/shared";
import { clientsOf, clientPortfolio, projects } from "@/lib/enterprise";
import { matchClient } from "@/lib/sales-model";
import { CURRENCIES, type Currency } from "@/lib/currency";
import { unitShort } from "@/lib/units";
import { date } from "@/lib/data";
import { csvDownload } from "@/lib/export";
import { fmt, useSalesAccess } from "../sales/common";
import ClientFile from "../sales/client-file";

const PAGE = 25;
export default function ClientAccounts() {
  const { state, project } = useApp();
  const acc = useSalesAccess();
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q);
  const [cur, setCur] = useState<Currency | "">("");
  const [only, setOnly] = useState<"" | "vencido" | "saldo">("");
  const [proj, setProj] = useState("");
  const [sort, setSort] = useState<"vencido" | "saldo" | "nombre">("vencido");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const scope = project && project !== "all" ? project : proj;
  const rows = useMemo(
    () =>
      clientsOf(state)
        .map((c) => {
          const pf = clientPortfolio(state, c.id);
          const ks = pf.contracts.filter((k) => k.account && (!scope || k.project === scope) && (!acc.projects.length || acc.projects.includes(k.project)));
          const totals = CURRENCIES.map((cu) => {
            const xs = ks.filter((k) => k.currency === cu);
            const next = xs.map((k) => k.account!.next).filter((n): n is NonNullable<typeof n> => !!n).sort((a, b) => a.due.localeCompare(b.due))[0];
            return { cu, n: xs.length, price: xs.reduce((a, k) => a + k.price, 0), collected: xs.reduce((a, k) => a + k.account!.collected, 0), balance: xs.reduce((a, k) => a + k.account!.balance, 0), overdue: xs.reduce((a, k) => a + k.overdue, 0), next };
          }).filter((t) => t.n);
          return { c, ks, totals };
        })
        .filter((r) => r.ks.length),
    [state, scope, acc.projects],
  );
  const list = rows
    .filter((r) => matchClient(r.c, dq) || r.ks.some((k) => unitShort(k.id).toLowerCase().includes(dq.toLowerCase())))
    .filter((r) => !cur || r.totals.some((t) => t.cu === cur))
    .filter((r) => (only === "vencido" ? r.totals.some((t) => t.overdue > 0) : only === "saldo" ? r.totals.some((t) => t.balance > 0) : true))
    .sort((a, b) =>
      sort === "nombre"
        ? a.c.name.localeCompare(b.c.name, "es")
        : sort === "vencido"
          ? Number(b.totals.some((t) => t.overdue > 0)) - Number(a.totals.some((t) => t.overdue > 0)) || a.c.name.localeCompare(b.c.name, "es")
          : b.ks.length - a.ks.length || a.c.name.localeCompare(b.c.name, "es"),
    );
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const pg = Math.min(page, pages - 1);
  const sums = CURRENCIES.map((cu) => ({ cu, ts: list.flatMap((r) => r.totals.filter((t) => t.cu === cu)) }))
    .filter((x) => x.ts.length && (!cur || x.cu === cur))
    .map((x) => ({ cu: x.cu, price: x.ts.reduce((a, t) => a + t.price, 0), collected: x.ts.reduce((a, t) => a + t.collected, 0), balance: x.ts.reduce((a, t) => a + t.balance, 0), overdue: x.ts.reduce((a, t) => a + t.overdue, 0) }));
  const exportCsv = () =>
    csvDownload([["Ficha", "Cliente", "Documento", "Contratos", "Moneda", "Contratado", "Cobrado", "Saldo", "Vencido", "Próximo vencimiento"], ...list.flatMap((r) => r.totals.map((t) => [r.c.id, r.c.name, r.c.doc ?? "", r.ks.filter((k) => k.currency === t.cu).map((k) => k.number).join(" "), t.cu, t.price, t.collected, t.balance, t.overdue, t.next?.due ?? ""]))], "cuentas-corrientes.csv");

  return (
    <section className="sl-page">
      <header className="sl-page-head">
        <div>
          <h1>Cuentas corrientes</h1>
          <p>Una cuenta por cliente con todos sus contratos y proyectos. Cada moneda se muestra por separado.</p>
        </div>
        <button className="btn" onClick={exportCsv}><Download size={15} /> CSV</button>
      </header>
      <div className="sl-summary">
        <div className="cb-sums">
          {sums.map((s) => (
            <dl key={s.cu} className="inv-money">
              <div><dt>Contratado · {s.cu}</dt><dd>{fmt(s.price, s.cu)}</dd></div>
              <div><dt>Cobrado</dt><dd>{fmt(s.collected, s.cu)}</dd></div>
              <div><dt>Saldo</dt><dd>{fmt(s.balance, s.cu)}</dd></div>
              <div className={s.overdue > 0 ? "pending" : ""}><dt>Vencido</dt><dd>{fmt(s.overdue, s.cu)}</dd></div>
            </dl>
          ))}
        </div>
        <p className="sl-sum-note">Solo contratos firmados. Totales de los clientes que coinciden con los filtros.</p>
      </div>
      <div className="inv-toolbar sl-filters">
        <label className="sl-search grow"><Search size={15} aria-hidden /><input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Nombre, documento, teléfono o departamento…" aria-label="Buscar cliente" /></label>
        <select value={only} onChange={(e) => { setOnly(e.target.value as typeof only); setPage(0); }} aria-label="Filtro"><option value="">Todos</option><option value="vencido">Con pagos vencidos</option><option value="saldo">Con saldo</option></select>
        <select value={cur} onChange={(e) => { setCur(e.target.value as Currency | ""); setPage(0); }} aria-label="Moneda"><option value="">USD y PYG</option><option>USD</option><option>PYG</option></select>
        {(!project || project === "all") && <select value={proj} onChange={(e) => { setProj(e.target.value); setPage(0); }} aria-label="Proyecto"><option value="">Todos los proyectos</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Orden"><option value="vencido">Vencidos primero</option><option value="nombre">Nombre A–Z</option><option value="saldo">Más contratos</option></select>
        <span className="inv-count">{list.length} clientes</span>
      </div>
      {list.length ? (
        <ul className="sl-ops ca-rows">
          {list.slice(pg * PAGE, pg * PAGE + PAGE).map((r) => (
            <li key={r.c.id}>
              <button type="button" onClick={() => setOpen(r.c.id)} className={r.totals.some((t) => t.overdue > 0) ? "hot" : ""}>
                <span className="sl-op-main"><b>{r.c.name}</b><small>{r.ks.map((k) => `${unitShort(k.id)} · ${k.number}`).join(" · ")}</small></span>
                <span className="ca-cur">
                  {r.totals.map((t) => (
                    <span key={t.cu}>
                      <b>{fmt(t.balance, t.cu)}</b>
                      <small>{t.overdue > 0 ? <em className="ovd">vencido {fmt(t.overdue, t.cu)}</em> : "al día"}{t.next ? ` · próximo ${date(t.next.due)}` : ""}</small>
                    </span>
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="Ningún cliente coincide" />
      )}
      {pages > 1 && (
        <nav className="sl-inline ca-pages" aria-label="Páginas">
          <button className="btn small ghost" disabled={pg === 0} onClick={() => setPage(pg - 1)}>Anterior</button>
          <span className="muted small">{`Página ${pg + 1} de ${pages}`}</span>
          <button className="btn small ghost" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Siguiente</button>
        </nav>
      )}
      {open && <ClientFile id={open} initialTab="Finanzas" onClose={() => setOpen(null)} />}
    </section>
  );
}
