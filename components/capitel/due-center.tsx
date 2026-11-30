"use client";
import { useSticky } from "../use-sticky";
import { useDueActions } from "./due-actions";
// Centro de Vencimientos: todos los vencimientos de la empresa en una sola lista (cuotas, impuestos, vehículos,
// proveedores, contratos, edificio, mantenimiento y recordatorios). Fecha, responsable y días de aviso son editables.
// Los impuestos usan fechas de ejemplo: no se cargaron calendarios oficiales sin verificación.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CalendarDays, Pencil, Plus, Check, ExternalLink } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { Badge, Panel, Drawer, Empty } from "../enterprise/shared";
import type { Reminder } from "@/lib/enterprise";
import { REMINDER_LEADS, REMINDER_REPEATS, type ReminderRepeat } from "@/lib/reminder-schedule";
import { date, moneyIn } from "@/lib/data";
import { dueNature, DUE_BUCKETS, DUE_CATEGORIES, bucketOfDue, dayDiff, dueSummary, totalsByCurrency, type DueItem } from "@/lib/vencimientos";
import { spaceDues } from "@/lib/panel";
import { useViewer } from "../security/use-viewer";
import { canSeeDue } from "@/lib/access";

import type { Currency } from "@/lib/currency";

const OWNERS = ["Dirección", "Cobranzas", "Administración y Finanzas", "Administración", "Ventas", "Dirección técnica", "Administración de edificios"];
const VIEWS = ["Hoy", "Próximos", "Vencidos", "Completados"] as const;
type View = typeof VIEWS[number];
const REPEAT_LABEL: Record<ReminderRepeat, string> = {
  none: "Sin repetición", daily: "Cada día", weekly: "Cada semana", monthly: "Cada mes", yearly: "Cada año",
};

function dueView(item: Pick<DueItem, "due" | "done">): View {
  if (item.done) return "Completados";
  const bucket = bucketOfDue(item);
  return bucket === "Hoy" || bucket === "Vencidos" ? bucket : "Próximos";
}

export default function DueCenter({ scope = "all" }: { scope?: string }) {
  const viewer = useViewer();
  const { state, act, today } = useApp();
  const auth = useAuthOptional();
  const editable = !auth || auth.can("takvim", "edit");
  const da = useDueActions();
  const all = useMemo(() => spaceDues(state, "all", { viewer, project: scope }, Infinity, true), [state, viewer, scope, today]);
  const s = dueSummary(all);
  const [view, setView] = useSticky<View>("recordatorios:view", "Hoy");
  const [cat, setCat] = useSticky("vencimientos:cat", "Todas");
  const [owner, setOwner] = useSticky("vencimientos:owner", "Todos");
  const [edit, setEdit] = useState<DueItem | null>(null);
  const [adding, setAdding] = useState(false);
  const [vehiclePlate, setVehiclePlate] = useState("");
  const query = useSearchParams();
  const handledQuery = useRef<string | null>(null);
  useEffect(() => {
    const key = query.toString();
    if (handledQuery.current === key) return;
    handledQuery.current = key;
    const v = query.get("ver");
    if (v && (DUE_BUCKETS as string[]).includes(v)) setView(v === "Hoy" || v === "Vencidos" ? v : "Próximos");
    if (query.get("yeni") === "1") { setVehiclePlate(query.get("arac") ?? ""); setAdding(true); }
    const id = query.get("abrir");
    if (id) { const item = all.find((x) => x.id === id); if (item) { setView(dueView(item)); setCat("Todas"); setOwner("Todos"); setEdit(item); } }
  }, [query, all]);
  const owners = [...new Set([...OWNERS, ...all.map((x) => x.owner).filter(Boolean)])];
  const [visibleCount, setVisibleCount] = useState(40);
  useEffect(() => setVisibleCount(40), [view, cat, owner]);
  const inView = (x: DueItem) => dueView(x) === view;
  const list = all.filter((x) => inView(x) && (cat === "Todas" || x.cat === cat) && (owner === "Todos" || x.owner === owner));
  const counts: Record<View, number> = {
    Vencidos: s.overdue.length,
    Hoy: s.today.length,
    Próximos: s.week.length + s.month.length + s.later.length,
    Completados: all.filter((x) => x.done).length,
  };
  const totals = view === "Completados" ? {} : totalsByCurrency(list);
  return (
    <div className="fc-page cu-due">
      <header className="fc-head">
        <div>
          <h1>Recordatorios</h1>
          <p><span>Avisos de la empresa y del edificio</span> · <span>{date(today)}</span></p>
        </div>
        {editable && <button className="btn primary" onClick={() => setAdding(true)}><Plus size={15} /> Nuevo recordatorio</button>}
      </header>

      <div className="cu-due-tabs" role="tablist" aria-label="Período">
        {VIEWS.map((b) => (
          <button key={b} role="tab" aria-selected={view === b} className={`${view === b ? "on" : ""} ${b === "Vencidos" && counts[b] ? "bad" : ""}`} onClick={() => setView(b)}>
            {b}<b>{counts[b]}</b>
          </button>
        ))}
      </div>

      <Panel
        title={view}
        subtitle={`${list.length} vencimientos${Object.keys(totals).length ? " · " + (Object.entries(totals) as [Currency, number][]).map(([c, v]) => moneyIn(v, c)).join(" · ") : ""}`}
        action={
          <div className="cu-filters">
            <label>Categoría<select value={cat} onChange={(e) => setCat(e.target.value)}><option>Todas</option>{DUE_CATEGORIES.filter((c) => viewer === undefined || canSeeDue(viewer, { cat: c })).map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>Responsable<select value={owner} onChange={(e) => setOwner(e.target.value)}><option>Todos</option>{owners.map((o) => <option key={o} value={o}>{o === "Dirección" ? "Gerencia" : o}</option>)}</select></label>
          </div>
        }
      >
        {list.length === 0 ? (
          <Empty title="Sin vencimientos" detail="No hay vencimientos con estos filtros." />
        ) : (
          <div className="e-table-wrap">
            <table className="cu-due-table">
              <thead><tr><th>Fecha</th><th>Vencimiento</th><th>Categoría</th><th>Responsable</th><th>Aviso</th><th className="numeric">Monto</th><th /></tr></thead>
              <tbody>
                {(view === "Completados" ? [...list].reverse() : list).slice(0, visibleCount).map((x) => {
                  const d = dayDiff(x.due);
                  return (
                    <tr key={x.id} className={!x.done && d < 0 ? "late" : ""}>
                      <td data-label="Fecha"><b>{date(x.due)}{x.time ? ` · ${x.time}` : ""}</b><small>{x.done ? "realizado" : d < 0 ? `${-d} días de atraso` : d === 0 ? "hoy" : `en ${d} días`}</small></td>
                      <td data-label="Vencimiento">{x.cat === "Recordatorios" ? <button type="button" className="e-text-link reminder-subject" onClick={() => setEdit(x)}>{x.title}</button> : <Link href={x.href} className="e-text-link">{x.title} <ExternalLink size={12} /></Link>}<small>{x.detail}</small></td>
                      <td data-label="Categoría"><Badge tone={x.cat === "Impuestos" ? "amber" : x.cat.startsWith("Vehículos") ? "info" : x.cat === "Cuotas de clientes" ? "green" : "neutral"}>{x.cat}</Badge><small className={`dc-nat n-${dueNature(x).replace(/\s/g, "-").toLowerCase()}`}>{dueNature(x) === "Deuda" ? "Deuda" : dueNature(x) === "Estimado" ? "Gasto estimado" : dueNature(x) === "Recordatorio" ? "Solo recordatorio" : dueNature(x) === "Cobro condicional" ? "Cobro sin firmar" : dueNature(x) === "Cobro" ? "Por cobrar" : "Edificio"}</small></td>
                      <td data-label="Responsable">{x.owner === "Dirección" ? "Gerencia" : x.owner || "—"}{x.edited && <small>ajustado</small>}</td>
                      <td data-label="Aviso"><span>{x.lead === 1 ? "1 día antes" : `${x.lead} días antes`}</span>{x.repeat && x.repeat !== "none" && <small>{REPEAT_LABEL[x.repeat]}</small>}</td>
                      <td data-label="Monto" className="numeric">{x.amount && x.currency ? moneyIn(x.amount, x.currency) : "—"}</td>
                      <td className="dc-act">
                        {da.actions(x)}
                        {editable && <button className="icon-button" aria-label={`Editar ${x.title}`} title="Editar fecha, responsable y aviso" onClick={() => setEdit(x)}><Pencil size={15} /></button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {list.length > visibleCount && <button className="btn small" onClick={() => setVisibleCount(visibleCount + 40)}>Mostrar más</button>}
        <p className="fc-note">
          <CalendarDays size={13} /> Los avisos aparecen dentro de la aplicación según los días de anticipación configurados.
          Esta demo no envía notificaciones push cuando la aplicación está cerrada.
        </p>
      </Panel>

      {da.drawer}

      <Drawer open={!!edit} title={edit?.cat === "Recordatorios" ? "Recordatorio" : "Editar vencimiento"} eyebrow={edit?.cat} onClose={() => setEdit(null)}>
        {edit && <EditDue item={edit} owners={owners} editable={editable} onDone={() => setEdit(null)} />}
      </Drawer>
      <Drawer open={adding && editable} title="Nuevo recordatorio" eyebrow="CENTRO DE VENCIMIENTOS" onClose={() => setAdding(false)}>
        <form
          className="inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const field = (name: string) => String(f.get(name) ?? "");
            const record: Reminder = {
              id: `REM-${Date.now().toString(36)}`,
              project: scope,
              title: field("title"),
              due: field("due"),
              time: field("time"),
              repeat: field("repeat") as ReminderRepeat,
              lead: Number(field("lead")),
              owner: field("owner").trim() || undefined,
              done: false,
            };
            if (act({ type: "reminder", record })) {
              setView(dueView(record));
              setCat("Todas");
              setOwner("Todos");
              setAdding(false);
            }
          }}
        >
          <div className="form-grid">
            <label className="full">Asunto<input name="title" defaultValue={vehiclePlate ? `${vehiclePlate} · ` : ""} required placeholder="Ej.: renovar la póliza del vehículo" /></label>
            <label>Fecha<input name="due" type="date" defaultValue={today} required /></label>
            <label>Hora<input name="time" type="time" defaultValue="09:00" required /></label>
            <label>Frecuencia<select name="repeat">{REMINDER_REPEATS.map((r) => <option key={r} value={r}>{REPEAT_LABEL[r]}</option>)}</select></label>
            <label>Aviso (días antes)<select name="lead" defaultValue="1"><LeadOptions /></select></label>
            <label className="full">Responsable (opcional)<input name="owner" list="reminder-owners" maxLength={100} /></label>
            <datalist id="reminder-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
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

function EditDue({ item, owners, editable, onDone }: { item: DueItem; owners: string[]; editable: boolean; onDone: () => void }) {
  const { state, act } = useApp();
  const personal = item.cat === "Recordatorios";
  const reminder = personal ? state.reminders.find((r) => `REM:${r.id}` === item.id) : undefined;
  const [title, setTitle] = useState(item.title);
  const [time, setTime] = useState(item.time ?? "09:00");
  const [repeat, setRepeat] = useState<ReminderRepeat>(item.repeat ?? "none");
  const [due, setDue] = useState(item.due);
  const [owner, setOwner] = useState(item.owner);
  const [lead, setLead] = useState(String(item.lead));
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (editable && !item.done && (personal && reminder
          ? act({ type: "reminder-update", id: reminder.id, patch: { title, due, time, repeat, owner, lead: Number(lead) } })
          : act({ type: "due-meta", id: item.id, meta: { due, owner: owner.trim(), lead: Number(lead) } }))) onDone();
      }}
    >
      <p className="drawer-intro"><b>{item.title}</b><br />{item.detail}</p>
      <fieldset className="form-grid reminder-fields" disabled={!editable || item.done}>
        {personal && <label className="full">Asunto<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>}
        {personal && <label>Hora<input type="time" value={time} onChange={(e) => setTime(e.target.value)} required /></label>}
        {personal && <label>Frecuencia<select value={repeat} onChange={(e) => setRepeat(e.target.value as ReminderRepeat)}>{REMINDER_REPEATS.map((r) => <option key={r} value={r}>{REPEAT_LABEL[r]}</option>)}</select></label>}
        <label>Fecha de vencimiento<input type="date" value={due} onChange={(e) => setDue(e.target.value)} required /></label>
        <label>Responsable<input value={owner} list="due-edit-owners" onChange={(e) => setOwner(e.target.value)} /></label>
        <datalist id="due-edit-owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
        <label>Aviso (días antes)<select value={lead} onChange={(e) => setLead(e.target.value)}><LeadOptions current={item.lead} /></select></label>
      </fieldset>
      <p className="muted">
        {item.cat === "Cuotas de clientes"
          ? "Cambiar la fecha aquí solo ajusta el aviso; para reprogramar la cuota use la ficha del cliente."
          : "El ajuste queda registrado en el historial de operaciones."}
      </p>
      <div className="form-actions">
        {editable && !item.done && item.cat !== "Cuotas de clientes" && (
          <button type="button" className="btn" onClick={() => act(personal ? { type: "reminder-done", id: item.id.slice(4), complete: true } : { type: "due-meta", id: item.id, meta: { done: true } }) && onDone()}>
            <Check size={15} /> Marcar como realizado
          </button>
        )}
        <button type="button" className="btn" onClick={onDone}>Cancelar</button>
        {editable && !item.done && <button className="btn primary" type="submit">Guardar</button>}
      </div>
    </form>
  );
}

function LeadOptions({ current }: { current?: number }) {
  const choices: number[] = [...REMINDER_LEADS];
  if (current !== undefined && !choices.includes(current)) choices.push(current);
  return choices.sort((a, b) => a - b).map((n) => (
    <option key={n} value={n}>{n === 1 ? "1 día antes" : `${n} días antes`}</option>
  ));
}
