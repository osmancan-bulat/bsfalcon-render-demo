"use client";
// Ficha única de la unidad: Resumen · Comercial · Finanzas · Entrega · Historial. Cada pestaña y cada dato se muestra
// solo con su permiso (lib/inventory-access). La ficha del cliente se abre aparte, con su propio control de acceso:
// nunca se redirige a ella al tocar una unidad.
import Link from "next/link";
import { useMemo, useState } from "react";
import { Pencil, Plus, Clock, Archive, FileText, ShieldCheck } from "lucide-react";
import { useApp } from "../context";
import { Drawer } from "../shared";
import NewSaleForm from "../sale-form";
import MediaViewer, { MediaImg } from "../../capitel/media-viewer";
import { useViewer } from "../../security/use-viewer";
import { useInventory, StatusTag, money, DeliveredIcon, OverdueIcon, type InvItem } from "./common";
import { ReservationCreate, ReservationBox } from "./reservation";
import { projects, pname, reservationsOf } from "@/lib/enterprise";
import { profileOf, typologyForUnit, mediaById, type MediaRef } from "@/lib/project-profile";
import { handoverProgress } from "@/lib/aftersales";
import { canOpenFile } from "@/lib/access";
import { canSeeAudit } from "@/lib/inventory-access";
import { fmtDateTime } from "@/lib/inventory-model";
import { m2, type Unit } from "@/lib/units";

type Tab = "resumen" | "comercial" | "finanzas" | "entrega" | "historial";
type Mode = "view" | "reserve" | "sell" | "edit" | "archive";

export default function UnitDetail({ unitId, onClose, onSold }: { unitId: string | null; onClose: () => void; onSold?: (id: string, draft: boolean) => void }) {
  const project = unitId ? unitId.split("-")[0] : "";
  const inv = useInventory(project);
  const item = inv.list.find((x) => x.unit.id === unitId) ?? null;
  const [tab, setTab] = useState<Tab>("resumen");
  const [mode, setMode] = useState<Mode>("view");
  const [convert, setConvert] = useState<string | null>(null);
  if (!unitId) return null;
  if (!item)
    return (
      <Drawer open onClose={onClose} title="Unidad">
        <p className="drawer-intro">La unidad no existe, fue archivada o no pertenece a sus proyectos.</p>
      </Drawer>
    );
  const u = item.unit;
  const acc = inv.acc;
  const close = () => { setMode("view"); setConvert(null); onClose(); };
  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: "resumen", label: "Resumen", show: true },
    { id: "comercial", label: "Comercial", show: acc.listPrice || acc.client },
    { id: "finanzas", label: "Finanzas", show: (acc.collections || acc.saleAmount) && !!item.contract },
    { id: "entrega", label: "Entrega", show: acc.technical && (item.status === "Vendida" || item.status === "En firma") },
    { id: "historial", label: "Historial", show: true },
  ];
  const visible = tabs.filter((t) => t.show);
  const current = visible.some((t) => t.id === tab) ? tab : "resumen";
  const pj = projects.find((p) => p.id === u.project);
  const active = pj?.status === "Activo";
  const res = item.reservation;
  const ownRes = res && (acc.manager || res.seller.id === inv.user?.id || !inv.user);

  if (mode === "sell" || convert)
    return (
      <Drawer open onClose={() => { setMode("view"); setConvert(null); }} title={`Unidad ${u.label} · contrato de compraventa`} eyebrow={pname(u.project)} wide>
        {convert && res && (
          <p className="callout">
            Se convierte la reserva <b>{res.id}</b> ({res.customer.name}). Si la venta no se guarda, la reserva sigue activa sin cambios.
          </p>
        )}
        <NewSaleForm
          unitId={u.id}
          reservationId={convert ?? undefined}
          prefill={convert && res ? { name: res.customer.name, price: res.price, currency: res.currency } : undefined}
          onDone={(_, draft) => {
            setMode("view");
            setConvert(null);
            onSold?.(u.id, draft);
          }}
        />
      </Drawer>
    );

  return (
    <Drawer open onClose={close} title={`Depto. ${u.label}`} eyebrow={`${pname(u.project)}${u.block.length <= 2 ? ` · Torre ${u.block}` : ""} · ${u.floorLabel}`} wide>
      <UnitHeader item={item} />
      {mode === "reserve" ? (
        <ReservationCreate unit={u} onDone={() => { setMode("view"); setTab("comercial"); }} onCancel={() => setMode("view")} />
      ) : mode === "edit" ? (
        <EditUnit unit={u} onDone={() => setMode("view")} />
      ) : mode === "archive" ? (
        <ArchiveUnit unit={u} onDone={() => { setMode("view"); onClose(); }} onCancel={() => setMode("view")} />
      ) : (
        <>
          <div className="inv-tabs" role="tablist" aria-label="Secciones de la unidad">
            {visible.map((t) => (
              <button key={t.id} role="tab" aria-selected={current === t.id} className={current === t.id ? "on" : ""} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="inv-tabpanel" role="tabpanel">
            {current === "resumen" && <Resumen item={item} onArchive={acc.archive && item.status === "Disponible" ? () => setMode("archive") : undefined} />}
            {current === "comercial" && <Comercial item={item} />}
            {current === "finanzas" && <Finanzas item={item} />}
            {current === "entrega" && <Entrega unit={u} />}
            {current === "historial" && <Historial unit={u} />}
          </div>
          <div className="inv-actions">
            {!active && (acc.reserve || acc.editInventory) && <p className="muted small">Proyecto “{pj?.status}”: no admite reservas ni ventas nuevas.</p>}
            {active && acc.reserve && item.status === "Disponible" && (
              <button className="btn" onClick={() => setMode("reserve")}><Clock size={15} /> Reservar</button>
            )}
            {active && acc.sell && item.status === "Disponible" && (
              <button className="btn primary" onClick={() => setMode("sell")}><Plus size={15} /> Iniciar venta</button>
            )}
            {active && acc.sell && item.status === "Reservada" && res && ownRes && res.state === "Activa" && (
              <button className="btn primary" onClick={() => setConvert(res.id)}><FileText size={15} /> Convertir reserva en venta</button>
            )}
            {item.reservationExpired && (
              <p className="muted small">Reserva vencida: la unidad sigue bloqueada (no se puede vender) hasta que la reserva se extienda o se libere en la pestaña Comercial.</p>
            )}
            {acc.editInventory && (item.status === "Disponible" || item.status === "Reservada") && (
              <button className="btn" onClick={() => setMode("edit")}><Pencil size={15} /> Editar datos</button>
            )}
          </div>
        </>
      )}
    </Drawer>
  );
}

function UnitHeader({ item }: { item: InvItem }) {
  const { state } = useApp();
  const u = item.unit;
  const pj = projects.find((p) => p.id === u.project);
  const t = pj ? typologyForUnit(profileOf(state, pj), u) : undefined;
  const { acc } = useInventory(u.project);
  return (
    <div className="inv-head">
      <div className="inv-head-tags">
        <StatusTag status={item.status} />
        <span className={`inv-tag ${item.delivered ? "st-ent" : "st-none"}`}>
          {item.delivered ? <><DeliveredIcon size={14} aria-hidden /> Entregada</> : item.status === "Vendida" ? "Entrega pendiente" : "Sin entrega"}
        </span>
        {item.reservationExpired && <span className="inv-tag st-resv"><OverdueIcon size={14} aria-hidden /> Reserva vencida · bloqueada hasta liberar</span>}
        {item.overdue && <span className="inv-tag st-late"><OverdueIcon size={14} aria-hidden /> Cuotas vencidas</span>}
      </div>
      <dl className="inv-facts">
        <div><dt>Tipología</dt><dd>{u.type}</dd></div>
        <div><dt>Superficie</dt><dd>{m2(u.gross)} m²</dd></div>
        {t && <div><dt>Dorm. / baños</dt><dd>{t.bedrooms} / {t.bathrooms}</dd></div>}
        <div><dt>Orientación</dt><dd>{u.facade}{u.corner ? " · esquina" : ""}</dd></div>
        <div><dt>Cocheras</dt><dd>{item.parkings.length ? item.parkings.map((p) => p.code).join(", ") : "Sin cochera"}</dd></div>
        {acc.listPrice && <div><dt>Precio de lista</dt><dd className="num">{money(u.listPrice, u.currency ?? "USD")}</dd></div>}
      </dl>
    </div>
  );
}

function Resumen({ item, onArchive }: { item: InvItem; onArchive?: () => void }) {
  const u = item.unit;
  return (
    <>
      <UnitPlan unit={u} />
      <dl className="file-summary cols-3">
        <div><dt>Proyecto</dt><dd>{pname(u.project)}</dd></div>
        <div><dt>{u.block.length <= 2 ? "Torre · piso" : "Piso"}</dt><dd>{u.block.length <= 2 ? `${u.block} · ` : ""}{u.floorLabel}</dd></div>
        <div><dt>Número</dt><dd>{u.label}</dd></div>
                <div className="wide"><dt>Cocheras vinculadas</dt><dd>{item.parkings.length ? item.parkings.map((p) => `${p.code} (${p.level})`).join(" · ") : "Ninguna"}</dd></div>
      </dl>
      {onArchive && (
        <details className="inv-admin">
          <summary>Administración de la unidad</summary>
          <p className="muted small">Acción excepcional, reservada al administrador general: archivar saca la unidad del inventario sin borrar su historial. No es parte de la operación diaria de ventas.</p>
          <button className="btn ghost small" onClick={onArchive}><Archive size={14} /> Archivar unidad…</button>
        </details>
      )}
    </>
  );
}

function Comercial({ item }: { item: InvItem }) {
  const { state } = useApp();
  const viewer = useViewer();
  const { acc } = useInventory(item.unit.project);
  const u = item.unit;
  const past = acc.client ? reservationsOf(state).filter((r) => r.unitId === u.id && r.id !== item.reservation?.id) : [];
  const c = item.contract;
  const fileOk = c && (viewer === undefined || canOpenFile(viewer, { type: c.status === "Activo" || c.status === "Finalizado" ? "customer" : "draft", id: c.id }));
  return (
    <div className="inv-stack">
      {acc.listPrice && (
        <p className="inv-line"><span>Precio de lista (referencial)</span><b className="num">{money(u.listPrice, u.currency ?? "USD")}</b></p>
      )}
      {item.status === "Disponible" && <p className="muted">Unidad disponible: sin reservas ni contratos activos.</p>}
      {item.reservation && <ReservationBox r={item.reservation} />}
      {c && acc.client && (
        <section className="inv-card">
          <h4>Contrato {c.number} · {c.status}</h4>
          <p>Cliente: <b>{c.name}</b>{c.signedAt ? ` · firmado ${c.signedAt.split("-").reverse().join("/")}` : ""}</p>
          {acc.saleAmount && <p className="inv-line"><span>Precio de venta</span><b className="num">{money(c.price, c.currency)}</b></p>}
          {fileOk ? (
            <Link className="btn small" href={`/${c.status === "Activo" || c.status === "Finalizado" ? "clientes" : "ventas"}/?abrir=${c.status === "Activo" || c.status === "Finalizado" ? "customer" : "draft"}:${c.id}`}>
              Abrir ficha del cliente
            </Link>
          ) : (
            <p className="muted small"><ShieldCheck size={13} aria-hidden /> La ficha completa del cliente requiere permiso de ventas.</p>
          )}
        </section>
      )}
      {(item.status === "Vendida" || item.status === "En firma") && !acc.client && (
        <p className="muted">Unidad {item.status.toLowerCase()}. Los datos del cliente y del contrato no están disponibles para su perfil.</p>
      )}
      {past.length > 0 && (
        <section className="inv-card">
          <h4>Reservas anteriores</h4>
          <ul className="inv-mini">
            {past.map((r) => (
              <li key={r.id}>{r.id} · {r.customer.name} · {r.status}{r.reason ? ` · ${r.reason}` : ""} <small>{fmtDateTime(r.createdAt)} · {r.seller.name}</small></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Finanzas({ item }: { item: InvItem }) {
  const { acc } = useInventory(item.unit.project);
  const c = item.contract;
  if (!c) return <p className="muted">Sin contrato.</p>;
  const a = c.account;
  return (
    <div className="inv-stack">
      <p className="muted small">Moneda del contrato: {c.currency}. Los montos no se convierten a otra moneda.</p>
      <dl className="file-summary cols-3">
        {acc.saleAmount && <div><dt>Precio de venta</dt><dd className="num">{money(c.price, c.currency)}</dd></div>}
        {acc.collections && a && (
          <>
            <div><dt>Cobrado</dt><dd className="num">{money(a.collected, c.currency)}</dd></div>
            <div><dt>Saldo</dt><dd className="num">{money(a.balance, c.currency)}</dd></div>
            <div><dt>Vencido impago</dt><dd className={`num ${a.overdue > 0 ? "neg" : ""}`}>{money(a.overdue, c.currency)}{a.overdueCount ? ` · ${a.overdueCount} cuota(s)` : ""}</dd></div>
            <div><dt>Próximo vencimiento</dt><dd>{a.next ? `${a.next.due.split("-").reverse().join("/")} · ${money(a.next.remaining, c.currency)}` : "—"}</dd></div>
          </>
        )}
        {acc.collections && !a && <div className="wide"><dt>Cuenta</dt><dd>Contrato en firma: el plan de pagos empieza al firmar.</dd></div>}
      </dl>
      {!acc.collections && <p className="muted small">Cobros y saldo: requieren permiso de cobranzas.</p>}
    </div>
  );
}

function Entrega({ unit }: { unit: Unit }) {
  const { state } = useApp();
  const h = handoverProgress(state.aftersales, unit.id);
  return (
    <div className="inv-stack">
      <p className="muted small">Avance de entrega: {h.done} de {h.total} pasos. Se registra en Postventa.</p>
      <ol className="inv-steps">
        {h.steps.map((s) => (
          <li key={s.key} className={s.date ? "done" : ""}>
            <b>{s.title}</b> <small>{s.date ? `Hecho ${s.date.split("-").reverse().join("/")}` : s.detail}</small>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Historial({ unit }: { unit: Unit }) {
  const { state } = useApp();
  const viewer = useViewer();
  const rows = useMemo(() => {
    const ids = new Set([unit.id, ...reservationsOf(state).filter((r) => r.unitId === unit.id).map((r) => r.id)]);
    return state.audit.filter((e) => (e.unit === unit.id || ids.has(e.entity)) && canSeeAudit(viewer, e));
  }, [state, unit.id, viewer]);
  return (
    <div className="inv-stack">
      <p className="muted small">Historial registrado en este navegador (demo). Solo se muestran los registros que su perfil puede ver.</p>
      {rows.length === 0 ? <p className="muted">Sin cambios registrados.</p> : <AuditList rows={rows} />}
    </div>
  );
}

export function AuditList({ rows }: { rows: { id: string; message: string; time: string; date?: string; user?: string; before?: string; after?: string; reason?: string }[] }) {
  return (
    <ul className="inv-audit">
      {rows.map((e) => (
        <li key={e.id}>
          <b>{e.message}</b>
          {(e.before || e.after) && <span className="inv-diff">{e.before ?? "—"} → {e.after ?? "—"}</span>}
          {e.reason && <span>Motivo: {e.reason}</span>}
          <small>{e.date ? e.date.split("-").reverse().join("/") : ""} {e.time} · {e.user ?? "Sistema"}</small>
        </li>
      ))}
    </ul>
  );
}

function EditUnit({ unit: u, onDone }: { unit: Unit; onDone: () => void }) {
  const { act } = useApp();
  const cur = u.currency ?? "USD";
  return (
    <form
      className="e-form"
      onSubmit={(e) => {
        e.preventDefault();
        const d = new FormData(e.currentTarget);
        if (act({ type: "unit-update", id: u.id, reason: String(d.get("reason") ?? ""), patch: { type: String(d.get("type")), gross: Number(d.get("gross")), listPrice: Number(d.get("listPrice")), facade: String(d.get("facade")) } })) onDone();
      }}
    >
      <p className="drawer-intro">Solo se editan unidades sin contrato. Un cambio de precio no modifica contratos firmados ni reservas: solo el precio sugerido de ventas nuevas.</p>
      <div className="form-row">
        <label>Tipología<input name="type" required defaultValue={u.type} maxLength={40} /></label>
        <label>Superficie m²<input name="gross" type="number" min={10} max={2000} step="0.1" required defaultValue={m2(u.gross)} /></label>
      </div>
      <div className="form-row">
        <label>Precio de lista ({cur})<input name="listPrice" type="number" min={1} step="0.01" required defaultValue={u.listPrice} /></label>
        <label>Orientación<input name="facade" defaultValue={u.facade} maxLength={20} /></label>
      </div>
      <label>Motivo del cambio<input name="reason" maxLength={120} placeholder="Ej.: actualización de lista de precios" /></label>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onDone}>Cancelar</button>
        <button className="btn primary">Guardar</button>
      </div>
    </form>
  );
}

function ArchiveUnit({ unit: u, onDone, onCancel }: { unit: Unit; onDone: () => void; onCancel: () => void }) {
  const { act } = useApp();
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [sure, setSure] = useState(false);
  const ok = reason.trim().length >= 3 && typed.trim() === u.label && sure;
  return (
    <form className="e-form" onSubmit={(e) => { e.preventDefault(); if (ok && act({ type: "unit-archive", id: u.id, reason })) onDone(); }}>
      <p className="drawer-intro">La unidad deja de mostrarse en el inventario pero no se borra: conserva su historial. Las cocheras vinculadas quedan libres. Una unidad reservada, en firma o vendida no se puede archivar.</p>
      <label>Motivo (obligatorio)<input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={120} /></label>
      <label>Escriba el número de la unidad para confirmar ({u.label})<input value={typed} onChange={(e) => setTyped(e.target.value)} required autoComplete="off" /></label>
      <label className="check-row"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /> Entiendo que la unidad deja de ofrecerse a la venta</label>
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel}>Cancelar</button>
        <button className="btn danger" disabled={!ok}>Archivar unidad</button>
      </div>
    </form>
  );
}

/** Plano oficial de la tipología en grande y fotos oficiales de la tipología, con visor a pantalla completa (zoom). */
export function UnitPlan({ unit: u }: { unit: Unit }) {
  const { state } = useApp();
  const [open, setOpen] = useState<number | null>(null);
  const pj = projects.find((x) => x.id === u.project);
  if (!pj) return null;
  const pr = profileOf(state, pj);
  const t = typologyForUnit(pr, u);
  const plan = t && mediaById(pr, t.plan);
  if (!t || !plan) return <p className="muted small">Sin plano cargado para la tipología “{u.type}”.</p>;
  const photos = t.photos.map((id) => mediaById(pr, id)).filter(Boolean) as MediaRef[];
  const items = [plan, ...photos];
  return (
    <section className="inv-gallery" aria-label="Plano y fotos de la tipología">
      <button type="button" className="inv-plan-big" onClick={() => setOpen(0)} aria-label={`Ampliar plano de ${t.name}`}>
        <MediaImg m={plan} alt={`Plano ${t.name}`} loading="lazy" />
        <span className="inv-zoom">Ampliar plano</span>
      </button>
      <div className="inv-gallery-side">
        <b>Plano de la tipología · {t.name} · {t.m2} m²</b>
        <small>{t.verified ? "Plano oficial" : "Plano cargado en el sistema"}. La ubicación de la unidad en el piso{pr.layoutVerified ? "" : " es de ejemplo"}.</small>
        {photos.length > 0 && (
          <>
            <span className="inv-gallery-label">Fotos oficiales de la tipología ({photos.length})</span>
            <div className="inv-thumbs">
              {photos.map((m, i) => (
                <button key={m.id} type="button" onClick={() => setOpen(i + 1)} aria-label={`Ver foto ${i + 1} de ${photos.length}`}>
                  <MediaImg m={m} alt={`Foto ${i + 1} · ${t.name}`} loading="lazy" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <MediaViewer items={items} index={open} onClose={() => setOpen(null)} />
    </section>
  );
}
