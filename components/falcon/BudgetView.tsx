"use client";
// Presupuesto y gastos de obra: presupuesto de ejemplo, certificados, compras y gastos de obra pagados en el sistema,
// e ingresos por ventas. Los costos de obra se llevan en guaraníes; los ingresos se muestran por moneda (USD y PYG)
// sin sumarse. El formulario de gasto actualiza caja, presupuesto e informes a la vez.
import { useMemo, useState } from "react";
import { HardHat, PiggyBank, Wallet, Receipt } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { Badge, Panel } from "../enterprise/shared";
import { budgetReport } from "@/lib/falcon-reports";
import { EXPENSE_CATEGORIES } from "@/lib/falcon";
import { projects, pname, SNAPSHOT } from "@/lib/enterprise";
import { date, moneyIn } from "@/lib/data";
import { inCurrency } from "../capitel/use-in-currency";

const gs = (n: number) => moneyIn(n, "PYG");
const gsC = (n: number) =>
  Math.abs(n) < 1e9 ? gs(n) : `₲ ${new Intl.NumberFormat("es-PY", { maximumFractionDigits: 1 }).format(n / 1e9)} mil M`;

export default function BudgetView() {
  const { state, project: scope } = useApp();
  const auth = useAuthOptional();
  // Ingresos por ventas: dato financiero de clientes, solo con permiso de cobranzas.
  const showIncome = !auth || auth.can("tahsilat", "view");
  const [project, setProject] = useState(scope);
  const r = useMemo(() => inCurrency("PYG", () => budgetReport(state, project)), [state, project]);
  const incUsd = useMemo(() => inCurrency("USD", () => budgetReport(state, project).income), [state, project]);
  const active = projects.filter((p) => p.status === "Activo");
  const perProject = active.map((p) => ({ p, b: inCurrency("PYG", () => budgetReport(state, p.id)) }));
  const max = Math.max(...perProject.map(({ b }) => Math.max(b.budget, b.spent)), 1);
  return (
    <div className="fc-page">
      <header className="fc-head">
        <div>
          <span className="eyebrow">Presupuesto y gastos de obra · guaraníes</span>
          <h1>Presupuesto, gastos de obra e ingresos</h1>
          <p>El presupuesto y el costo de períodos anteriores son supuestos de ejemplo; pagos e ingresos se calculan con los registros del sistema.</p>
        </div>
        <label className="fc-select">
          Proyecto
          <select value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="all">Todos los proyectos</option>
            {active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      </header>

      <section className="fc-kpis">
        <div className="fc-kpi"><span><PiggyBank size={15} /> Presupuesto de obra</span><b>{gsC(r.budget)}</b><small>Supuesto de ejemplo</small></div>
        <div className="fc-kpi"><span><HardHat size={15} /> Ejecutado</span><b>{gsC(r.spent)}</b><small>{Math.round(r.usedRate * 100)} % del presupuesto</small><div className="progress"><i style={{ width: `${Math.min(100, r.usedRate * 100)}%` }} /></div></div>
        <div className="fc-kpi"><span>Aprobado sin pagar</span><b>{gsC(r.committed)}</b><small>Pendiente de aprobación {gsC(r.pendingApproval)}</small></div>
        <div className={`fc-kpi ${r.remaining < 0 ? "warn" : ""}`}><span>Saldo del presupuesto</span><b>{gsC(r.remaining)}</b><small>Presupuesto − ejecutado − aprobado</small></div>
        {showIncome && <div className="fc-kpi"><span><Wallet size={15} /> Ingresos cobrados</span><b>{moneyIn(incUsd.collected, "USD")}</b><small>+ {gs(r.income.collected)} en contratos en guaraníes · no se suman</small></div>}
      </section>

      <div className="fc-grid">
        <Panel title="Presupuesto y ejecución por proyecto" subtitle="Guaraníes · mismo motor de informes">
          <div className="b-compare">
            {perProject.map(({ p, b }) => (
              <div key={p.id} className="b-row">
                <b>{p.name}</b>
                <div className="b-bars">
                  <div><span>Presupuesto</span><i className="b-budget" style={{ width: `${(b.budget / max) * 100}%` }} /><em>{gsC(b.budget)}</em></div>
                  <div><span>Ejecutado</span><i className="b-spent" style={{ width: `${(b.spent / max) * 100}%` }} /><em>{gsC(b.spent)}</em></div>
                </div>
              </div>
            ))}
          </div>
          <p className="fc-note">Ejecutado = costo de períodos anteriores (ejemplo) + certificados, compras y gastos de obra pagados en el sistema.</p>
        </Panel>
        <ExpenseForm defaultProject={project === "all" ? "luzzo" : project} />
      </div>

      <div className="fc-grid">
        <Panel title="Tipos de gasto" subtitle={project === "all" ? "Todos los proyectos" : pname(project)}>
          <div className="e-table-wrap">
            <table>
              <thead><tr><th>Tipo</th><th className="numeric">Pagado</th><th className="numeric">Compensado</th><th className="numeric">Aprobado sin pagar</th><th className="numeric">Pendiente de aprobación</th><th className="numeric">Registros</th></tr></thead>
              <tbody>
                {r.byType.map((t) => (
                  <tr key={t.type}><td><b>{t.type}</b></td><td className="numeric">{gs(t.paid)}</td><td className="numeric">{gs(t.offset)}</td><td className="numeric">{gs(t.approved)}</td><td className="numeric">{gs(t.pending)}</td><td className="numeric">{t.count}</td></tr>
                ))}
                <tr className="total"><td>Costo de períodos anteriores (ejemplo)</td><td className="numeric" colSpan={5}>{gs(r.prior)}</td></tr>
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Gastos de obra" subtitle="Pagados directamente · por fecha de pago">
          <div className="e-table-wrap">
            <table>
              <thead><tr><th>Gasto</th><th>Categoría</th><th>Fecha</th><th className="numeric">Monto</th></tr></thead>
              <tbody>
                {r.expenses.length === 0 && <tr><td colSpan={4} className="muted">No hay gastos de obra registrados.</td></tr>}
                {r.expenses.map((e) => (
                  <tr key={e.id}><td><b>{e.name}</b><small>{e.id} · {pname(e.project)} · {e.company}</small></td><td><Badge tone="neutral">{e.description}</Badge></td><td>{date(e.due)}</td><td className="numeric">{gs(e.amount)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}

function ExpenseForm({ defaultProject }: { defaultProject: string }) {
  const { act } = useApp();
  const active = projects.filter((p) => p.status === "Activo");
  const [project, setProject] = useState(defaultProject);
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [company, setCompany] = useState("");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [day, setDay] = useState(SNAPSHOT);
  const [msg, setMsg] = useState("");
  const value = Number(amount.replace(/\./g, "").replace(",", "."));
  return (
    <Panel title="Registrar gasto de obra" subtitle="Caja, presupuesto e informes se actualizan juntos" action={<Receipt size={16} className="muted" />}>
      <form
        className="form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          if (act({ type: "expense", record: { project, category, company, name, amount: value, date: day } })) {
            setMsg(`Gasto de ${gs(value)} registrado; caja e informe de presupuesto actualizados.`);
            setName("");
            setAmount("");
          }
        }}
      >
        <label>Proyecto<select value={project} onChange={(e) => setProject(e.target.value)}>{active.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Categoría<select value={category} onChange={(e) => setCategory(e.target.value)}>{EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="full">Descripción<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej.: hormigón elaborado · 24 m³" maxLength={80} /></label>
        <label>Empresa / proveedor<input required value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Proveedor de ejemplo" maxLength={60} /></label>
        <label>Monto (₲)<input required inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" /></label>
        <label>Fecha de pago<input type="date" required value={day} max={SNAPSHOT} onChange={(e) => setDay(e.target.value)} /></label>
        <div className="form-actions full"><button className="btn primary" type="submit">Registrar gasto</button></div>
        {msg && <p className="fc-note full" role="status">{msg}</p>}
      </form>
    </Panel>
  );
}
