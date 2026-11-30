"use client";
import { progressSummary } from "@/lib/progress";
// Centro de proyecto (cualquier proyecto; LUZZO es el primero). Perfil desde lib/project-profile, cifras desde
// lib/project-center y permisos por bloque (centerAccess). USD y PYG siempre por separado; datos de ejemplo marcados.
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MapPin, Pencil, Building2, FilePlus2, Wallet, ChevronRight, ShieldCheck, Info, Images, HardHat, CalendarDays, FileText, Expand } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useViewer } from "../security/use-viewer";
import { projects } from "@/lib/enterprise";
import { date, moneyIn, SNAPSHOT } from "@/lib/data";
import { profileOf, mediaById, profileChecklist, type MediaRef } from "@/lib/project-profile";
import { centerAccess, visibleTabs, commercial, projectFinance, projectWorks, projectObligations, projectInventory, UNIT_STATUSES, canSeeProject } from "@/lib/project-center";
import MediaViewer, { MediaImg } from "./media-viewer";
import ProjectEditor from "./project-editor";
import { Amt, dayMonth } from "./home";

const open = (path: string, kind: string, id: string) => `/${path}/?abrir=${kind}:${encodeURIComponent(id)}`;

export default function ProjectCenter({ projectId }: { projectId: string }) {
  const { state, setProject } = useApp();
  const viewer = useViewer();
  const x = centerAccess(viewer);
  const sp = useSearchParams();
  const router = useRouter();
  const p = projects.find((q) => q.id === projectId);
  const pr = useMemo(() => (p ? profileOf(state, p) : null), [state, p]);
  const [viewer2, setViewer2] = useState<{ items: MediaRef[]; i: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [factsOpen, setFactsOpen] = useState(false);
  if (!p || !pr) return null;
  if (!canSeeProject(viewer, p.id)) return null;
  const tabs = visibleTabs(x);
  const tab = tabs.find((t) => t.id === sp.get("pestana"))?.id ?? "resumen";
  const setTab = (id: string) => router.replace(`${location.pathname}?${new URLSearchParams({ ...(p.id === "luzzo" ? {} : { id: p.id }), pestana: id }).toString()}`, { scroll: false });
  const gallery = pr.gallery.map((id) => mediaById(pr, id)).filter(Boolean) as MediaRef[];
  const logo = mediaById(pr, pr.logo);
  const inv = projectInventory(state, p.id);
  const show = (items: MediaRef[], i: number) => setViewer2({ items, i });
  const checklist = profileChecklist(pr, inv.total);
  const missing = checklist.filter((c) => !c.done);
  const verified = pr.facts.filter((f) => f.verified);

  return (
    <div className="pc">
      <header className="pc-head">
        <div className="pc-id">
          {logo ? <MediaImg m={logo} className="pc-logo" alt={p.name} /> : <h1 className="pc-name">{p.name}</h1>}
          {logo && <h1 className="sr-only">{p.name}</h1>}
          <p className="pc-addr"><MapPin size={14} /> {pr.address || "Dirección a definir"}</p>
          <ul className="pc-chips">
            <li>{p.status === "Activo" ? "En obra · venta en pozo" : p.status}</li>
            <li><CalendarDays size={13} /> Entrega: {pr.delivery}</li>
            {pr.startDate && <li>Inicio de obra: {date(pr.startDate)}</li>}
            <li className="demo">Ventas, cobros, gastos y avance: datos de ejemplo</li>
          </ul>
          {pr.description && <p className="pc-desc">{pr.description}</p>}
          <div className="pc-actions">
            {x.inventory && <Link className="pg-btn dark" href="/unidades/" onClick={() => setProject(p.id)}><Building2 size={15} /> Departamentos y cocheras</Link>}
            {x.sell && <Link className="pg-btn" href="/unidades/" onClick={() => setProject(p.id)}><FilePlus2 size={15} /> Nueva venta</Link>}
            {x.collect && <Link className="pg-btn" href="/cobros/" onClick={() => setProject(p.id)}><Wallet size={15} /> Registrar cobro</Link>}
            {x.editProfile && <button type="button" className="pg-btn" onClick={() => setEditing(true)}><Pencil size={15} /> Editar proyecto</button>}
          </div>
          {verified.length > 0 && (
            <div className="pc-facts">
              <button type="button" aria-expanded={factsOpen} onClick={() => setFactsOpen(!factsOpen)}><ShieldCheck size={15} /> Datos verificados ({verified.length}) <ChevronRight size={14} className="chev" /></button>
              {factsOpen && (
                <dl>
                  {verified.map((f) => (<div key={f.label}><dt>{f.label}</dt><dd>{f.value}{f.source && <small>{f.source}</small>}</dd></div>))}
                </dl>
              )}
            </div>
          )}
        </div>
        <div className="pc-gallery">
          {gallery.length ? (
            <>
              <button type="button" className="pc-hero" onClick={() => show(gallery, 0)} aria-label={`Ver galería (${gallery.length} imágenes)`}>
                <MediaImg m={gallery[0]} alt={gallery[0].label} loading="eager" />
                <span className="pc-hero-tag"><Images size={13} /> {gallery.length} imágenes · {gallery[0].official ? "oficiales" : "cargadas en la demo"}</span>
                <span className="pc-hero-expand"><Expand size={15} /></span>
              </button>
              <div className="pc-thumbs" role="group" aria-label="Galería">
                {gallery.slice(1, 7).map((g, k) => (
                  <button key={g.id} type="button" onClick={() => show(gallery, k + 1)} aria-label={g.label}>
                    <MediaImg m={g} alt="" loading="lazy" />
                    {k === 5 && gallery.length > 7 && <span>+{gallery.length - 7}</span>}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="pc-noimg"><Images size={22} /><p>Sin fotos todavía.{x.editProfile ? " Agréguelas en «Editar proyecto»." : ""}</p></div>
          )}
        </div>
      </header>

      {x.editProfile && missing.length > 0 && (
        <section className="pc-todo" aria-label="Perfil por completar">
          <b>Perfil del proyecto: {checklist.length - missing.length} de {checklist.length} completos</b>
          <ul>{checklist.map((c) => <li key={c.id} className={c.done ? "ok" : ""}>{c.label}</li>)}</ul>
          <button type="button" className="pg-btn gold" onClick={() => setEditing(true)}>Completar perfil</button>
        </section>
      )}

      <nav className="pc-tabs" role="tablist" aria-label={`Secciones de ${p.name}`}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </nav>

      <div className="pc-body" role="tabpanel" aria-label={tabs.find((t) => t.id === tab)?.label}>
        {tab === "resumen" && <Resumen projectId={p.id} x={x} onPlan={show} />}
        {tab === "comercial" && <Comercial projectId={p.id} x={x} onPlan={show} />}
        {tab === "finanzas" && <Finanzas projectId={p.id} x={x} />}
        {tab === "obra" && <Obra projectId={p.id} x={x} />}
        {tab === "documentos" && <Documentos projectId={p.id} x={x} />}
      </div>

      <MediaViewer items={viewer2?.items ?? []} index={viewer2 ? viewer2.i : null} onClose={() => setViewer2(null)} />
      {editing && <ProjectEditor projectId={p.id} onClose={() => setEditing(false)} />}
    </div>
  );
}

type TabProps = { projectId: string; x: ReturnType<typeof centerAccess> };

function InventoryCard({ projectId, layoutVerified }: { projectId: string; layoutVerified: boolean }) {
  const { state } = useApp();
  const inv = projectInventory(state, projectId);
  const shown = UNIT_STATUSES.filter((s) => inv.counts[s] > 0 || ["Vendida", "En firma", "Reservada", "Disponible"].includes(s));
  // Entregadas: subconjunto de vendidas (no se suman aparte)
  return (
    <section className="pg-panel pc-inv">
      <header><div><h2>Departamentos y cocheras</h2><small>{inv.total} unidades · {inv.parking.total} cocheras · un estado por unidad</small></div></header>
      <div className="pc-bar" role="img" aria-label={shown.map((s) => `${s} ${inv.counts[s]}`).join(", ")}>
        {shown.map((s) => <i key={s} className={`st-${s.replace(/\s/g, "-")}`} style={{ flex: inv.counts[s] }} />)}
      </div>
      <ul className="pc-legend">
        {shown.map((s) => <li key={s}><i className={`st-${s.replace(/\s/g, "-")}`} /> {s} <b>{inv.counts[s]}</b></li>)}
      </ul>
      {inv.parking.total > 0 && (
        <p className="pc-park">
          <b>Cocheras:</b> {inv.parking.linked} vinculadas a unidades ({["Vendida", "En firma", "Reservada", "Canje"].filter((s) => inv.parking.byStatus[s as keyof typeof inv.parking.byStatus]).map((s) => `${inv.parking.byStatus[s as keyof typeof inv.parking.byStatus]} ${s.toLowerCase()}`).join(" · ")}) · {inv.parking.byStatus["Disponible"]} libres. Cada cochera sigue a su unidad.
        </p>
      )}
      {!layoutVerified && <p className="pc-note"><Info size={13} /> Distribución por piso, numeración de unidades y asignación de cocheras: <b>de ejemplo</b>, no confirmadas por la empresa.</p>}
    </section>
  );
}

function Resumen({ projectId, x, onPlan }: TabProps & { onPlan: (items: MediaRef[], i: number) => void }) {
  const { state } = useApp();
  const viewer = useViewer();
  const p = projects.find((q) => q.id === projectId)!;
  const pr = profileOf(state, p);
  const w = projectWorks(state, projectId, x);
  const f = projectFinance(state, projectId, x);
  const c = commercial(state, projectId, x);
  const ob = projectObligations(state, projectId, viewer, x);
  const pendingReq = w.requests.filter((r) => r.status === "Pendiente de aprobación");
  return (
    <div className="pc-grid">
      <InventoryCard projectId={projectId} layoutVerified={pr.layoutVerified} />
      <section className="pg-panel pc-kpis">
        <header><div><h2>Estado del proyecto</h2><small>Calculado con los registros de la demo</small></div></header>
        <ul>
          <li><span><HardHat size={14} /> Avance de obra</span><b>{w.progress.value ?? "—"} %</b><small>ponderado de {w.progress.packages} rubros · mismo cálculo que el panel</small></li>
          {x.collections && f.rows.map((r) => (
            <li key={r.currency} className={r.overdue ? "bad" : ""}><span>Vencido {r.currency}</span><b>{r.overdue ? moneyIn(r.overdue, r.currency) : "Sin atrasos"}</b><small>{r.overdueCount} pagos · {r.overdueClients} clientes</small></li>
          ))}
          {x.clients && <li><span>Contratos en firma</span><b>{c.signing.length}</b><small>{c.clients.length} contratos firmados</small></li>}
          {x.certs && <li><span>Pendientes de aprobación</span><b>{pendingReq.length}</b><small>certificados y compras</small></li>}
          {ob.dues.length > 0 && <li><span>Obligaciones del proyecto</span><b>{ob.dues.length}</b><small>{ob.dues.filter((d) => d.due < SNAPSHOT).length} vencidas</small></li>}
        </ul>
      </section>
      {pr.typologies.length > 0 && (
        <section className="pg-panel pc-typo-mini">
          <header><div><h2>Tipologías</h2><small>Planos {pr.typologies.every((t) => t.verified) ? "oficiales" : "cargados"} · toque para ampliar</small></div></header>
          <div className="pc-typo-row">
            {pr.typologies.map((t) => {
              const plan = mediaById(pr, t.plan);
              const plans = pr.typologies.map((q) => mediaById(pr, q.plan)).filter(Boolean) as MediaRef[];
              return (
                <button key={t.id} type="button" className="pc-typo-card" onClick={() => plan && onPlan(plans, plans.findIndex((q) => q.id === plan.id))} disabled={!plan}>
                  {plan ? <MediaImg m={plan} alt={`Plano ${t.name}`} loading="lazy" /> : <span className="mv-missing" />}
                  <b>{t.m2} m² · {t.name}</b>
                  <small>{t.bedrooms} dorm. · {t.bathrooms} baño{t.bathrooms === 1 ? "" : "s"}{t.verified ? " · oficial" : ""}</small>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {pr.amenities.some((a) => a.items.length) && (
        <section className="pg-panel pc-amen">
          <header><div><h2>Áreas comunes</h2><small>{pr.facts.some((q) => q.verified) ? "Fuente: brochure oficial" : "Cargado en el sistema"}</small></div></header>
          {pr.amenities.map((a) => (<div key={a.area}><b>{a.area}</b><ul>{a.items.map((i) => <li key={i}>{i}</li>)}</ul></div>))}
        </section>
      )}
    </div>
  );
}

function Comercial({ projectId, x, onPlan }: TabProps & { onPlan: (items: MediaRef[], i: number) => void }) {
  const { state, setProject } = useApp();
  const p = projects.find((q) => q.id === projectId)!;
  const pr = profileOf(state, p);
  const c = commercial(state, projectId, x);
  const [allClients, setAllClients] = useState(false);
  return (
    <div className="pc-grid">
      {x.inventory && <InventoryCard projectId={projectId} layoutVerified={pr.layoutVerified} />}
      {x.inventory && (
        <section className="pg-panel pc-typos">
          <header><div><h2>Tipologías y disponibilidad</h2><small>Superficies, dormitorios y baños del perfil del proyecto</small></div><Link className="pg-link" href="/unidades/" onClick={() => setProject(projectId)}>Ver por piso <ChevronRight size={14} /></Link></header>
          {c.byType.length === 0 && <p className="pc-note">Sin tipologías cargadas.</p>}
          <div className="pc-typo-list">
            {c.byType.map(({ typology: t, total, available, sold }) => {
              const plan = mediaById(pr, t.plan);
              const shots = [plan, ...t.photos.map((id) => mediaById(pr, id))].filter(Boolean) as MediaRef[];
              return (
                <article key={t.id} className="pc-typo">
                  <button type="button" className="pc-typo-plan" onClick={() => shots.length && onPlan(shots, 0)} disabled={!shots.length} aria-label={`Ver plano y fotos de ${t.name}`}>
                    {plan ? <MediaImg m={plan} alt={`Plano ${t.name}`} loading="lazy" /> : <span className="mv-missing" />}
                    {plan && <span className="pc-zoom"><Expand size={13} /> Ampliar plano</span>}
                  </button>
                  <div>
                    <h3>{t.name} · {t.m2} m²</h3>
                    <p>{t.bedrooms} dormitorio{t.bedrooms === 1 ? "" : "s"} · {t.bathrooms} baño{t.bathrooms === 1 ? "" : "s"} {t.verified ? <span className="pc-tag ok">Oficial</span> : <span className="pc-tag">Cargado</span>}</p>
                    <dl>
                      <div><dt>Unidades</dt><dd>{total}</dd></div>
                      <div><dt>Disponibles</dt><dd>{available}</dd></div>
                      <div><dt>Vendidas</dt><dd>{sold}</dd></div>
                      {t.priceFrom !== undefined && <div><dt>Desde</dt><dd>{moneyIn(t.priceFrom, t.currency)}<small>referencial</small></dd></div>}
                    </dl>
                  </div>
                </article>
              );
            })}
          </div>
          {c.untyped > 0 && <p className="pc-note">{c.untyped} unidades sin tipología asignada.</p>}
          {pr.payment.length > 0 && (
            <div className="pc-pay">
              <b>Formas de pago</b>
              {pr.payment.map((o) => <p key={o.name}><b>{o.name}</b> · {o.detail} {!o.verified && <span className="pc-tag">Ejemplo</span>}</p>)}
            </div>
          )}
        </section>
      )}
      {x.clients ? (
        <section className="pg-panel pc-clients">
          <header><div><h2>Clientes y contratos</h2><small>{c.clients.length} firmados · {c.signing.length} en firma · cada contrato en su moneda</small></div><Link className="pg-link" href="/contratos/" onClick={() => setProject(projectId)}>Contratos <ChevronRight size={14} /></Link></header>
          {c.signing.length > 0 && (
            <>
              <h3 className="pc-sub">En firma</h3>
              <ul className="pg-list">
                {c.signing.map((d) => (
                  <li key={d.id}><Link href={open("contratos", "draft", d.id)}><span className="pg-chip">{d.status}</span><span><b>{d.name}</b><small>{d.contract} · Depto. {d.unit}</small></span><em>{moneyIn(d.price, d.currency)}</em></Link></li>
                ))}
              </ul>
            </>
          )}
          <h3 className="pc-sub">Firmados</h3>
          <ul className="pg-list">
            {(allClients ? c.clients : c.clients.slice(0, 8)).map((k) => (
              <li key={k.id}><Link href={open("clientes", "customer", k.id)}><span className="pg-chip">{k.currency}</span><span><b>{k.name}</b><small>{k.contract} · Depto. {k.unit}</small></span><em>{moneyIn(k.price, k.currency)}</em></Link></li>
            ))}
            {c.clients.length === 0 && <li className="pg-empty">Sin contratos firmados.</li>}
          </ul>
          {c.clients.length > 8 && <button type="button" className="pc-more" onClick={() => setAllClients(!allClients)}>{allClients ? "Ver menos" : `Ver los ${c.clients.length}`}</button>}
        </section>
      ) : (
        <p className="pc-note">Los datos de clientes y contratos requieren el permiso de Ventas.</p>
      )}
    </div>
  );
}

function Finanzas({ projectId, x }: TabProps) {
  const { state, setCurrency } = useApp();
  const f = projectFinance(state, projectId, x);
  return (
    <div className="pc-grid">
      <section className="pg-fin pc-fin" aria-label="Finanzas del proyecto por moneda">
        <div className="pg-fin-head"><h2>Finanzas del proyecto</h2><small>Cada fila en su moneda · USD y PYG no se suman · M = millones</small></div>
        <div className="pc-fin-rows">
          {f.rows.map((r) => (
            <div key={r.currency} className="pc-fin-row">
              <span className="pg-cur"><b>{r.currency}</b>{x.collections && <small>{r.contracts} contratos</small>}</span>
              {x.collections && (
                <>
                  <Link href="/contratos/" onClick={() => setCurrency(r.currency)}><small>Contratado</small><Amt n={r.contracted} c={r.currency} /></Link>
                  <Link href="/cuentas-corrientes/" onClick={() => setCurrency(r.currency)}><small>Cobrado</small><Amt n={r.collected} c={r.currency} /></Link>
                  <Link href="/cuentas-corrientes/" onClick={() => setCurrency(r.currency)}><small>Saldo por cobrar</small><Amt n={r.balance} c={r.currency} /></Link>
                  <Link href="/cobros/?estado=Vencida" onClick={() => setCurrency(r.currency)} className={r.overdue ? "bad" : ""}><small>Vencido</small><b>{r.overdue ? moneyIn(r.overdue, r.currency) : "Sin atrasos"}</b></Link>
                </>
              )}
              {r.showCash && <Link href="/caja/" onClick={() => setCurrency(r.currency)}><small>Caja del proyecto</small><Amt n={r.cash} c={r.currency} /></Link>}
            </div>
          ))}
          {f.rows.length === 0 && <p className="pc-note light">Sin movimientos financieros en este proyecto.</p>}
        </div>
      </section>
      {x.collections && (
        <section className="pg-panel">
          <header><div><h2>Cobros de los próximos 30 días</h2><small>Cuotas y anticipos del proyecto · cada uno en su moneda</small></div><Link className="pg-link" href="/cobros/">Cobranzas <ChevronRight size={14} /></Link></header>
          <ul className="pg-list pgm-wrap">
            {f.upcoming.map((u) => (
              <li key={u.id}><Link href={open("cobros", "customer", u.customerId)}><span className="pg-date">{dayMonth(u.due)}</span><span><b>{u.name}</b><small>{u.label}</small></span><em>{moneyIn(u.amount, u.currency)}</em></Link></li>
            ))}
            {f.upcoming.length === 0 && <li className="pg-empty">Sin cobros en los próximos 30 días.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}

function Obra({ projectId, x }: TabProps) {
  const { state, setProject } = useApp();
  const w = projectWorks(state, projectId, x);
  const [filter, setFilter] = useState("Pendiente de aprobación");
  const statuses = [...new Set(w.requests.map((r) => r.status))];
  const reqs = w.requests.filter((r) => filter === "Todas" || r.status === filter);
  return (
    <div className="pc-grid">
      <section className="pg-panel pc-works">
        <header><div><h2>Avance de obra · {w.progress.value ?? "—"} %</h2><small>{(() => { const ps = progressSummary(state, projectId); return `Ponderado por peso de cada rubro (pesos ${w.progress.weight} %)${ps.planned !== null ? ` · planificado ${ps.planned.toLocaleString("es-PY")} %` : ""} · ${ps.late.length ? `${ps.late.length} paquete(s) atrasado(s)` : "sin atrasos"}${ps.example ? " · datos de ejemplo" : ""}`; })()}</small></div>{x.works && <Link className="pg-link" href="/avance-de-obra/" onClick={() => setProject(projectId)}>Avance de obra <ChevronRight size={14} /></Link>}</header>
        <ul className="pg-packages pc-packages">
          {w.packages.map((k) => (
            <li key={k.id}><span title={k.name}>{k.name}<small>{x.certs ? `${k.company} · ` : ""}peso {k.weight} % · {k.status}</small></span><i className="pg-meter"><i style={{ width: `${k.progress}%` }} /></i><em>{k.progress} %</em></li>
          ))}
          {w.packages.length === 0 && <li className="pg-empty">Sin rubros de obra cargados.</li>}
        </ul>
      </section>
      {w.budget && (
        <section className="pg-panel">
          <header><div><h2>Presupuesto de obra</h2><small>Guaraníes · presupuesto y costo previo de ejemplo</small></div><Link className="pg-link" href="/presupuestos/" onClick={() => setProject(projectId)}>Presupuesto <ChevronRight size={14} /></Link></header>
          <div className="pc-budget">
            <div><small>Ejecutado</small><Amt n={w.budget.spent} c="PYG" /><i className="pg-meter wide"><i style={{ width: `${Math.min(100, w.budget.usedRate * 100)}%` }} /></i><small>{Math.round(w.budget.usedRate * 100)} % de {moneyIn(w.budget.budget, "PYG")}</small></div>
            <div><small>Aprobado sin pagar</small><b>{moneyIn(w.budget.committed, "PYG")}</b></div>
            <div><small>Pendiente de aprobación</small><b>{moneyIn(w.budget.pendingApproval, "PYG")}</b></div>
          </div>
        </section>
      )}
      {x.certs && (
        <section className="pg-panel pc-reqs">
          <header><div><h2>Certificados y compras</h2><small>{w.requests.length} solicitudes del proyecto</small></div>
            <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filtrar por estado"><option>Todas</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select>
          </header>
          <ul className="pg-list pgm-wrap">
            {reqs.map((r) => (
              <li key={r.id}><Link href={open(r.type === "Compra" ? "compras" : r.type === "Gasto de obra" ? "presupuestos" : "certificaciones", "request", r.id)}><span className="pg-chip">{r.type === "Compra" ? "Compra" : r.type === "Gasto de obra" ? "Gasto" : "Cert."}</span><span><b>{r.id} · {r.company}</b><small>{r.name} · {r.status}</small></span><em>{moneyIn(r.amount, r.currency)}</em></Link></li>
            ))}
            {reqs.length === 0 && <li className="pg-empty">Sin solicitudes en este estado.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}

function Documentos({ projectId, x }: TabProps) {
  const { state, setProject } = useApp();
  const viewer = useViewer();
  const ob = projectObligations(state, projectId, viewer, x);
  return (
    <div className="pc-grid">
      {x.docs && (
        <section className="pg-panel">
          <header><div><h2>Documentos del proyecto</h2><small>Planos, contratos modelo, actas y archivos cargados</small></div><Link className="pg-link" href="/expedientes/" onClick={() => setProject(projectId)}>Expedientes <ChevronRight size={14} /></Link></header>
          <ul className="pg-list pgm-wrap">
            {ob.docs.map((d) => (
              <li key={d.id}><Link href={open("expedientes", "document", d.id)}><span className="pg-chip"><FileText size={13} /></span><span><b>{d.name}</b><small>{d.type} · {d.status} · {d.owner}</small></span><em>{dayMonth(d.date)}</em></Link></li>
            ))}
            {ob.docs.length === 0 && <li className="pg-empty">Sin documentos registrados.</li>}
          </ul>
          <p className="pc-note"><Info size={13} /> Los archivos que se suben en la demo quedan guardados solo en este navegador (Documentos › Archivo, máx. 10 MB).</p>
        </section>
      )}
      <section className="pg-panel">
        <header><div><h2>Obligaciones del proyecto</h2><small>Impuestos, proveedores, contratos y recordatorios que usted puede ver</small></div><Link className="pg-link" href="/vencimientos/">Vencimientos <ChevronRight size={14} /></Link></header>
        <ul className="pg-list pgm-wrap">
          {ob.dues.map((d) => (
            <li key={d.id}><Link href={d.href}><span className={`pg-date ${d.due < SNAPSHOT ? "bad" : ""}`}>{dayMonth(d.due)}</span><span><b>{d.title}</b><small>{d.cat} · {d.owner}</small></span>{d.amount && d.currency ? <em>{moneyIn(d.amount, d.currency)}</em> : <em className="muted">—</em>}</Link></li>
          ))}
          {ob.dues.length === 0 && <li className="pg-empty">Sin obligaciones pendientes visibles para su usuario.</li>}
        </ul>
      </section>
    </div>
  );
}
