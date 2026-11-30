"use client";
// Etapa 11 · Entregas y postventa. En segundos: qué unidades se pueden entregar y por qué no las demás. Por unidad:
// pasos, turno, checklist editable, medidores, llaves, cochera, observaciones, fotos, acta imprimible e historial.
// Ventas ve comprador y cuenta; la dirección de obra trabaja checklist y observaciones sin datos comerciales.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { KeyRound, CalendarClock, TriangleAlert, Check, Printer, Search, Settings2, Plus, Trash2, ShieldCheck, Wrench } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import { useAuthOptional } from "../security/auth";
import BuyerCard, { QuickContact } from "../sales/buyer-card";
import Attachments from "../treasury/attachments";
import { useSticky } from "../use-sticky";
import { pname, SNAPSHOT, contractParkingCodes } from "@/lib/enterprise";
import { handoverRows, HANDOVER_STATUSES, type HandoverStatus } from "@/lib/handover";
import {
  HANDOVER_STEPS, TICKET_CATEGORIES, TICKET_STATUSES, TECHNICAL, checklistOf, warrantyFor, type Ticket, type TicketCategory, type TicketPriority, type CheckStatus, type ChecklistItem, type WarrantyRule,
} from "@/lib/aftersales";
import { unitById } from "@/lib/units";
import { date } from "@/lib/data";

function useAccess() {
  const auth = useAuthOptional();
  const can = (m: "satis" | "santiye" | "tahsilat", l: "view" | "edit" = "view") => !auth || auth.can(m, l);
  return { sales: can("satis"), salesEdit: can("satis", "edit"), site: can("santiye", "edit"), finance: can("tahsilat", "edit"), admin: !auth || auth.user?.role === "admin", docs: !auth || !!auth.perms?.flags.sensitiveDocs };
}
const TONE: Record<HandoverStatus, string> = { "Lista para entregar": "ok", "Turno agendado": "info", "Con observaciones": "bad", Pendiente: "neutral", Entregada: "done" };

export default function AftersalesCenter() {
  const { state, project } = useApp();
  const acc = useAccess();
  const [tab, setTab] = useSticky<"Entregas" | "Reclamos" | "Ajustes">("postventa:tab", "Entregas");
  const [filter, setFilter] = useSticky<HandoverStatus | "">("postventa:estado", "");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [newTicket, setNewTicket] = useState<string | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const u = p.get("unidad");
    if (u) {
      if (p.get("reclamo")) { setTab("Reclamos"); setNewTicket(u); } else { setTab("Entregas"); setOpen(u); }
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const scope = project && project !== "all" ? project : "all";
  const rows = useMemo(() => handoverRows(state, scope), [state, scope]);
  const counts = Object.fromEntries(HANDOVER_STATUSES.map((s) => [s, rows.filter((r) => r.status === s).length])) as Record<HandoverStatus, number>;
  const list = rows.filter((r) => (!filter || r.status === filter) && (!q || `${r.unit} ${acc.sales ? r.buyer : ""}`.toLowerCase().includes(q.toLowerCase())));
  // Sin permiso de ventas solo se ven observaciones y reclamos técnicos (nada comercial ni financiero del comprador).
  const tickets = (state.aftersales?.tickets ?? []).filter((t) => (scope === "all" || t.project === scope) && (acc.sales || TECHNICAL.includes(t.category)));
  const openT = tickets.filter((t) => t.status !== "Resuelto");
  return (
    <section className="ho-page">
      <header className="sl-page-head">
        <div>
          <h1>Entregas y postventa</h1>
          <p>{`${scope === "all" ? "Todos los proyectos" : pname(scope)} · qué se puede entregar, qué lo impide y la atención después de la entrega.`}</p>
        </div>
      </header>
      <div className="ho-counts" role="group" aria-label="Estado de las entregas">
        {HANDOVER_STATUSES.map((s) => (
          <button key={s} type="button" className={`ho-count t-${TONE[s]} ${filter === s ? "on" : ""}`} onClick={() => { setTab("Entregas"); setFilter(filter === s ? "" : s); }}>
            <b>{counts[s]}</b><small>{s}</small>
          </button>
        ))}
      </div>
      <div className="inv-tabs fc-tabs" role="tablist">
        {(["Entregas", "Reclamos", ...(acc.admin ? (["Ajustes"] as const) : [])] as const).map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t === "Reclamos" ? `Reclamos (${openT.length})` : t}</button>)}
      </div>
      {tab === "Entregas" && (
        <>
          <div className="inv-toolbar sl-filters">
            <label className="sl-search grow"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={acc.sales ? "Unidad o comprador…" : "Unidad…"} aria-label="Buscar unidad" /></label>
            {filter && <button className="btn small ghost" onClick={() => setFilter("")}>{`Quitar filtro: ${filter}`}</button>}
            <span className="inv-count">{`${list.length} unidades`}</span>
          </div>
          <ul className="ho-list">
            {list.map((r) => (
              <li key={r.id}>
                <button type="button" className={`ho-row t-${TONE[r.status]}`} onClick={() => setOpen(r.id)}>
                  <span className="ho-unit"><b>{r.unit}</b><small>{r.floor}</small></span>
                  <span className="ho-main">
                    <b>{acc.sales ? r.buyer : `Depto. ${r.unit}`}</b>
                    <small>{r.status === "Entregada" ? `Entregada ${date(r.deliveredOn!)}` : r.appointment ? `Turno ${date(r.appointment.date)} ${r.appointment.time}` : r.planned ? `Entrega planificada ${date(r.planned)}` : "Sin fecha planificada"}{r.responsible ? ` · ${r.responsible}` : ""}</small>
                    {r.blockers.length > 0 && <span className="ho-blockers">{r.blockers.map((b) => <i key={b}>{b}</i>)}</span>}
                  </span>
                  <span className={`ho-badge t-${TONE[r.status]}`}>{r.status}</span>
                </button>
                {acc.sales && r.status !== "Entregada" && <span className="ho-quick"><QuickContact contractId={r.id} /></span>}
              </li>
            ))}
            {!list.length && <Empty title="Sin unidades con este filtro" />}
          </ul>
        </>
      )}
      {tab === "Reclamos" && <Claims tickets={tickets} onNew={newTicket} clearNew={() => setNewTicket(null)} />}
      {tab === "Ajustes" && acc.admin && <Settings />}
      {open && <HandoverDrawer id={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

function HandoverDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, act } = useApp();
  const acc = useAccess();
  const a = state.aftersales;
  const row = handoverRows(state).find((r) => r.id === id);
  const meta = a?.meta?.[id] ?? {};
  const h = a?.handover[id] ?? {};
  const items = checklistOf(a);
  const checks = a?.checks?.[id] ?? {};
  const parkings = contractParkingCodes(state, id);
  const [plan, setPlan] = useState({ planned: meta.planned ?? "", responsible: meta.responsible ?? "", date: meta.appointment?.date ?? "", time: meta.appointment?.time ?? "10:00", note: meta.appointment?.note ?? "" });
  const [rec, setRec] = useState({ electricidad: meta.meters?.electricidad ?? "", agua: meta.meters?.agua ?? "", gas: meta.meters?.gas ?? "", keys: (meta.keys ?? [{ item: "Llave de puerta de entrada", qty: 2 }, { item: "Tarjeta o control de acceso", qty: 1 }]).map((k) => ({ ...k })), parking: meta.parkingDelivered ?? "" });
  const [obs, setObs] = useState<Record<string, string>>({});
  const [day, setDay] = useState(SNAPSHOT);
  if (!row) return <Drawer open title="Entrega" onClose={onClose}><Empty title="La unidad no está vendida o no existe" /></Drawer>;
  const delivered = !!h.llaves;
  const groups = [...new Set(items.map((i) => i.group))];
  const done = items.filter((i) => checks[i.id] && checks[i.id].status !== "Pendiente" && checks[i.id].status !== "Observado").length;
  const unitTickets = (a?.tickets ?? []).filter((t) => t.unitId === id && (acc.sales || TECHNICAL.includes(t.category)));
  const setCheck = (it: ChecklistItem, status: CheckStatus) => act({ type: "handover-check", unit: id, item: it.id, status, note: obs[it.id], date: SNAPSHOT, defect: status === "Observado" });
  return (
    <Drawer open wide title={`Entrega · Depto. ${row.unit}`} eyebrow={`${pname(row.project)} · ${row.status.toUpperCase()}`} onClose={onClose}>
      {row.blockers.length > 0 && (
        <div className="callout warn ho-why"><TriangleAlert size={15} /> <span><b>Qué falta para entregar:</b> {row.blockers.join(" · ")}</span></div>
      )}
      {acc.sales && <BuyerCard contractId={id} />}
      {row.works !== null && row.works < 100 && !delivered && <p className="muted small">{`Avance general de la obra del proyecto: ${row.works} % (referencia; la entrega depende de la aprobación técnica de esta unidad).`}</p>}
      <h4 className="pr-h">Aprobaciones separadas</h4>
      <ul className="ho-approvals">
        <li className={h.saldo ? "done" : ""}><span><b>Control financiero · Cobranzas</b><small>{h.saldo ? `Aprobado ${date(h.saldo)}${meta.financeCheck ? ` · ${meta.financeCheck.by}` : ""}` : row.overdue > 0 ? "Hay cuotas vencidas: no se puede aprobar" : "Saldo de entrega cobrado o financiación aprobada"}</small></span>
          {acc.finance && !delivered && (h.saldo ? !h.inspeccion && <button className="btn small ghost" onClick={() => act({ type: "handover-saldo", unit: id, date: null })}>Deshacer</button> : <button className="btn small primary" onClick={() => act({ type: "handover-saldo", unit: id, date: day })}><Check size={14} /> Aprobar</button>)}</li>
        <li className={meta.techApproval ? "done" : ""}><span><b>Aprobación técnica de la unidad · Dirección de obra</b><small>{meta.techApproval ? `Aprobada ${date(meta.techApproval.date)} · ${meta.techApproval.by}` : "Checklist completo, sin observaciones abiertas, medidores, llaves y cochera registrados"}</small></span>
          {acc.site && !delivered && (meta.techApproval ? <button className="btn small ghost" onClick={() => act({ type: "handover-tech", unit: id, approve: false, date: SNAPSHOT })}>Retirar</button> : <button className="btn small primary" onClick={() => act({ type: "handover-tech", unit: id, approve: true, date: SNAPSHOT })}><Check size={14} /> Aprobar</button>)}</li>
      </ul>
      <h4 className="pr-h">Pasos de la entrega</h4>
      <ol className="ho-steps">
        {HANDOVER_STEPS.map((s, i) => {
          const d = h[s.key];
          const prevOk = i === 0 || !!h[HANDOVER_STEPS[i - 1].key];
          const keysBlocked = s.key === "llaves" && (!meta.techApproval || !h.saldo);
          return (
            <li key={s.key} className={d ? "done" : ""}>
              <span><b>{s.title}</b><small>{d ? `Hecho ${date(d)}` : keysBlocked ? "Requiere el control financiero y la aprobación técnica" : s.detail}</small></span>
              {acc.salesEdit && !d && prevOk && s.key !== "administracion" && s.key !== "saldo" && <button className="btn small primary" disabled={keysBlocked} onClick={() => act({ type: "handover-step", unit: id, key: s.key, date: day })}><Check size={14} /> {s.key === "llaves" ? "Entregar llaves" : "Completar"}</button>}
              {s.key === "administracion" && !d && delivered && <Link className="btn small ghost" href="/edificios/?tab=unidades">Transferir al edificio</Link>}
            </li>
          );
        })}
      </ol>
      {(acc.salesEdit || acc.finance) && !delivered && <label className="sl-date ho-day">Fecha de los pasos<input type="date" max={SNAPSHOT} value={day} onChange={(e) => setDay(e.target.value)} /></label>}

      {acc.salesEdit && (
        <>
          <h4 className="pr-h"><CalendarClock size={15} /> Planificación y turno con el comprador</h4>
          <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); act({ type: "handover-plan", unit: id, planned: plan.planned, responsible: plan.responsible, ...(plan.date ? { appointment: { date: plan.date, time: plan.time, note: plan.note } } : {}) }); }}>
            <label>Entrega planificada<input type="date" value={plan.planned} onChange={(e) => setPlan({ ...plan, planned: e.target.value })} /></label>
            <label>Responsable de la entrega<input value={plan.responsible} onChange={(e) => setPlan({ ...plan, responsible: e.target.value })} placeholder="Nombre" /></label>
            <label>Turno · fecha<input type="date" min={SNAPSHOT} value={plan.date} onChange={(e) => setPlan({ ...plan, date: e.target.value })} /></label>
            <label>Hora<input type="time" value={plan.time} onChange={(e) => setPlan({ ...plan, time: e.target.value })} /></label>
            <label className="span2">Nota del turno<input value={plan.note} onChange={(e) => setPlan({ ...plan, note: e.target.value })} placeholder="Lugar, quién asiste, documentos a traer" /></label>
            <div className="sl-wizard-foot span2">{meta.appointment ? <button type="button" className="btn ghost" onClick={() => act({ type: "handover-plan", unit: id, appointment: null })}>Cancelar turno</button> : <span />}<button className="btn primary">Guardar</button></div>
          </form>
        </>
      )}

      <h4 className="pr-h">{`Checklist de entrega · ${done}/${items.length}`}</h4>
      {groups.map((g) => (
        <section key={g} className="ho-group">
          <h5>{g}</h5>
          {items.filter((i) => i.group === g).map((it) => {
            const c = checks[it.id];
            return (
              <div key={it.id} className={`ho-check s-${(c?.status ?? "Pendiente").replace(/\s/g, "-").toLowerCase()}`}>
                <span className="ho-check-main"><b>{it.label}</b><small>{c ? `${c.status}${c.note ? ` · ${c.note}` : ""}${c.by ? ` · ${c.by} ${date(c.date!)}` : ""}` : "Sin revisar"}</small></span>
                {acc.site && !delivered && (
                  <span className="ho-seg">
                    <button type="button" className={c?.status === "Conforme" ? "on ok" : ""} onClick={() => setCheck(it, "Conforme")}>Conforme</button>
                    <button type="button" className={c?.status === "Observado" ? "on bad" : ""} onClick={() => (obs[it.id]?.trim() ? setCheck(it, "Observado") : setObs({ ...obs, [it.id]: obs[it.id] ?? "" }))}>Observado</button>
                    <button type="button" className={c?.status === "No aplica" ? "on" : ""} onClick={() => setCheck(it, "No aplica")}>No aplica</button>
                  </span>
                )}
                {acc.site && !delivered && it.id in obs && c?.status !== "Observado" && (
                  <form className="sl-noteform ho-obs" onSubmit={(e) => { e.preventDefault(); if (setCheck(it, "Observado")) { const n = { ...obs }; delete n[it.id]; setObs(n); } }}>
                    <input autoFocus value={obs[it.id]} onChange={(e) => setObs({ ...obs, [it.id]: e.target.value })} placeholder="Qué se observó (abre una observación que impide entregar)" aria-label="Observación" />
                    <button className="btn small primary" disabled={!obs[it.id]?.trim()}>Registrar</button>
                  </form>
                )}
              </div>
            );
          })}
        </section>
      ))}

      <h4 className="pr-h"><KeyRound size={15} /> Medidores, llaves y cochera</h4>
      {acc.site && !delivered ? (
        <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); act({ type: "handover-record", unit: id, meters: { electricidad: rec.electricidad, agua: rec.agua, gas: rec.gas }, keys: rec.keys.filter((k) => k.item.trim() && k.qty > 0), ...(parkings.length ? { parkingDelivered: rec.parking || null } : {}) }); }}>
          <label>Medidor de electricidad (ANDE)<input value={rec.electricidad} onChange={(e) => setRec({ ...rec, electricidad: e.target.value })} inputMode="numeric" /></label>
          <label>Medidor de agua<input value={rec.agua} onChange={(e) => setRec({ ...rec, agua: e.target.value })} inputMode="numeric" /></label>
          <label>Medidor de gas (si corresponde)<input value={rec.gas} onChange={(e) => setRec({ ...rec, gas: e.target.value })} /></label>
          {parkings.length > 0 && <label>{`Cochera ${parkings.join(", ")} entregada el`}<input type="date" max={SNAPSHOT} value={rec.parking} onChange={(e) => setRec({ ...rec, parking: e.target.value })} /></label>}
          <div className="span2 ho-keys">
            {rec.keys.map((k, i) => (
              <span key={i}>
                <input value={k.item} onChange={(e) => { const ks = [...rec.keys]; ks[i] = { ...k, item: e.target.value }; setRec({ ...rec, keys: ks }); }} aria-label="Llave o dispositivo" />
                <input type="number" min={1} value={k.qty} onChange={(e) => { const ks = [...rec.keys]; ks[i] = { ...k, qty: Number(e.target.value) || 0 }; setRec({ ...rec, keys: ks }); }} aria-label="Cantidad" />
                <button type="button" className="icon-button" aria-label="Quitar" onClick={() => setRec({ ...rec, keys: rec.keys.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
              </span>
            ))}
            <button type="button" className="btn small ghost" onClick={() => setRec({ ...rec, keys: [...rec.keys, { item: "", qty: 1 }] })}><Plus size={14} /> Agregar llave o dispositivo</button>
          </div>
          <div className="sl-wizard-foot span2"><span /><button className="btn primary">Guardar medidores y llaves</button></div>
        </form>
      ) : (
        <p className="muted small">{[meta.meters?.electricidad ? `Electricidad ${meta.meters.electricidad}` : "", meta.meters?.agua ? `Agua ${meta.meters.agua}` : "", meta.meters?.gas ? `Gas ${meta.meters.gas}` : "", meta.keys?.length ? meta.keys.map((k) => `${k.qty} × ${k.item}`).join(", ") : "Sin llaves registradas", parkings.length ? (meta.parkingDelivered ? `Cochera entregada ${date(meta.parkingDelivered)}` : "Cochera sin entregar") : ""].filter(Boolean).join(" · ")}</p>
      )}

      <h4 className="pr-h"><Wrench size={15} /> {`Observaciones y reclamos (${unitTickets.filter((t) => t.status !== "Resuelto").length} abiertos)`}</h4>
      <ul className="ho-tickets">{unitTickets.map((t) => <TicketItem key={t.id} t={t} />)}{!unitTickets.length && <li className="muted small">Sin observaciones ni reclamos.</li>}</ul>

      <h4 className="pr-h">Fotos del estado de la unidad</h4>
      <Attachments record={`ENT-${id}`} project={row.project} module="santiye" kind="Foto de entrega" sensitive={false} accept="image/jpeg,image/png,application/pdf" />
      {acc.sales && (
        <>
          <h4 className="pr-h">Acta de entrega</h4>
          <div className="sl-inline">
            {acc.docs && <Link className="btn" href={`/documento/?tipo=acta&id=${id}`} target="_blank"><Printer size={15} /> {meta.acta ? `Ver acta emitida el ${date(meta.acta.generatedAt)}` : "Imprimir borrador del acta"}</Link>}
          </div>
          <Attachments record={`ACTA-${id}`} project={row.project} module="satis" kind="Acta firmada" />
          <p className="muted small">El acta se imprime y se firma en papel. El sistema no tiene firma electrónica ni certifica validez legal: la empresa la revisa con su asesor.</p>
        </>
      )}
      {(meta.history ?? []).length > 0 && (
        <>
          <h4 className="pr-h">Historial de la entrega</h4>
          <ol className="sl-timeline">{[...(meta.history ?? [])].reverse().map((e, i) => <li key={i}><p>{e.text}</p><small className="muted">{`${date(e.date)} · ${e.by}`}</small></li>)}</ol>
        </>
      )}
    </Drawer>
  );
}

function TicketItem({ t }: { t: Ticket }) {
  const { state, act } = useApp();
  const acc = useAccess();
  const [f, setF] = useState({ status: t.status, assignee: t.assignee ?? "", contractor: t.contractor ?? "", due: t.due ?? "", note: "" });
  const [open, setOpen] = useState(false);
  const canSales = acc.salesEdit;
  const canSite = acc.site && TECHNICAL.includes(t.category);
  const w = warrantyFor(state.aftersales, t, SNAPSHOT);
  const late = t.due && t.due < SNAPSHOT && t.status !== "Resuelto";
  return (
    <li className={`ho-ticket ${t.blocking && t.status !== "Resuelto" ? "block" : ""} ${late ? "late" : ""}`}>
      <button type="button" className="ho-ticket-head" onClick={() => setOpen(!open)}>
        <b>{`${t.id} · ${t.title}`}</b>
        <small>{[`Depto. ${unitById(t.unitId)?.label ?? t.unitId}`, t.category, t.priority, t.status, t.assignee ? `resp. ${t.assignee}` : "sin responsable", t.contractor ?? "", t.due ? `comprometido ${date(t.due)}` : "", t.blocking && t.status !== "Resuelto" ? "impide la entrega" : "", w.state === "Vigente" ? `garantía hasta ${date(w.until!)}` : w.state === "Vencida" ? `garantía vencida ${date(w.until!)}` : ""].filter(Boolean).join(" · ")}</small>
      </button>
      {open && (
        <div className="ho-ticket-body">
          {t.notes.length > 0 && <ul className="bg-notes">{t.notes.map((n, i) => <li key={i}><em>{date(n.date)}</em> {n.text}{n.by ? ` · ${n.by}` : ""}</li>)}</ul>}
          <Attachments record={t.id} module={TECHNICAL.includes(t.category) ? "santiye" : "satis"} kind="Foto del reclamo" sensitive={false} accept="image/jpeg,image/png,application/pdf" />
          {(canSales || canSite) && (
            <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); act({ type: canSales ? "ticket-update" : "ticket-work", id: t.id, status: f.status, note: f.note, date: SNAPSHOT, assignee: f.assignee, contractor: f.contractor, due: f.due }) && setF({ ...f, note: "" }); }}>
              <label>Estado<select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Ticket["status"] })}>{TICKET_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
              <label>Responsable<input value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value })} /></label>
              <label>Contratista<input value={f.contractor} onChange={(e) => setF({ ...f, contractor: e.target.value })} list="ho-contractors" /></label>
              <label>Fecha comprometida<input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></label>
              <label className="span2">{f.status === "Resuelto" ? "Cómo se resolvió (obligatorio)" : "Nota"}<input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
              <div className="sl-wizard-foot span2"><span /><button className="btn primary">Guardar</button></div>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

function Claims({ tickets, onNew, clearNew }: { tickets: Ticket[]; onNew: string | null; clearNew: () => void }) {
  const { state, act } = useApp();
  const acc = useAccess();
  const [st, setSt] = useSticky<"Abiertos" | "Todos">("postventa:reclamos", "Abiertos");
  const [cat, setCat] = useState("");
  const [form, setForm] = useState({ unitId: onNew ?? "", category: "Garantía y reparaciones" as TicketCategory, title: "", priority: "Normal" as TicketPriority, assignee: "", contractor: "", due: "", note: "" });
  const [adding, setAdding] = useState(!!onNew);
  const units = handoverRows(state);
  const shown = tickets.filter((t) => (st === "Todos" || t.status !== "Resuelto") && (!cat || t.category === cat)).sort((a, b) => Number(b.blocking ?? 0) - Number(a.blocking ?? 0) || b.opened.localeCompare(a.opened));
  return (
    <div className="sl-stack">
      <div className="inv-toolbar sl-filters">
        <select value={st} onChange={(e) => setSt(e.target.value as typeof st)} aria-label="Estado"><option>Abiertos</option><option>Todos</option></select>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoría"><option value="">Todas las categorías</option>{TICKET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
        {acc.salesEdit && <button className="btn primary" onClick={() => setAdding(!adding)}><Plus size={15} /> Nuevo reclamo</button>}
      </div>
      {adding && acc.salesEdit && (
        <form className="sl-grid ho-new" onSubmit={(e) => { e.preventDefault(); const u = unitById(form.unitId); if (act({ type: "ticket-create", record: { unitId: form.unitId, project: u?.project ?? "", category: form.category, title: form.title, priority: form.priority, opened: SNAPSHOT, note: form.note, origin: "Cliente", ...(form.assignee ? { assignee: form.assignee } : {}), ...(form.contractor ? { contractor: form.contractor } : {}), ...(form.due ? { due: form.due } : {}) } })) { setForm({ ...form, title: "", note: "" }); setAdding(false); clearNew(); } }}>
          <label className="span2">Unidad<select required value={form.unitId} onChange={(e) => setForm({ ...form, unitId: e.target.value })}><option value="">Elegir…</option>{units.map((u) => <option key={u.id} value={u.id}>{`Depto. ${u.unit} · ${u.buyer} · ${pname(u.project)}`}</option>)}</select></label>
          <label>Categoría<select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as TicketCategory })}>{TICKET_CATEGORIES.filter((c) => c !== "Observación de entrega").map((c) => <option key={c}>{c}</option>)}</select></label>
          <label>Prioridad<select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as TicketPriority })}>{(["Baja", "Normal", "Alta", "Urgente"] as const).map((p) => <option key={p}>{p}</option>)}</select></label>
          <label className="span2">Qué informa el cliente<input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ej.: filtración en el baño principal" /></label>
          <label>Responsable<input value={form.assignee} onChange={(e) => setForm({ ...form, assignee: e.target.value })} /></label>
          <label>Contratista<input value={form.contractor} onChange={(e) => setForm({ ...form, contractor: e.target.value })} list="ho-contractors" /></label>
          <label>Fecha comprometida<input type="date" min={SNAPSHOT} value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} /></label>
          <label className="span2">Nota<input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          <div className="sl-wizard-foot span2"><button type="button" className="btn ghost" onClick={() => { setAdding(false); clearNew(); }}>Cancelar</button><button className="btn primary">Abrir reclamo</button></div>
        </form>
      )}
      <datalist id="ho-contractors">{[...new Set((state.suppliers ?? []).map((x) => x.name))].map((n) => <option key={n} value={n} />)}</datalist>
      <ul className="ho-tickets">{shown.map((t) => <TicketItem key={t.id} t={t} />)}{!shown.length && <li className="muted small">Sin reclamos con estos filtros.</li>}</ul>
      <p className="muted small"><ShieldCheck size={13} /> La garantía se muestra solo si la empresa la definió en Ajustes según sus contratos; corre desde la entrega de llaves.</p>
    </div>
  );
}

function Settings() {
  const { state, act } = useApp();
  const [items, setItems] = useState<ChecklistItem[]>(() => checklistOf(state.aftersales).map((i) => ({ ...i })));
  const [rules, setRules] = useState<WarrantyRule[]>(() => (state.aftersales?.warranty ?? []).map((r) => ({ ...r })));
  return (
    <div className="sl-stack">
      <section className="pr-card">
        <h3><Settings2 size={16} /> Checklist de entrega</h3>
        <p className="muted small">Lo usa la dirección de obra en cada unidad. Un ítem con revisiones registradas no se puede quitar.</p>
        {items.map((it, i) => (
          <div key={it.id} className="ho-set-row">
            <input value={it.group} onChange={(e) => { const n = [...items]; n[i] = { ...it, group: e.target.value }; setItems(n); }} aria-label="Grupo" />
            <input value={it.label} onChange={(e) => { const n = [...items]; n[i] = { ...it, label: e.target.value }; setItems(n); }} aria-label="Ítem" />
            <button type="button" className="icon-button" aria-label="Quitar ítem" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
          </div>
        ))}
        <div className="sl-inline">
          <button type="button" className="btn small ghost" onClick={() => setItems([...items, { id: `x-${Date.now().toString(36)}`, group: "", label: "" }])}><Plus size={14} /> Agregar ítem</button>
          <button type="button" className="btn small primary" onClick={() => act({ type: "checklist-set", items })}>Guardar checklist</button>
        </div>
      </section>
      <section className="pr-card">
        <h3><ShieldCheck size={16} /> Garantías por categoría</h3>
        <p className="muted small">Meses desde la entrega de llaves, según los contratos de la empresa. Sin regla, el sistema no muestra garantía.</p>
        {rules.map((r, i) => (
          <div key={i} className="ho-set-row">
            <select value={r.category} onChange={(e) => { const n = [...rules]; n[i] = { ...r, category: e.target.value }; setRules(n); }} aria-label="Categoría">{TICKET_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
            <input type="number" min={1} max={240} value={r.months} onChange={(e) => { const n = [...rules]; n[i] = { ...r, months: Number(e.target.value) || 0 }; setRules(n); }} aria-label="Meses" />
            <input value={r.note} onChange={(e) => { const n = [...rules]; n[i] = { ...r, note: e.target.value }; setRules(n); }} placeholder="Respaldo: cláusula del contrato" aria-label="Respaldo" />
            <button type="button" className="icon-button" aria-label="Quitar regla" onClick={() => setRules(rules.filter((_, j) => j !== i))}><Trash2 size={15} /></button>
          </div>
        ))}
        <div className="sl-inline">
          <button type="button" className="btn small ghost" onClick={() => setRules([...rules, { category: "Garantía y reparaciones", months: 12, note: "" }])}><Plus size={14} /> Agregar regla</button>
          <button type="button" className="btn small primary" onClick={() => act({ type: "warranty-set", rules })}>Guardar garantías</button>
        </div>
      </section>
    </div>
  );
}
