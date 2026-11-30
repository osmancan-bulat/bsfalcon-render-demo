"use client";
import { useSticky } from "../use-sticky";
import PaymentForm from "../collections/payment-form";
import { QuickContact } from "../sales/buyer-card";
// Centro de Vencimientos: todos los vencimientos de la empresa en una sola lista (cuotas, impuestos, vehículos,
// proveedores, contratos, edificio, mantenimiento y recordatorios). Fecha, responsable y días de aviso son editables.
// Los impuestos usan fechas de ejemplo: no se cargaron calendarios oficiales sin verificación.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, Pencil, Plus, Check, ExternalLink, Wallet } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { Badge, Panel, Drawer, Empty } from "../enterprise/shared";
import { SNAPSHOT } from "@/lib/enterprise";
import { date, moneyIn } from "@/lib/data";
import { dueNature, DUE_BUCKETS, DUE_CATEGORIES, bucketOfDue, dayDiff, dueSummary, totalsByCurrency, type DueBucket, type DueItem } from "@/lib/vencimientos";
import { spaceDues, inSpace, type Space } from "@/lib/panel";
import { useViewer } from "../security/use-viewer";
import { canSeeDue } from "@/lib/access";

/** Etiquetas visibles: ventanas sin superposición, iguales a las del panel. */
const BUCKET_LABEL: Record<string, string> = { "Próximos 7 días": "Días 1 a 7", "Próximos 30 días": "Días 8 a 30" };
import type { Currency } from "@/lib/currency";

const OWNERS = ["Dirección", "Cobranzas", "Administración y Finanzas", "Administración", "Ventas", "Dirección técnica", "Administración de edificios"];
type View = DueBucket | "Realizados";

export default function DueCenter({ space = "obra", scope = "all" }: { space?: Space; scope?: string }) {
  const viewer = useViewer();
  const { state, act, project } = useApp();
  const auth = useAuthOptional();
  const editable = !auth || auth.can("takvim", "edit");
  const canCollect = !auth || auth.can("tahsilat", "edit");
  const [paying, setPaying] = useState<string | null>(null);
  const all = useMemo(() => spaceDues(state, space, { viewer, project: scope }), [state, space, viewer, scope]);
  const s = dueSummary(all);
  const [view, setView] = useSticky<View>("vencimientos:view", "Próximos 7 días");
  const [cat, setCat] = useSticky("vencimientos:cat", "Todas");
  const [owner, setOwner] = useSticky("vencimientos:owner", "Todos");
  const [edit, setEdit] = useState<DueItem | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const v = new URLSearchParams(location.search).get("ver");
    if (v && (DUE_BUCKETS as string[]).includes(v)) setView(v as View);
  }, []);
  const owners = [...new Set([...OWNERS, ...all.map((x) => x.owner)])];
  const inView = (x: DueItem) => (view === "Realizados" ? x.done : !x.done && bucketOfDue(x) === view);
  const list = all.filter((x) => inView(x) && (cat === "Todas" || x.cat === cat) && (owner === "Todos" || x.owner === owner));
  const counts: Record<View, number> = {
    Vencidos: s.overdue.length,
    Hoy: s.today.length,
    "Próximos 7 días": s.week.length,
    "Próximos 30 días": s.month.length,
    "Más adelante": s.later.length,
    Realizados: all.filter((x) => x.done).length,
  };
  const totals = totalsByCurrency(list);
  return (
    <div className="fc-page cu-due">
      <header className="fc-head">
        <div>
          <span className="eyebrow">Calendario y vencimientos · fecha de la demo {date(SNAPSHOT)}</span>
          <h1>Centro de Vencimientos{space === "edificios" ? " · Edificios" : ""}</h1>
          {space === "edificios" ? (
            <p>
              Expensas, gastos comunes y mantenimiento del <b>edificio simulado</b> (escenario futuro: LUZZO aún no fue entregado).
              No se mezclan con los vencimientos de la constructora. <Link href="/resumen">Ver vencimientos de la Desarrolladora</Link>
            </p>
          ) : (
            <p>
              Cuotas de clientes, impuestos, vehículos, proveedores, contratos y recordatorios de la constructora. Cada monto queda en
              su moneda. <b>Las fechas de impuestos son ejemplos</b>: deben configurarse con el contador. Los vencimientos del edificio
              simulado están en el espacio <Link href="/edificios">Edificios</Link>.
            </p>
          )}
        </div>
        {editable && <button className="btn primary" onClick={() => setAdding(true)}><Plus size={15} /> Nuevo recordatorio</button>}
      </header>

      <div className="cu-due-tabs" role="tablist" aria-label="Período">
        {([...DUE_BUCKETS, "Realizados"] as View[]).map((b) => (
          <button key={b} role="tab" aria-selected={view === b} className={`${view === b ? "on" : ""} ${b === "Vencidos" && counts[b] ? "bad" : ""}`} onClick={() => setView(b)}>
            {BUCKET_LABEL[b] ?? b}<b>{counts[b]}</b>
          </button>
        ))}
      </div>

      <Panel
        title={BUCKET_LABEL[view] ?? view}
        subtitle={`${list.length} vencimientos${Object.keys(totals).length ? " · " + (Object.entries(totals) as [Currency, number][]).map(([c, v]) => moneyIn(v, c)).join(" · ") : ""}`}
        action={
          <div className="cu-filters">
            <label>Categoría<select value={cat} onChange={(e) => setCat(e.target.value)}><option>Todas</option>{DUE_CATEGORIES.filter((c) => inSpace({ cat: c }, space) && (viewer === undefined || canSeeDue(viewer, { cat: c }))).map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>Responsable<select value={owner} onChange={(e) => setOwner(e.target.value)}><option>Todos</option>{owners.map((o) => <option key={o}>{o}</option>)}</select></label>
          </div>
        }
      >
        {list.length === 0 ? (
          <Empty title="Sin vencimientos" detail="No hay vencimientos con estos filtros." />
        ) : (
          <div className="e-table-wrap">
            <table className="cu-due-table">
              <thead><tr><th>Vence</th><th>Vencimiento</th><th>Categoría</th><th>Responsable</th><th>Aviso</th><th className="numeric">Monto</th><th /></tr></thead>
              <tbody>
                {list.map((x) => {
                  const d = dayDiff(x.due);
                  return (
                    <tr key={x.id} className={!x.done && d < 0 ? "late" : ""}>
                      <td data-label="Vence"><b>{date(x.due)}</b><small>{x.done ? "realizado" : d < 0 ? `${-d} días de atraso` : d === 0 ? "hoy" : `en ${d} días`}</small></td>
                      <td data-label="Vencimiento"><Link href={x.href} className="e-text-link">{x.title} <ExternalLink size={12} /></Link><small>{x.detail}</small></td>
                      <td data-label="Categoría"><Badge tone={x.cat === "Impuestos" ? "amber" : x.cat.startsWith("Vehículos") ? "info" : x.cat === "Cuotas de clientes" ? "green" : "neutral"}>{x.cat}</Badge><small className={`dc-nat n-${dueNature(x).replace(/\s/g, "-").toLowerCase()}`}>{dueNature(x) === "Deuda" ? "Deuda" : dueNature(x) === "Estimado" ? "Gasto estimado" : dueNature(x) === "Recordatorio" ? "Solo recordatorio" : dueNature(x) === "Cobro condicional" ? "Cobro sin firmar" : dueNature(x) === "Cobro" ? "Por cobrar" : "Edificio"}</small></td>
                      <td data-label="Responsable">{x.owner}{x.edited && <small>ajustado</small>}</td>
                      <td data-label="Aviso">{x.lead} días antes</td>
                      <td data-label="Monto" className="numeric">{x.amount && x.currency ? moneyIn(x.amount, x.currency) : "—"}</td>
                      <td className="dc-act">
                        {x.contractId && !x.done && <QuickContact contractId={x.contractId} />}
                        {x.contractId && !x.done && canCollect && <button className="btn small primary" onClick={() => setPaying(x.contractId!)}><Wallet size={14} /> Cobrar</button>}
                        {editable && <button className="icon-button" aria-label={`Editar ${x.title}`} title="Editar fecha, responsable y aviso" onClick={() => setEdit(x)}><Pencil size={15} /></button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="fc-note">
          <CalendarDays size={13} /> Los avisos aparecen en el centro de notificaciones cuando faltan menos días que el período de aviso. En la
          versión real se envían como notificación push aunque la aplicación esté cerrada.
        </p>
      </Panel>

      <Drawer open={!!paying} title="Registrar cobro" eyebrow="CENTRO DE VENCIMIENTOS" onClose={() => setPaying(null)}>
        {paying && <PaymentForm contractId={paying} onDone={() => setPaying(null)} />}
      </Drawer>

      <Drawer open={!!edit} title="Editar vencimiento" eyebrow={edit?.cat.toUpperCase()} onClose={() => setEdit(null)}>
        {edit && <EditDue item={edit} owners={owners} onDone={() => setEdit(null)} />}
      </Drawer>
      <Drawer open={adding} title="Nuevo recordatorio" eyebrow="CENTRO DE VENCIMIENTOS" onClose={() => setAdding(false)}>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (act({ type: "reminder", record: { id: `REM-${Date.now().toString(36)}`, project: project === "all" ? "luzzo" : project, title: String(f.get("title")), due: String(f.get("due")), done: false, owner: String(f.get("owner")) } }))
              setAdding(false);
          }}
        >
          <div className="form-grid">
            <label className="full">Descripción<input name="title" required placeholder="Ej.: renovar póliza de responsabilidad civil de obra" /></label>
            <label>Fecha<input name="due" type="date" defaultValue={SNAPSHOT} required /></label>
            <label>Responsable<select name="owner" defaultValue="Dirección">{owners.map((o) => <option key={o}>{o}</option>)}</select></label>
          </div>
          <div className="form-actions">
            <button type="button" className="btn" onClick={() => setAdding(false)}>Cancelar</button>
            <button className="btn primary" type="submit">Guardar recordatorio</button>
          </div>
        </form>
      </Drawer>
    </div>
  );
}

function EditDue({ item, owners, onDone }: { item: DueItem; owners: string[]; onDone: () => void }) {
  const { act } = useApp();
  const [due, setDue] = useState(item.due);
  const [owner, setOwner] = useState(item.owner);
  const [lead, setLead] = useState(String(item.lead));
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (act({ type: "due-meta", id: item.id, meta: { due, owner, lead: Number(lead) } })) onDone();
      }}
    >
      <p className="drawer-intro"><b>{item.title}</b><br />{item.detail}</p>
      <div className="form-grid">
        <label>Fecha de vencimiento<input type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></label>
        <label>Responsable<select value={owner} onChange={(e) => setOwner(e.target.value)}>{owners.map((o) => <option key={o}>{o}</option>)}</select></label>
        <label>Aviso (días antes)<input type="number" min={0} max={90} value={lead} onChange={(e) => setLead(e.target.value)} required /></label>
      </div>
      <p className="muted">
        {item.cat === "Cuotas de clientes"
          ? "Cambiar la fecha aquí solo ajusta el aviso; para reprogramar la cuota use la ficha del cliente."
          : "El ajuste queda registrado en el historial de operaciones."}
      </p>
      <div className="form-actions">
        {!item.done && item.cat !== "Cuotas de clientes" && (
          <button type="button" className="btn" onClick={() => act({ type: "due-meta", id: item.id, meta: { done: true } }) && onDone()}>
            <Check size={15} /> Marcar como realizado
          </button>
        )}
        <button type="button" className="btn" onClick={onDone}>Cancelar</button>
        <button className="btn primary" type="submit">Guardar</button>
      </div>
    </form>
  );
}
