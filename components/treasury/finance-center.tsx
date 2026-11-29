"use client";
// Caja y bancos: saldos por cuenta (cada moneda por separado), lo realizado en el mes, lo previsto (estimado, no
// garantizado), operaciones de tesorería, conciliación manual y cierre de períodos. Sin integración bancaria.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, ArrowLeftRight, Landmark, Wallet, TriangleAlert, Download, Lock, Unlock, ArrowUpRight } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import { accountBalances, accountBalance, accountMovements, accountsOf, cashMovements, budgetRows, SNAPSHOT, type CashMovement } from "@/lib/enterprise";
import { cashForecast, monthActuals, expectedFlows } from "@/lib/forecast";
import { monthOf, type CashAccount, type CashOpType } from "@/lib/treasury";
import { setCurrencyView, currencyView, type Currency } from "@/lib/currency";
import { date } from "@/lib/data";
import { csvDownload } from "@/lib/export";
import { fmt, useSalesAccess } from "../sales/common";
import { useAuthOptional } from "../security/auth";

const TABS = ["Resumen", "Cuentas", "Movimientos", "Conciliación", "Cierres"] as const;
const num = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;
const allCur = <T,>(fn: () => T): T => {
  const prev = currencyView();
  setCurrencyView(null);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
};

export default function FinanceCenter() {
  const { state, act, project } = useApp();
  const auth = useAuthOptional();
  const acc = useSalesAccess();
  const edit = !auth || auth.can("finans", "edit");
  const seesBudget = !auth || auth.can("presupuesto", "view");
  const [tab, setTab] = useState<(typeof TABS)[number]>("Resumen");
  const [opForm, setOpForm] = useState<CashOpType | "Arqueo" | "Cuenta" | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const scope = project && project !== "all" ? project : "all";
  const balances = useMemo(() => accountBalances(state), [state]);
  const forecast = useMemo(() => cashForecast(state, scope), [state, scope]);
  const actuals = useMemo(() => monthActuals(state, monthOf(SNAPSHOT), scope), [state, scope]);
  const overruns = useMemo(() => (seesBudget ? budgetRows(state, scope).filter((r) => r.over) : []), [state, scope, seesBudget]);

  return (
    <section className="sl-page fc-page">
      <header className="sl-page-head">
        <div>
          <h1>Caja y bancos</h1>
          <p>Saldos por cuenta, movimientos realizados y flujo previsto. Cada moneda por separado.</p>
        </div>
        {edit && (
          <div className="sl-inline">
            <button className="btn" onClick={() => setOpForm("Transferencia")}><ArrowLeftRight size={15} /> Transferencia</button>
            <button className="btn" onClick={() => setOpForm("Gasto bancario")}>Registrar operación</button>
            <button className="btn primary" onClick={() => setOpForm("Cuenta")}><Plus size={15} /> Cuenta</button>
          </div>
        )}
      </header>

      <div className="inv-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>

      {tab === "Resumen" && (
        <div className="sl-stack">
          {forecast.some((f) => f.rows.some((r) => r.risk)) && (
            <div className="callout warn fc-alerts">
              {forecast.flatMap((f) => f.rows.filter((r) => r.risk).slice(0, 1).map((r) => (
                <p key={f.currency}><TriangleAlert size={15} /> {f.currency}: {r.risk === "Déficit" ? `déficit estimado de ${fmt(-r.projected, f.currency)} en ${r.days} días` : r.risk === "Depende de cobros" ? `en ${r.days} días los pagos superan el saldo si no se cobra lo previsto` : `saldo estimado bajo el mínimo de ${fmt(f.min, f.currency)} en ${r.days} días`}.</p>
              )))}
            </div>
          )}
          <div className="fc-cur">
            {forecast.map((f) => {
              const a = actuals.find((x) => x.currency === f.currency)!;
              return (
                <section key={f.currency} className="fc-block">
                  <header>
                    <span className="fc-cur-tag">{f.currency}</span>
                    <div><small>Saldo en cuentas</small><b>{fmt(f.balance, f.currency)}</b></div>
                  </header>
                  <ul className="fc-accounts">
                    {balances.filter((b) => b.account.currency === f.currency && !b.account.archived).map((b) => (
                      <li key={b.account.id}><button type="button" onClick={() => setAccount(b.account.id)}><span>{b.account.kind === "Banco" ? <Landmark size={14} /> : <Wallet size={14} />} {b.account.name}</span><b>{fmt(b.balance, f.currency)}</b></button></li>
                    ))}
                  </ul>
                  <dl className="fc-row">
                    <div><dt>Realizado en el mes · ingresos</dt><dd>{fmt(a.income, f.currency)}</dd></div>
                    <div><dt>Realizado · egresos</dt><dd>{fmt(a.expense, f.currency)}</dd></div>
                    <div className={f.overdueIn ? "pending" : ""}><dt>Por cobrar vencido</dt><dd>{fmt(f.overdueIn, f.currency)}</dd></div>
                    <div className={f.overdueOut ? "pending" : ""}><dt>Por pagar vencido</dt><dd>{fmt(f.overdueOut, f.currency)}</dd></div>
                  </dl>
                  <table className="sl-table sl-plain fc-proj">
                    <thead><tr><th>Previsto (estimado)</th><th className="r">Cobros</th><th className="r">Pagos</th><th className="r">Saldo estimado</th></tr></thead>
                    <tbody>
                      {f.rows.map((r) => (
                        <tr key={r.days} className={r.risk ? "fc-risk" : ""}>
                          <td>{`${r.days} días`}{r.risk ? <small>{` · ${r.risk}`}</small> : null}</td>
                          <td className="r">{fmt(r.inflow, f.currency)}</td>
                          <td className="r">{fmt(r.outflow, f.currency)}</td>
                          <td className="r"><b>{fmt(r.projected, f.currency)}</b></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              );
            })}
          </div>
          <p className="sl-sum-note">Realizado = movimientos registrados en caja y bancos (sin transferencias internas). Previsto = cuotas por cobrar, pagos aprobados e impuestos estimados: no es dinero disponible y los cobros no están garantizados.</p>
          <div className="fc-next">
            <UpcomingList kind="out" title="Próximos pagos de la empresa" />
            {acc.money && <UpcomingList kind="in" title="Próximos cobros previstos" />}
          </div>
          {overruns.length > 0 && (
            <Link className="callout warn fc-budget" href="/presupuestos/"><TriangleAlert size={15} /> {overruns.length} rubro(s) del presupuesto superan lo aprobado o lo superarán · ver presupuesto <ArrowUpRight size={14} /></Link>
          )}
        </div>
      )}

      {tab === "Cuentas" && (
        <div className="sl-stack">
          {(["USD", "PYG"] as Currency[]).map((cur) => (
            <section key={cur} className="fc-acc-list">
              <h3>{cur}</h3>
              <ul className="sl-ops">
                {balances.filter((b) => b.account.currency === cur).map((b) => (
                  <li key={b.account.id}>
                    <button type="button" onClick={() => setAccount(b.account.id)} className={b.account.archived ? "fc-archived" : ""}>
                      <span className="sl-op-main"><b>{b.account.name}</b><small>{b.account.kind}{b.account.bank ? ` · ${b.account.bank}` : ""}{b.account.number ? ` · ${b.account.number}` : ""} · apertura {fmt(b.account.opening, cur)} al {date(b.account.openingDate)}{b.account.isDefault ? " · por defecto" : ""}{b.account.archived ? " · archivada" : ""}</small></span>
                      <span className="sl-op-amt">{fmt(b.balance, cur)}</span>
                      <ArrowUpRight size={15} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {tab === "Movimientos" && <MovementList onAccount={setAccount} />}
      {tab === "Conciliación" && <ReconcilePanel />}
      {tab === "Cierres" && <PeriodsPanel />}

      {account && <AccountDrawer id={account} onClose={() => setAccount(null)} />}
      {opForm && (
        <Drawer open title={opForm === "Cuenta" ? "Nueva cuenta" : opForm === "Arqueo" ? "Arqueo de caja" : "Operación de tesorería"} eyebrow="CAJA Y BANCOS" onClose={() => setOpForm(null)}>
          {opForm === "Cuenta" ? <AccountForm onDone={() => setOpForm(null)} /> : opForm === "Arqueo" ? <CountForm onDone={() => setOpForm(null)} /> : <OpForm initial={opForm} onDone={() => setOpForm(null)} onCount={() => setOpForm("Arqueo")} />}
        </Drawer>
      )}
    </section>
  );

  function UpcomingList({ kind, title }: { kind: "in" | "out"; title: string }) {
    const fl = expectedFlows(state, scope).filter((f) => f.kind === kind && f.due <= new Date(Date.parse(SNAPSHOT + "T00:00:00Z") + 30 * 86400000).toISOString().slice(0, 10)).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
    return (
      <section className="fc-up">
        <h3>{title} · 30 días</h3>
        {fl.length ? (
          <ul>{fl.map((f, i) => <li key={i} className={f.due < SNAPSHOT ? "late" : ""}><Link href={f.href}><span>{f.label}<small>{date(f.due)}{f.due < SNAPSHOT ? " · vencido" : ""}</small></span><b>{fmt(f.amount, f.currency)}</b></Link></li>)}</ul>
        ) : <p className="muted small">Nada previsto.</p>}
      </section>
    );
  }
}

function AccountDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, act } = useApp();
  const auth = useAuthOptional();
  const edit = !auth || auth.can("finans", "edit");
  const a = accountsOf(state).find((x) => x.id === id)!;
  const [from, setFrom] = useState(a.openingDate);
  const [to, setTo] = useState(SNAPSHOT);
  const [ed, setEd] = useState(false);
  const [name, setName] = useState(a.name);
  const mv = accountMovements(state, a.id).filter((m) => (m.date || SNAPSHOT) >= a.openingDate).sort((x, y) => (x.date || "").localeCompare(y.date || ""));
  const startBal = a.opening + mv.filter((m) => (m.date || SNAPSHOT) < from).reduce((s, m) => s + m.amount, 0);
  let run = startBal;
  const rows = mv.filter((m) => (m.date || SNAPSHOT) >= from && (m.date || SNAPSHOT) <= to).map((m) => ({ m, bal: (run += m.amount) }));
  const prior = accountMovements(state, a.id).filter((m) => (m.date || SNAPSHOT) < a.openingDate).length;
  return (
    <Drawer open wide title={a.name} eyebrow={`${a.kind} · ${a.currency}${a.archived ? " · ARCHIVADA" : ""}`} onClose={onClose}>
      <div className="sl-stack">
        <dl className="inv-money">
          <div><dt>Saldo al {date(SNAPSHOT)}</dt><dd>{fmt(accountBalance(state, a.id), a.currency)}</dd></div>
          <div><dt>Apertura ({date(a.openingDate)})</dt><dd>{fmt(a.opening, a.currency)}</dd></div>
          <div><dt>Saldo al inicio del filtro</dt><dd>{fmt(startBal, a.currency)}</dd></div>
        </dl>
        {prior > 0 && <p className="muted small">{prior} movimiento(s) anteriores a la apertura ya están incluidos en el saldo de apertura y no se vuelven a sumar.</p>}
        <div className="inv-toolbar sl-filters">
          <label className="sl-date">Desde<input type="date" min={a.openingDate} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="sl-date">Hasta<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button className="btn small ghost" onClick={() => csvDownload([["Fecha", "Tipo", "Descripción", "Referencia", "Monto", "Saldo"], ...rows.map(({ m, bal }) => [m.date, m.type, m.description, m.reference, m.amount, Math.round(bal * 100) / 100])], `${a.id}-movimientos.csv`)}><Download size={14} /> CSV</button>
        </div>
        {rows.length ? (
          <div className="sl-table-wrap">
            <table className="sl-table">
              <thead><tr><th>Fecha</th><th>Movimiento</th><th className="r">Monto</th><th className="r">Saldo</th></tr></thead>
              <tbody>{[...rows].reverse().map(({ m, bal }) => (
                <tr key={m.id}><td data-label="Fecha">{date(m.date || SNAPSHOT)}</td><td data-label="Movimiento">{m.type} · {m.description}<br /><small className="muted">{m.reference}</small></td><td className={`r ${m.amount < 0 ? "ovd" : ""}`} data-label="Monto">{fmt(m.amount, a.currency)}</td><td className="r" data-label="Saldo">{fmt(bal, a.currency)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <Empty title="Sin movimientos en el período" />}
        {edit && (
          <div className="sl-inline">
            {ed ? (
              <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "account-update", id: a.id, patch: { name } })) setEd(false); }}>
                <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre de la cuenta" /><button className="btn small primary">Guardar</button>
              </form>
            ) : <button className="btn small" onClick={() => setEd(true)}>Editar nombre</button>}
            {!a.isDefault && !a.archived && <button className="btn small ghost" onClick={() => act({ type: "account-update", id: a.id, patch: { isDefault: true } })}>Usar por defecto</button>}
            <button className="btn small ghost" onClick={() => act({ type: "account-archive", id: a.id, archived: !a.archived })}>{a.archived ? "Reactivar" : "Archivar"}</button>
          </div>
        )}
      </div>
    </Drawer>
  );
}

function AccountForm({ onDone }: { onDone: () => void }) {
  const { act } = useApp();
  const [f, setF] = useState({ name: "", kind: "Banco", currency: "USD" as Currency, bank: "", number: "", opening: "", openingDate: SNAPSHOT });
  return (
    <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); if (act({ type: "account-create", account: { name: f.name, kind: f.kind as CashAccount["kind"], currency: f.currency, bank: f.bank, number: f.number, opening: num(f.opening), openingDate: f.openingDate } })) onDone(); }}>
      <label className="span2">Nombre<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
      <label>Tipo<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option>Banco</option><option>Caja</option></select></label>
      <label>Moneda<select value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value as Currency })}><option>USD</option><option>PYG</option></select></label>
      <label>Banco<input value={f.bank} onChange={(e) => setF({ ...f, bank: e.target.value })} /></label>
      <label>N.º de cuenta<input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></label>
      <label>Saldo de apertura<input inputMode="decimal" value={f.opening} onChange={(e) => setF({ ...f, opening: e.target.value })} /></label>
      <label>Fecha de apertura<input type="date" max={SNAPSHOT} value={f.openingDate} onChange={(e) => setF({ ...f, openingDate: e.target.value })} required /></label>
      <p className="muted small span2">Los movimientos anteriores a la fecha de apertura se consideran incluidos en el saldo de apertura. La moneda no se puede cambiar después.</p>
      <div className="sl-wizard-foot span2"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary">Crear cuenta</button></div>
    </form>
  );
}

function OpForm({ initial, onDone, onCount }: { initial: CashOpType; onDone: () => void; onCount: () => void }) {
  const { state, act, project } = useApp();
  const accs = accountsOf(state).filter((a) => !a.archived);
  const [type, setType] = useState<CashOpType>(initial);
  const [from, setFrom] = useState(accs[0]?.id ?? "");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [toAmount, setToAmount] = useState("");
  const [d, setD] = useState(SNAPSHOT);
  const [desc, setDesc] = useState("");
  const [doc, setDoc] = useState("");
  const [busy, setBusy] = useState(false);
  const fa = accs.find((a) => a.id === from);
  const ta = accs.find((a) => a.id === to);
  const cross = type === "Transferencia" && fa && ta && fa.currency !== ta.currency;
  return (
    <form className="sl-stack" onSubmit={(e) => {
      e.preventDefault();
      if (busy) return;
      setBusy(true);
      const ok = act({ type: "cash-op", op: { type, date: d, account: from, amount: num(amount), ...(type === "Transferencia" ? { toAccount: to, ...(cross ? { toAmount: num(toAmount) } : {}) } : {}), ...(project && project !== "all" && type !== "Transferencia" ? { project } : {}), description: desc, ...(doc.trim() ? { document: doc.trim() } : {}) } });
      setBusy(false);
      if (ok) onDone();
    }}>
      <div className="inv-seg" role="group" aria-label="Tipo">
        {(["Transferencia", "Gasto bancario", "Otro ingreso", "Otro egreso"] as CashOpType[]).map((t) => <button key={t} type="button" className={type === t ? "on" : ""} onClick={() => setType(t)}>{t}</button>)}
        <button type="button" onClick={onCount}>Arqueo</button>
      </div>
      <div className="sl-grid">
        <label className="span2">{type === "Transferencia" ? "Cuenta de origen" : "Cuenta"}<select value={from} onChange={(e) => setFrom(e.target.value)}>{accs.map((a) => <option key={a.id} value={a.id}>{a.name} · {fmt(accountBalance(state, a.id), a.currency)}</option>)}</select></label>
        {type === "Transferencia" && <label className="span2">Cuenta de destino<select value={to} onChange={(e) => setTo(e.target.value)} required><option value="">Elegir…</option>{accs.filter((a) => a.id !== from).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
        <label>{`Monto${fa ? ` (${fa.currency})` : ""}`}<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
        {cross && <label>{`Monto acreditado (${ta!.currency})`}<input inputMode="decimal" value={toAmount} onChange={(e) => setToAmount(e.target.value)} required /></label>}
        <label>Fecha<input type="date" max={SNAPSHOT} value={d} onChange={(e) => setD(e.target.value)} required /></label>
        <label className="span2">Descripción<input value={desc} onChange={(e) => setDesc(e.target.value)} required placeholder={type === "Gasto bancario" ? "Comisión de mantenimiento de cuenta…" : ""} /></label>
        <label className="span2">Comprobante o documento (opcional)<input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="N.º de comprobante o nombre del archivo en Documentos" /></label>
      </div>
      {cross && num(amount) > 0 && num(toAmount) > 0 && <p className="muted small">{`Tipo de cambio aplicado: 1 ${fa!.currency === "USD" ? "USD" : "PYG"} = ${(fa!.currency === "USD" ? num(toAmount) / num(amount) : num(amount) / num(toAmount)).toLocaleString("es-PY", { maximumFractionDigits: 2 })} ${fa!.currency === "USD" ? "PYG" : "USD"}`} (queda registrado; no se usa en otros cálculos).</p>}
      {type === "Transferencia" && <p className="muted small">Una transferencia entre cuentas propias no es ingreso ni gasto de la empresa.</p>}
      <div className="sl-wizard-foot"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary" disabled={busy}>Registrar</button></div>
    </form>
  );
}

function CountForm({ onDone }: { onDone: () => void }) {
  const { state, act } = useApp();
  const acc = useSalesAccess();
  const cajas = accountsOf(state).filter((a) => !a.archived);
  const [id, setId] = useState(cajas.find((a) => a.kind === "Caja")?.id ?? cajas[0]?.id ?? "");
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [adjust, setAdjust] = useState(false);
  const a = cajas.find((x) => x.id === id);
  const sys = a ? accountBalance(state, a.id) : 0;
  const diff = counted ? num(counted) - sys : 0;
  return (
    <form className="sl-stack" onSubmit={(e) => { e.preventDefault(); if (act({ type: "cash-count", account: id, date: SNAPSHOT, counted: num(counted), note, adjust })) onDone(); }}>
      <div className="sl-grid">
        <label className="span2">Cuenta<select value={id} onChange={(e) => setId(e.target.value)}>{cajas.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label>Saldo del sistema<input readOnly value={a ? fmt(sys, a.currency) : ""} /></label>
        <label>Monto contado<input inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} required /></label>
        <label className="span2">Observaciones<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      {a && counted && <p className={diff ? "sl-error" : "muted small"}>{diff ? `Diferencia: ${fmt(diff, a.currency)}` : "Sin diferencias."}</p>}
      {a && counted && diff !== 0 && acc.approve && <label className="sl-check"><input type="checkbox" checked={adjust} onChange={(e) => setAdjust(e.target.checked)} /> Registrar un ajuste por la diferencia (requiere explicación)</label>}
      <div className="sl-wizard-foot"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary">Guardar arqueo</button></div>
    </form>
  );
}

function MovementList({ onAccount }: { onAccount: (id: string) => void }) {
  const { state, act, project } = useApp();
  const auth = useAuthOptional();
  const edit = !auth || auth.can("finans", "edit");
  const [accF, setAccF] = useState("");
  const [type, setType] = useState("");
  const [from, setFrom] = useState("2026-11-01");
  const [to, setTo] = useState(SNAPSHOT);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [rev, setRev] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const all = useMemo(() => allCur(() => cashMovements(state, project && project !== "all" ? project : "all")), [state, project]);
  const names = new Map(accountsOf(state).map((a) => [a.id, a.name]));
  const list = all.filter((m) => (!accF || m.account === accF) && (!type || m.type === type) && (m.date || SNAPSHOT) >= from && (m.date || SNAPSHOT) <= to && (!q || `${m.description} ${m.reference} ${m.id}`.toLowerCase().includes(q.toLowerCase())));
  const pages = Math.max(1, Math.ceil(list.length / 50));
  const pg = Math.min(page, pages - 1);
  const types = [...new Set(all.map((m) => m.type))].sort();
  const ops = new Map((state.cashOps ?? []).map((o) => [o.id, o]));
  return (
    <div className="sl-stack">
      <div className="inv-toolbar sl-filters">
        <label className="sl-search grow"><input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} placeholder="Descripción, referencia o número…" aria-label="Buscar movimiento" /></label>
        <select value={accF} onChange={(e) => { setAccF(e.target.value); setPage(0); }} aria-label="Cuenta"><option value="">Todas las cuentas</option>{accountsOf(state).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <select value={type} onChange={(e) => { setType(e.target.value); setPage(0); }} aria-label="Tipo"><option value="">Todos los tipos</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
        <label className="sl-date">Desde<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="sl-date">Hasta<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="btn small ghost" onClick={() => csvDownload([["Fecha", "Cuenta", "Moneda", "Tipo", "Descripción", "Referencia", "Monto"], ...list.map((m) => [m.date, names.get(m.account) ?? m.account, m.currency, m.type, m.description, m.reference, m.amount])], "movimientos-caja.csv")}><Download size={14} /> CSV</button>
        <span className="inv-count">{list.length} movimientos</span>
      </div>
      {list.length ? (
        <ul className="sl-ops fc-mov">
          {list.slice(pg * 50, pg * 50 + 50).map((m: CashMovement) => {
            const o = m.opId ? ops.get(m.opId) : undefined;
            return (
              <li key={m.id + m.account}>
                <div className={`fc-mrow ${m.amount < 0 ? "neg" : "pos"}`}>
                  <span className="sl-op-main"><b>{m.type}{m.transfer ? " · interna" : ""}</b><small>{date(m.date || SNAPSHOT)} · {m.description} · {m.reference}</small></span>
                  <button type="button" className="fc-acc-link" onClick={() => onAccount(m.account)}>{names.get(m.account) ?? m.account}</button>
                  <span className="sl-op-amt">{fmt(m.amount, m.currency)}</span>
                  {edit && o && !o.reversal && !m.id.endsWith("-ANU") && !m.id.endsWith("-IN") && <button className="btn small ghost" onClick={() => { setRev(rev === o.id ? null : o.id); setReason(""); }}>Anular</button>}
                </div>
                {rev && o && rev === o.id && !m.id.endsWith("-IN") && (
                  <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "cash-op-reverse", id: o.id, reason })) setRev(null); }}>
                    <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo de la anulación" aria-label="Motivo de la anulación" /><button className="btn small" disabled={!reason.trim()}>Confirmar</button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      ) : <Empty title="Sin movimientos con estos filtros" />}
      {pages > 1 && <nav className="sl-inline ca-pages"><button className="btn small ghost" disabled={pg === 0} onClick={() => setPage(pg - 1)}>Anterior</button><span className="muted small">{`Página ${pg + 1} de ${pages}`}</span><button className="btn small ghost" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Siguiente</button></nav>}
      <p className="muted small">Los cobros y pagos de otros módulos se corrigen en su origen (anulación de cobro, devolución). Las operaciones de tesorería se anulan aquí con contrapartida.</p>
    </div>
  );
}

function ReconcilePanel() {
  const { state, act } = useApp();
  const auth = useAuthOptional();
  const edit = !auth || auth.can("finans", "edit");
  const accs = accountsOf(state).filter((a) => a.kind === "Banco");
  const [id, setId] = useState(accs[0]?.id ?? "");
  const [month, setMonth] = useState(monthOf(SNAPSHOT));
  const prev = (state.reconciliations ?? []).find((r) => r.account === id && r.month === month);
  const [statement, setStatement] = useState(prev ? String(prev.statement) : "");
  const [note, setNote] = useState(prev?.note ?? "");
  const [matched, setMatched] = useState<string[]>(prev?.matched ?? []);
  const a = accs.find((x) => x.id === id);
  const end = month === monthOf(SNAPSHOT) ? SNAPSHOT : new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);
  const mv = a ? accountMovements(state, a.id).filter((m) => (m.date || SNAPSHOT).startsWith(month)) : [];
  const sys = a ? accountBalance(state, a.id, end) : 0;
  const diff = statement ? num(statement) - sys : 0;
  return (
    <div className="sl-stack">
      <div className="inv-toolbar sl-filters">
        <select value={id} onChange={(e) => { setId(e.target.value); setMatched([]); }} aria-label="Cuenta">{accs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        <input type="month" value={month} max={monthOf(SNAPSHOT)} onChange={(e) => { setMonth(e.target.value); setMatched([]); }} aria-label="Mes" />
      </div>
      {a && (
        <>
          <dl className="inv-money">
            <div><dt>{`Saldo del sistema al ${date(end)}`}</dt><dd>{fmt(sys, a.currency)}</dd></div>
            <div><dt>Saldo del extracto bancario</dt><dd><input inputMode="decimal" value={statement} onChange={(e) => setStatement(e.target.value)} aria-label="Saldo del extracto" disabled={!edit} /></dd></div>
            <div className={diff ? "pending" : ""}><dt>Diferencia</dt><dd>{statement ? fmt(diff, a.currency) : "—"}</dd></div>
          </dl>
          <p className="muted small">Marque los movimientos que aparecen en el extracto. La conciliación es manual: no hay conexión con el banco.</p>
          <ul className="sl-ops fc-mov">
            {mv.map((m) => (
              <li key={m.id}><label className="fc-mrow fc-check"><input type="checkbox" disabled={!edit} checked={matched.includes(m.id)} onChange={(e) => setMatched(e.target.checked ? [...matched, m.id] : matched.filter((x) => x !== m.id))} /><span className="sl-op-main"><b>{m.type}</b><small>{date(m.date || SNAPSHOT)} · {m.description}</small></span><span className="sl-op-amt">{fmt(m.amount, a.currency)}</span></label></li>
            ))}
            {!mv.length && <li className="muted small">Sin movimientos en el mes.</li>}
          </ul>
          {edit && (
            <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); act({ type: "reconcile", account: a.id, month, statement: num(statement), matched, note }); }}>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Explicación de las diferencias" aria-label="Notas" />
              <button className="btn small primary" disabled={!statement}>{`Guardar conciliación (${matched.length}/${mv.length})`}</button>
            </form>
          )}
          {prev && <p className="muted small">{`Última conciliación: ${prev.by} · diferencia ${fmt(prev.difference, a.currency)}`}</p>}
        </>
      )}
    </div>
  );
}

function PeriodsPanel() {
  const { state, act } = useApp();
  const auth = useAuthOptional();
  const edit = !auth || auth.can("finans", "edit");
  const admin = !auth || auth.user?.role === "admin";
  const [reason, setReason] = useState("");
  const months = ["2026-09", "2026-10", "2026-11"];
  return (
    <div className="sl-stack">
      <p className="muted small">Un período cerrado no admite cobros, pagos, operaciones ni anulaciones fechadas en él. Solo un administrador puede reabrirlo, con motivo.</p>
      <ul className="sl-ops fc-mov">
        {months.map((m) => {
          const p = (state.closedPeriods ?? []).find((x) => x.month === m && !x.reopened);
          const usd = monthActuals(state, m).map((x) => `${x.currency} ${fmt(x.net, x.currency)}`).join(" · ");
          return (
            <li key={m}>
              <div className="fc-mrow">
                <span className="sl-op-main"><b>{m}</b><small>{p ? `Cerrado por ${p.by}` : "Abierto"} · neto realizado {usd}</small></span>
                {p ? (
                  admin && <span className="sl-inline"><input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo de reapertura" aria-label="Motivo de reapertura" /><button className="btn small" disabled={!reason.trim()} onClick={() => act({ type: "period-reopen", month: m, reason })}><Unlock size={14} /> Reabrir</button></span>
                ) : (
                  edit && <button className="btn small" onClick={() => act({ type: "period-close", month: m })}><Lock size={14} /> Cerrar período</button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
