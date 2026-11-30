"use client";
import { useDueActions } from "./due-actions";
import { dayDiff } from "@/lib/vencimientos";
// Panel general (escritorio) de Grupo Capitel Urbano. Todas las cifras salen de lib/panel.ts, que reutiliza los
// motores existentes (financialReport, summary, paymentRows, dueItems, budgetReport, salesReport). USD y PYG se
// muestran en filas separadas y nunca se suman. La fecha es la del escenario de la demo, no la de hoy.
import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Wallet, FilePlus2, ReceiptText, CalendarDays, Building2, HardHat, ClipboardCheck, ChevronRight } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { useViewer } from "../security/use-viewer";
import { CURRENCIES, type Currency } from "@/lib/currency";
import { date, moneyIn } from "@/lib/data";
import { buildingSummary, seedBuildings } from "@/lib/buildings";
import { DEMO_DATE, WINDOWS, amountParts, currencySummary, collectionSeries, dueBoard, dueKind, projectStatus, type DueWindow } from "@/lib/panel";
import type { DueItem } from "@/lib/vencimientos";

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
  const { state, currency, setCurrency, setProject } = useApp();
  const access = usePanelAccess();
  const sums = useMemo(() => CURRENCIES.map((c) => currencySummary(state, c)), [state]);
  const viewer = useViewer();
  const board = useMemo(() => dueBoard(state, { viewer, project: "all" }), [state, viewer]);
  const luzzo = useMemo(() => projectStatus(state), [state]);
  const [chartCur, setChartCur] = useState<Currency>(currency);
  const series = useMemo(() => collectionSeries(state, chartCur), [state, chartCur]);
  const b = state.buildings ?? seedBuildings;
  const bs = buildingSummary(b, b.buildings[0].id);
  const go = (c: Currency) => () => setCurrency(c);

  return (
    <div className="pg">
      <header className="pg-head">
        <div>
          <h1>Panel general</h1>
          <p>
            Grupo Capitel Urbano · <span className="pg-demo-date">Fecha de la demo: {date(DEMO_DATE)}</span> · escenario fijo con datos de ejemplo
          </p>
        </div>
        <nav className="pg-actions" aria-label="Acciones rápidas">
          {access.collect && <Link className="pg-btn gold" href="/cobros"><Wallet size={16} /> Registrar cobro</Link>}
          <Link className="pg-btn" href="/unidades" onClick={() => setProject("luzzo")}><FilePlus2 size={16} /> Nueva venta</Link>
          {access.budget && <Link className="pg-btn" href="/presupuestos"><ReceiptText size={16} /> Registrar gasto</Link>}
          <Link className="pg-btn" href="/vencimientos"><CalendarDays size={16} /> Vencimientos</Link>
        </nav>
      </header>

      {access.fin ? (
        <section className="pg-fin" aria-label="Finanzas por moneda">
          <div className="pg-fin-head">
            <h2>Finanzas por moneda</h2>
            <small>Cada fila en su moneda · USD y PYG no se suman · M = millones</small>
          </div>
          <div className="pg-fin-table" role="table">
            <div className="pg-fin-row pg-fin-labels" role="row">
              <span role="columnheader">Moneda</span>
              <span role="columnheader">Contratado</span>
              <span role="columnheader">Cobrado</span>
              <span role="columnheader">Saldo por cobrar</span>
              <span role="columnheader">Vencido</span>
              <span role="columnheader">Cuotas de {MONTHS[Number(DEMO_DATE.slice(5, 7)) - 1]}.</span>
              <span role="columnheader">Caja y bancos</span>
            </div>
            {sums.map((x) => (
              <div className="pg-fin-row" role="row" key={x.currency}>
                <span role="cell" className="pg-cur"><b>{x.currency}</b><small>{x.contracts} contratos</small></span>
                <Link role="cell" data-l="Contratado" href="/contratos" onClick={go(x.currency)}><Amt n={x.contracted} c={x.currency} /><small>precio de contratos firmados</small></Link>
                <Link role="cell" data-l="Cobrado" href="/cuentas-corrientes" onClick={go(x.currency)}>
                  <Amt n={x.collected} c={x.currency} />
                  <small>{x.contracted ? Math.round((x.collected / x.contracted) * 100) : 0} % del contratado</small>
                  <i className="pg-meter"><i style={{ width: `${x.contracted ? Math.min(100, (x.collected / x.contracted) * 100) : 0}%` }} /></i>
                </Link>
                <Link role="cell" data-l="Saldo por cobrar" href="/cuentas-corrientes" onClick={go(x.currency)}><Amt n={x.balance} c={x.currency} /><small>incluye saldo contra entrega</small></Link>
                <Link role="cell" data-l="Vencido" href="/cobros?estado=Vencida" onClick={go(x.currency)} className={x.overdue ? "bad" : ""}>
                  <b>{x.overdue ? moneyIn(x.overdue, x.currency) : "Sin atrasos"}</b>
                  <small>{x.overdue ? `${x.overdueCount} pagos · ${x.overdueClients} clientes` : "al " + dayMonth(DEMO_DATE)}</small>
                </Link>
                <Link role="cell" data-l="Cuotas del mes de la demo" href="/cobros" onClick={go(x.currency)}>
                  <Amt n={x.monthPaid} c={x.currency} />
                  <small>pagado de {moneyIn(x.monthExpected, x.currency)} que vence · falta {moneyIn(x.monthPending, x.currency)}</small>
                  <small className="pg-sub">Ingresos de caja del mes: {moneyIn(x.monthInflow, x.currency)} (incluye atrasos y adelantos)</small>
                </Link>
                <Link role="cell" data-l="Caja y bancos" href="/caja" onClick={go(x.currency)}><Amt n={x.cash} c={x.currency} /><small>saldo calculado de caja</small></Link>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <p className="pg-note">Los indicadores financieros de la empresa no están habilitados para su rol.</p>
      )}

      <DueBoardPanel board={board} access={access} />

      <div className="pg-grid">
        {access.fin && (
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
        {access.works && (
          <section className="pg-panel" aria-label="Pendientes de aprobación">
            <header><div><h2>Pendientes de aprobación</h2><small>Certificados y compras de LUZZO</small></div></header>
            <ul className="pg-list">
              {luzzo.pending.map((p) => (
                <li key={p.id}>
                  <Link href="/certificaciones">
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
        <section className="pg-panel pg-project" aria-label="Estado de LUZZO">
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
        </section>

        <div className="pg-side">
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

export function DueBoardPanel({ board, access, compactView = false }: { board: Board; access: Access; compactView?: boolean }) {
  const [w, setW] = useState<DueWindow>(board.windows.vencidos.items.length ? "vencidos" : "7");
  const cur = board.windows[w];
  const cobros = access.collect ? cur.cobros : [];
  const seePago = (d: DueItem) => dueKind(d) === "aviso" || (access.pay && access.dueCat(d.cat));
  const pagos = cur.pagos.filter(seePago);
  const pagoTotals = pagos.reduce<Partial<Record<Currency, number>>>((t, d) => (d.amount && d.currency ? { ...t, [d.currency]: (t[d.currency] ?? 0) + d.amount } : t), {});
  const da = useDueActions();
  const count = (id: DueWindow) => (access.collect ? board.windows[id].cobros.length : 0) + board.windows[id].pagos.filter(seePago).length;
  const max = compactView ? 3 : 5;
  const ver = WINDOWS.find((x) => x.id === w)!.bucket;
  return (
    <section className={`pg-panel pg-due ${compactView ? "compact" : ""}`} aria-label="Vencimientos">
      <header>
        <div><h2>Vencimientos</h2><small>Al {date(DEMO_DATE)} (fecha de la demo)</small></div>
        <Link className="pg-link" href={`/vencimientos?ver=${encodeURIComponent(ver)}`}>Ver todos <ChevronRight size={14} /></Link>
      </header>
      <div className="pg-tabs" role="tablist" aria-label="Período">
        {WINDOWS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-label={`${x.label} (${x.hint}): ${count(x.id)}`} aria-selected={w === x.id} className={`${w === x.id ? "on" : ""} ${x.id === "vencidos" && count(x.id) ? "bad" : ""}`} onClick={() => setW(x.id)}>
            <b>{count(x.id)}</b>
            <span>{x.label}</span>
            <small>{x.hint}</small>
          </button>
        ))}
      </div>
      <div className="pg-due-cols">
        {access.collect && <DueColumn title="A cobrar · clientes" items={cobros} totals={cur.cobroTotals} max={max} actions={da.actions} />}
        <DueColumn title={access.pay ? "A pagar · empresa" : "Recordatorios"} items={pagos} totals={pagoTotals} max={max} actions={da.actions} />
        {da.drawer}
      </div>
    </section>
  );
}

function DueColumn({ title, items, totals, max, actions }: { title: string; items: DueItem[]; totals: Partial<Record<Currency, number>>; max: number; actions: (d: DueItem) => React.ReactNode }) {
  return (
    <div className="pg-due-col">
      <div className="pg-due-title"><span>{title}</span><b>{totalsText(totals)}</b></div>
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
