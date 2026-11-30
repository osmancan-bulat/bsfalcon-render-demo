"use client";
import { useDueActions } from "./due-actions";
// Inicio móvil del propietario. Arriba, en una pantalla: avisos (cobros vencidos, pagos de la empresa, hoy),
// operaciones rápidas y finanzas USD / PYG en columnas separadas. Listas, gráfico y detalles se abren a pedido.
// Mismos cálculos que el escritorio (lib/panel.ts); USD y PYG nunca se suman.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Wallet, ReceiptText, FilePlus2, Percent, Truck, UsersRound, ChevronRight, ChevronDown, Check, Building2, BarChart3 } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { useViewer } from "../security/use-viewer";
import { SNAPSHOT, paymentRows, customerList } from "@/lib/enterprise";
import { date, money, moneyIn } from "@/lib/data";
import { unitById } from "@/lib/units";
import { CURRENCIES, type Currency } from "@/lib/currency";
import { buildingSummary, seedBuildings } from "@/lib/buildings";
import { DEMO_DATE, amountParts, collectionSeries, currencySummary, dueBoard, dueKind, projectStatus } from "@/lib/panel";
import type { DueItem } from "@/lib/vencimientos";
import { CollectionChart, usePanelAccess, dayMonth, totalsText } from "./home";

/** Monto que muestra el valor completo al tocarlo (sin depender del cursor). */
function TapAmount({ n, c }: { n: number; c: Currency }) {
  const a = amountParts(n, c);
  const [full, setFull] = useState(false);
  if (!a.abbreviated) return <span className="pgm-amt">{a.full}</span>;
  return (
    <button type="button" className="pgm-amt tap" aria-label={a.full} aria-pressed={full} title={a.full} onClick={() => setFull(!full)}>
      {full ? a.full : a.short}
    </button>
  );
}

function AlertRow({ id, open, onToggle, label, detail, count, tone, items, actions }: { id: string; open: boolean; onToggle: () => void; label: string; detail: string; count: number; tone?: "bad"; items: DueItem[]; actions?: (d: DueItem) => React.ReactNode }) {
  return (
    <li className={open ? "open" : ""}>
      <button type="button" className={`pgm-alert ${tone ?? ""}`} aria-expanded={open} aria-controls={id} onClick={onToggle} disabled={!count}>
        <b>{count}</b>
        <span><strong>{label}</strong><small>{detail}</small></span>
        {count > 0 && <ChevronDown size={16} className="chev" />}
      </button>
      {open && (
        <ul className="pg-list pgm-wrap" id={id}>
          {items.map((d) => (
            <li key={d.id} className="pg-due-li">
              <Link href={d.href}>
                <span className={`pg-date ${d.due < DEMO_DATE ? "bad" : ""}`}>{dayMonth(d.due)}</span>
                <span><b>{d.title}</b><small>{d.contractId ? d.detail.split(" · ")[0] : d.cat}</small></span>
                {d.amount && d.currency ? <em>{moneyIn(d.amount, d.currency)}</em> : <em className="muted">—</em>}
              </Link>
              {actions?.(d)}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export default function MobileHome() {
  const { state, currency, act, setProject } = useApp();
  const auth = useAuthOptional();
  const access = usePanelAccess();
  const da = useDueActions();
  const canCollect = !auth || auth.can("tahsilat", "edit");
  const canSpend = !auth || auth.can("presupuesto", "edit");
  const sums = useMemo(() => CURRENCIES.map((c) => currencySummary(state, c)), [state]);
  const viewer = useViewer();
  const board = useMemo(() => dueBoard(state, { viewer, project: "all" }), [state, viewer]);
  const luzzo = useMemo(() => projectStatus(state), [state]);
  const [chartCur, setChartCur] = useState<Currency>(currency);
  const [chartOpen, setChartOpen] = useState(false);
  const series = useMemo(() => (chartOpen ? collectionSeries(state, chartCur) : null), [state, chartCur, chartOpen]);
  const b = state.buildings ?? seedBuildings;
  const bs = buildingSummary(b, b.buildings[0].id);
  const [openAlert, setOpenAlert] = useState<string | null>(null);
  const toggle = (k: string) => () => setOpenAlert(openAlert === k ? null : k);

  // Avisos: cobros vencidos (clientes) · pagos de la empresa vencidos + hoy + 7 días · otros de hoy
  const w = board.windows;
  const cobrosVencidos = access.collect ? w.vencidos.cobros : [];
  const pagosSemana = access.pay ? [...w.vencidos.pagos, ...w.hoy.pagos, ...w["7"].pagos].filter((d) => dueKind(d) === "pago" && access.dueCat(d.cat)) : [];
  const hoy = [...(access.collect ? w.hoy.cobros : []), ...w.hoy.pagos.filter((d) => dueKind(d) === "aviso" || (access.pay && access.dueCat(d.cat)))];
  const sumText = (xs: DueItem[]) => totalsText(xs.reduce<Partial<Record<Currency, number>>>((t, d) => (d.amount && d.currency ? { ...t, [d.currency]: (t[d.currency] ?? 0) + d.amount } : t), {}));

  // Cobro rápido: cuotas en la moneda activa (el recibo se emite en la moneda del contrato)
  const rows = paymentRows(state).filter((r) => r.remaining > 0 && r.installmentId);
  const people = new Map(customerList(state).map((c) => [c.id, c.name]));
  const quick = [...rows.filter((r) => r.due < SNAPSHOT), ...rows.filter((r) => r.due >= SNAPSHOT)].slice(0, 4);
  const [pay, setPay] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");
  const [expense, setExpense] = useState({ name: "", company: "", amount: "" });
  const [tool, setTool] = useState<"cobro" | "gasto" | null>(null);

  const FIN_ROWS: { k: string; label: string; href: string; v: (x: (typeof sums)[number]) => number; bad?: boolean }[] = [
    { k: "vencido", label: "Vencido", href: "/cobros?estado=Vencida", v: (x) => x.overdue, bad: true },
    { k: "cobrado", label: "Cobrado", href: "/cuentas-corrientes", v: (x) => x.collected },
    { k: "saldo", label: "Saldo por cobrar", href: "/cuentas-corrientes", v: (x) => x.balance },
    { k: "mes", label: "Cuotas del mes: pagado", href: "/cobros", v: (x) => x.monthPaid },
    { k: "falta", label: "Cuotas del mes: falta", href: "/cobros?estado=Próxima", v: (x) => x.monthPending },
    { k: "caja", label: "Caja y bancos", href: "/caja", v: (x) => x.cash },
  ];

  return (
    <div className="pgm">
      <p className="pgm-date">Fecha de la demo: {date(DEMO_DATE)} · datos de ejemplo</p>

      <section className="pgm-alerts" aria-label="Avisos">
        <ul>
          {access.collect && (
            <AlertRow id="al-cob" open={openAlert === "cob"} onToggle={toggle("cob")} tone={cobrosVencidos.length ? "bad" : undefined} count={cobrosVencidos.length} label="Cobros vencidos de clientes" detail={cobrosVencidos.length ? sumText(cobrosVencidos) : "Sin atrasos"} items={cobrosVencidos} actions={da.actions} />
          )}
          {access.pay && (
            <AlertRow id="al-pag" open={openAlert === "pag"} onToggle={toggle("pag")} count={pagosSemana.length} label="Pagos de la empresa · hasta 7 días" detail={pagosSemana.length ? `${sumText(pagosSemana)} · incluye vencidos` : "Nada pendiente"} items={pagosSemana} actions={da.actions} />
          )}
          <AlertRow id="al-hoy" open={openAlert === "hoy"} onToggle={toggle("hoy")} count={hoy.length} label="Para hoy" detail={hoy.length ? sumText(hoy) : "Sin vencimientos hoy"} items={hoy} actions={da.actions} />
        </ul>
        {da.drawer}
        <Link href="/vencimientos" className="pgm-more">Todos los vencimientos <ChevronRight size={14} /></Link>
      </section>

      {(canCollect || canSpend) && (
        <section className="pgm-tools" aria-label="Operaciones rápidas">
          <div className="pgm-tool-btns">
            {canCollect && <button type="button" className={tool === "cobro" ? "on" : ""} aria-expanded={tool === "cobro"} onClick={() => setTool(tool === "cobro" ? null : "cobro")}><Wallet size={18} /> Cobro rápido</button>}
            {canSpend && <button type="button" className={tool === "gasto" ? "on" : ""} aria-expanded={tool === "gasto"} onClick={() => setTool(tool === "gasto" ? null : "gasto")}><ReceiptText size={18} /> Gasto de obra</button>}
          </div>
          {tool === "cobro" && (
            <ul className="pg-list pgm-quick pgm-wrap">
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
                if (act({ type: "expense", record: { project: "luzzo", category: "Gasto menor de obra", company: expense.company, name: expense.name, amount: Number(expense.amount.replace(/[.\s]/g, "")), date: SNAPSHOT } })) {
                  setExpense({ name: "", company: "", amount: "" });
                  setTool(null);
                }
              }}
            >
              <label>Concepto<input value={expense.name} onChange={(e) => setExpense({ ...expense, name: e.target.value })} required placeholder="Ej.: arena lavada 6 m³" /></label>
              <label>Proveedor<input value={expense.company} onChange={(e) => setExpense({ ...expense, company: e.target.value })} required /></label>
              <label>Monto (₲)<input inputMode="numeric" value={expense.amount} onChange={(e) => setExpense({ ...expense, amount: e.target.value })} required /></label>
              <button className="btn primary" type="submit"><Check size={15} /> Guardar gasto</button>
              <small>Queda pendiente de aprobación en el presupuesto de LUZZO; no sale de caja hasta que se apruebe y se pague.</small>
            </form>
          )}
        </section>
      )}

      {access.fin && (
        <section className="pgm-fin2" aria-label="Finanzas por moneda">
          <h2 className="pgm-fin2-head">Finanzas por moneda <small>no se suman · M = millones · toque un monto para verlo completo</small></h2>
          <table aria-label="Finanzas por moneda">
            <thead><tr><th scope="col"><span className="sr-only">Indicador</span></th>{sums.map((x) => <th key={x.currency} scope="col">{x.currency}<small>{x.contracts} contratos</small></th>)}</tr></thead>
            <tbody>
              {FIN_ROWS.map((r) => (
                <tr key={r.k} className={r.bad ? "bad" : ""}>
                  <th scope="row"><Link href={r.href}>{r.label}</Link></th>
                  {sums.map((x) => <td key={x.currency}>{r.bad && !r.v(x) ? <span className="pgm-amt ok">Sin atrasos</span> : <TapAmount n={r.v(x)} c={x.currency} />}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="pgm-note">Cuotas del mes: lo que vence en {date(DEMO_DATE).split(" ")[1]} y cuánto de eso ya se pagó (aunque se haya pagado antes).</p>
        </section>
      )}

      {access.fin && (
        <section className="pgm-chart">
          <button type="button" className="pgm-chart-btn" aria-expanded={chartOpen} onClick={() => setChartOpen(!chartOpen)}>
            <BarChart3 size={17} /> <span>Cobranza mensual</span> <ChevronDown size={16} className="chev" />
          </button>
          {chartOpen && series && (
            <div className="pgm-chart-body">
              <div className="pg-seg" role="group" aria-label="Moneda del gráfico">
                {CURRENCIES.map((c) => <button key={c} type="button" aria-pressed={chartCur === c} className={chartCur === c ? "on" : ""} onClick={() => setChartCur(c)}>{c}</button>)}
              </div>
              <CollectionChart points={series.points} currency={chartCur} compact />
              {series.overdue > 0 && <p className="pgm-note">Vencido no incluido: {moneyIn(series.overdue, chartCur)}.</p>}
            </div>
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

      <nav className="pgm-short" aria-label="Accesos directos">
        <Link href="/unidades" onClick={() => setProject("luzzo")}><FilePlus2 size={18} /><span>Venta</span></Link>
        <Link href="/clientes"><UsersRound size={18} /><span>Clientes</span></Link>
        <Link href="/impuestos"><Percent size={18} /><span>Impuestos</span></Link>
        <Link href="/vehiculos"><Truck size={18} /><span>Vehículos</span></Link>
      </nav>

      {access.building && (
        <Link href="/edificios" className="pgm-sim">
          <Building2 size={18} />
          <span><b>Edificios · escenario futuro</b><small>Simulación: {bs.morosos} unidades con expensas vencidas · {bs.openOrders} órdenes abiertas · avisos aparte</small></span>
          <ChevronRight size={16} />
        </Link>
      )}
    </div>
  );
}
