"use client";
import { useDueActions } from "./due-actions";
import { dayDiff } from "@/lib/vencimientos";
// Panel general (escritorio) de Grupo Capitel Urbano. Todas las cifras salen de lib/panel.ts, que reutiliza los
// motores existentes (financialReport, summary, paymentRows, dueItems, budgetReport, salesReport). USD y PYG se
// muestran en filas separadas y nunca se suman. La fecha es la del escenario de la demo, no la de hoy.
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Wallet, FilePlus2, ReceiptText, CalendarDays, Building2, HardHat, ClipboardCheck, ChevronRight, Bell, Landmark, Truck, ShieldCheck, Percent } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { useViewer } from "../security/use-viewer";
import { CURRENCIES, curOf, type Currency } from "@/lib/currency";
import { date, moneyIn } from "@/lib/data";
import { buildingSummary, seedBuildings } from "@/lib/buildings";
import { DEMO_DATE, WINDOWS, withView, amountParts, currencySummary, collectionSeries, dueBoard, projectStatus, type DueWindow } from "@/lib/panel";
import { totalsByCurrency, type DueItem } from "@/lib/vencimientos";
import { accountBalances, requestList, requestStatus, requestRemaining } from "@/lib/enterprise";
import { hubHref, visibleProjects } from "@/lib/catalog";
import { Drawer } from "../enterprise/shared";
import PaymentForm from "../collections/payment-form";
import SaleWizard from "../sales/sale-wizard";
import { ExpenseForm } from "../treasury/project-budget";

/** Monto abreviado en millones ("M" = millones; nunca "mil M"). */
export const short = (n: number, c: Currency) => amountParts(n, c).short;
/** Monto abreviado con su valor completo siempre visible debajo (no depende del cursor). */
export function Amt({ n, c, as = "b" }: { n: number; c: Currency; as?: "b" | "dd" }) {
  const a = amountParts(n, c);
  const Tag = as;
  return (
    <>
      <Tag title={a.full}>{a.short}</Tag>
      {a.abbreviated && <span className="pg-full">{a.full}</span>}
    </>
  );
}
export const dayMonth = (iso: string) => date(iso).replace(/ \d{4}$/, "");
export const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
export const monthLabel = (ym: string) => `${MONTHS[Number(ym.slice(5)) - 1]}${ym.endsWith("-01") ? ` ${ym.slice(2, 4)}` : ""}`;
export const totalsText = (t: Partial<Record<Currency, number>>) =>
  CURRENCIES.filter((c) => t[c]).map((c) => moneyIn(t[c]!, c)).join(" · ") || "—";

export function usePanelAccess() {
  const auth = useAuthOptional();
  const can = (m: Parameters<NonNullable<typeof auth>["can"]>[0]) => !auth || auth.can(m, "view");
  return {
    /** Finanzas de la empresa (caja) y de clientes (cobranzas): ambos permisos. */
    fin: can("finans") && can("tahsilat"),
    collect: can("tahsilat"),
    /** Pagos de la empresa: cada categoría según su propio permiso. */
    pay: can("finans") || can("hakedis") || can("impuesto") || can("arac"),
    dueCat: (cat: string) =>
      cat === "Impuestos" ? can("impuesto") : cat.startsWith("Vehículos") ? can("arac") : cat === "Proveedores" ? can("hakedis") || can("finans") : true,
    works: can("hakedis"),
    budget: can("presupuesto"),
    building: can("edificio"),
  };
}

export default function CapitelHome() {
  const { state, currency, setCurrency, setProject, today: currentDay } = useApp();
  const auth = useAuthOptional();
  const access = usePanelAccess();
  const viewer = useViewer();
  const can = (module: Parameters<NonNullable<typeof auth>["can"]>[0], level: "view" | "edit" = "view") => !auth || auth.can(module, level);
  const permittedProjects = viewer?.projects ?? [];
  const projectOptions = visibleProjects().filter((p) => !permittedProjects.length || permittedProjects.includes(p.id));
  const scopes = permittedProjects.length ? projectOptions.map((p) => p.id) : ["all"];
  const board = useMemo(() => dueBoard(state, { viewer, project: "all" }), [state, viewer, currentDay]);
  const [chartCur, setChartCur] = useState<Currency>(currency);
  const [operation, setOperation] = useState<"collect" | "pay" | "sell" | "expense" | null>(null);
  const [expenseProject, setExpenseProject] = useState("");
  const da = useDueActions();
  const series = useMemo(() => collectionSeries(state, chartCur), [state, chartCur, currentDay]);
  const b = state.buildings ?? seedBuildings;
  const bs = buildingSummary(b, b.buildings[0].id);
  const luzzo = useMemo(() => projectStatus(state), [state, currentDay]);
  const seesLuzzo = projectOptions.some((p) => p.id === "luzzo");
  const go = (c: Currency) => () => setCurrency(c);
  const balances = access.fin ? accountBalances(state) : [];
  const authorizedDebts = can("hakedis") ? withView(null, () => requestList(state)
    .filter((r) => (!permittedProjects.length || permittedProjects.includes(r.project)) && requestStatus(state, r) === "Aprobado")
    .map((r) => ({ currency: curOf(r, "PYG"), amount: requestRemaining(state, r) }))) : [];
  const sums = access.collect ? CURRENCIES.map((c) => {
    const totals = scopes.map((id) => currencySummary(state, c, id));
    return {
      currency: c,
      cash: balances.filter((a) => a.account.currency === c && !a.account.archived).reduce((n, a) => n + a.balance, 0),
      balance: totals.reduce((n, x) => n + x.balance, 0),
      overdue: totals.reduce((n, x) => n + x.overdue, 0),
      monthInflow: totals.reduce((n, x) => n + x.monthInflow, 0),
    };
  }) : CURRENCIES.map((c) => ({currency: c, cash: 0, balance: 0, overdue: 0, monthInflow: 0}));
  const showCash = access.fin && !permittedProjects.length;
  const dueSoon = [...board.windows.hoy.items, ...board.windows["7"].items, ...board.windows["30"].items].sort((a, b) => a.due.localeCompare(b.due));
  const payOptions = [...board.windows.vencidos.items, ...dueSoon].filter((item) => da.companyPay(item));
  const today = board.windows.hoy.items;
  const obligations = [
    { label: "Impuestos", icon: Percent, route: "/impuestos", allowed: can("impuesto"), match: (d: DueItem) => d.cat === "Impuestos" },
    { label: "Vehículos", icon: Truck, route: "/vehiculos", allowed: can("arac"), match: (d: DueItem) => d.cat.startsWith("Vehículos") && d.cat !== "Vehículos · seguro" },
    { label: "Seguros", icon: ShieldCheck, route: "/vehiculos", allowed: can("arac"), match: (d: DueItem) => d.cat === "Vehículos · seguro" },
  ].filter((entry) => entry.allowed);
  const close = () => setOperation(null);

  return (
    <div className="pg pg-overview">
      <header className="pg-head">
        <div><h1>Panel general</h1><p><span>Fecha de la demo</span> · {date(DEMO_DATE)}</p></div>
        <nav className="pg-actions" aria-label="Acciones rápidas">
          {can("tahsilat", "edit") && <button className="pg-btn gold" onClick={() => setOperation("collect")}><Wallet size={16} /> Registrar cobro</button>}
          {payOptions.length > 0 && <button className="pg-btn" onClick={() => setOperation("pay")}><Landmark size={16} /> Registrar pago</button>}
          {can("satis", "edit") && <button className="pg-btn" onClick={() => setOperation("sell")}><FilePlus2 size={16} /> Nueva venta</button>}
          {can("presupuesto", "edit") && projectOptions.length > 0 && <button className="pg-btn" onClick={() => {
            setExpenseProject((p) => projectOptions.some((option) => option.id === p) ? p : projectOptions[0].id);
            setOperation("expense");
          }}><ReceiptText size={16} /> Registrar gasto</button>}
          {can("takvim") && <Link className="pg-btn" href="/vencimientos"><Bell size={16} /> Vencimientos</Link>}
        </nav>
      </header>

      {(showCash || access.collect || can("hakedis")) && (
        <section className="pg-fin pg-balances" aria-label="Finanzas por moneda">
          <header className="pg-fin-head"><h2><Landmark size={18} /> Finanzas por moneda</h2><small>USD y PYG por separado</small></header>
          <div className="pg-balance-grid">
            {[
              ...(showCash ? [{ label: "Caja y bancos", href: "/caja", get: (x: typeof sums[number]) => x.cash }] : []),
              ...(access.collect ? [{ label: "Cartera por cobrar", href: "/cuentas-corrientes", get: (x: typeof sums[number]) => x.balance }] : []),
              ...(can("hakedis") ? [{ label: "Deuda aprobada a proveedores", href: "/proveedores", get: (x: typeof sums[number]) => authorizedDebts.filter((r) => r.currency === x.currency).reduce((n, r) => n + r.amount, 0) }] : []),
              ...(access.collect ? [{ label: "Cobros vencidos", href: "/cobros?estado=Vencida", get: (x: typeof sums[number]) => x.overdue, late: true }] : []),
            ].map((metric) => <div key={metric.label} className={metric.late ? "pg-balance-late" : ""}>
              <h3>{metric.label}</h3>
              {sums.map((row) => <Link key={row.currency} href={metric.href} onClick={go(row.currency)}><span>{row.currency}</span><b>{moneyIn(metric.get(row), row.currency)}</b></Link>)}
            </div>)}
          </div>
          {access.collect && <div className="pg-balance-month"><span>Cobrado este mes</span>{sums.map((row) => <Link key={row.currency} href="/cobros" onClick={go(row.currency)}>{moneyIn(row.monthInflow, row.currency)}</Link>)}</div>}
        </section>
      )}

      <div className="pg-agenda">
        <div className="pg-agenda-side">
        <section className="pg-panel pg-today">
          <header><h2><CalendarDays size={18} /> Para hoy</h2>{can("takvim") && <Link className="pg-link" href="/vencimientos/?ver=Hoy">Ver todos <ChevronRight size={14} /></Link>}</header>
          <DueColumn items={today} title="Tareas del día" totals={{}} max={4} actions={da.actions} />
          {board.windows.vencidos.items.length > 0 && can("takvim") && <Link className="pg-late-strip" href="/vencimientos/?ver=Vencidos"><span><b>{board.windows.vencidos.items.length}</b> <span>Vencidos</span></span><ChevronRight size={16} /></Link>}
        </section>
      {obligations.length > 0 && <section className="pg-obligations" aria-label="Próximas obligaciones">
        {obligations.map(({ label, icon: Icon, route, match }) => {
          const next = dueSoon.find(match);
          const overdue = board.windows.vencidos.items.filter(match).length;
          return <Link key={label} className="pg-panel" href={next?.href ?? route}><Icon size={19} /><span><b>{label}</b><small>{next ? <>{dayMonth(next.due)} · <span>{next.title}</span></> : "Sin vencimientos próximos"}</small>
            {overdue > 0 && <small className="pg-obligation-late">{overdue} <span>Vencidos</span></small>}</span><ChevronRight size={15} /></Link>;
        })}
      </section>}
        {seesLuzzo && <Link href="/luzzo" onClick={() => setProject("luzzo")} className="pg-panel pg-project-peek">
          <img src="/images/capitel/fachada-hum-1.webp" alt="" />
          <span><b>LUZZO</b><small><span>Avance de obra</span> · {luzzo.progress.value === null ? "—" : `${luzzo.progress.value} %`}</small></span>
          <ChevronRight size={16} />
        </Link>}
        </div>
        <DueBoardPanel board={board} access={access} compactView allowCalendar={can("takvim")} />
      </div>

      {operation === "collect" && can("tahsilat", "edit") && <Drawer open title="Registrar cobro" onClose={close}><PaymentForm onDone={close} /></Drawer>}
      {operation === "pay" && <Drawer open title="Registrar pago" onClose={close}>
        <DueColumn title="Pagos pendientes" items={payOptions} totals={{}} max={payOptions.length} actions={(d) => <button className="btn small primary" onClick={() => { close(); da.openCompanyPayment(d); }}>Pagar</button>} />
      </Drawer>}
      {operation === "sell" && can("satis", "edit") && <Drawer open wide title="Nueva venta" onClose={close}><SaleWizard start={{}} onCancel={close} onDone={close} /></Drawer>}
      {operation === "expense" && can("presupuesto", "edit") && <Drawer open title="Registrar gasto de obra" onClose={close}>
        {projectOptions.length > 1 && <label className="pg-expense-project">Proyecto<select value={expenseProject} onChange={(e) => setExpenseProject(e.target.value)}>{projectOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        {expenseProject && <ExpenseForm key={expenseProject} project={expenseProject} onDone={close} />}
      </Drawer>}
      {da.drawer}

      <div className="pg-grid">
        {showCash && (
          <section className="pg-panel pg-chart" aria-label="Cobranza mensual">
            <header>
              <div>
                <h2>Cobranza mensual</h2>
                <small>Cobrado en los últimos 6 meses y pendiente en los próximos 6 · {chartCur}</small>
              </div>
              <div className="pg-seg" role="group" aria-label="Moneda del gráfico">
                {CURRENCIES.map((c) => (
                  <button key={c} type="button" aria-pressed={chartCur === c} className={chartCur === c ? "on" : ""} onClick={() => setChartCur(c)}>{c}</button>
                ))}
              </div>
            </header>
            <CollectionChart points={series.points} currency={chartCur} />
            <p className="pg-foot">
              Cobrado: ingresos registrados por mes (los cobros anulados se descuentan en el mes de la anulación). Pendiente: saldo de cuotas y anticipos con vencimiento en el mes, desde la fecha de la demo.
              {series.overdue > 0 && <> Vencido no incluido: <b>{moneyIn(series.overdue, chartCur)}</b>.</>}
            </p>
          </section>
        )}
        {access.works && seesLuzzo && (
          <section className="pg-panel" aria-label="Pendientes de aprobación">
            <header><div><h2>Pendientes de aprobación</h2><small>Certificados y compras de LUZZO</small></div></header>
            <ul className="pg-list">
              {luzzo.pending.map((p) => (
                <li key={p.id}>
                  <Link href={`/certificaciones/?abrir=request:${encodeURIComponent(p.id)}`}>
                    <span className="pg-chip">{p.type === "Certificado de obra" ? "Cert." : "Compra"}</span>
                    <span><b>{p.id} · {p.company}</b></span>
                    <em>{moneyIn(p.amount, p.currency)}</em>
                  </Link>
                </li>
              ))}
              {luzzo.pending.length === 0 && <li className="pg-empty">No hay solicitudes pendientes.</li>}
            </ul>
          </section>
        )}
      </div>

      <div className="pg-grid pg-grid-b">
        {seesLuzzo && <section className="pg-panel pg-project" aria-label="Estado de LUZZO">
          <Link href="/luzzo" className="pg-project-img" onClick={() => setProject("luzzo")} aria-label="Abrir el centro del proyecto LUZZO">
            <img src="/images/capitel/fachada-hum-1.webp" alt="LUZZO · imagen oficial" loading="lazy" />
            <span>Imagen oficial</span>
          </Link>
          <div className="pg-project-body">
            <header>
              <img className="pg-luzzo" src="/images/capitel/luzzo-logo.png" alt="LUZZO" />
              <span className="pg-tag">En obra · entrega a confirmar</span>
            </header>
            <div className="pg-stock" role="img" aria-label={`Vendidas ${luzzo.stock.sold}, reservadas o en firma ${luzzo.stock.reserved}, disponibles ${luzzo.stock.available}, entregadas ${luzzo.stock.delivered}`}>
              <i className="so" style={{ flex: luzzo.stock.sold }} />
              <i className="de" style={{ flex: luzzo.stock.delivered }} />
              <i className="re" style={{ flex: luzzo.stock.reserved }} />
              <i className="av" style={{ flex: luzzo.stock.available }} />
            </div>
            <ul className="pg-stock-legend">
              <li><i className="so" /> Vendidas <b>{luzzo.stock.sold}</b></li>
              <li><i className="re" /> Reservadas / en firma <b>{luzzo.stock.reserved}</b></li>
              <li><i className="av" /> Disponibles <b>{luzzo.stock.available}</b></li>
              <li>Cocheras vinculadas <b>{luzzo.parking.linked} / {luzzo.parking.total}</b></li>
            </ul>
            <div className="pg-two">
              <div>
                <span className="pg-k"><HardHat size={14} /> Avance de obra</span>
                <b className="pg-big">{luzzo.progress.value ?? "—"} %</b>
                <small>Ponderado de {luzzo.progress.packages} rubros (pesos {luzzo.progress.weight} %)</small>
                <ul className="pg-packages">
                  {luzzo.packages.map((p) => (
                    <li key={p.id} title={`${p.name} · ${p.progress} % · peso ${p.weight} %`}>
                      <span>{p.name.split(" · ")[0]}</span>
                      <i className="pg-meter"><i style={{ width: `${p.progress}%` }} /></i>
                      <em>{p.progress} %</em>
                    </li>
                  ))}
                </ul>
              </div>
              {access.budget && (
                <div>
                  <span className="pg-k">Presupuesto de obra</span>
                  <b className="pg-big" title={amountParts(luzzo.budget.spent, "PYG").full}>{short(luzzo.budget.spent, "PYG")}</b>
                  <span className="pg-full">{amountParts(luzzo.budget.spent, "PYG").full}</span>
                  <small>ejecutado de {moneyIn(luzzo.budget.budget, "PYG")} ({Math.round(luzzo.budget.usedRate * 100)} %)</small>
                  <i className="pg-meter wide"><i style={{ width: `${Math.min(100, luzzo.budget.usedRate * 100)}%` }} /></i>
                  <small>Aprobado sin pagar: {moneyIn(luzzo.budget.committed, "PYG")}</small>
                </div>
              )}
            </div>
            <Link className="pg-btn dark" href="/luzzo" onClick={() => setProject("luzzo")}>Centro del proyecto LUZZO <ArrowRight size={15} /></Link>
          </div>
        </section>}

        <div className="pg-side">
          {projectOptions.some((p) => p.id !== "luzzo") && <section className="pg-panel pg-other-projects">
            <header><h2><Building2 size={17} /> Proyectos</h2></header>
            <ul className="pg-list">{projectOptions.filter((p) => p.id !== "luzzo").map((p) => {
              const data = projectStatus(state, p.id);
              return <li key={p.id}><Link href={hubHref(p.id)}><span><b>{p.name}</b><small>{p.status ?? "En planificación"}</small></span><em>{data.progress.value === null ? "—" : `${data.progress.value} %`}</em><ChevronRight size={15} /></Link></li>;
            })}</ul>
          </section>}
          {access.building && (
            <section className="pg-panel pg-sim" aria-label="Administración de edificios · escenario futuro">
              <header>
                <div><h2><Building2 size={16} /> Administración de edificios</h2><small>Escenario futuro simulado · LUZZO aún no fue entregado</small></div>
              </header>
              <ul className="pg-sim-facts">
                <li><b>{bs.units}</b><span>unidades simuladas</span></li>
                <li><b>{bs.morosos}</b><span>con expensas vencidas</span></li>
                <li><b>{bs.openOrders}</b><span>órdenes abiertas</span></li>
              </ul>
              <p>Expensas y gastos del consorcio quedan fuera de las finanzas de la constructora. {board.building.overdue + board.building.next30} vencimientos del edificio se ven solo en ese espacio.</p>
              <Link className="pg-btn" href="/edificios">Abrir el espacio Edificios <ArrowRight size={15} /></Link>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

type Board = ReturnType<typeof dueBoard>;
type Access = ReturnType<typeof usePanelAccess>;

export function DueBoardPanel({ board, access, compactView = false, allowCalendar = true }: { board: Board; access: Access; compactView?: boolean; allowCalendar?: boolean }) {
  const [w, setW] = useState<DueWindow>("7");
  const cur = board.windows[w];
  const cobros = access.collect ? cur.cobros : [];
  const pagos = cur.pagos.filter((d) => access.pay && access.dueCat(d.cat));
  const reminders = cur.items.filter((d) => !cur.cobros.includes(d) && !cur.pagos.includes(d));
  const da = useDueActions();
  const count = (id: DueWindow) => board.windows[id].items.length;
  const max = compactView ? 2 : 5;
  const ver = WINDOWS.find((x) => x.id === w)!.bucket;
  return (
    <section className={`pg-panel pg-due ${compactView ? "compact" : ""}`} aria-label="Vencimientos">
      <header>
        <h2><CalendarDays size={18} /> Próximos vencimientos</h2>
        {allowCalendar && <Link className="pg-link" href={`/vencimientos?ver=${encodeURIComponent(ver)}`}>Ver todos <ChevronRight size={14} /></Link>}
      </header>
      <div className="pg-tabs" role="tablist" aria-label="Período">
        {WINDOWS.filter((x) => x.id !== "hoy").map((x) => (
          <button key={x.id} type="button" role="tab" aria-label={`${x.label} (${x.hint}): ${count(x.id)}`} aria-selected={w === x.id} className={`${w === x.id ? "on" : ""} ${x.id === "vencidos" && count(x.id) ? "bad" : ""}`} onClick={() => setW(x.id)}>
            <b>{count(x.id)}</b>
            <span>{x.label}</span>
          </button>
        ))}
      </div>
      <div className="pg-due-cols">
        {access.collect && <DueColumn title="A cobrar · clientes" items={cobros} totals={cur.cobroTotals} max={max} actions={da.actions} />}
        <DueColumn title={access.pay ? "A pagar · empresa" : "Recordatorios"} items={pagos} totals={totalsByCurrency(pagos)} max={max} actions={da.actions} />
        {da.drawer}
      </div>
      {reminders.length > 0 && <DueColumn title="Recordatorios" items={reminders} totals={{}} max={2} actions={da.actions} />}
    </section>
  );
}

function DueColumn({ title, items, totals, max, actions }: { title: string; items: DueItem[]; totals: Partial<Record<Currency, number>>; max: number; actions: (d: DueItem) => React.ReactNode }) {
  return (
    <div className="pg-due-col">
      <div className="pg-due-title"><span>{title}</span>{Object.keys(totals).length > 0 && <b>{totalsText(totals)}</b>}</div>
      <ul className="pg-list">
        {items.slice(0, max).map((d) => (
          <li key={d.id} className="pg-due-li">
            <Link href={d.href}>
              <span className={`pg-date ${d.due < DEMO_DATE ? "bad" : ""}`}>{dayMonth(d.due)}</span>
              <span><b title={d.title}>{d.title}</b><small>{d.contractId ? `${d.detail.split(" · ")[0]}${d.due < DEMO_DATE ? ` · ${dayDiff(d.due) * -1} días de atraso` : ""}` : d.cat}</small></span>
              {d.amount && d.currency ? <em>{moneyIn(d.amount, d.currency)}</em> : <em className="muted">—</em>}
            </Link>
            {actions(d)}
          </li>
        ))}
        {items.length === 0 && <li className="pg-empty">Nada en este período.</li>}
        {items.length > max && <li className="pg-more">y {items.length - max} más</li>}
      </ul>
    </div>
  );
}

/** Barras mensuales: cobrado (sólido) y pendiente (dorado rayado). Sin librerías; escala desde 0. */
export function CollectionChart({ points, currency, compact = false }: { points: { month: string; actual: number | null; expected: number | null; current: boolean }[]; currency: Currency; compact?: boolean }) {
  const W = compact ? 360 : 640, H = compact ? 200 : 220, top = 14, bottom = 26, left = compact ? 46 : 64;
  const max = Math.max(1, ...points.map((p) => (p.actual ?? 0) + (p.expected ?? 0)));
  const step = niceStep(max / 3);
  const ceil = step * Math.ceil(max / step);
  const y = (v: number) => top + (H - top - bottom) * (1 - v / ceil);
  const bw = (W - left - 8) / points.length;
  const [hover, setHover] = useState<number | null>(null);
  const h = hover !== null ? points[hover] : null;
  return (
    <div className="pg-chart-box">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Cobranza mensual en ${currency}`} className={compact ? "compact" : ""}>
        <defs>
          <pattern id="pg-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#f3ead4" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#c6a14b" strokeWidth="2.4" />
          </pattern>
        </defs>
        {[0, 1, 2, 3].map((k) => k * step <= ceil && (
          <g key={k}>
            <line x1={left} x2={W} y1={y(k * step)} y2={y(k * step)} className="pg-grid-line" />
            <text x={left - 8} y={y(k * step) + 4} textAnchor="end" className="pg-axis">{short(k * step, currency).replace("US$ ", "").replace("₲ ", "")}</text>
          </g>
        ))}
        {points.map((p, i) => {
          const x = left + i * bw + bw * 0.18, w = bw * 0.64;
          const a = p.actual ?? 0, e = p.expected ?? 0;
          return (
            <g key={p.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(hover === i ? null : i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${monthLabel(p.month)}: cobrado ${p.actual !== null ? moneyIn(a, currency) : "—"}, pendiente ${p.expected !== null ? moneyIn(e, currency) : "—"}`}>
              <rect x={left + i * bw} y={top} width={bw} height={H - top - bottom} className={`pg-hit ${hover === i ? "on" : ""}`} />
              {a > 0 && <rect x={x} y={y(a)} width={w} height={y(0) - y(a)} rx="2" className="pg-bar-actual" />}
              {e > 0 && <rect x={x} y={y(a + e)} width={w} height={y(a) - y(a + e)} rx="2" fill="url(#pg-hatch)" className="pg-bar-expected" />}
              <text x={left + i * bw + bw / 2} y={H - 8} textAnchor="middle" className={`pg-axis ${p.current ? "cur" : ""}`}>{compact ? monthLabel(p.month).slice(0, 3) : monthLabel(p.month)}</text>
            </g>
          );
        })}
        {(() => {
          const i = points.findIndex((p) => p.current);
          const x = left + i * bw + bw;
          return i >= 0 ? <line x1={x} x2={x} y1={top} y2={H - bottom} className="pg-today" /> : null;
        })()}
      </svg>
      <div className="pg-chart-legend">
        <span><i className="actual" /> Cobrado</span>
        <span><i className="expected" /> Pendiente de cobro</span>
        <span className="pg-chart-read">{h ? `${monthLabel(h.month)}: ${h.actual !== null ? `cobrado ${moneyIn(h.actual, currency)}` : ""}${h.actual !== null && h.expected !== null ? " · " : ""}${h.expected !== null ? `pendiente ${moneyIn(h.expected, currency)}` : ""}` : "Toque o pase el cursor sobre un mes para ver el detalle"}</span>
      </div>
    </div>
  );
}
function niceStep(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1))));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
