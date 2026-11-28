"use client";
// Inicio móvil: pensado para el teléfono (no es la versión de escritorio achicada). Resumen financiero en la moneda
// elegida, avisos de vencimientos, cobro rápido de cuotas, gasto rápido de obra y accesos directos.
import { useState } from "react";
import Link from "next/link";
import { Wallet, ReceiptText, FilePlus2, CalendarDays, Building, Truck, Percent, ChevronRight, Check, Bell } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { SNAPSHOT, paymentRows, customerList, pname } from "@/lib/enterprise";
import { financialReport } from "@/lib/reports";
import { compact, money, date, moneyIn } from "@/lib/data";
import { unitById } from "@/lib/units";
import { dueItems, dueSummary } from "@/lib/vencimientos";

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
};

export default function MobileHome() {
  const { state, currency, act } = useApp();
  const auth = useAuthOptional();
  const showFin = !auth || auth.can("finans", "view");
  const canCollect = !auth || auth.can("tahsilat", "edit");
  const canSpend = !auth || auth.can("finans", "edit");
  const fin = financialReport(state, { project: "all" });
  const all = paymentRows(state).filter((r) => r.remaining > 0);
  // Mismo criterio que el panel de escritorio: cuotas, pagos intermedios y anticipos vencidos
  const overdueAll = all.filter((r) => r.due < SNAPSHOT);
  const rows = all.filter((r) => r.installmentId);
  const people = new Map(customerList(state).map((c) => [c.id, c.name]));
  const overdue = rows.filter((r) => r.due < SNAPSHOT);
  const next = rows.filter((r) => r.due >= SNAPSHOT).sort((a, b) => a.due.localeCompare(b.due));
  const dues = dueSummary(dueItems(state));
  const [pay, setPay] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");
  const [expense, setExpense] = useState({ open: false, name: "", company: "", amount: "" });
  const quick = [...overdue.sort((a, b) => a.due.localeCompare(b.due)), ...next].slice(0, 5);

  return (
    <div className="cu-mhome">
      <section className="cu-mhello">
        <small>{date(SNAPSHOT)} · Ciudad del Este</small>
        <h1>{greeting()}{auth?.user && !auth.user.email.endsWith("@presentacion.test") ? `, ${auth.user.name.split(" ")[0]}` : ""}</h1>
        <p>Grupo Capitel Urbano · Centro de Gestión</p>
      </section>

      {showFin && (
        <section className="cu-mcards" aria-label={`Resumen financiero en ${currency}`}>
          <Link href="/cobros" className="cu-mcard"><span>Cobrado</span><b>{compact(fin.collected)}</b><small>{Math.round(fin.collectionRate * 100)} % · {currency}</small></Link>
          <Link href="/cobros?estado=Vencida" className="cu-mcard bad"><span>Vencido</span><b>{money(overdueAll.reduce((a, r) => a + r.remaining, 0))}</b><small>{overdueAll.length} pagos · {new Set(overdueAll.map((r) => r.customerId)).size} clientes</small></Link>
          <Link href="/cuentas-corrientes" className="cu-mcard"><span>Saldo por cobrar</span><b>{compact(fin.balance)}</b><small>{people.size} contratos</small></Link>
        </section>
      )}

      <section className="cu-msection">
        <header><h2><Bell size={16} /> Avisos</h2><Link href="/vencimientos">Ver todo <ChevronRight size={14} /></Link></header>
        <div className="cu-mchips">
          <Link href="/vencimientos?ver=Vencidos" className="bad"><b>{dues.overdue.length}</b> vencidos</Link>
          <Link href="/vencimientos?ver=Hoy"><b>{dues.today.length}</b> hoy</Link>
          <Link href="/vencimientos?ver=Próximos 7 días"><b>{dues.week.length}</b> en 7 días</Link>
        </div>
        <ul className="cu-mlist">
          {dues.alerts.slice(0, 5).map((d) => (
            <li key={d.id}>
              <Link href={d.href}>
                <span className={`cu-mdate ${d.due < SNAPSHOT ? "bad" : ""}`}>{date(d.due).replace(/ \d{4}$/, "")}</span>
                <span><b>{d.title}</b><small>{d.cat}</small></span>
                {d.amount && d.currency ? <em>{moneyIn(d.amount, d.currency)}</em> : null}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {canCollect && (
        <section className="cu-msection">
          <header><h2><Wallet size={16} /> Cobro rápido</h2><small>{currency}</small></header>
          <ul className="cu-mlist">
            {quick.map((r) => (
              <li key={r.id} className={pay === r.id ? "open" : ""}>
                <button type="button" onClick={() => { setPay(pay === r.id ? null : r.id); setAmount(String(r.remaining)); setRef(""); }}>
                  <span className={`cu-mdate ${r.due < SNAPSHOT ? "bad" : ""}`}>{date(r.due).replace(/ \d{4}$/, "")}</span>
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
            {quick.length === 0 && <li className="muted">No hay cuotas pendientes en {currency}.</li>}
          </ul>
        </section>
      )}

      {canSpend && (
        <section className="cu-msection">
          <header><h2><ReceiptText size={16} /> Gasto rápido de obra</h2><small>PYG · LUZZO</small></header>
          {!expense.open ? (
            <button className="btn" type="button" onClick={() => setExpense({ ...expense, open: true })}>Registrar un gasto</button>
          ) : (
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
              <small>Se registra pagado hoy en Caja y en el presupuesto de LUZZO.</small>
            </form>
          )}
        </section>
      )}

      <section className="cu-mgrid" aria-label="Accesos directos">
        <Link href="/unidades"><FilePlus2 size={20} /><span>Nueva venta</span></Link>
        <Link href="/vencimientos"><CalendarDays size={20} /><span>Vencimientos</span></Link>
        <Link href="/impuestos"><Percent size={20} /><span>Impuestos</span></Link>
        <Link href="/vehiculos"><Truck size={20} /><span>Vehículos</span></Link>
        <Link href="/edificios"><Building size={20} /><span>Edificio</span></Link>
        <Link href="/clientes"><Wallet size={20} /><span>Clientes</span></Link>
      </section>

      <Link href="/luzzo" className="cu-mproject">
        <img src="/images/capitel/fachada-hum-2.webp" alt="LUZZO (imagen oficial)" loading="lazy" />
        <span><b>LUZZO</b><small>Barrio Boquerón · centro del proyecto</small></span>
        <ChevronRight size={18} />
      </Link>
    </div>
  );
}
