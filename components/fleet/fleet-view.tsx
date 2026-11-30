"use client";
// Vehículos de la empresa: asignación y proyecto, kilometraje, patente municipal / seguro / inspección / mantenimiento /
// neumáticos, combustible y talleres, documentos e historial. Los recordatorios se calculan en la aplicación y
// aparecen en el centro de notificaciones; no se envían correos, SMS ni WhatsApp. Registros de demostración.
import { useEffect, useState } from "react";
import { Truck, AlertTriangle, CalendarClock, Fuel, Wrench, Plus, FileText, History, Gauge, CheckCircle2 } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuth } from "../security/auth";
import { Panel, Badge, Drawer, SearchBox } from "../enterprise/shared";
import { pname, projects } from "@/lib/enterprise";
import { accountsOf } from "@/lib/enterprise";
import Attachments from "../treasury/attachments";
import Link from "next/link";
import { date as fmtDate } from "@/lib/data";
import {
  seedFleet, fleetReminders, vehicleSummary, bucketOf, daysLeft, BUCKETS, OBLIGATION_KINDS, FLEET_SNAPSHOT,
  type Bucket, type Obligation, type Vehicle, type ObligationKind, type VehicleType,
} from "@/lib/fleet";

const tl = (n: number) => `₲ ${Math.round(n).toLocaleString("es-PY")}`;
const BUCKET_TONE: Record<Bucket, string> = { "Vencido": "red", "7 días": "red", "15 días": "amber", "30 días": "amber", "Más adelante": "neutral", "Completado": "green" };
const addMonths = (iso: string, n: number) => {
  const d = new Date(iso + "T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
function defaultNext(o: Obligation, v?: Vehicle) {
  if (o.kind === "Cambio de neumáticos") return addMonths(o.due, 24);
  if (o.kind === "Mantenimiento periódico") return addMonths(o.due, 6);
  if (o.kind === "Inspección técnica") return addMonths(o.due, v?.type === "Automóvil" ? 24 : 12);
  return addMonths(o.due, 12);
}
const projectName = (id: string) => (id === "general" ? "Oficina central / general" : pname(id));

export default function FleetView({ focusVehicleId = null, onFocusClose }: { focusVehicleId?: string | null; onFocusClose?: () => void }) {
  const { state } = useApp();
  const auth = useAuth();
  const fleet = state.fleet ?? seedFleet;
  const editable = auth.can("arac", "edit");
  const [bucket, setBucket] = useState<Bucket>("Vencido");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [focusKind, setFocusKind] = useState<string | null>(null);
  useEffect(() => { if (focusVehicleId) setOpen(focusVehicleId); }, [focusVehicleId]);
  useEffect(() => { const kind = new URLSearchParams(location.search).get("islem"); if (kind) setFocusKind(kind); }, []);
  const [adding, setAdding] = useState(false);
  const [completing, setCompleting] = useState<string | null>(null);
  const rem = fleetReminders(fleet);
  const month = FLEET_SNAPSHOT.slice(0, 7);
  const fuelMonth = fleet.fuel.filter((f) => f.date.startsWith(month)).reduce((a, f) => a + f.amount, 0);
  const svcOpen = fleet.services.filter((s) => s.status === "Abierto").length;
  const paidYear = fleet.obligations.filter((o) => o.completedAt?.startsWith(FLEET_SNAPSHOT.slice(0, 4))).reduce((a, o) => a + (o.paid ?? 0), 0);
  const list = fleet.obligations
    .filter((o) => bucketOf(o) === bucket)
    .sort((a, b) => (bucket === "Completado" ? (b.completedAt ?? "").localeCompare(a.completedAt ?? "") : a.due.localeCompare(b.due)));
  const vehicles = fleet.vehicles.filter((v) => !q || `${v.plate} ${v.brand} ${v.model} ${v.assignee}`.toLocaleLowerCase("es").includes(q.toLocaleLowerCase("es")));
  const veh = (id: string) => fleet.vehicles.find((v) => v.id === id);
  return (
    <div className="fl-page">
      <header className="fc-head">
        <div>
          <span className="sec-eyebrow">Operación · vehículos de la empresa</span>
          <h1>Vehículos</h1>
          <p>Obligaciones, gastos y documentos por vehículo. Datos de demostración; avisos solo dentro de la aplicación.</p>
        </div>
        {editable && <button className="btn primary" onClick={() => setAdding(true)}><Plus size={15} /> Agregar vehículo</button>}
      </header>

      <div className="fl-kpis">
        <K icon={<Truck size={16} />} label="Vehículos" value={String(fleet.vehicles.length)} sub={`${fleet.vehicles.filter((v) => v.status === "En taller").length} en taller · ${fleet.vehicles.filter((v) => v.status === "Activo").length} activos`} />
        <K icon={<AlertTriangle size={16} />} label="Vencidos" value={String(rem.counts["Vencido"])} sub="obligaciones vencidas" tone={rem.counts["Vencido"] ? "bad" : "good"} />
        <K icon={<CalendarClock size={16} />} label="Próximos 30 días" value={String(rem.within30.length)} sub={`${rem.counts["7 días"]} en los próximos 7 días`} tone="warn" />
        <K icon={<Fuel size={16} />} label="Combustible del mes" value={tl(fuelMonth)} sub={`${fleet.fuel.filter((f) => f.date.startsWith(month)).length} cargas`} />
        <K icon={<Wrench size={16} />} label="Averías / taller abiertos" value={String(svcOpen)} sub="registros sin cerrar" tone={svcOpen ? "warn" : undefined} />
        <K icon={<CheckCircle2 size={16} />} label="Obligaciones pagadas del año" value={tl(paidYear)} sub="patente, seguro, inspección, etc." />
      </div>

      <Panel title="Recordatorios" subtitle={`Fecha del escenario ${fmtDate(FLEET_SNAPSHOT)} · patente, seguro, inspección, mantenimiento y neumáticos (fechas de ejemplo)`}>
        <div className="fl-buckets" role="tablist" aria-label="Período del recordatorio">
          {BUCKETS.map((b) => (
            <button key={b} role="tab" aria-selected={bucket === b} className={`${bucket === b ? "on" : ""} ${BUCKET_TONE[b]}`} onClick={() => setBucket(b)}>
              {b === "Completado" ? "Completados" : b === "Más adelante" ? "Después de 30 días" : b === "Vencido" ? "Vencidos" : `Próximos ${b}`}
              <b>{rem.counts[b]}</b>
            </button>
          ))}
        </div>
        <div className="table-wrap">
          <table className="sec-table">
            <thead>
              <tr><th>Vehículo</th><th>Obligación</th><th>Vence</th><th>Plazo</th><th className="numeric">Monto</th><th>Entidad / referencia</th><th /></tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const v = veh(o.vehicleId);
                const d = daysLeft(o);
                return (
                  <tr key={o.id}>
                    <td><button className="fl-link" onClick={() => { setFocusKind(o.kind); setOpen(o.vehicleId); }}>{v?.plate}</button><small>{v?.brand} {v?.model}</small></td>
                    <td>{o.kind}{o.note && <small>{o.note}</small>}</td>
                    <td>{fmtDate(o.due)}{o.completedAt && <small>Completado {fmtDate(o.completedAt)}</small>}</td>
                    <td>{o.status === "Completado" ? <Badge tone="green">Listo</Badge> : <Badge tone={BUCKET_TONE[bucketOf(o)]}>{d < 0 ? `${-d} días de atraso` : d === 0 ? "Hoy" : `${d} días`}</Badge>}</td>
                    <td className="numeric">{o.paid !== undefined ? tl(o.paid) : o.amount !== undefined ? <>{tl(o.amount)}<small>Estimado</small></> : "—"}</td>
                    <td>{o.provider ?? "—"}{o.reference && <small>{o.reference}</small>}</td>
                    <td>{o.status === "Abierto" && editable && <button className="btn small" onClick={() => setCompleting(o.id)}>Completar</button>}</td>
                  </tr>
                );
              })}
              {!list.length && <tr><td colSpan={7} className="muted">No hay registros en este período.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Vehículos" subtitle="Haga clic en una fila: obligaciones, combustible, taller, documentos e historial" action={<SearchBox value={q} onChange={setQ} placeholder="Chapa, modelo o persona asignada" />}>
        <div className="table-wrap">
          <table className="sec-table fl-table">
            <thead>
              <tr><th>Chapa</th><th>Vehículo</th><th>Proyecto</th><th>Asignado a</th><th className="numeric">Kilometraje</th><th>Estado</th><th>Próxima obligación</th><th className="numeric">Combustible (total)</th></tr>
            </thead>
            <tbody>
              {vehicles.map((v) => {
                const s = vehicleSummary(fleet, v.id);
                return (
                  <tr key={v.id} className="clickable" onClick={() => setOpen(v.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(v.id)}>
                    <td><b className="fl-plate">{v.plate}</b></td>
                    <td>{v.brand} {v.model}<small>{v.year} · {v.type} · {v.fuel}</small></td>
                    <td>{projectName(v.project)}</td>
                    <td>{v.assignee}</td>
                    <td className="numeric">{v.km.toLocaleString("es-PY")} km<small>{fmtDate(v.kmDate)}</small></td>
                    <td><Badge tone={v.status === "Activo" ? "green" : v.status === "En taller" ? "amber" : "neutral"}>{v.status}</Badge></td>
                    <td>{s.next ? <><Badge tone={BUCKET_TONE[bucketOf(s.next)]}>{s.next.kind}</Badge><small>{fmtDate(s.next.due)}</small></> : "—"}</td>
                    <td className="numeric">{tl(s.fuelCost)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Drawer open={!!completing} title="Completar obligación" eyebrow="VEHÍCULO · PAGO Y NUEVO VENCIMIENTO" onClose={() => setCompleting(null)}>
        {completing && <CompleteForm ob={fleet.obligations.find((o) => o.id === completing)!} v={veh(fleet.obligations.find((o) => o.id === completing)!.vehicleId)} onDone={() => setCompleting(null)} />}
      </Drawer>
      <Drawer open={adding} title="Nuevo vehículo" eyebrow="VEHÍCULOS" onClose={() => setAdding(false)}>
        {adding && <VehicleForm onDone={() => setAdding(false)} />}
      </Drawer>
      <Drawer open={!!open} title={open ? `${veh(open)?.plate} · ${veh(open)?.brand} ${veh(open)?.model}` : ""} eyebrow="FICHA DEL VEHÍCULO" onClose={() => { setOpen(null); onFocusClose?.(); }} wide>
        {open && veh(open) && <VehicleFile key={open} v={veh(open)!} editable={editable} initialKind={focusKind} onComplete={(id) => setCompleting(id)} />}
      </Drawer>
    </div>
  );
}

function K({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: string; sub: string; tone?: "good" | "warn" | "bad" }) {
  return (
    <section className={`sec-kpi ${tone ?? ""}`}>
      <span>{icon} {label}</span>
      <b>{value}</b>
      <small>{sub}</small>
    </section>
  );
}

function CompleteForm({ ob, v, onDone }: { ob: Obligation; v?: Vehicle; onDone: () => void }) {
  const { act, state } = useApp();
  const [f, setF] = useState({ date: FLEET_SNAPSHOT, paid: String(ob.amount ?? ""), nextDue: defaultNext(ob, v), reference: ob.reference ?? "", note: "", account: "" });
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (act({ type: "vehicle-obligation-complete", id: ob.id, date: f.date, paid: Number(f.paid), nextDue: f.nextDue, reference: f.reference, note: f.note, account: f.account || undefined })) onDone();
      }}
    >
      <p className="drawer-intro">
        <b>{v?.plate}</b> · {ob.kind} · vence el {fmtDate(ob.due)}. Se registra el pago, el registro pasa a “Completado” y se
        crea el recordatorio de la misma obligación con el nuevo vencimiento.
      </p>
      <div className="form-grid">
        <label>Fecha de pago<input type="date" max={FLEET_SNAPSHOT} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required /></label>
        <label>Monto pagado (₲)<input type="number" min={0} step="0.01" value={f.paid} onChange={(e) => setF({ ...f, paid: e.target.value })} required /></label>
        <label>Cuenta de pago (PYG)<select value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })}><option value="">Cuenta PYG predeterminada</option>{accountsOf(state).filter((a) => a.currency === "PYG" && !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label>Nuevo vencimiento<input type="date" value={f.nextDue} onChange={(e) => setF({ ...f, nextDue: e.target.value })} required /></label>
        <label>Póliza / comprobante<input value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} placeholder="Referencia de ejemplo" /></label>
        <label className="full">Nota<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
      </div>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onDone}>Cancelar</button>
        <button className="btn primary" type="submit">Guardar como completado</button>
      </div>
    </form>
  );
}

const TYPES: VehicleType[] = ["Automóvil", "Utilitario", "Camioneta", "Camión", "Maquinaria"];
function VehicleForm({ v, onDone }: { v?: Vehicle; onDone: () => void }) {
  const { act } = useApp();
  const [f, setF] = useState({
    plate: v?.plate ?? "", brand: v?.brand ?? "", model: v?.model ?? "", year: String(v?.year ?? 2025), type: v?.type ?? ("Camioneta" as VehicleType),
    fuel: v?.fuel ?? ("Diésel" as Vehicle["fuel"]), project: v?.project ?? "general", assignee: v?.assignee ?? "", km: String(v?.km ?? 0), status: v?.status ?? ("Activo" as Vehicle["status"]), note: v?.note ?? "",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        const base = { plate: f.plate, brand: f.brand, model: f.model, year: Number(f.year), type: f.type, fuel: f.fuel, project: f.project, assignee: f.assignee, status: f.status, note: f.note };
        const ok = v ? act({ type: "vehicle-update", id: v.id, patch: base }) : act({ type: "vehicle-create", record: { ...base, km: Number(f.km) } });
        if (ok) onDone();
      }}
    >
      <div className="form-grid">
        <label>Chapa<input value={f.plate} onChange={set("plate")} placeholder="AAAA 123" required /></label>
        <label>Año<input type="number" min={1990} max={2027} value={f.year} onChange={set("year")} required /></label>
        <label>Marca<input value={f.brand} onChange={set("brand")} required /></label>
        <label>Modelo<input value={f.model} onChange={set("model")} required /></label>
        <label>Tipo<select value={f.type} onChange={set("type")}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Combustible<select value={f.fuel} onChange={set("fuel")}>{["Diésel", "Nafta", "Híbrido", "Eléctrico"].map((t) => <option key={t}>{t}</option>)}</select></label>
        <label>Proyecto donde se usa
          <select value={f.project} onChange={set("project")}>
            <option value="general">Oficina central / general</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label>Asignado a<input value={f.assignee} onChange={set("assignee")} placeholder="Nombre ficticio o cargo" required /></label>
        {!v && <label>Kilometraje actual<input type="number" min={0} value={f.km} onChange={set("km")} required /></label>}
        <label>Estado<select value={f.status} onChange={set("status")}>{["Activo", "En taller", "Inactivo"].map((t) => <option key={t}>{t}</option>)}</select></label>
        <label className="full">Nota<input value={f.note} onChange={set("note")} /></label>
      </div>
      <p className="muted">Ingrese solo datos ficticios. El kilometraje se actualiza hacia adelante con “Actualizar kilometraje” en la ficha.</p>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onDone}>Cancelar</button>
        <button className="btn primary" type="submit">{v ? "Guardar cambios" : "Agregar vehículo"}</button>
      </div>
    </form>
  );
}

const FILE_TABS = ["General", "Obligaciones", "Combustible", "Averías y taller", "Documentos", "Historial"] as const;
function VehicleFile({ v, editable, initialKind, onComplete }: { v: Vehicle; editable: boolean; initialKind?: string | null; onComplete: (id: string) => void }) {
  const { state, act } = useApp();
  const fleet = state.fleet ?? seedFleet;
  const [tab, setTab] = useState<(typeof FILE_TABS)[number]>(initialKind ? "Obligaciones" : "General");
  const [editing, setEditing] = useState(false);
  const s = vehicleSummary(fleet, v.id);
  const obs = fleet.obligations.filter((o) => o.vehicleId === v.id).sort((a, b) => a.due.localeCompare(b.due));
  const next = obs.find((o) => o.status === "Abierto" && (!initialKind || o.kind === initialKind));
  return (
    <div className="fl-file">
      <div className="fl-actions">
        {editable && next && <button className="btn primary" onClick={() => onComplete(next.id)}>{next.kind === "Seguro" ? "Renovar seguro" : next.kind.toLowerCase().includes("patente") ? "Pagar patente" : "Completar obligación"}</button>}
        {editable && <button className="btn" onClick={() => setTab("General")}>Actualizar kilometraje</button>}
        <button className="btn" onClick={() => setTab("Combustible")}>Agregar combustible / gasto</button>
        <button className="btn" onClick={() => setTab("Averías y taller")}>Registrar mantenimiento</button>
        <button className="btn" onClick={() => setTab("Documentos")}>Documentos</button>
        <Link className="btn" href={`/vencimientos/?yeni=1&arac=${encodeURIComponent(v.plate)}`}>Crear recordatorio</Link>
      </div>
      <dl className="fl-summary">
        <div><dt>Kilometraje</dt><dd>{v.km.toLocaleString("es-PY")} km</dd></div>
        <div><dt>Asignado a</dt><dd>{v.assignee}</dd></div>
        <div><dt>Proyecto</dt><dd>{projectName(v.project)}</dd></div>
        <div><dt>Combustible</dt><dd>{tl(s.fuelCost)}{s.consumption ? ` · ${s.consumption.toLocaleString("es-PY")} L/100 km` : ""}</dd></div>
        <div><dt>Taller</dt><dd>{tl(s.serviceCost)}</dd></div>
        <div><dt>Obligaciones pagadas</dt><dd>{tl(s.obligationPaid)}</dd></div>
      </dl>
      <nav className="fl-tabs" role="tablist">
        {FILE_TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>
        ))}
      </nav>
      {tab === "General" && (
        editing ? <VehicleForm v={v} onDone={() => setEditing(false)} /> : (
          <>
            <dl className="fl-detail">
              <div><dt>Chapa</dt><dd>{v.plate}</dd></div>
              <div><dt>Marca / modelo</dt><dd>{v.brand} {v.model}</dd></div>
              <div><dt>Año</dt><dd>{v.year}</dd></div>
              <div><dt>Tipo · combustible</dt><dd>{v.type} · {v.fuel}</dd></div>
              <div><dt>Estado</dt><dd>{v.status}</dd></div>
              <div><dt>Fecha del kilometraje</dt><dd>{fmtDate(v.kmDate)}</dd></div>
            </dl>
            {editable && (
              <div className="form-actions">
                <button className="btn" onClick={() => setEditing(true)}>Editar datos</button>
                <KmForm v={v} />
              </div>
            )}
          </>
        )
      )}
      {tab === "Obligaciones" && (
        <>
          <table className="sec-table">
            <thead><tr><th>Obligación</th><th>Vence</th><th>Estado</th><th className="numeric">Monto</th><th /></tr></thead>
            <tbody>
              {obs.map((o) => (
                <tr key={o.id}>
                  <td>{o.kind}{o.reference && <small>{o.reference}</small>}</td>
                  <td>{fmtDate(o.due)}</td>
                  <td><Badge tone={BUCKET_TONE[bucketOf(o)]}>{bucketOf(o) === "Más adelante" ? "Programado" : bucketOf(o)}</Badge></td>
                  <td className="numeric">{o.paid !== undefined ? tl(o.paid) : o.amount !== undefined ? <>{tl(o.amount)}<small>Estimado</small></> : "—"}</td>
                  <td>{o.status === "Abierto" && editable && <button className="btn small" onClick={() => onComplete(o.id)}>Completar</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {editable && <ObligationForm vehicleId={v.id} />}
        </>
      )}
      {tab === "Combustible" && (
        <>
          <table className="sec-table">
            <thead><tr><th>Fecha</th><th className="numeric">Litros</th><th className="numeric">Monto</th><th className="numeric">Kilometraje</th><th>Estación</th></tr></thead>
            <tbody>
              {fleet.fuel.filter((x) => x.vehicleId === v.id).sort((a, b) => b.date.localeCompare(a.date)).map((x) => (
                <tr key={x.id}><td>{fmtDate(x.date)}</td><td className="numeric">{x.liters}</td><td className="numeric">{tl(x.amount)}</td><td className="numeric">{x.km.toLocaleString("es-PY")}</td><td>{x.station}</td></tr>
              ))}
            </tbody>
          </table>
          {editable && (
            <QuickForm
              fields={[["date", "Fecha", "date", FLEET_SNAPSHOT], ["liters", "Litros", "number", ""], ["amount", "Monto (₲)", "number", ""], ["km", "Kilometraje", "number", String(v.km)], ["station", "Estación", "text", ""], ["account", "Cuenta de pago (PYG)", "account", ""]]}
              submit="Registrar carga"
              onSubmit={(d) => act({ type: "vehicle-fuel", record: { vehicleId: v.id, date: d.date, liters: Number(d.liters), amount: Number(d.amount), km: Number(d.km), station: d.station || "—" }, account: d.account || undefined })}
            />
          )}
        </>
      )}
      {tab === "Averías y taller" && (
        <>
          <table className="sec-table">
            <thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th className="numeric">Monto</th><th>Estado</th><th /></tr></thead>
            <tbody>
              {fleet.services.filter((x) => x.vehicleId === v.id).sort((a, b) => b.date.localeCompare(a.date)).map((x) => (
                <tr key={x.id}>
                  <td>{fmtDate(x.date)}<small>{x.km.toLocaleString("es-PY")} km</small></td>
                  <td>{x.kind}</td>
                  <td>{x.description}<small>{x.provider}</small></td>
                  <td className="numeric">{tl(x.cost)}</td>
                  <td><Badge tone={x.status === "Abierto" ? "amber" : "green"}>{x.status}</Badge></td>
                  <td>{x.status === "Abierto" && editable && <CloseService id={x.id} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {editable && (
            <QuickForm
              fields={[["date", "Fecha", "date", FLEET_SNAPSHOT], ["kind", "Tipo (avería / service / siniestro)", "select:Avería,Service,Siniestro", "Avería"], ["km", "Kilometraje", "number", String(v.km)], ["cost", "Monto (₲, si aún no se conoce: 0)", "number", "0"], ["provider", "Taller", "text", ""], ["description", "Descripción", "text", ""]]}
              submit="Agregar registro"
              onSubmit={(d) => act({ type: "vehicle-service", record: { vehicleId: v.id, date: d.date, kind: d.kind as "Avería", km: Number(d.km), cost: Number(d.cost), provider: d.provider || "—", description: d.description, status: "Abierto" } })}
            />
          )}
        </>
      )}
      {tab === "Documentos" && (
        <>
          <ul className="fl-docs">
            {fleet.docs.filter((x) => x.vehicleId === v.id).map((x) => (
              <li key={x.id}>
                <FileText size={15} />
                <div><b>{x.title}</b><small>{x.kind} · {fmtDate(x.date)}{x.expiry ? ` · vence ${fmtDate(x.expiry)}` : ""}</small></div>
                {x.expiry && <Badge tone={x.expiry < FLEET_SNAPSHOT ? "red" : "green"}>{x.expiry < FLEET_SNAPSHOT ? "Vencido" : "Vigente"}</Badge>}
              </li>
            ))}
          </ul>
          <Attachments record={`vehicle:${v.id}`} project={v.project} module="arac" kind="Documento del vehículo" sensitive={false} />
          {editable && (
            <QuickForm
              fields={[["title", "Nombre del documento", "text", ""], ["kind", "Tipo", "select:Cédula del vehículo,Póliza,Inspección,Factura,Acta de asignación", "Póliza"], ["date", "Fecha del documento", "date", FLEET_SNAPSHOT], ["expiry", "Vencimiento (opcional)", "date", ""]]}
              submit="Agregar documento"
              optional={["expiry"]}
              onSubmit={(d) => act({ type: "vehicle-doc", record: { vehicleId: v.id, title: d.title, kind: d.kind as "Póliza", date: d.date, expiry: d.expiry || undefined } })}
            />
          )}
        </>
      )}
      {tab === "Historial" && (
        <ol className="fl-history">
          {fleet.history.filter((h) => h.vehicleId === v.id).map((h) => (
            <li key={h.id}><History size={13} /> <b>{fmtDate(h.date)}</b> {h.text}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

function KmForm({ v }: { v: Vehicle }) {
  const { act } = useApp();
  const [km, setKm] = useState(String(v.km));
  return (
    <form className="fl-km" onSubmit={(e) => { e.preventDefault(); act({ type: "vehicle-km", id: v.id, km: Number(km), date: FLEET_SNAPSHOT }); }}>
      <Gauge size={15} />
      <input type="number" min={v.km} value={km} onChange={(e) => setKm(e.target.value)} aria-label="Kilometraje actual" />
      <button className="btn" type="submit">Actualizar kilometraje</button>
    </form>
  );
}

function CloseService({ id }: { id: string }) {
  const { act, state } = useApp();
  const [cost, setCost] = useState("");
  const [account, setAccount] = useState("");
  return (
    <form className="fl-km" onSubmit={(e) => { e.preventDefault(); act({ type: "vehicle-service-close", id, cost: Number(cost || 0), date: FLEET_SNAPSHOT, account: account || undefined }); }}>
      <input type="number" min={0} placeholder="Monto" value={cost} onChange={(e) => setCost(e.target.value)} aria-label="Monto del taller" />
      <select value={account} onChange={(e) => setAccount(e.target.value)} aria-label="Cuenta de pago (PYG)"><option value="">Cuenta PYG predeterminada</option>{accountsOf(state).filter((a) => a.currency === "PYG" && !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <button className="btn small" type="submit">Cerrar</button>
    </form>
  );
}

function ObligationForm({ vehicleId }: { vehicleId: string }) {
  const { act } = useApp();
  return (
    <QuickForm
      fields={[["kind", "Obligación", `select:${OBLIGATION_KINDS.join(",")}`, "Seguro"], ["due", "Vence", "date", ""], ["amount", "Monto estimado (₲)", "number", ""], ["provider", "Entidad", "text", ""], ["reference", "Póliza / referencia", "text", ""]]}
      submit="Agregar al seguimiento"
      optional={["amount"]}
      onSubmit={(d) => act({ type: "vehicle-obligation-add", record: { vehicleId, kind: d.kind as ObligationKind, due: d.due, amount: d.amount ? Number(d.amount) : undefined, provider: d.provider || undefined, reference: d.reference || undefined } })}
    />
  );
}

function QuickForm({ fields, submit, onSubmit, optional = [] }: { fields: [string, string, string, string][]; submit: string; onSubmit: (d: Record<string, string>) => boolean; optional?: string[] }) {
  const { state } = useApp();
  const init = Object.fromEntries(fields.map(([k, , , v]) => [k, v]));
  const [d, setD] = useState<Record<string, string>>(init);
  return (
    <form className="fl-quick" onSubmit={(e) => { e.preventDefault(); if (onSubmit(d)) setD(init); }}>
      {fields.map(([k, label, type]) => (
        <label key={k}>
          {label}
          {type === "account" ? <select value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })}><option value="">Cuenta PYG predeterminada</option>{accountsOf(state).filter((a) => a.currency === "PYG" && !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select> : type.startsWith("select:") ? (
            <select value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })}>{type.slice(7).split(",").map((o) => <option key={o}>{o}</option>)}</select>
          ) : (
            <input type={type} value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} required={!optional.includes(k) && (type !== "text" || k === "description" || k === "title")} step={type === "number" ? "any" : undefined} min={type === "number" ? 0 : undefined} />
          )}
        </label>
      ))}
      <button className="btn primary" type="submit">{submit}</button>
    </form>
  );
}
