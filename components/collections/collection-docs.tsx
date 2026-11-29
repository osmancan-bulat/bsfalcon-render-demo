"use client";
// Recibo de cobro (una operación, con su reparto) y estado de cuenta del cliente (todos sus contratos, por moneda).
// Documentos de demostración: no son comprobantes fiscales.
import type { ReactNode } from "react";
import {
  paymentsOf, signedContractById, contractNumber, pname, clientById, clientOfContract, clientPortfolio, openItems, contractMoney, SNAPSHOT, type EnterpriseState,
} from "@/lib/enterprise";
import { unitShort } from "@/lib/units";
import { moneyIn, date } from "@/lib/data";
import { CURRENCY_LABEL, type Currency } from "@/lib/currency";

type Doc = { title: string; cur: Currency; body: ReactNode };
const Kv = ({ rows }: { rows: [string, ReactNode][] }) => (
  <table className="doc-kv"><tbody>{rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
);
const Fiscal = () => <p className="doc-legal">Recibo interno de demostración: no es una factura ni un comprobante fiscal (SIFEN). Los comprobantes legales se emiten con el sistema de facturación de la empresa.</p>;

export function collectionDocument(state: EnterpriseState, tur: string, id: string): Doc | null {
  if (tur === "cobro") {
    const p = paymentsOf(state).find((x) => x.id === id);
    if (!p) return null;
    const c = signedContractById(state, p.contractId);
    const cl = clientOfContract(state, p.contractId);
    const acc = contractMoney(state, p.contractId);
    const cur = p.currency;
    return {
      title: `Recibo de cobro ${p.id}`,
      cur,
      body: (
        <>
          {p.reversal && <p className="doc-draftmark">ANULADO EL {date(p.reversal.date)} · {p.reversal.reason}</p>}
          <dl className="doc-meta">
            <div><dt>N.º de operación</dt><dd>{p.id}</dd></div>
            <div><dt>Fecha de pago</dt><dd>{date(p.date)}</dd></div>
            <div><dt>Contrato</dt><dd>{contractNumber(p.contractId)}</dd></div>
            <div><dt>Moneda</dt><dd>{CURRENCY_LABEL[cur]}</dd></div>
          </dl>
          <Kv rows={[
            ["Recibimos de", <span key="c"><b>{c?.name ?? cl?.name}</b>{cl?.doc ? ` · ${cl.doc}` : ""}</span>],
            ["La suma de", <b key="a" className="doc-big">{moneyIn(p.amount, cur)}</b>],
            ["Inmueble", `${pname(p.project)} · ${unitShort(p.contractId)}`],
            ["Medio de pago", `${p.method} · ${p.account}`],
            ["Referencia", p.reference],
            ...(p.note ? ([["Nota", p.note]] as [string, ReactNode][]) : []),
          ]} />
          <h3>Aplicado a</h3>
          <table className="doc-table doc-schedule">
            <thead><tr><th>Pago</th><th>Vencimiento</th><th className="r">Importe aplicado</th><th className="r">Saldo de la partida</th></tr></thead>
            <tbody>{p.lines.map((l) => <tr key={l.target}><td>{l.target === "deposit" ? "Anticipo" : l.label}</td><td>{date(l.due)}</td><td className="r">{moneyIn(l.amount, cur)}</td><td className="r">{l.remainingAfter !== undefined ? moneyIn(l.remainingAfter, cur) : "—"}</td></tr>)}</tbody>
            <tfoot><tr><th colSpan={2}>Total</th><th className="r">{moneyIn(p.amount, cur)}</th><th /></tr></tfoot>
          </table>
          {p.balanceAfter !== undefined ? (
            <p className="doc-small">Saldo del contrato después de este cobro ({date(p.date)}): <b>{moneyIn(p.balanceAfter, cur)}</b>.{p.reversal ? " Este cobro fue anulado: el saldo se restableció." : ""}</p>
          ) : (
            acc && <p className="doc-small">Saldo pendiente del contrato al {date(SNAPSHOT)}: <b>{moneyIn(acc.balance, cur)}</b>.</p>
          )}
          <Fiscal />
          <div className="doc-signatures"><div><span>Recibí conforme · Grupo Capitel Urbano S.A.</span><i /></div><div><span>Registrado por</span><i /><small>{p.by}</small></div></div>
        </>
      ),
    };
  }
  if (tur === "estado-cliente") {
    const cl = clientById(state, id);
    if (!cl) return null;
    const pf = clientPortfolio(state, id);
    const active = pf.contracts.filter((k) => k.account);
    const cur = (pf.totals[0]?.currency ?? "USD") as Currency;
    return {
      title: "Estado de cuenta del cliente",
      cur,
      body: (
        <>
          <dl className="doc-meta">
            <div><dt>Cliente</dt><dd>{cl.name}</dd></div>
            <div><dt>Documento</dt><dd>{cl.doc ?? "—"}</dd></div>
            <div><dt>Fecha de corte</dt><dd>{date(SNAPSHOT)}</dd></div>
            <div><dt>Contratos</dt><dd>{active.length}</dd></div>
          </dl>
          <h3>Resumen por moneda</h3>
          <table className="doc-table">
            <thead><tr><th>Moneda</th><th className="r">Contratado</th><th className="r">Cobrado</th><th className="r">Saldo</th><th className="r">Vencido</th></tr></thead>
            <tbody>{pf.totals.map((t) => <tr key={t.currency}><td>{t.currency}</td><td className="r">{moneyIn(t.price, t.currency)}</td><td className="r">{moneyIn(t.collected, t.currency)}</td><td className="r">{moneyIn(t.balance, t.currency)}</td><td className="r">{moneyIn(t.overdue, t.currency)}</td></tr>)}</tbody>
          </table>
          <p className="doc-small">Cada moneda se informa por separado; no se convierten ni se suman.</p>
          {active.map((k) => {
            const open = openItems(state, k.id);
            const pays = paymentsOf(state).filter((p) => p.contractId === k.id);
            return (
              <section key={k.id} className="doc-section">
                <h3>{k.number} · {pname(k.project)} · {unitShort(k.id)} · {k.currency}</h3>
                <Kv rows={[["Precio", moneyIn(k.price, k.currency)], ["Cobrado", moneyIn(k.account!.collected, k.currency)], ["Saldo", moneyIn(k.account!.balance, k.currency)], ["Vencido", moneyIn(k.overdue, k.currency)]]} />
                {open.length > 0 && (
                  <table className="doc-table doc-schedule">
                    <thead><tr><th>Pendiente</th><th>Vencimiento</th><th className="r">Saldo</th></tr></thead>
                    <tbody>{open.map((i, n) => <tr key={n} className={i.due < SNAPSHOT ? "doc-late" : ""}><td>{i.label}</td><td>{date(i.due)}{i.due < SNAPSHOT ? " · vencido" : ""}</td><td className="r">{moneyIn(i.remaining, k.currency)}</td></tr>)}</tbody>
                  </table>
                )}
                {pays.length > 0 && (
                  <table className="doc-table">
                    <thead><tr><th>Cobro</th><th>Fecha</th><th>Medio</th><th className="r">Importe</th></tr></thead>
                    <tbody>{pays.map((p) => <tr key={p.id}><td>{p.id}{p.reversal ? " · anulado" : ""}</td><td>{date(p.date)}</td><td>{p.method}</td><td className="r">{moneyIn(p.reversal ? 0 : p.amount, k.currency)}</td></tr>)}</tbody>
                  </table>
                )}
              </section>
            );
          })}
          <Fiscal />
        </>
      ),
    };
  }
  return null;
}
