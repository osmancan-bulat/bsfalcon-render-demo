"use client";
// Cuentas corrientes de clientes: contrato, cobrado, saldo, atraso y próximo vencimiento, en la moneda elegida.
// Los saldos salen de accountOf (mismo cálculo que la ficha del cliente y los informes).
import { useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Badge, Panel, SearchBox } from "../enterprise/shared";
import { customerList, accountOf, installmentList, pname } from "@/lib/enterprise";
import { money, date } from "@/lib/data";
import { unitById } from "@/lib/units";

export default function AccountsView() {
  const { state, project, currency } = useApp();
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"todas" | "atraso">("todas");
  const rows = useMemo(() => {
    const all = installmentList(state);
    return customerList(state)
      .filter((c) => project === "all" || c.project === project)
      .map((c) => ({ c, a: accountOf(state, c, all) }))
      .sort((x, y) => y.a.overdue - x.a.overdue || (unitById(x.c.id)?.no ?? 0) - (unitById(y.c.id)?.no ?? 0));
  }, [state, project]);
  const shown = rows.filter(({ c, a }) => (only === "todas" || a.overdue > 0) && (!q || `${c.name} ${unitById(c.id)?.label ?? c.unit}`.toLowerCase().includes(q.toLowerCase())));
  const tot = shown.reduce((t, { c, a }) => ({ price: t.price + c.price, col: t.col + a.collected, bal: t.bal + a.balance, od: t.od + a.overdue }), { price: 0, col: 0, bal: 0, od: 0 });
  return (
    <div className="fc-page">
      <header className="fc-head">
        <div>
          <span className="eyebrow">Cuentas corrientes · {currency}</span>
          <h1>Cuentas corrientes de clientes</h1>
          <p>Un renglón por contrato en {currency}. Los contratos en la otra moneda se ven cambiando la moneda en la barra superior.</p>
        </div>
      </header>
      <section className="fc-kpis">
        <div className="fc-kpi"><span>Contratado</span><b>{money(tot.price)}</b><small>{shown.length} contratos</small></div>
        <div className="fc-kpi"><span>Cobrado</span><b>{money(tot.col)}</b><small>{tot.price ? Math.round((tot.col / tot.price) * 100) : 0} %</small></div>
        <div className="fc-kpi"><span>Saldo</span><b>{money(tot.bal)}</b><small>por cobrar</small></div>
        <div className="fc-kpi warn"><span>Vencido</span><b>{money(tot.od)}</b><small>{shown.filter((r) => r.a.overdue > 0).length} clientes</small></div>
      </section>
      <Panel
        title="Clientes"
        subtitle="Ordenado por atraso"
        action={
          <div className="cu-filters">
            <div className="fc-switch small">
              <button className={only === "todas" ? "active" : ""} onClick={() => setOnly("todas")}>Todas</button>
              <button className={only === "atraso" ? "active" : ""} onClick={() => setOnly("atraso")}>Con atraso</button>
            </div>
            <SearchBox value={q} onChange={setQ} placeholder="Cliente o departamento" />
          </div>
        }
      >
        <div className="e-table-wrap">
          <table className="cu-due-table">
            <thead><tr><th>Cliente</th><th>Unidad</th><th className="numeric">Contrato</th><th className="numeric">Cobrado</th><th className="numeric">Saldo</th><th className="numeric">Vencido</th><th>Próximo vencimiento</th></tr></thead>
            <tbody>
              {shown.map(({ c, a }) => (
                <tr key={c.id} className={a.overdue > 0 ? "late" : ""}>
                  <td data-label="Cliente"><Link className="e-text-link" href={`/clientes?cliente=${encodeURIComponent(c.id)}`}>{c.name} <ExternalLink size={12} /></Link><small>{c.nationality ?? ""}</small></td>
                  <td data-label="Unidad">Depto. {unitById(c.id)?.label ?? c.unit}<small>{pname(c.project)} · {unitById(c.id)?.type}</small></td>
                  <td data-label="Contrato" className="numeric">{money(c.price)}</td>
                  <td data-label="Cobrado" className="numeric">{money(a.collected)}</td>
                  <td data-label="Saldo" className="numeric">{money(a.balance)}</td>
                  <td data-label="Vencido" className="numeric">{a.overdue ? <Badge tone="red">{money(a.overdue)}</Badge> : "—"}</td>
                  <td data-label="Próximo">{a.next ? <>{date(a.next.due)}<small>{money(a.next.remaining)}</small></> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
