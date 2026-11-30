"use client";
// Departamentos y cocheras: centro de inventario. Resumen, mapa por piso (esquema representativo), lista, filtros,
// cocheras, reservas y actividad. Estado de venta, de entrega y de cobro son dimensiones separadas (sin doble conteo).
// DEMO: los permisos se evalúan en el navegador; no reemplazan la seguridad de un servidor.
import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, List, SlidersHorizontal, X, Plus, Settings2, Download, ShieldCheck } from "lucide-react";
import { useApp } from "../context";
import { useViewer } from "../../security/use-viewer";
import { useInventory, STATUS_META, SALE_STATUSES, StatusTag, typeShort, money, DeliveredIcon, OverdueIcon, type InvItem } from "./common";
import UnitDetail, { AuditList } from "./unit-detail";
import { ReservationsTab, InventorySettingsDrawer } from "./reservation";
import { ParkingInventory, ParkingDetail } from "./parking";
import BlockWizard from "./block-wizard";
import { projects } from "@/lib/enterprise";
import { profileOf } from "@/lib/project-profile";
import { handoverProgress } from "@/lib/aftersales";
import { canSeeAudit } from "@/lib/inventory-access";
import { hoursLeft } from "@/lib/inventory-model";
import { canProject } from "@/lib/security";
import { csvDownload } from "@/lib/export";
import { m2 } from "@/lib/units";
import type { UnitStatus } from "@/lib/panel";
import type { Currency } from "@/lib/currency";

type Filters = {
  block: string; floor: string; q: string; type: string; m2min: string; m2max: string; statuses: UnitStatus[];
  delivery: "" | "si" | "no"; parking: "" | "con" | "sin"; pcur: Currency; pmin: string; pmax: string; client: string; overdue: boolean; quick: "" | "vencer" | "firma" | "entrega";
};
const EMPTY: Filters = { block: "", floor: "", q: "", type: "", m2min: "", m2max: "", statuses: [], delivery: "", parking: "", pcur: "USD", pmin: "", pmax: "", client: "", overdue: false, quick: "" };
type Tab = "unidades" | "cocheras" | "reservas" | "actividad";
const KEY = "cu-inventario";
const load = (p: string): { f: Filters; view: "mapa" | "lista"; tab: Tab } | null => {
  try { const x = JSON.parse(sessionStorage.getItem(`${KEY}:${p}`) ?? "null"); return x ? { ...x, f: { ...EMPTY, ...x.f } } : null; } catch { return null; }
};

export default function InventoryView() {
  const { project } = useApp();
  const viewer = useViewer();
  const list = projects.filter((p) => p.status !== "Archivado" && (viewer === undefined || viewer === null || canProject(viewer, p.id)));
  const [pick, setPick] = useState("luzzo");
  const pid = project !== "all" && projects.some((p) => p.id === project) ? project : list.some((p) => p.id === pick) ? pick : list[0]?.id;
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Departamentos y cocheras</h1>
          <p>Inventario por torre y piso: estado de venta, entrega y cocheras. Toque una unidad para ver su ficha.</p>
        </div>
      </header>
      {project === "all" && list.length > 1 && (
        <div className="inv-seg inv-projects" role="group" aria-label="Proyecto">
          {list.map((p) => <button key={p.id} className={pid === p.id ? "on" : ""} aria-pressed={pid === p.id} onClick={() => setPick(p.id)}>{p.name}</button>)}
        </div>
      )}
      {pid ? <ProjectInventory key={pid} projectId={pid} /> : <p className="muted">No tiene proyectos asignados.</p>}
      <p className="inv-demo-note"><ShieldCheck size={13} aria-hidden /> Demo: los permisos de esta pantalla se aplican en el navegador. En producción deben aplicarse también en el servidor.</p>
    </>
  );
}

function ProjectInventory({ projectId }: { projectId: string }) {
  const { state } = useApp();
  const viewer = useViewer();
  const inv = useInventory(projectId);
  const acc = inv.acc;
  const saved = typeof window !== "undefined" ? load(projectId) : null;
  const [f, setF] = useState<Filters>(saved?.f ?? EMPTY);
  const [view, setView] = useState<"mapa" | "lista">(saved?.view ?? "mapa");
  const [tab, setTab] = useState<Tab>(saved?.tab ?? "unidades");
  const [sel, setSel] = useState<string | null>(null);
  const [pk, setPk] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const [wizard, setWizard] = useState(false);
  const [settings, setSettings] = useState(false);
  const [freeParking, setFreeParking] = useState(false);
  useEffect(() => { try { sessionStorage.setItem(`${KEY}:${projectId}`, JSON.stringify({ f, view, tab })); } catch {} }, [f, view, tab, projectId]);
  useEffect(() => {
    if (!sheet) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setSheet(false);
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [sheet]);
  const pj = projects.find((p) => p.id === projectId)!;
  const layoutVerified = profileOf(state, pj).layoutVerified;
  const blocks = [...new Set(inv.list.map((x) => x.unit.block))];
  const types = [...new Set(inv.list.map((x) => x.unit.type))];
  const floorsAll = [...new Set(inv.list.filter((x) => !f.block || x.unit.block === f.block).map((x) => x.unit.floor))].sort((a, b) => b - a);

  const match = (x: InvItem) => {
    const u = x.unit;
    if (f.block && u.block !== f.block) return false;
    if (f.floor !== "" && String(u.floor) !== f.floor) return false;
    if (f.q && !u.label.toLowerCase().includes(f.q.trim().toLowerCase())) return false;
    if (f.type && u.type !== f.type) return false;
    if (f.m2min && u.gross < Number(f.m2min)) return false;
    if (f.m2max && u.gross > Number(f.m2max)) return false;
    if (f.statuses.length && !f.statuses.includes(x.status)) return false;
    if (f.delivery === "si" && !x.delivered) return false;
    if (f.delivery === "no" && (x.delivered || x.status !== "Vendida")) return false;
    if (f.parking === "con" && !x.parkings.length) return false;
    if (f.parking === "sin" && x.parkings.length) return false;
    if (acc.listPrice && (f.pmin || f.pmax)) {
      // Sin conversión automática: el rango de precio solo compara unidades listadas en la moneda elegida.
      if ((u.currency ?? "USD") !== f.pcur) return false;
      if (f.pmin && u.listPrice < Number(f.pmin)) return false;
      if (f.pmax && u.listPrice > Number(f.pmax)) return false;
    }
    if (acc.client && f.client && !(x.customer ?? "").toLowerCase().includes(f.client.trim().toLowerCase())) return false;
    if (acc.collections && f.overdue && !x.overdue) return false;
    if (f.quick === "vencer" && !(x.reservation && hoursLeft(x.reservation.expiresAt) <= 72)) return false;
    if (f.quick === "firma" && x.status !== "En firma") return false;
    if (f.quick === "entrega" && !(x.status === "Vendida" && !x.delivered && handoverProgress(state.aftersales, u.id).next?.key === "llaves")) return false;
    return true;
  };
  const shown = inv.list.filter(match);
  const active = JSON.stringify(f) !== JSON.stringify({ ...EMPTY, pcur: f.pcur });
  const nActive = (Object.keys(f) as (keyof Filters)[]).filter((k) => k !== "pcur" && (Array.isArray(f[k]) ? (f[k] as unknown[]).length : f[k])).length;
  const toggleStatus = (s: UnitStatus) => setF({ ...f, statuses: f.statuses.includes(s) ? f.statuses.filter((x) => x !== s) : [...f.statuses, s] });

  const c = inv.counts;
  const sellable = inv.total - c.Canje - c["Propietario del terreno"];
  // Ventas firmadas (contratos firmados) y avance comercial (firmadas + en firma): dos indicadores distintos
  const signedRate = sellable ? Math.round((c.Vendida / sellable) * 100) : 0;
  const commRate = sellable ? Math.round(((c.Vendida + c["En firma"]) / sellable) * 100) : 0;
  const stockByCur = inv.list.filter((x) => x.status === "Disponible").reduce<Record<string, number>>((a, x) => ((a[x.unit.currency ?? "USD"] = (a[x.unit.currency ?? "USD"] ?? 0) + x.unit.listPrice), a), {});
  const sumBy = (st: UnitStatus) => inv.list.filter((x) => x.contract && x.status === st).reduce<Record<string, number>>((a, x) => ((a[x.contract!.currency] = (a[x.contract!.currency] ?? 0) + x.contract!.price), a), {});
  const signedByCur = sumBy("Vendida");
  const draftByCur = sumBy("En firma");
  const audit = useMemo(() => state.audit.filter((e) => e.project === projectId && ["projeler", "satis"].includes(e.module ?? "") && canSeeAudit(viewer, e)), [state, projectId, viewer]);

  const exportCsv = () => {
    const head = ["Unidad", "Torre", "Piso", "Tipología", "m²", "Estado", "Entrega", "Cocheras", ...(acc.listPrice ? ["Moneda lista", "Precio lista"] : []), ...(acc.client ? ["Cliente", "Reserva vence"] : []), ...(acc.collections ? ["Cuotas vencidas"] : [])];
    const rows = shown.map((x) => [x.unit.label, x.unit.block, x.unit.floorLabel, x.unit.type, m2(x.unit.gross), x.status, x.delivered ? "Entregada" : "—", x.parkings.map((p) => p.code).join(" "), ...(acc.listPrice ? [x.unit.currency ?? "USD", x.unit.listPrice] : []), ...(acc.client ? [x.customer ?? "", x.reservation?.expiresAt.replace("T", " ") ?? ""] : []), ...(acc.collections ? [x.overdue ? "Sí" : "No"] : [])]);
    csvDownload([head, ...rows], `inventario-${projectId}.csv`);
  };

  return (
    <section className="inv">
      <section className="inv-sum" aria-label="Resumen del inventario">
        <div className="inv-sum-main">
          <div className="inv-sum-total"><b>{inv.total}</b><span>unidades{blocks.length > 1 ? ` · ${blocks.length} torres` : ""}</span></div>
          <div className="inv-bar" role="img" aria-label={SALE_STATUSES.filter((x) => c[x]).map((x) => `${x} ${c[x]}`).join(", ")}>
            {SALE_STATUSES.map((x) => (c[x] ? <i key={x} className={STATUS_META[x].cls} style={{ flexGrow: c[x] }} title={`${x}: ${c[x]}`} /> : null))}
          </div>
          <dl className="inv-rates">
            <div><dt>Ventas firmadas</dt><dd>{signedRate} %</dd><small>{c.Vendida} de {sellable} comercializables</small></div>
            <div><dt>Avance comercial</dt><dd>{commRate} %</dd><small>firmadas + {c["En firma"]} en firma</small></div>
            <div><dt>Reservadas</dt><dd>{c.Reservada}</dd><small>{inv.expiredReservations ? `${inv.expiredReservations} vencida(s) sin liberar` : "todas vigentes"}</small></div>
            <div><dt>Entregadas</dt><dd>{inv.delivered}</dd><small>de {c.Vendida} vendidas</small></div>
          </dl>
        </div>
        {(acc.listPrice || acc.saleAmount || acc.collections) && (
          <dl className="inv-money">
            {acc.listPrice && Object.entries(stockByCur).map(([cur, v]) => <div key={`s${cur}`}><dt>Stock disponible a lista · {cur}</dt><dd className="num">{money(v, cur as Currency)}</dd></div>)}
            {acc.saleAmount && Object.entries(signedByCur).map(([cur, v]) => <div key={`f${cur}`}><dt>Contratos firmados · {cur}</dt><dd className="num">{money(v, cur as Currency)}</dd></div>)}
            {acc.saleAmount && Object.entries(draftByCur).map(([cur, v]) => <div key={`d${cur}`} className="pending"><dt>En firma (sin firmar) · {cur}</dt><dd className="num">{money(v, cur as Currency)}</dd></div>)}
            {acc.collections && <div><dt>Con cuotas vencidas</dt><dd><button className={`inv-link ${f.overdue ? "on" : ""}`} onClick={() => setF({ ...f, overdue: !f.overdue })}>{inv.overdue} unidad(es)</button></dd></div>}
          </dl>
        )}
        {acc.saleAmount && <p className="inv-sum-note">“Contratos firmados” coincide con “Contratado” del panel general. Los contratos en firma se muestran aparte y no se suman a lo firmado. USD y PYG nunca se suman entre sí.</p>}
      </section>

      <div className="inv-tabs main" role="tablist" aria-label="Inventario">
        {([["unidades", "Unidades"], ["cocheras", `Cocheras (${inv.parking.total})`], ...(acc.client ? [["reservas", "Reservas"]] : []), ["actividad", "Actividad"]] as [Tab, string][]).map(([id, l]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{l}</button>
        ))}
        <span className="inv-tabs-end">
          {acc.editInventory && pj.status !== "Archivado" && <button className="btn small" onClick={() => setWizard(true)}><Plus size={14} /> Agregar torre</button>}
          {acc.settings && <button className="btn small ghost" onClick={() => setSettings(true)} aria-label="Políticas de inventario"><Settings2 size={14} /> Políticas</button>}
        </span>
      </div>

      {tab === "unidades" && (
        <>
          <div className="inv-quick" aria-label="Consultas rápidas">
            {acc.client && <button className={f.quick === "vencer" ? "on" : ""} onClick={() => setF({ ...f, quick: f.quick === "vencer" ? "" : "vencer" })}>Reservas que vencen en 72 h</button>}
            {acc.client && <button className={f.quick === "firma" ? "on" : ""} onClick={() => setF({ ...f, quick: f.quick === "firma" ? "" : "firma" })}>Contratos por firmar</button>}
            <button className={f.quick === "entrega" ? "on" : ""} onClick={() => setF({ ...f, quick: f.quick === "entrega" ? "" : "entrega" })}>Listas para entrega de llaves</button>
            <button onClick={() => { setFreeParking(true); setTab("cocheras"); }}>Cocheras libres</button>
          </div>
          <div className="inv-toolbar">
            {blocks.length > 1 && (
              <div className="inv-seg" role="group" aria-label="Torre">
                <button className={!f.block ? "on" : ""} onClick={() => setF({ ...f, block: "", floor: "" })}>Todas</button>
                {blocks.map((b) => <button key={b} className={f.block === b ? "on" : ""} onClick={() => setF({ ...f, block: b, floor: "" })}>Torre {b}</button>)}
              </div>
            )}
            <label className="inv-floor-pick">Piso
              <select value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })}>
                <option value="">Todos</option>
                {floorsAll.map((fl) => <option key={fl} value={fl}>{fl === 0 ? "Planta baja" : fl < 0 ? `Subsuelo ${-fl}` : `Piso ${fl}`}</option>)}
              </select>
            </label>
            <div className="inv-seg" role="group" aria-label="Vista">
              <button className={view === "mapa" ? "on" : ""} aria-pressed={view === "mapa"} onClick={() => setView("mapa")}><LayoutGrid size={14} /> Mapa</button>
              <button className={view === "lista" ? "on" : ""} aria-pressed={view === "lista"} onClick={() => setView("lista")}><List size={14} /> Lista</button>
            </div>
            <button className={`btn small ${nActive ? "primary" : ""}`} onClick={() => setSheet(!sheet)} aria-expanded={sheet} aria-controls="inv-filters"><SlidersHorizontal size={14} /> Filtros{nActive ? ` (${nActive})` : ""}</button>
            <span className="inv-count" aria-live="polite">{shown.length} de {inv.total} unidades</span>
            {active && <button className="btn small ghost" onClick={() => setF({ ...EMPTY, pcur: f.pcur })}><X size={14} /> Limpiar</button>}
            {acc.exportCsv && <button className="btn small ghost" onClick={exportCsv}><Download size={14} /> CSV</button>}
          </div>
          <div className="inv-chips" role="group" aria-label="Filtrar por estado">
            {SALE_STATUSES.filter((s) => c[s] > 0 || f.statuses.includes(s)).map((s) => {
              const I = STATUS_META[s].icon;
              return <button key={s} className={`inv-chip ${STATUS_META[s].cls} ${f.statuses.includes(s) ? "on" : ""}`} aria-pressed={f.statuses.includes(s)} onClick={() => toggleStatus(s)}><I size={13} aria-hidden /> {s} <b>{c[s]}</b></button>;
            })}
            <span className="inv-legend-extra"><DeliveredIcon size={13} aria-hidden /> entregada{acc.collections && <><OverdueIcon size={13} aria-hidden className="ovd" /> cuotas vencidas</>}</span>
          </div>
          {sheet && <div className="inv-sheet-backdrop" onClick={() => setSheet(false)} aria-hidden />}
          <div id="inv-filters" className={`inv-filters ${sheet ? "open" : ""}`} role={sheet ? "dialog" : undefined} aria-label="Filtros">
            <div className="inv-filters-head"><b>Filtros</b><button className="btn ghost small" onClick={() => setSheet(false)} aria-label="Cerrar filtros"><X size={16} /></button></div>
            <div className="inv-filters-grid">
              <label>Número<input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Ej.: 12" /></label>
              <label>Tipología<select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="">Todas</option>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label>m² desde<input type="number" min={0} value={f.m2min} onChange={(e) => setF({ ...f, m2min: e.target.value })} /></label>
              <label>m² hasta<input type="number" min={0} value={f.m2max} onChange={(e) => setF({ ...f, m2max: e.target.value })} /></label>
              <label>Entrega<select value={f.delivery} onChange={(e) => setF({ ...f, delivery: e.target.value as Filters["delivery"] })}><option value="">Todas</option><option value="si">Entregadas</option><option value="no">Vendidas sin entregar</option></select></label>
              <label>Cochera<select value={f.parking} onChange={(e) => setF({ ...f, parking: e.target.value as Filters["parking"] })}><option value="">Indistinto</option><option value="con">Con cochera</option><option value="sin">Sin cochera</option></select></label>
              {acc.listPrice && (
                <>
                  <label>Moneda del precio<select value={f.pcur} onChange={(e) => setF({ ...f, pcur: e.target.value as Currency })}><option>USD</option><option>PYG</option></select></label>
                  <label>Precio desde<input type="number" min={0} value={f.pmin} onChange={(e) => setF({ ...f, pmin: e.target.value })} /></label>
                  <label>Precio hasta<input type="number" min={0} value={f.pmax} onChange={(e) => setF({ ...f, pmax: e.target.value })} /></label>
                </>
              )}
              {acc.client && <label>Cliente<input value={f.client} onChange={(e) => setF({ ...f, client: e.target.value })} /></label>}
              {acc.collections && <label className="check-row"><input type="checkbox" checked={f.overdue} onChange={(e) => setF({ ...f, overdue: e.target.checked })} /> Solo con cuotas vencidas</label>}
            </div>
            {acc.listPrice && (f.pmin || f.pmax) && <p className="muted small">El rango de precio compara solo unidades listadas en {f.pcur}; no se convierten monedas.</p>}
            <div className="inv-filters-foot"><span>{shown.length} resultado(s)</span><button className="btn ghost small" onClick={() => setF({ ...EMPTY, pcur: f.pcur })}>Limpiar</button><button className="btn primary small" onClick={() => setSheet(false)}>Ver unidades</button></div>
          </div>
          {view === "mapa" ? (
            <FloorMap items={inv.list} match={match} sel={sel} onPick={setSel} blockFilter={f.block} floorFilter={f.floor} layoutVerified={layoutVerified} showOverdue={acc.collections} />
          ) : (
            <UnitTable items={shown} onPick={setSel} acc={acc} />
          )}
        </>
      )}
      {tab === "cocheras" && <ParkingInventory key={String(freeParking)} project={projectId} onOpenUnit={setSel} onOpenParking={setPk} initialFree={freeParking} />}
      {tab === "reservas" && acc.client && <ReservationsTab project={projectId} onOpenUnit={setSel} />}
      {tab === "actividad" && (
        <section className="inv-panel">
          <p className="muted small">Cambios de inventario y reservas registrados en este navegador (demo), con usuario, fecha, antes/después y motivo. Solo ve los registros que su perfil permite.</p>
          {audit.length ? <AuditList rows={audit.slice(0, 80)} /> : <p className="muted">Sin actividad registrada.</p>}
        </section>
      )}
      <UnitDetail unitId={sel} onClose={() => setSel(null)} onSold={(id) => setSel(id)} />
      <ParkingDetail id={pk} onClose={() => setPk(null)} onOpenUnit={(id) => { setPk(null); setSel(id); }} />
      {wizard && <BlockWizard projectId={projectId} onClose={() => setWizard(false)} />}
      {settings && <InventorySettingsDrawer onClose={() => setSettings(false)} />}
    </section>
  );
}

function FloorMap({ items, match, sel, onPick, blockFilter, floorFilter, layoutVerified, showOverdue }: { items: InvItem[]; match: (x: InvItem) => boolean; sel: string | null; onPick: (id: string) => void; blockFilter: string; floorFilter: string; layoutVerified: boolean; showOverdue: boolean }) {
  const blocks = [...new Set(items.map((x) => x.unit.block))].filter((b) => !blockFilter || b === blockFilter);
  return (
    <div className="inv-map">
      {!layoutVerified && <p className="inv-schema-note">Esquema representativo por piso: no es la planta arquitectónica. Numeración y ubicación de ejemplo.</p>}
      {blocks.map((b) => {
        const bi = items.filter((x) => x.unit.block === b);
        const floors = [...new Set(bi.map((x) => x.unit.floor))].sort((a, z) => z - a).filter((fl) => floorFilter === "" || String(fl) === floorFilter);
        return (
          <div key={b} className="inv-block" style={{ "--cols": Math.max(...floors.map((fl) => bi.filter((x) => x.unit.floor === fl).length), 1) } as React.CSSProperties}>
            {blocks.length > 1 || b.length <= 2 ? <h3>Torre {b} <small>{bi.length} unidades</small></h3> : null}
            {floors.map((fl) => {
              const fu = bi.filter((x) => x.unit.floor === fl).sort((a, z) => a.unit.no - z.unit.no);
              const hits = fu.filter(match).length;
              const avail = fu.filter((x) => x.status === "Disponible").length;
              return (
                <details key={fl} className={`inv-floor ${hits ? "" : "nohit"}`} open>
                  <summary>
                    <b>{fu[0].unit.floorLabel}</b>
                    <small>{fu.length} u. · {avail} disp.{hits !== fu.length ? ` · ${hits} coinciden` : ""}</small>
                  </summary>
                  <div className="inv-units">
                    {fu.map((x) => {
                      const m = STATUS_META[x.status];
                      const I = m.icon;
                      const on = match(x);
                      return (
                        <button
                          key={x.unit.id}
                          className={`inv-unit ${m.cls} ${x.reservationExpired ? "expired" : ""} ${on ? "" : "dim"} ${sel === x.unit.id ? "sel" : ""}`}
                          onClick={() => onPick(x.unit.id)}
                          aria-label={`Depto. ${x.unit.label}, ${x.unit.type}, ${m2(x.unit.gross)} m², ${x.status}${x.customer && x.status !== "Disponible" ? `, ${x.customer}` : ""}${x.reservationExpired ? " (reserva vencida, bloqueada)" : ""}${x.delivered ? ", entregada" : ""}${showOverdue && x.overdue ? ", con cuotas vencidas" : ""}`}
                          aria-pressed={sel === x.unit.id}
                        >
                          <b>{x.unit.label}</b>
                          {x.customer && x.status !== "Disponible" ? <small className="inv-buyer" title={`${x.customer} · ${x.unit.type} · ${m2(x.unit.gross)} m²`}>{x.customer}</small> : <small>{typeShort(x.unit.type)} · {m2(x.unit.gross)} m²</small>}
                          <span className="inv-unit-st"><I size={11} aria-hidden /> {x.reservationExpired ? "Res. vencida" : m.short}{x.delivered && <DeliveredIcon size={11} aria-hidden className="dlv" />}{showOverdue && x.overdue && <OverdueIcon size={11} aria-hidden className="ovd" />}</span>
                        </button>
                      );
                    })}
                  </div>
                </details>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function UnitTable({ items, onPick, acc }: { items: InvItem[]; onPick: (id: string) => void; acc: ReturnType<typeof useInventory>["acc"] }) {
  const rows = [...items].sort((a, b) => a.unit.block.localeCompare(b.unit.block) || b.unit.floor - a.unit.floor || a.unit.no - b.unit.no);
  return (
    <div className="table-wrap">
      <table className="data inv-table">
        <caption className="sr-only">Unidades filtradas</caption>
        <thead>
          <tr><th>Unidad</th><th>Torre · piso</th><th>Tipología</th><th className="num">m²</th><th>Estado</th><th>Entrega</th><th>Cocheras</th>{acc.listPrice && <th className="num">Precio de lista</th>}{acc.client && <th>Cliente</th>}{acc.client && <th>Reserva vence</th>}</tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.unit.id} onClick={() => onPick(x.unit.id)} className="click">
              <td><button className="link" onClick={(e) => { e.stopPropagation(); onPick(x.unit.id); }}>{x.unit.label}</button>{acc.collections && x.overdue && <OverdueIcon size={12} className="ovd" aria-label="cuotas vencidas" />}</td>
              <td>{x.unit.block} · {x.unit.floorLabel}</td>
              <td>{x.unit.type}</td>
              <td className="num">{m2(x.unit.gross)}</td>
              <td><StatusTag status={x.status} small /></td>
              <td>{x.delivered ? <><DeliveredIcon size={12} aria-hidden /> Entregada</> : x.status === "Vendida" ? "Pendiente" : "—"}</td>
              <td>{x.parkings.map((p) => p.code).join(", ") || "—"}</td>
              {acc.listPrice && <td className="num">{money(x.unit.listPrice, x.unit.currency ?? "USD")}</td>}
              {acc.client && <td>{x.customer ?? "—"}</td>}
              {acc.client && <td>{x.reservation ? `${x.reservation.expiresAt.slice(8, 10)}/${x.reservation.expiresAt.slice(5, 7)} ${x.reservation.expiresAt.slice(11)}${x.reservation.state === "Vencida" ? " · vencida" : ""}` : "—"}</td>}
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={10} className="muted">Ninguna unidad coincide con los filtros.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
