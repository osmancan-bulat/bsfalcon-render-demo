"use client";
// Entregas y postventa: proceso de entrega y escrituración por unidad vendida, reclamos de clientes y avisos de
// cuotas vencidas. Desde aquí una unidad entregada se transfiere, de forma controlada, a Administración de edificios.
// Todos los registros son de demostración; no se envían SMS, correos ni WhatsApp.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, Undo2, KeyRound, MessageSquarePlus, BellPlus, Building } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Badge, Panel, Empty } from "../enterprise/shared";
import { SNAPSHOT, allCustomers, accountOf, paymentRows, pname, contractCurrency, contractParkingCodes } from "@/lib/enterprise";
import { HANDOVER_STEPS, TICKET_CATEGORIES, handoverProgress, isDelivered, type Ticket, type TicketCategory } from "@/lib/aftersales";
import { seedBuildings } from "@/lib/buildings";
import { unitById } from "@/lib/units";
import { date, moneyIn } from "@/lib/data";
import { CURRENCIES, curOf } from "@/lib/currency";
import { inCurrency } from "./use-in-currency";

type Filter = "proceso" | "entregadas" | "sin" | "todas";

export default function AftersalesView() {
  const { state, act, project } = useApp();
  const [filter, setFilter] = useState<Filter>("todas");
  const [sel, setSel] = useState<string | null>(null);
  const [stepDate, setStepDate] = useState(SNAPSHOT);
  const [tab, setTab] = useState<"entrega" | "reclamos" | "mora">("entrega");

  const sold = useMemo(
    () => allCustomers(state).filter((c) => project === "all" || c.project === project),
    [state, project],
  );
  const rows = sold.map((c) => ({ c, p: handoverProgress(state.aftersales, c.id), delivered: isDelivered(state.aftersales, c.id) }));
  const counts = {
    proceso: rows.filter((r) => !r.delivered && r.p.done > 0).length,
    entregadas: rows.filter((r) => r.delivered).length,
    sin: rows.filter((r) => r.p.done === 0).length,
    todas: rows.length,
  };
  const list = rows
    .filter((r) => (filter === "todas" ? true : filter === "entregadas" ? r.delivered : filter === "proceso" ? !r.delivered && r.p.done > 0 : r.p.done === 0))
    .sort((a, b) => a.c.project.localeCompare(b.c.project) || (unitById(a.c.id)?.no ?? 0) - (unitById(b.c.id)?.no ?? 0));
  const current = rows.find((r) => r.c.id === sel) ?? list[0];

  const tickets = (state.aftersales?.tickets ?? []).filter((t) => project === "all" || t.project === project);
  const openTickets = tickets.filter((t) => t.status !== "Resuelto");

  // Cuotas vencidas: cada moneda en su propia lista (nunca se suman)
  const overdueBy = CURRENCIES.map((cur) => ({
    cur,
    rows: inCurrency(cur, () => paymentRows(state)).filter((r) => r.remaining > 0 && r.due < SNAPSHOT && (project === "all" || r.project === project)),
  }));
  const overdueCount = overdueBy.reduce((a, x) => a + x.rows.length, 0);

  return (
    <div className="fc-page bg-as">
      <header className="fc-head">
        <div>
          <span className="eyebrow">Entregas y postventa · {project === "all" ? "Todos los proyectos" : pname(project)}</span>
          <h1>Entregas, escrituras y atención al cliente</h1>
          <p>
            Para cada unidad vendida: control de saldo, inspección, entrega de llaves, escrituración y alta en la administración del
            edificio. LUZZO está en obra: hoy ninguna unidad fue entregada. Registros de demostración; no se envían mensajes.
          </p>
        </div>
        <div className="fc-switch" role="tablist" aria-label="Secciones de postventa">
          <button role="tab" aria-selected={tab === "entrega"} className={tab === "entrega" ? "active" : ""} onClick={() => setTab("entrega")}>Entregas</button>
          <button role="tab" aria-selected={tab === "reclamos"} className={tab === "reclamos" ? "active" : ""} onClick={() => setTab("reclamos")}>Reclamos ({openTickets.length})</button>
          <button role="tab" aria-selected={tab === "mora"} className={tab === "mora" ? "active" : ""} onClick={() => setTab("mora")}>Cuotas vencidas ({overdueCount})</button>
        </div>
      </header>

      <section className="fc-kpis">
        <div className="fc-kpi"><span>Unidades vendidas</span><b>{rows.length}</b><small>todas las monedas · cantidad</small></div>
        <div className="fc-kpi"><span>Entregadas</span><b>{counts.entregadas}</b><small>con acta de entrega</small></div>
        <div className="fc-kpi"><span>En proceso</span><b>{counts.proceso}</b><small>algún paso completado</small></div>
        <div className="fc-kpi warn"><span>Reclamos abiertos</span><b>{openTickets.length}</b><small>{openTickets.filter((t) => t.priority === "Alta").length} de prioridad alta</small></div>
        <div className="fc-kpi warn"><span>Cuotas vencidas</span><b>{overdueCount}</b><small>separadas por moneda</small></div>
      </section>

      {tab === "entrega" && (
        <div className="fc-grid">
          <Panel
            title="Unidades vendidas"
            subtitle="Avance del proceso · elija una unidad"
            action={
              <div className="fc-switch small">
                {(["todas", "proceso", "entregadas", "sin"] as Filter[]).map((f) => (
                  <button key={f} className={filter === f ? "active" : ""} onClick={() => setFilter(f)}>
                    {{ proceso: "En proceso", entregadas: "Entregadas", sin: "Sin iniciar", todas: "Todas" }[f]} {counts[f]}
                  </button>
                ))}
              </div>
            }
          >
            {list.length === 0 ? (
              <Empty title="Sin registros" detail="No hay unidades vendidas con este filtro." />
            ) : (
              <ul className="bg-hlist">
                {list.slice(0, 80).map(({ c, p, delivered }) => (
                  <li key={c.id}>
                    <button className={current?.c.id === c.id ? "active" : ""} onClick={() => setSel(c.id)}>
                      <span><b>{unitById(c.id)?.label ?? c.id}</b> · {c.name}<small>{pname(c.project)} · {unitById(c.id)?.type}</small></span>
                      <span className="bg-steps-dots" aria-label={`${p.done}/${p.total} pasos`}>
                        {p.steps.map((s) => <i key={s.key} className={s.date ? "on" : ""} />)}
                      </span>
                      {delivered ? <Badge tone="green">Entregada</Badge> : <Badge tone={p.done ? "amber" : "neutral"}>{p.next?.title}</Badge>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {current && <HandoverCard key={current.c.id} id={current.c.id} stepDate={stepDate} setStepDate={setStepDate} />}
        </div>
      )}

      {tab === "reclamos" && <Tickets tickets={tickets} soldIds={sold.map((c) => c.id)} />}

      {tab === "mora" && (
        <div className="fc-grid three">
          {overdueBy.map(({ cur, rows }) => (
            <Panel key={cur} title={`Vencidas · ${cur}`} subtitle={`${rows.length} cuotas · ${rows.length ? moneyIn(rows.reduce((a, r) => a + r.remaining, 0), cur) : "—"}`}>
              <ul className="fh-list">
                {rows.slice(0, 10).map((r) => {
                  const c = sold.find((x) => x.id === r.customerId);
                  const rid = `REM-MORA-${r.id}`;
                  const exists = state.reminders.some((x) => x.id === rid);
                  return (
                    <li key={r.id}>
                      <span className="fh-date red">{-r.days} d</span>
                      <span><b>{c?.name ?? r.customerId}</b><small>Depto. {unitById(r.customerId)?.label} · {r.label} · {date(r.due)}</small></span>
                      <em className="neg">{moneyIn(r.remaining, cur)}</em>
                      <button
                        className="icon-button"
                        disabled={exists}
                        title={exists ? "Recordatorio creado" : "Crear recordatorio en la aplicación"}
                        aria-label="Crear recordatorio"
                        onClick={() =>
                          act({ type: "reminder", record: { id: rid, project: r.project, title: `Llamar por mora: ${c?.name ?? r.customerId} · Depto. ${unitById(r.customerId)?.label} · ${moneyIn(r.remaining, cur)}`, due: SNAPSHOT, done: false, owner: "Cobranzas" } })
                        }
                      >
                        {exists ? <Check size={15} /> : <BellPlus size={15} />}
                      </button>
                    </li>
                  );
                })}
                {rows.length === 0 && <li className="muted">Sin cuotas vencidas.</li>}
              </ul>
            </Panel>
          ))}
          <p className="fc-note">Los recordatorios se crean solo dentro de la aplicación (Centro de Vencimientos). No se envían mensajes al cliente.</p>
        </div>
      )}
    </div>
  );
}

function HandoverCard({ id, stepDate, setStepDate }: { id: string; stepDate: string; setStepDate: (d: string) => void }) {
  const { state, act } = useApp();
  const c = allCustomers(state).find((x) => x.id === id);
  if (!c) return null;
  const u = unitById(id);
  const cur = curOf(c);
  const acc = inCurrency(cur, () => accountOf(state, c));
  const p = handoverProgress(state.aftersales, id);
  const tickets = (state.aftersales?.tickets ?? []).filter((t) => t.unitId === id);
  const bld = state.buildings ?? seedBuildings;
  const inAdmin = bld.bunits.find((b) => b.unitId === id && !b.sim);
  const delivered = isDelivered(state.aftersales, id);
  return (
    <Panel title={`Depto. ${u?.label ?? id} · ${c.name}`} subtitle={`${pname(c.project)} · ${u?.floorLabel ?? ""} · ${u?.type ?? ""} · ${u?.gross ?? ""} m²${contractParkingCodes(state, id).length ? ` · cochera ${contractParkingCodes(state, id).join(", ")}` : ""}`} className="bg-hcard">
      <dl className="fh-figs">
        <div><dt>Contrato</dt><dd>{moneyIn(c.price, cur)}<small>contrato en {cur}</small></dd></div>
        <div><dt>Cobrado</dt><dd>{moneyIn(acc.collected, cur)}<small>{Math.round((acc.collected / c.price) * 100)} %</small></dd></div>
        <div><dt>Saldo de compraventa</dt><dd className={acc.overdue ? "neg" : ""}>{moneyIn(acc.balance, cur)}<small>{acc.overdue ? `${moneyIn(acc.overdue, cur)} vencido` : "sin atraso"}</small></dd></div>
      </dl>
      {acc.balance > 0 && !p.steps[2].date && (
        <p className="callout">Entregar las llaves con saldo pendiente depende de la política de la empresa (aviso de la demo; el sistema no lo bloquea).</p>
      )}
      <ol className="bg-steps">
        {p.steps.map((s, i) => {
          const prevDone = i === 0 || !!p.steps[i - 1].date;
          const nextDone = !!p.steps[i + 1]?.date;
          const admin = s.key === "administracion";
          return (
            <li key={s.key} className={s.date ? "done" : prevDone ? "next" : ""}>
              <span className="bg-step-no">{s.date ? <Check size={13} /> : i + 1}</span>
              <span><b>{s.title}</b><small>{s.date ? `${date(s.date)} · ${s.detail}` : s.detail}</small></span>
              {admin ? null : s.date ? (
                <button className="btn small" disabled={nextDone} title={nextDone ? "Primero deshaga el paso siguiente" : "Deshacer el paso"} onClick={() => act({ type: "handover-step", unit: id, key: s.key, date: null })}>
                  <Undo2 size={13} /> Deshacer
                </button>
              ) : prevDone ? (
                <button className="btn primary small" onClick={() => act({ type: "handover-step", unit: id, key: s.key, date: stepDate })}>
                  {s.key === "llaves" ? <KeyRound size={13} /> : <Check size={13} />} Completar
                </button>
              ) : null}
            </li>
          );
        })}
      </ol>
      <label className="fc-select">
        Fecha de la operación
        <input type="date" value={stepDate} onChange={(e) => setStepDate(e.target.value)} />
      </label>
      <div className="cu-transfer">
        <b><Building size={15} /> Administración del edificio</b>
        {inAdmin ? (
          <p>Unidad en administración desde {date(inAdmin.since)}. Las expensas se facturan aparte; el saldo de compraventa sigue en esta ficha.</p>
        ) : delivered ? (
          <>
            <p>Llaves entregadas. Al transferir, la unidad pasa al consorcio con el propietario {c.name}. La deuda de compraventa
              ({moneyIn(acc.balance, cur)}) <b>no</b> se traslada a expensas.</p>
            <button className="btn primary small" onClick={() => act({ type: "bld-transfer", unitId: id, label: u?.label ?? id, m2: u?.gross ?? 0, owner: c.name, resident: c.name, residentType: "Propietario", date: stepDate })}>
              Transferir a administración
            </button>
          </>
        ) : (
          <p className="muted">Disponible después de registrar la entrega de llaves.</p>
        )}
      </div>
      <div className="form-actions left">
        <Link className="btn" href={`/clientes?cliente=${encodeURIComponent(id)}`}>Ficha del cliente y estado de cuenta</Link>
        <Link className="btn" href="/documentos">Documentos</Link>
      </div>
      {tickets.length > 0 && (
        <>
          <h3 className="bg-sub">Reclamos de esta unidad</h3>
          <ul className="fh-list">
            {tickets.map((t) => (
              <li key={t.id}>
                <Badge tone={t.status === "Resuelto" ? "neutral" : t.priority === "Alta" ? "red" : "amber"}>{t.status}</Badge>
                <span><b>{t.id} · {t.title}</b><small>{t.category} · {date(t.opened)}</small></span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="fc-note">Moneda: {contractCurrency(state, id)} · los montos se muestran sin conversión.</p>
    </Panel>
  );
}

function Tickets({ tickets, soldIds }: { tickets: Ticket[]; soldIds: string[] }) {
  const { state, act } = useApp();
  const [status, setStatus] = useState<"Abiertos" | "Todos">("Abiertos");
  const [form, setForm] = useState({ unitId: "", category: TICKET_CATEGORIES[0] as TicketCategory, title: "", priority: "Normal" as Ticket["priority"], note: "" });
  const [note, setNote] = useState<Record<string, string>>({});
  const shown = tickets.filter((t) => status === "Todos" || t.status !== "Resuelto");
  const names = new Map(allCustomers(state).map((c) => [c.id, c.name]));
  const unitOptions = soldIds
    .map((id) => ({ id, no: unitById(id)?.no ?? 0, label: `Depto. ${unitById(id)?.label ?? id} · ${names.get(id) ?? ""} · ${pname(unitById(id)?.project ?? "")}` }))
    .sort((a, b) => a.no - b.no);
  return (
    <div className="fc-grid">
      <Panel
        title="Reclamos y consultas"
        subtitle="Obra, terminaciones, documentación, cesiones, garantía y administración"
        action={
          <div className="fc-switch small">
            {(["Abiertos", "Todos"] as const).map((s) => (
              <button key={s} className={status === s ? "active" : ""} onClick={() => setStatus(s)}>{s}</button>
            ))}
          </div>
        }
      >
        {shown.length === 0 ? (
          <Empty title="No hay reclamos abiertos" />
        ) : (
          <ul className="bg-tickets">
            {shown.map((t) => (
              <li key={t.id} className={t.priority === "Alta" && t.status !== "Resuelto" ? "hi" : ""}>
                <header>
                  <b>{t.id} · {t.title}</b>
                  <Badge tone={t.status === "Resuelto" ? "neutral" : t.status === "En proceso" ? "info" : "amber"}>{t.status}</Badge>
                </header>
                <small>Depto. {unitById(t.unitId)?.label ?? t.unitId} · {names.get(t.unitId) ?? ""} · {pname(t.project)} · {t.category} · abierto {date(t.opened)}{t.closed ? ` · cerrado ${date(t.closed)}` : ""}</small>
                {t.notes.length > 0 && (
                  <ul className="bg-notes">
                    {t.notes.map((n, i) => <li key={i}><em>{date(n.date)}</em> {n.text}</li>)}
                  </ul>
                )}
                {t.status !== "Resuelto" && (
                  <div className="bg-ticket-actions">
                    <input placeholder="Agregar nota (opcional)" value={note[t.id] ?? ""} onChange={(e) => setNote({ ...note, [t.id]: e.target.value })} aria-label={`Nota de ${t.id}`} />
                    {t.status === "Abierto" && (
                      <button className="btn small" onClick={() => act({ type: "ticket-update", id: t.id, status: "En proceso", note: note[t.id], date: SNAPSHOT }) && setNote({ ...note, [t.id]: "" })}>Tomar</button>
                    )}
                    <button className="btn primary small" onClick={() => act({ type: "ticket-update", id: t.id, status: "Resuelto", note: note[t.id], date: SNAPSHOT }) && setNote({ ...note, [t.id]: "" })}>Resuelto</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Nuevo reclamo" subtitle="Vinculado a una unidad vendida">
        <form
          className="bg-form"
          onSubmit={(e) => {
            e.preventDefault();
            const u = unitById(form.unitId);
            if (act({ type: "ticket-create", record: { unitId: form.unitId, project: u?.project ?? "", category: form.category, title: form.title, priority: form.priority, opened: SNAPSHOT, note: form.note } }))
              setForm({ ...form, title: "", note: "" });
          }}
        >
          <label>Unidad<select required value={form.unitId} onChange={(e) => setForm({ ...form, unitId: e.target.value })}>
            <option value="">Elegir…</option>
            {unitOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select></label>
          <label>Categoría<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TicketCategory })}>
            {TICKET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select></label>
          <label>Reclamo<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ej.: consulta por cambio de piso del baño" /></label>
          <label>Prioridad<select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Ticket["priority"] })}><option>Normal</option><option>Alta</option></select></label>
          <label>Nota<textarea rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          <button className="btn primary" type="submit"><MessageSquarePlus size={15} /> Abrir reclamo</button>
        </form>
      </Panel>
    </div>
  );
}

export { HANDOVER_STEPS };
