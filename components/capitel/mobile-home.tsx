"use client";
// Inicio móvil: pensado para el teléfono del propietario. Orden: vencimientos urgentes → finanzas USD y PYG →
// cobro y gasto rápidos → LUZZO → caja y bancos → edificios (simulación). Mismos cálculos que el escritorio (lib/panel.ts).
import { useMemo, useState } from "react";
import Link from "next/link";
import { Wallet, ReceiptText, FilePlus2, Percent, Truck, UsersRound, ChevronRight, Check, Building2, Landmark } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { SNAPSHOT, paymentRows, customerList } from "@/lib/enterprise";
import { date, money, moneyIn } from "@/lib/data";
import { unitById } from "@/lib/units";
import { CURRENCIES } from "@/lib/currency";
import { buildingSummary, seedBuildings } from "@/lib/buildings";
import { DEMO_DATE, currencySummary, dueBoard, projectStatus } from "@/lib/panel";
import { DueBoardPanel, usePanelAccess, short, dayMonth } from "./home";

export default function MobileHome() {
  const { state, currency, act, setProject } = useApp();
  const auth = useAuthOptional();
  const access = usePanelAccess();
  const canCollect = !auth || auth.can("tahsilat", "edit");
  const canSpend = !auth || auth.can("finans", "edit");
  const sums = useMemo(() => CURRENCIES.map((c) => currencySummary(state, c)), [state]);
  const board = useMemo(() => dueBoard(state), [state]);
  const luzzo = useMemo(() => projectStatus(state), [state]);
  const b = state.buildings ?? seedBuildings;
  const bs = buildingSummary(b, b.buildings[0].id);

  // Cobro rápido: cuotas en la moneda activa (el recibo se emite en la moneda del contrato)
  const rows = paymentRows(state).filter((r) => r.remaining > 0 && r.installmentId);
  const people = new Map(customerList(state).map((c) => [c.id, c.name]));
  const quick = [...rows.filter((r) => r.due < SNAPSHOT), ...rows.filter((r) => r.due >= SNAPSHOT)].slice(0, 4);
  const [pay, setPay] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");
  const [expense, setExpense] = useState({ open: false, name: "", company: "", amount: "" });
  const [tool, setTool] = useState<"cobro" | "gasto" | null>(null);

  return (
    <div className="pgm">
      <section className="pgm-hello">
        <h1>Panel general</h1>
        <small>Fecha de la demo: {date(DEMO_DATE)} · datos de ejemplo</small>
      </section>

      <DueBoardPanel board={board} access={access} compactView />

      {access.fin && (
        <section className="pgm-fin" aria-label="Finanzas por moneda">
          {sums.map((x) => (
            <article key={x.currency}>
              <header><b>{x.currency}</b><small>{x.contracts} contratos · no se suma con la otra moneda</small></header>
              <dl>
                <Link href="/cobros?estado=Vencida" className={x.overdue ? "bad" : ""}><dt>Vencido</dt><dd>{x.overdue ? moneyIn(x.overdue, x.currency) : "Sin atrasos"}</dd></Link>
                <Link href="/cuentas-corrientes"><dt>Cobrado</dt><dd>{short(x.collected, x.currency)}</dd></Link>
                <Link href="/cuentas-corrientes"><dt>Saldo por cobrar</dt><dd>{short(x.balance, x.currency)}</dd></Link>
                <Link href="/cobros" className="wide"><dt>Cobrado en nov. · vence en el mes</dt><dd>{short(x.monthCollected, x.currency)} <em>de {short(x.monthExpected, x.currency)}</em></dd></Link>
              </dl>
            </article>
          ))}
        </section>
      )}

      {(canCollect || canSpend) && (
        <section className="pgm-tools" aria-label="Operaciones rápidas">
          <div className="pgm-tool-btns">
            {canCollect && <button type="button" className={tool === "cobro" ? "on" : ""} aria-expanded={tool === "cobro"} onClick={() => setTool(tool === "cobro" ? null : "cobro")}><Wallet size={18} /> Cobro rápido</button>}
            {canSpend && <button type="button" className={tool === "gasto" ? "on" : ""} aria-expanded={tool === "gasto"} onClick={() => setTool(tool === "gasto" ? null : "gasto")}><ReceiptText size={18} /> Gasto de obra</button>}
          </div>
          {tool === "cobro" && (
            <ul className="pg-list pgm-quick">
              {quick.map((r) => (
                <li key={r.id} className={pay === r.id ? "open" : ""}>
                  <button type="button" onClick={() => { setPay(pay === r.id ? null : r.id); setAmount(String(r.remaining)); setRef(""); }}>
                    <span className={`pg-date ${r.due < SNAPSHOT ? "bad" : ""}`}>{dayMonth(r.due)}</span>
                    <span><b>{people.get(r.customerId) ?? r.customerId}</b><small>Depto. {unitById(r.customerId)?.label} · {r.label}</small></span>
                    <em>{money(r.remaining)}</em>
                  </button>
                  {pay === r.id && (
                    <form
                      className="cu-mpay"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (act({ type: "receipt", installmentId: r.installmentId!, amount: Number(amount.replace(",", ".")), method: "Transferencia bancaria", reference: ref })) setPay(null);
                      }}
                    >
                      <label>Monto ({currency})<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></label>
                      <label>Comprobante<input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="N.º de transferencia" required /></label>
                      <button className="btn primary" type="submit"><Check size={15} /> Registrar cobro</button>
                      <small>Un monto menor al saldo queda como pago parcial. El recibo se emite en {currency}.</small>
                    </form>
                  )}
                </li>
              ))}
              {quick.length === 0 && <li className="pg-empty">No hay cuotas pendientes en {currency}. Cambie la moneda arriba.</li>}
            </ul>
          )}
          {tool === "gasto" && (
            <form
              className="cu-mpay"
              onSubmit={(e) => {
                e.preventDefault();
                if (act({ type: "expense", record: { project: "luzzo", category: "Gasto menor de obra", company: expense.company, name: expense.name, amount: Number(expense.amount.replace(/[.\s]/g, "")), date: SNAPSHOT } }))
                  setExpense({ open: false, name: "", company: "", amount: "" });
              }}
            >
              <label>Concepto<input value={expense.name} onChange={(e) => setExpense({ ...expense, name: e.target.value })} required placeholder="Ej.: arena lavada 6 m³" /></label>
              <label>Proveedor<input value={expense.company} onChange={(e) => setExpense({ ...expense, company: e.target.value })} required /></label>
              <label>Monto (₲)<input inputMode="numeric" value={expense.amount} onChange={(e) => setExpense({ ...expense, amount: e.target.value })} required /></label>
              <button className="btn primary" type="submit"><Check size={15} /> Guardar gasto</button>
              <small>Se registra pagado en la fecha de la demo, en Caja y en el presupuesto de LUZZO.</small>
            </form>
          )}
        </section>
      )}

      <Link href="/luzzo" className="pgm-project" onClick={() => setProject("luzzo")}>
        <img src="/images/capitel/fachada-hum-1.webp" alt="LUZZO · imagen oficial" loading="lazy" />
        <div>
          <header><img src="/images/capitel/luzzo-logo.png" alt="LUZZO" /><ChevronRight size={18} /></header>
          <div className="pg-stock" aria-hidden>
            <i className="so" style={{ flex: luzzo.stock.sold }} /><i className="de" style={{ flex: luzzo.stock.delivered }} /><i className="re" style={{ flex: luzzo.stock.reserved }} /><i className="av" style={{ flex: luzzo.stock.available }} />
          </div>
          <p><b>{luzzo.stock.sold}</b> vendidas · <b>{luzzo.stock.reserved}</b> reservadas · <b>{luzzo.stock.available}</b> disponibles</p>
          <p>Obra <b>{luzzo.progress.value ?? "—"} %</b>{access.works && <> · <b>{luzzo.pending.length}</b> por aprobar</>}</p>
        </div>
      </Link>

      {access.fin && (
        <Link href="/caja" className="pgm-cash">
          <Landmark size={18} />
          <span><small>Caja y bancos</small>{sums.map((x) => <b key={x.currency}>{short(x.cash, x.currency)}</b>)}</span>
          <ChevronRight size={16} />
        </Link>
      )}

      <nav className="pgm-short" aria-label="Accesos directos">
        <Link href="/unidades" onClick={() => setProject("luzzo")}><FilePlus2 size={18} /><span>Venta</span></Link>
        <Link href="/clientes"><UsersRound size={18} /><span>Clientes</span></Link>
        <Link href="/impuestos"><Percent size={18} /><span>Impuestos</span></Link>
        <Link href="/vehiculos"><Truck size={18} /><span>Vehículos</span></Link>
      </nav>

      {access.building && (
        <Link href="/edificios" className="pgm-sim">
          <Building2 size={18} />
          <span><b>Edificios · escenario futuro</b><small>Simulación: {bs.morosos} unidades con expensas vencidas · {bs.openOrders} órdenes abiertas</small></span>
          <ChevronRight size={16} />
        </Link>
      )}
    </div>
  );
}
