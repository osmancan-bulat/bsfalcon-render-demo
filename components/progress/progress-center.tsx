"use client";
// Etapa 10 · Avance de obra. Arriba, en segundos: avance físico real vs planificado, gasto, certificado (tres medidas
// separadas), atrasos y lo que sigue. Debajo: cronograma, paquetes (con actualización rápida desde la obra) y bitácora.
// La dirección de obra registra avance, tareas, fotos y bitácora; los importes solo se ven con su propio permiso.
import { useMemo, useState } from "react";
import Link from "next/link";
import { HardHat, TriangleAlert, CalendarClock, Camera, Plus, Check, ChevronRight, NotebookPen } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import { useAuthOptional } from "../security/auth";
import Attachments from "../treasury/attachments";
import { useSticky } from "../use-sticky";
import { projects, pname, scheduleOf, SNAPSHOT, workList } from "@/lib/enterprise";
import { progressSummary, workCost, type WorkRow } from "@/lib/progress";
import { daysBetween } from "@/lib/progress-model";
import { moneyIn, date } from "@/lib/data";

const pts = (v: number) => `${v.toLocaleString("es-PY", { maximumFractionDigits: 1 })} puntos`;
const pct = (v: number | null) => (v === null ? "—" : `${v.toLocaleString("es-PY", { maximumFractionDigits: 1 })} %`);

export default function ProgressCenter() {
  const { state, project } = useApp();
  const auth = useAuthOptional();
  const can = (m: "santiye" | "presupuesto" | "hakedis", l: "view" | "edit" = "view") => !auth || auth.can(m, l);
  const edit = can("santiye", "edit");
  const withWork = projects.filter((p) => workList(state).some((w) => w.project === p.id) && (!auth?.user?.projects?.length || auth.user.projects.includes(p.id)));
  const [pick, setPick] = useSticky("avance:proyecto", withWork[0]?.id ?? "luzzo");
  const pid = project && project !== "all" ? project : pick;
  const [tab, setTab] = useSticky<"Paquetes" | "Cronograma" | "Bitácora">("avance:tab", "Paquetes");
  const [open, setOpen] = useState<string | null>(null);
  const p = useMemo(() => progressSummary(state, pid), [state, pid]);
  return (
    <section className="pr-page">
      <header className="sl-page-head">
        <div>
          <h1>Avance de obra</h1>
          <p>{`${pname(pid)} · avance físico, programa, tareas y bitácora de obra.`}</p>
        </div>
        {(!project || project === "all") && withWork.length > 1 && <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Proyecto">{withWork.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
      </header>
      {p.example && <p className="callout info pr-example">Fechas, tareas y bitácora de ejemplo: la dirección de obra debe cargar el programa real. El avance por paquete viene de los datos de ejemplo de LUZZO.</p>}

      <div className="pr-kpis">
        <div className={`pr-kpi ${p.gap !== null && p.gap <= -5 ? "bad" : ""}`}>
          <small>Avance físico</small>
          <b>{pct(p.physical)}</b>
          <span>{p.planned === null ? "sin programa completo" : `planificado ${pct(p.planned)} · ${p.gap !== null && p.gap < 0 ? `${pts(-p.gap)} atrás` : "al día"}`}</span>
          <i className="pr-bar"><em style={{ width: `${p.physical ?? 0}%` }} />{p.planned !== null && <u style={{ left: `${p.planned}%` }} title="Planificado" />}</i>
        </div>
        {can("presupuesto") && (
          <div className="pr-kpi">
            <small>Gasto (costo real / presupuesto)</small>
            <b>{pct(p.spentPct)}</b>
            <span><span className="fc-nw">{moneyIn(p.spent, "PYG")}</span>{" de "}<span className="fc-nw">{moneyIn(p.budget, "PYG")}</span></span>
          </div>
        )}
        {can("hakedis") && (
          <div className="pr-kpi">
            <small>Certificado a contratistas</small>
            <b>{pct(p.certifiedPct)}</b>
            <span><span className="fc-nw">{moneyIn(p.certified, "PYG")}</span>{" de "}<span className="fc-nw">{moneyIn(p.contractValue, "PYG")}</span></span>
          </div>
        )}
        <div className={`pr-kpi ${p.late.length ? "bad" : ""}`}>
          <small>Atrasos</small>
          <b>{p.late.length}</b>
          <span>{p.late.length ? p.late.map((w) => w.name.split(" · ")[0]).join(" · ") : "Ningún paquete atrasado"}</span>
        </div>
      </div>
      <p className="sl-sum-note">Tres medidas distintas: el avance físico lo mide la dirección de obra; el gasto sale del presupuesto; el certificado, de los certificados de obra aprobados. Una no se calcula a partir de la otra.</p>

      <div className="pr-now">
        <section className="pr-card">
          <h3><HardHat size={16} /> Fase actual</h3>
          <p className="pr-phase">{p.phase}</p>
          {p.late.map((w) => (
            <button key={w.id} type="button" className="pr-late" onClick={() => setOpen(w.id)}>
              <TriangleAlert size={14} /> <span><b>{w.name}</b><small>{`${w.progress} % real · ${pct(w.planned)} planificado${w.overdueDays ? ` · ${w.overdueDays} días después del fin` : ""}${w.schedule?.delayReason ? ` · ${w.schedule.delayReason}` : " · sin motivo cargado"}`}</small></span>
            </button>
          ))}
        </section>
        <section className="pr-card">
          <h3><CalendarClock size={16} /> Próximos 14 días</h3>
          <ul className="pr-tasks">
            {p.upcomingTasks.map((t) => <TaskRow key={t.id} t={t} edit={edit} />)}
            {p.startingSoon.map((w) => <li key={w.id} className="pr-start"><span><b>{`Inicio: ${w.name}`}</b><small>{date(w.schedule!.plannedStart)}</small></span></li>)}
            {!p.upcomingTasks.length && !p.startingSoon.length && <li className="muted small">Nada programado en los próximos 14 días.</li>}
          </ul>
        </section>
      </div>

      <div className="inv-tabs fc-tabs" role="tablist">
        {(["Paquetes", "Cronograma", "Bitácora"] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t === "Bitácora" ? `Bitácora (${p.logs.length})` : t}</button>)}
      </div>
      {tab === "Paquetes" && (
        <ul className="pr-list">
          {p.rows.map((w) => (
            <li key={w.id}>
              <button type="button" className={`pr-row ${w.late ? "late" : ""}`} onClick={() => setOpen(w.id)}>
                <span className="pr-main"><b>{w.name}</b><small>{`${w.company} · ${w.status}${w.schedule ? ` · ${date(w.schedule.plannedStart)} → ${date(w.schedule.plannedEnd)}` : ""}${w.openTasks.length ? ` · ${w.openTasks.length} tarea(s)` : ""}`}</small></span>
                <span className="pr-pct"><b>{`${w.progress} %`}</b><small>{w.planned === null ? `peso ${w.weight} %` : `plan ${pct(w.planned)}`}</small></span>
                <i className="pr-bar"><em style={{ width: `${w.progress}%` }} />{w.planned !== null && <u style={{ left: `${w.planned}%` }} />}</i>
                <ChevronRight size={16} aria-hidden />
              </button>
            </li>
          ))}
          {!p.rows.length && <Empty title="El proyecto no tiene paquetes de obra" />}
        </ul>
      )}
      {tab === "Cronograma" && <Gantt rows={p.rows} onOpen={setOpen} />}
      {tab === "Bitácora" && <Diary project={pid} edit={edit} />}
      {open && <WorkDrawer id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function TaskRow({ t, edit }: { t: { id: string; name: string; due: string; responsible: string; work?: string; done?: unknown }; edit: boolean }) {
  const { act } = useApp();
  const late = t.due < SNAPSHOT;
  return (
    <li className={late ? "late" : ""}>
      {edit && <button type="button" className="icon-button" aria-label={`Marcar como hecha: ${t.name}`} onClick={() => act({ type: "task-done", id: t.id, done: true })}><Check size={16} /></button>}
      <span><b>{t.name}</b><small>{`${date(t.due)}${late ? ` · ${daysBetween(t.due, SNAPSHOT)} días de atraso` : ""} · ${t.responsible}${t.work ? ` · ${t.work}` : ""}`}</small></span>
    </li>
  );
}

function Gantt({ rows, onOpen }: { rows: WorkRow[]; onOpen: (id: string) => void }) {
  const sch = rows.filter((w) => w.schedule);
  if (!sch.length) return <Empty title="Sin programa cargado" />;
  const start = sch.map((w) => w.schedule!.actualStart && w.schedule!.actualStart < w.schedule!.plannedStart ? w.schedule!.actualStart : w.schedule!.plannedStart).sort()[0];
  const end = sch.map((w) => (w.schedule!.actualEnd && w.schedule!.actualEnd > w.schedule!.plannedEnd ? w.schedule!.actualEnd : w.schedule!.plannedEnd)).sort().at(-1)!;
  const span = Math.max(1, daysBetween(start, end));
  const x = (d: string) => `${Math.min(100, Math.max(0, (daysBetween(start, d) / span) * 100))}%`;
  const months: string[] = [];
  for (let y = Number(start.slice(0, 4)), m = Number(start.slice(5, 7)); `${y}-${String(m).padStart(2, "0")}` <= end.slice(0, 7); m === 12 ? (y++, (m = 1)) : m++) if (m === 1 || m === 7) months.push(`${y}-${String(m).padStart(2, "0")}-01`);
  return (
    <section className="pr-gantt" aria-label="Cronograma">
      <div className="pr-g-axis">{months.map((m) => <span key={m} style={{ left: x(m) }}>{m.slice(5, 7) === "01" ? m.slice(0, 4) : `jul ${m.slice(2, 4)}`}</span>)}<i style={{ left: x(SNAPSHOT) }} title="Hoy" /></div>
      {sch.map((w) => {
        const sc = w.schedule!;
        const aEnd = sc.actualEnd ?? (w.progress > 0 ? SNAPSHOT : undefined);
        return (
          <button key={w.id} type="button" className={`pr-g-row ${w.late ? "late" : ""}`} onClick={() => onOpen(w.id)}>
            <span className="pr-g-name">{w.name}<small>{`${w.progress} % · plan ${pct(w.planned)}`}</small></span>
            <span className="pr-g-track">
              <i className="pr-g-plan" style={{ left: x(sc.plannedStart), width: `calc(${x(sc.plannedEnd)} - ${x(sc.plannedStart)})` }} />
              {sc.actualStart && aEnd && <i className="pr-g-real" style={{ left: x(sc.actualStart), width: `calc(${x(aEnd)} - ${x(sc.actualStart)})` }} />}
              <i className="pr-g-today" style={{ left: x(SNAPSHOT) }} />
            </span>
          </button>
        );
      })}
      <ul className="fc-legend"><li className="base">Planificado</li><li className="real">Ejecutado (inicio real → hoy o fin real)</li></ul>
    </section>
  );
}

function Diary({ project, edit }: { project: string; edit: boolean }) {
  const { state, act } = useApp();
  const p = progressSummary(state, project);
  const [f, setF] = useState({ date: SNAPSHOT, workId: "", text: "", weather: "", crew: "" });
  const [photos, setPhotos] = useState<string | null>(null);
  return (
    <div className="sl-stack">
      {edit && (
        <form className="sl-grid pr-diary-form" onSubmit={(e) => { e.preventDefault(); if (act({ type: "site-log", record: { project, date: f.date, ...(f.workId ? { workId: f.workId } : {}), text: f.text, ...(f.weather ? { weather: f.weather } : {}), ...(f.crew ? { crew: Number(f.crew) } : {}) } })) setF({ ...f, text: "", crew: "" }); }}>
          <label className="span2">Qué pasó hoy en la obra<textarea rows={3} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} required placeholder="Trabajos realizados, entregas, inspecciones, problemas…" /></label>
          <label>Fecha<input type="date" max={SNAPSHOT} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
          <label>Paquete<select value={f.workId} onChange={(e) => setF({ ...f, workId: e.target.value })}><option value="">General</option>{p.rows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <label>Clima<select value={f.weather} onChange={(e) => setF({ ...f, weather: e.target.value })}><option value="">—</option>{["Soleado", "Nublado", "Lluvia", "Tormenta", "Viento"].map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>Personal en obra<input inputMode="numeric" value={f.crew} onChange={(e) => setF({ ...f, crew: e.target.value.replace(/\D/g, "") })} /></label>
          <div className="sl-wizard-foot span2"><span /><button className="btn primary"><NotebookPen size={15} /> Guardar en la bitácora</button></div>
        </form>
      )}
      <ul className="pr-logs">
        {p.logs.map((l) => (
          <li key={l.id}>
            <div className="pr-log-head"><b>{date(l.date)}</b><small>{[l.workId ? p.rows.find((w) => w.id === l.workId)?.name : "General", l.weather, l.crew !== undefined ? `${l.crew} personas` : "", l.by, l.example ? "ejemplo" : ""].filter(Boolean).join(" · ")}</small></div>
            <p>{l.text}</p>
            <button type="button" className="btn small ghost" aria-expanded={photos === l.id} onClick={() => setPhotos(photos === l.id ? null : l.id)}><Camera size={14} /> Fotos y documentos</button>
            {photos === l.id && <Attachments record={l.id} project={project} module="santiye" kind="Foto de obra" sensitive={false} accept="image/jpeg,image/png,application/pdf" />}
          </li>
        ))}
        {!p.logs.length && <li className="muted small">Sin registros en la bitácora.</li>}
      </ul>
    </div>
  );
}

function WorkDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, act } = useApp();
  const auth = useAuthOptional();
  const can = (m: "santiye" | "presupuesto" | "hakedis", l: "view" | "edit" = "view") => !auth || auth.can(m, l);
  const edit = can("santiye", "edit");
  const w = workList(state).find((x) => x.id === id)!;
  const row = progressSummary(state, w.project).rows.find((x) => x.id === id)!;
  const sc = scheduleOf(state)[id];
  const [prog, setProg] = useState(String(w.progress));
  const [note, setNote] = useState("");
  const [sched, setSched] = useState(false);
  const [sf, setSf] = useState({ plannedStart: sc?.plannedStart ?? SNAPSHOT, plannedEnd: sc?.plannedEnd ?? SNAPSHOT, responsible: sc?.responsible ?? "", delayReason: sc?.delayReason ?? "" });
  const [task, setTask] = useState({ name: "", due: SNAPSHOT, responsible: sc?.responsible ?? "" });
  const cost = can("presupuesto") || can("hakedis") ? workCost(state, id) : null;
  const log = (state.progressLog ?? []).filter((e) => e.workId === id).slice().reverse();
  const n = Number(prog);
  return (
    <Drawer open wide title={w.name} eyebrow={`${pname(w.project)} · ${w.company}`} onClose={onClose}>
      <dl className="bc-money">
        <div className={row.late ? "bad" : ""}><dt>Avance real</dt><dd>{`${w.progress} %`}</dd><small>{row.status}</small></div>
        <div><dt>Planificado hoy</dt><dd>{pct(row.planned)}</dd>{row.gap !== null && <small>{row.gap < 0 ? `${pts(-row.gap)} atrás` : "al día"}</small>}</div>
        <div><dt>Inicio</dt><dd>{sc ? date(sc.plannedStart) : "—"}</dd><small>{sc?.actualStart ? `real ${date(sc.actualStart)}` : "sin inicio real"}</small></div>
        <div><dt>Fin</dt><dd>{sc ? date(sc.plannedEnd) : "—"}</dd><small>{sc?.actualEnd ? `real ${date(sc.actualEnd)}` : row.overdueDays ? `${row.overdueDays} días de atraso` : "pendiente"}</small></div>
        <div><dt>Peso en el proyecto</dt><dd>{`${w.weight} %`}</dd></div>
        <div><dt>Responsable</dt><dd className="pr-resp">{sc?.responsible ?? "—"}</dd><small>{`contratista: ${w.company}`}</small></div>
      </dl>
      {sc?.delayReason && <p className="callout warn"><TriangleAlert size={14} /> {sc.delayReason}</p>}
      {edit && (
        <form className="pr-quick" onSubmit={(e) => { e.preventDefault(); if (act({ type: "work-progress", id, progress: n, date: SNAPSHOT, note })) setNote(""); }}>
          <label>Nuevo avance (%)<input type="number" min={0} max={100} inputMode="numeric" value={prog} onChange={(e) => setProg(e.target.value)} /></label>
          <div className="pr-steps">{[5, 10, 25].map((d) => <button key={d} type="button" className="btn small" onClick={() => setProg(String(Math.min(100, (Number(prog) || 0) + d)))}>{`+${d}`}</button>)}<button type="button" className="btn small" onClick={() => setProg("100")}>Terminado</button></div>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={n < w.progress ? "Motivo de la corrección (obligatorio)" : "Qué se hizo (opcional)"} aria-label="Nota del avance" />
          <button className="btn primary" disabled={!Number.isFinite(n) || n === w.progress}>Guardar avance</button>
        </form>
      )}
      <h4 className="pr-h">Fotos y documentos técnicos</h4>
      <Attachments record={id} project={w.project} module="santiye" kind="Foto de obra" sensitive={false} accept="image/jpeg,image/png,application/pdf" />
      <h4 className="pr-h">{`Tareas (${row.openTasks.length} abiertas)`}</h4>
      <ul className="pr-tasks">
        {row.tasks.map((t) => (
          <li key={t.id} className={t.done ? "done" : t.due < SNAPSHOT ? "late" : ""}>
            {edit && <button type="button" className="icon-button" aria-label={t.done ? `Reabrir: ${t.name}` : `Marcar como hecha: ${t.name}`} onClick={() => act({ type: "task-done", id: t.id, done: !t.done })}><Check size={16} /></button>}
            <span><b>{t.name}</b><small>{`${date(t.due)} · ${t.responsible}${t.done ? ` · hecha ${date((t.done as { date: string }).date)}` : ""}`}</small></span>
          </li>
        ))}
        {!row.tasks.length && <li className="muted small">Sin tareas.</li>}
      </ul>
      {edit && (
        <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "task-create", record: { workId: id, ...task } })) setTask({ ...task, name: "" }); }}>
          <input value={task.name} onChange={(e) => setTask({ ...task, name: e.target.value })} placeholder="Nueva tarea" aria-label="Nueva tarea" />
          <input type="date" value={task.due} onChange={(e) => setTask({ ...task, due: e.target.value })} aria-label="Fecha límite" />
          <input value={task.responsible} onChange={(e) => setTask({ ...task, responsible: e.target.value })} placeholder="Responsable" aria-label="Responsable" />
          <button className="btn small primary" disabled={!task.name.trim()}><Plus size={14} /> Agregar</button>
        </form>
      )}
      {edit && <button type="button" className="btn small ghost" onClick={() => setSched((v) => !v)}>Programa, responsable y motivo de atraso</button>}
      {sched && (
        <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); if (act({ type: "work-schedule", id, patch: sf })) setSched(false); }}>
          <label>Inicio planificado<input type="date" value={sf.plannedStart} onChange={(e) => setSf({ ...sf, plannedStart: e.target.value })} /></label>
          <label>Fin planificado<input type="date" value={sf.plannedEnd} onChange={(e) => setSf({ ...sf, plannedEnd: e.target.value })} /></label>
          <label className="span2">Responsable<input value={sf.responsible} onChange={(e) => setSf({ ...sf, responsible: e.target.value })} /></label>
          <label className="span2">Motivo del atraso (si corresponde)<input value={sf.delayReason} onChange={(e) => setSf({ ...sf, delayReason: e.target.value })} /></label>
          <div className="sl-wizard-foot span2"><button type="button" className="btn ghost" onClick={() => setSched(false)}>Cancelar</button><button className="btn primary">Guardar programa</button></div>
        </form>
      )}
      {cost && (
        <>
          <h4 className="pr-h">Costo y certificados del paquete</h4>
          <dl className="bc-money">
            {can("presupuesto") && <div><dt>{`Presupuesto · ${cost.lines.map((l) => l.name).join(", ") || "sin rubro"}`}</dt><dd>{moneyIn(cost.budget, "PYG")}</dd><small>{`costo real ${moneyIn(cost.spent, "PYG")}`}</small></div>}
            {can("hakedis") && <div><dt>Valor del paquete</dt><dd>{moneyIn(cost.value, "PYG")}</dd></div>}
          </dl>
          {can("hakedis") && (
            <ul className="sl-ops fc-mov">
              {cost.requests.map((r) => <li key={r.id}><Link className="fc-mrow" href={`/${r.type === "Compra" ? "compras" : "certificaciones"}/?abrir=request:${r.id}`}><span className="sl-op-main"><b>{`${r.id} · ${r.type}`}</b><small>{`${r.name} · ${r.status}`}</small></span><span className="sl-op-amt">{moneyIn(r.amount, "PYG")}</span></Link></li>)}
              {!cost.requests.length && <li className="muted small">Sin compras ni certificados de este contratista.</li>}
            </ul>
          )}
          {can("presupuesto") && <Link className="btn small ghost" href="/presupuestos/">Ver presupuesto</Link>}
        </>
      )}
      {log.length > 0 && (
        <>
          <h4 className="pr-h">Historial de avance</h4>
          <ol className="sl-timeline">{log.map((e, i) => <li key={i}><p>{`${e.from} % → ${e.to} %${e.note ? ` · ${e.note}` : ""}`}</p><small className="muted">{`${date(e.date)} · ${e.by}`}</small></li>)}</ol>
        </>
      )}
    </Drawer>
  );
}
