"use client";
// Panel general (escritorio) de Grupo Capitel Urbano. Todos los montos salen del mismo motor e informes
// (financialReport / salesReport, paymentRows, vencimientos) y se calculan EN LA MONEDA ELEGIDA.
// Las monedas no se suman; la equivalencia solo usa el tipo de cambio de referencia definido por el usuario.
import Link from "next/link";
import { ArrowRight, FilePlus2, Wallet, CalendarDays, Building, Info, CircleAlert, MapPin } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { Badge, Panel } from "../enterprise/shared";
import { SNAPSHOT, pname, paymentRows, customerList, allCustomers, activeReceipts, installmentList, projectProgress } from "@/lib/enterprise";
import { financialReport, salesReport } from "@/lib/reports";
import { PORTFOLIO, COMPANY } from "@/lib/portfolio";
import { money, compact, date, moneyIn } from "@/lib/data";
import { unitShort, units } from "@/lib/units";
import { CURRENCIES, CURRENCY_LABEL, DEFAULT_FX, toPyg, toUsd } from "@/lib/currency";
import { isDelivered } from "@/lib/aftersales";
import { dueItems, dueSummary } from "@/lib/vencimientos";
import { buildingSummary, seedBuildings } from "@/lib/buildings";
import { inCurrency } from "./use-in-currency";

const MONTH_END = "2026-11-30";

export default function CapitelHome() {
  const { state, currency, setCurrency, setProject } = useApp();
  const auth = useAuthOptional();
  const showFin = !auth || auth.can("finans", "view");
  const fx = state.fx ?? DEFAULT_FX;

  // ---- Moneda elegida ----
  const fin = financialReport(state, { project: "all" });
  const rows = paymentRows(state);
  const people = new Map(customerList(state).map((c) => [c.id, c]));
  const open = rows.filter((r) => r.remaining > 0);
  const overdue = open.filter((r) => r.due < SNAPSHOT).sort((a, b) => a.due.localeCompare(b.due));
  const thisMonth = open.filter((r) => r.due >= SNAPSHOT && r.due <= MONTH_END);
  const sumOf = (xs: { remaining: number }[]) => xs.reduce((a, r) => a + r.remaining, 0);
  const insById = new Map(installmentList(state).map((i) => [i.id, i]));
  const recent = [
    ...activeReceipts(state)
      .filter((r) => insById.has(r.installmentId))
      .map((r) => ({ id: r.id, date: r.date, amount: r.amount, who: insById.get(r.installmentId)!.customerId, what: insById.get(r.installmentId)!.kind === "Pago intermedio" ? "Pago intermedio" : "Cobro de cuota" })),
    ...state.depositPayments.filter((d) => !d.reversal && people.has(d.customerId)).map((d) => ({ id: d.id, date: d.date, amount: d.amount, who: d.customerId, what: "Anticipo" })),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  // ---- Inventario físico (independiente de la moneda) ----
  const sold = allCustomers(state);
  const t = inCurrency(null, () => salesReport(state, { project: "luzzo" }).total);
  const delivered = sold.filter((c) => c.project === "luzzo" && isDelivered(state.aftersales, c.id)).length;
  const stock = { total: t.total, available: t.available, reserved: t.reserved + t.inSigning, sold: t.sold - delivered, delivered };
  const parking = units.filter((u) => u.project === "luzzo" && u.parking).length;

  // ---- Cartera por moneda (cada fila en su moneda) ----
  const byCur = CURRENCIES.map((c) =>
    inCurrency(c, () => {
      const f = financialReport(state, { project: "all" });
      const od = paymentRows(state).filter((r) => r.remaining > 0 && r.due < SNAPSHOT);
      return { c, contracts: customerList(state).length, contracted: f.contracted, collected: f.collected, balance: f.balance, overdue: od.reduce((a, r) => a + r.remaining, 0) };
    }),
  );

  const dues = dueSummary(dueItems(state));
  const b = state.buildings ?? seedBuildings;
  const bs = buildingSummary(b, b.buildings[0].id);
  const progress = projectProgress(state, "luzzo");
  const planned = PORTFOLIO.filter((p) => p.status === "En planificación");

  return (
    <div className="bg-home cu-home">
      <header className="bg-hero">
        <img className="bg-hero-img" src="/images/capitel/fachada-ok.webp" alt="Fachada de LUZZO (imagen oficial de Grupo Capitel Urbano)" />
        <div className="bg-hero-shade" />
        <div className="bg-hero-body">
          <span className="bg-eyebrow">{date(SNAPSHOT)} · Centro de Gestión Integral · Ciudad del Este</span>
          <h1>Grupo Capitel Urbano</h1>
          <p>
            Obra, ventas, cuotas, vencimientos y administración de edificios en un solo lugar. Datos publicados de LUZZO y
            fotos oficiales; ventas, cobros y finanzas son <b>datos de demostración</b>.
          </p>
          <nav className="bg-hero-actions" aria-label="Acciones rápidas">
            <Link className="btn primary" href="/unidades"><FilePlus2 size={15} /> Elegir unidad y vender</Link>
            <Link className="btn ghost-light" href="/cobros"><Wallet size={15} /> Registrar cobro</Link>
            <Link className="btn ghost-light" href="/vencimientos"><CalendarDays size={15} /> Vencimientos</Link>
            <Link className="btn ghost-light" href="/edificios"><Building size={15} /> Edificios</Link>
          </nav>
        </div>
        <span className="bg-img-tag">Imagen oficial · {COMPANY.web}</span>
      </header>

      <section className="bg-stock" aria-label="Inventario de LUZZO">
        <div className="bg-stock-lead">
          <b>{stock.total}</b>
          <span>Departamentos LUZZO<small>20 × 1 dorm. · 40 × 2 dorm. (publicado)</small></span>
        </div>
        <div className="bg-stock-lead">
          <b>{parking}</b>
          <span>Cocheras<small>numeración y asignación de ejemplo</small></span>
        </div>
        <div className="bg-stock-bar">
          <div className="bg-bar" role="img" aria-label={`Disponibles ${stock.available}, reservadas ${stock.reserved}, vendidas ${stock.sold}, entregadas ${stock.delivered}`}>
            <i className="s-av" style={{ flex: stock.available }} />
            <i className="s-re" style={{ flex: stock.reserved }} />
            <i className="s-so" style={{ flex: stock.sold }} />
            <i className="s-de" style={{ flex: stock.delivered }} />
          </div>
          <ul>
            <li><i className="s-av" /> Disponibles <b>{stock.available}</b></li>
            <li><i className="s-re" /> Reservadas / en firma <b>{stock.reserved}</b></li>
            <li><i className="s-so" /> Vendidas <b>{stock.sold}</b></li>
            <li><i className="s-de" /> Entregadas <b>{stock.delivered}</b></li>
          </ul>
        </div>
      </section>

      {!showFin && <p className="sec-info">Los indicadores financieros de la empresa están ocultos para su rol. Las pantallas permitidas aparecen en el menú.</p>}
      {showFin && (
        <>
          <div className="bg-cur-note">
            <Info size={14} /> Montos calculados con contratos en <b>{CURRENCY_LABEL[currency]}</b>. La otra moneda no se suma: cámbiela en la barra superior.
          </div>
          <section className="bg-kpis">
            <Link href="/contratos" className="bg-kpi"><span>Total contratado</span><b>{compact(fin.contracted)}</b><small>{people.size} contratos · {currency}</small></Link>
            <Link href="/cobros" className="bg-kpi pos"><span>Cobrado</span><b>{compact(fin.collected)}</b><small>{Math.round(fin.collectionRate * 100)} % del contratado</small><div className="progress"><i style={{ width: `${fin.collectionRate * 100}%` }} /></div></Link>
            <Link href="/cuentas-corrientes" className="bg-kpi"><span>Saldo por cobrar</span><b>{compact(fin.balance)}</b><small>incluye saldo contra entrega</small></Link>
            <Link href="/cobros" className="bg-kpi"><span>Esperado este mes</span><b>{money(sumOf(thisMonth))}</b><small>{thisMonth.length} pagos · 15–30 nov</small></Link>
            <Link href="/cobros?estado=Vencida" className="bg-kpi danger"><span>Cuotas vencidas</span><b>{money(sumOf(overdue))}</b><small>{new Set(overdue.map((r) => r.customerId)).size} clientes · {overdue.length} pagos</small></Link>
          </section>
        </>
      )}

      <div className="bg-row">
        <Panel title="Centro de Vencimientos" subtitle="Cuotas, impuestos, vehículos, proveedores, contratos y edificio" className="cu-due-mini">
          <div className="cu-due-counts">
            <Link href="/vencimientos?ver=Vencidos" className="bad"><b>{dues.overdue.length}</b><span>Vencidos</span></Link>
            <Link href="/vencimientos?ver=Hoy"><b>{dues.today.length}</b><span>Hoy</span></Link>
            <Link href="/vencimientos?ver=Próximos 7 días"><b>{dues.week.length}</b><span>Próximos 7 días</span></Link>
            <Link href="/vencimientos?ver=Próximos 30 días"><b>{dues.month.length}</b><span>Próximos 30 días</span></Link>
          </div>
          <ul className="fh-list">
            {[...dues.overdue, ...dues.today, ...dues.week].slice(0, 6).map((d) => (
              <li key={d.id}>
                <span className={`fh-date ${d.due < SNAPSHOT ? "red" : ""}`}>{date(d.due).replace(/ \d{4}$/, "")}</span>
                <span><b>{d.title}</b><small>{d.cat} · {d.owner}</small></span>
                {d.amount && d.currency ? <em>{moneyIn(d.amount, d.currency)}</em> : <em>—</em>}
              </li>
            ))}
          </ul>
          <Link className="e-text-link" href="/vencimientos">Abrir el Centro de Vencimientos <ArrowRight size={14} /></Link>
        </Panel>
        {showFin && (
          <Panel title="Cartera por moneda" subtitle="Cada fila en su propia moneda · no se suman">
            <div className="e-table-wrap">
              <table className="bg-cur-table">
                <thead><tr><th>Moneda</th><th className="numeric">Contratado</th><th className="numeric">Cobrado</th><th className="numeric">Saldo</th><th className="numeric">Vencido</th></tr></thead>
                <tbody>
                  {byCur.map((r) => (
                    <tr key={r.c} className={r.c === currency ? "on" : ""}>
                      <td><button type="button" className="e-text-link" onClick={() => setCurrency(r.c)}>{r.c}</button><small>{r.contracts} contratos</small></td>
                      <td className="numeric">{moneyIn(r.contracted, r.c)}</td>
                      <td className="numeric">{moneyIn(r.collected, r.c)}</td>
                      <td className="numeric">{moneyIn(r.balance, r.c)}<small>≈ {r.c === "USD" ? moneyIn(Math.round(toPyg(r.balance, r.c, fx)), "PYG") : moneyIn(Math.round(toUsd(r.balance, r.c, fx)), "USD")}</small></td>
                      <td className="numeric">{r.overdue ? <em className="neg">{moneyIn(r.overdue, r.c)}</em> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="fc-note">≈ equivalencia informativa con el tipo de cambio de referencia del {date(fx.date)}: 1 USD = ₲ {fx.PYG.toLocaleString("es-PY")} (se cambia en Configuración; no hay cotización automática).</p>
          </Panel>
        )}
      </div>

      <section className="bg-projects cu-projects">
        <article className="bg-pcard">
          <div className="bg-pcard-img">
            <img src="/images/capitel/fachada-hum-1.webp" alt="LUZZO al atardecer (imagen oficial)" loading="lazy" />
            <span className="bg-img-tag">Imagen oficial</span>
          </div>
          <div className="bg-pcard-body">
            <header>
              <img className="cu-luzzo-logo" src="/images/capitel/luzzo-logo.png" alt="LUZZO" />
              <Badge tone="info">En obra · venta en pozo</Badge>
            </header>
            <p><MapPin size={13} /> Calle José Bozzano, Barrio Boquerón · 13 niveles · 60 departamentos · 60 cocheras</p>
            <div className="bg-bar small" aria-hidden>
              <i className="s-av" style={{ flex: stock.available }} /><i className="s-re" style={{ flex: stock.reserved }} /><i className="s-so" style={{ flex: stock.sold }} /><i className="s-de" style={{ flex: stock.delivered }} />
            </div>
            <small className="muted">{stock.available} disponibles · {stock.reserved} reservadas/en firma · {stock.sold} vendidas · avance de obra {progress} % (ejemplo) · entrega a confirmar</small>
            <div className="bg-pcard-actions">
              <Link className="btn primary" href="/luzzo" onClick={() => setProject("luzzo")}>Centro del proyecto <ArrowRight size={14} /></Link>
              <Link className="btn" href="/unidades" onClick={() => setProject("luzzo")}>Departamentos y cocheras</Link>
            </div>
          </div>
        </article>
        <div className="cu-planned">
          {planned.map((p) => (
            <article key={p.id}>
              <Badge tone="neutral">{p.status}</Badge>
              <b>{p.name}</b>
              <small>{p.kind}. {p.facts}</small>
            </article>
          ))}
          <p className="fc-note">Los proyectos 2027 y 2028 se cargarán cuando la empresa defina nombre, terreno y tipologías (Proyectos › Agregar proyecto).</p>
        </div>
      </section>

      <section className="bg-bottom">
        {showFin && (
          <Panel title="Cuotas vencidas" subtitle={`${currency} · fecha del escenario ${date(SNAPSHOT)}`}>
            <ul className="fh-list">
              {overdue.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <span className="fh-date red">{-r.days} d</span>
                  <span><b>{people.get(r.customerId)?.name ?? r.customerId}</b><small>{r.label} · {unitShort(r.customerId)} · {pname(r.project)}</small></span>
                  <em className="neg">{money(r.remaining)}</em>
                </li>
              ))}
              {overdue.length === 0 && <li className="muted">No hay cuotas vencidas en esta moneda.</li>}
            </ul>
            <Link className="e-text-link" href="/cobros?estado=Vencida">Ir a cobranzas <ArrowRight size={14} /></Link>
          </Panel>
        )}
        {showFin && (
          <Panel title="Últimos movimientos" subtitle={`Cobros · ${currency}`}>
            <ul className="fh-list">
              {recent.map((r) => (
                <li key={r.id}>
                  <span className="fh-date">{date(r.date).replace(/ \d{4}$/, "")}</span>
                  <span><b>{people.get(r.who)?.name ?? r.who}</b><small>{r.what} · {unitShort(r.who)}</small></span>
                  <em className="pos">{money(r.amount)}</em>
                </li>
              ))}
              {recent.length === 0 && <li className="muted">Sin movimientos registrados en esta moneda.</li>}
            </ul>
          </Panel>
        )}
        <Panel title="Administración de edificios" subtitle="LUZZO después de la entrega · escenario futuro simulado">
          <ul className="fh-list">
            <li><span className="fh-date">{bs.units}</span><span><b>Unidades en la simulación</b><small>{bs.owners} propietarios residentes · {bs.tenants} inquilinos</small></span></li>
            <li><span className="fh-date red">{bs.morosos}</span><span><b>Unidades con expensas vencidas</b><small>{moneyIn(bs.overdue, "PYG")} pendientes</small></span></li>
            <li><span className="fh-date">{bs.openOrders}</span><span><b>Órdenes de mantenimiento abiertas</b><small>{bs.openIncidents} incidencias abiertas</small></span></li>
            <li><CircleAlert size={15} className="muted" /><span><b>LUZZO no está entregado</b><small>Las expensas están separadas de las cuotas de compraventa</small></span></li>
          </ul>
          <Link className="e-text-link" href="/edificios">Abrir Administración de edificios <ArrowRight size={14} /></Link>
        </Panel>
      </section>
    </div>
  );
}
