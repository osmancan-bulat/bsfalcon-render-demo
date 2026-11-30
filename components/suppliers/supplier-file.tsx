"use client";
// Etapa 9 · Proveedores y contratistas: directorio (quién me debe cobrar, qué está vencido) y ficha única por firma
// con contacto, cuenta corriente por moneda, solicitudes, pagos (parciales y agrupados), facturas y contratos de obra.
// Todo sale del motor central; las acciones respetan los permisos de siempre.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Phone, MessageCircle, Mail, Wallet, Pencil, Plus, Building2, HardHat, Undo2, Landmark, Search, Settings2 } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import { useAuthOptional } from "../security/auth";
import Attachments from "../treasury/attachments";
import {
  suppliersOf, supplierById, supplierAccount, requestList, requestStatus, requestRemaining, requestPaidCash, netPayable, workContracts,
  workAccount, workTermsOf, accountsOf, accountBalance, procurementPolicyOf, pname, SNAPSHOT, type RequestRecord,
} from "@/lib/enterprise";
import { supplierKey, PAY_METHODS_SUPPLIER, type Supplier } from "@/lib/suppliers";
import { waPhone } from "@/lib/collections";
import { setCurrencyView, currencyView, curOf, type Currency } from "@/lib/currency";
import { moneyIn, date } from "@/lib/data";

const num = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;
const all = <T,>(fn: () => T): T => {
  const prev = currencyView();
  setCurrencyView(null);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
};
export function useSupplierAccess() {
  const auth = useAuthOptional();
  const can = (m: "hakedis" | "finans", l: "view" | "edit" = "view") => !auth || auth.can(m, l);
  const approver = !auth || auth.user?.role === "admin" || !!auth.perms?.flags.approve;
  return { edit: can("hakedis", "edit"), pay: can("hakedis", "edit") && approver, reverse: can("finans", "edit") && approver, admin: !auth || auth.user?.role === "admin", docs: !auth || !!auth.perms?.flags.sensitiveDocs };
}

export function SupplierDirectory({ onOpenRequest }: { onOpenRequest: (id: string) => void }) {
  const { state, project } = useApp();
  const acc = useSupplierAccess();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"deuda" | "vencido" | "nombre">("vencido");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [policy, setPolicy] = useState(false);
  const rows = useMemo(() => {
    const reqs = all(() => requestList(state));
    return suppliersOf(state)
      .map((sp) => ({ sp, acc: supplierAccount(state, sp.id), projects: [...new Set(reqs.filter((r) => supplierKey(r.company) === supplierKey(sp.name)).map((r) => r.project))] }))
      .filter((x) => (project === "all" || !project || x.projects.includes(project) || !x.projects.length) && (!q || `${x.sp.name} ${x.sp.ruc ?? ""} ${x.sp.contact ?? ""} ${x.sp.phone ?? ""}`.toLowerCase().includes(q.toLowerCase())));
  }, [state, project, q]);
  const score = (x: (typeof rows)[number], k: "owed" | "overdue") => x.acc.reduce((a, r) => a + (r.currency === "USD" ? r[k] * 10000 : r[k]), 0);
  const sorted = [...rows].sort((a, b) => (sort === "nombre" ? a.sp.name.localeCompare(b.sp.name) : sort === "vencido" ? score(b, "overdue") - score(a, "overdue") || score(b, "owed") - score(a, "owed") : score(b, "owed") - score(a, "owed")));
  const pol = procurementPolicyOf(state);
  return (
    <section className="sp-page">
      <header className="sl-page-head">
        <div>
          <h1>Proveedores y contratistas</h1>
          <p>Una ficha por firma: contacto, lo que se debe, lo vencido y cada pago. Cada moneda por separado.</p>
        </div>
        <div className="sl-inline">
          {acc.admin && <button className="btn" onClick={() => setPolicy(true)}><Settings2 size={15} /> Límites de aprobación</button>}
          {acc.edit && <button className="btn primary" onClick={() => setAdding(true)}><Plus size={15} /> Proveedor</button>}
        </div>
      </header>
      <div className="inv-toolbar sl-filters">
        <label className="sl-search grow"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Razón social, RUC, contacto o teléfono…" aria-label="Buscar proveedor" /></label>
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Ordenar"><option value="vencido">Vencido primero</option><option value="deuda">Mayor deuda</option><option value="nombre">Nombre</option></select>
        <span className="inv-count">{`${sorted.length} firmas`}</span>
      </div>
      {sorted.length ? (
        <ul className="sp-list">
          {sorted.map(({ sp, acc: a }) => {
            const late = a.some((x) => x.overdue > 0);
            return (
              <li key={sp.id}>
                <button type="button" className={`sp-row ${late ? "late" : ""}`} onClick={() => setOpen(sp.id)}>
                  <span className="sp-av" aria-hidden>{sp.kind === "Contratista" ? <HardHat size={17} /> : <Building2 size={17} />}</span>
                  <span className="sp-main"><b>{sp.name}</b><small>{`${sp.kind}${sp.ruc ? ` · RUC ${sp.ruc}` : ""}${sp.migrated ? " · completar ficha" : ""}`}</small></span>
                  <span className="sp-money">
                    {a.length ? a.map((x) => (
                      <span key={x.currency}><b>{moneyIn(x.owed, x.currency)}</b><small className={x.overdue ? "bad" : ""}>{x.overdue ? `vencido ${moneyIn(x.overdue, x.currency)}` : x.next ? `próximo ${date(x.next.due)}` : "sin deuda"}</small></span>
                    )) : <small className="muted">sin operaciones</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <Empty title="Sin proveedores con estos filtros" />}
      {open && <SupplierFile id={open} onClose={() => setOpen(null)} onOpenRequest={(id) => { setOpen(null); onOpenRequest(id); }} />}
      {adding && (
        <Drawer open title="Nuevo proveedor" eyebrow="PROVEEDORES" onClose={() => setAdding(false)}>
          <SupplierEdit onDone={() => setAdding(false)} />
        </Drawer>
      )}
      {policy && (
        <Drawer open title="Límites de aprobación" eyebrow="COMPRAS Y CERTIFICADOS" onClose={() => setPolicy(false)}>
          <PolicyForm initial={pol} onDone={() => setPolicy(false)} />
        </Drawer>
      )}
    </section>
  );
}

function PolicyForm({ initial, onDone }: { initial: { approvalLimitPYG: number | null; approvalLimitUSD: number | null }; onDone: () => void }) {
  const { act } = useApp();
  const [pyg, setPyg] = useState(initial.approvalLimitPYG ? String(initial.approvalLimitPYG) : "");
  const [usd, setUsd] = useState(initial.approvalLimitUSD ? String(initial.approvalLimitUSD) : "");
  return (
    <form className="sl-stack" onSubmit={(e) => { e.preventDefault(); if (act({ type: "procurement-policy", policy: { approvalLimitPYG: pyg.trim() ? num(pyg) : null, approvalLimitUSD: usd.trim() ? num(usd) : null } })) onDone(); }}>
      <p className="muted small">Por encima de estos montos solo un administrador aprueba compras, certificados y gastos. Vacío = sin límite (aprueba cualquier responsable). Lo define la empresa.</p>
      <div className="sl-grid">
        <label>Límite en guaraníes (₲)<input inputMode="numeric" value={pyg} onChange={(e) => setPyg(e.target.value)} placeholder="Sin límite" /></label>
        <label>Límite en dólares (US$)<input inputMode="decimal" value={usd} onChange={(e) => setUsd(e.target.value)} placeholder="Sin límite" /></label>
      </div>
      <div className="sl-wizard-foot"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary">Guardar límites</button></div>
    </form>
  );
}

export function SupplierEdit({ sp, onDone }: { sp?: Supplier; onDone: () => void }) {
  const { act } = useApp();
  const [f, setF] = useState({ kind: sp?.kind ?? "Proveedor", name: sp?.name ?? "", ruc: sp?.ruc ?? "", contact: sp?.contact ?? "", phone: sp?.phone ?? "", whatsapp: sp?.whatsapp ?? "", email: sp?.email ?? "", bank: sp?.bank ?? "", bankAccount: sp?.bankAccount ?? "", bankHolder: sp?.bankHolder ?? "", notes: sp?.notes ?? "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="sl-grid" onSubmit={(e) => { e.preventDefault(); const rec = { ...f, kind: f.kind as Supplier["kind"] }; if (act(sp ? { type: "supplier-update", id: sp.id, patch: rec } : { type: "supplier-create", record: rec })) onDone(); }}>
      <label className="span2">Razón social<input value={f.name} onChange={set("name")} required /></label>
      <label>Tipo<select value={f.kind} onChange={set("kind")}><option>Proveedor</option><option>Contratista</option></select></label>
      <label>RUC<input value={f.ruc} onChange={set("ruc")} placeholder="Ej. 80012345-6" /></label>
      <label>Persona de contacto<input value={f.contact} onChange={set("contact")} /></label>
      <label>Teléfono<input type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} /></label>
      <label>WhatsApp<input type="tel" inputMode="tel" value={f.whatsapp} onChange={set("whatsapp")} placeholder="Si es distinto del teléfono" /></label>
      <label>Correo<input type="email" value={f.email} onChange={set("email")} /></label>
      <label>Banco<input value={f.bank} onChange={set("bank")} /></label>
      <label>N.º de cuenta<input value={f.bankAccount} onChange={set("bankAccount")} /></label>
      <label className="span2">Titular de la cuenta<input value={f.bankHolder} onChange={set("bankHolder")} /></label>
      <label className="span2">Notas<input value={f.notes} onChange={set("notes")} /></label>
      <p className="muted small span2">El sistema avisa si la razón social o el RUC ya existen, para no duplicar la firma.</p>
      <div className="sl-wizard-foot span2"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary">{sp ? "Guardar ficha" : "Crear proveedor"}</button></div>
    </form>
  );
}

const STATUS_OF = (s: Parameters<typeof requestStatus>[0], r: RequestRecord) => {
  const st = requestStatus(s, r);
  if (st === "Aprobado" && requestPaidCash(s, r.id) > 0) return "Pago parcial";
  return st;
};

export function SupplierFile({ id, onClose, onOpenRequest }: { id: string; onClose: () => void; onOpenRequest: (id: string) => void }) {
  const { state, act } = useApp();
  const acc = useSupplierAccess();
  const sp = supplierById(state, id);
  const [edit, setEdit] = useState(false);
  const [paying, setPaying] = useState<string[] | null>(null);
  const [tab, setTab] = useState<"Pendiente" | "Pagos" | "Obra" | "Todo">("Pendiente");
  const [rev, setRev] = useState<string | null>(null);
  const [why, setWhy] = useState("");
  if (!sp) return <Drawer open title="Proveedor" onClose={onClose}><Empty title="Proveedor no encontrado" /></Drawer>;
  const reqs = all(() => requestList(state)).filter((r) => supplierKey(r.company) === supplierKey(sp.name)).sort((a, b) => a.due.localeCompare(b.due));
  const open = reqs.filter((r) => requestStatus(state, r) === "Aprobado" && requestRemaining(state, r) > 0);
  const money = supplierAccount(state, sp.id);
  const pays = (state.supplierPayments ?? []).filter((p) => p.supplierId === sp.id).slice().reverse();
  const works = all(() => workContracts(state)).filter((w) => supplierKey(w.company) === supplierKey(sp.name));
  const wa = waPhone(sp.whatsapp || sp.phone || "");
  const invs = (state.invoices ?? []).filter((x) => x.supplierId === sp.id && !x.voided);
  const tabs: ("Pendiente" | "Pagos" | "Obra" | "Todo")[] = ["Pendiente", "Pagos", ...(works.length ? (["Obra"] as const) : []), "Todo"];
  return (
    <Drawer open wide eyebrow={`${sp.kind.toUpperCase()} · ${sp.id}`} title={sp.name} onClose={onClose}>
      <div className="bc-contact">
        {sp.phone ? <a className="btn small" href={`tel:${sp.phone.replace(/[^\d+]/g, "")}`}><Phone size={15} /> {sp.phone}</a> : <span className="bc-miss">Sin teléfono registrado</span>}
        {wa && <a className="btn small" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle size={15} /> WhatsApp</a>}
        {sp.email ? <a className="btn small ghost" href={`mailto:${sp.email}`}><Mail size={15} /> {sp.email}</a> : <span className="bc-miss">Sin correo registrado</span>}
        {acc.edit && <button className="btn small ghost" onClick={() => setEdit((v) => !v)}><Pencil size={14} /> {sp.migrated ? "Completar ficha" : "Editar ficha"}</button>}
      </div>
      <p className="muted small">{[sp.ruc ? `RUC ${sp.ruc}` : "RUC sin cargar", sp.contact ? `Contacto: ${sp.contact}` : "", sp.bank ? `${sp.bank}${sp.bankAccount ? ` · cta. ${sp.bankAccount}` : ""}${sp.bankHolder ? ` · ${sp.bankHolder}` : ""}` : "Datos bancarios sin cargar"].filter(Boolean).join(" · ")}</p>
      {edit && <SupplierEdit sp={sp} onDone={() => setEdit(false)} />}
      {money.map((m) => (
        <dl key={m.currency} className="bc-money sp-acct">
          <div className={m.overdue ? "bad" : ""}><dt>{`Por pagar · ${m.currency}`}</dt><dd>{moneyIn(m.owed, m.currency)}</dd>{m.overdue > 0 && <small>{`vencido ${moneyIn(m.overdue, m.currency)} · ${m.overdueCount} solicitud(es)`}</small>}</div>
          <div><dt>Pagado</dt><dd>{moneyIn(m.paid, m.currency)}</dd></div>
          <div><dt>Próximo vencimiento</dt><dd>{m.next ? moneyIn(m.next.amount, m.currency) : "—"}</dd>{m.next && <small>{`${date(m.next.due)} · ${m.next.id}`}</small>}</div>
          <div><dt>Aprobado (costo)</dt><dd>{moneyIn(m.approved, m.currency)}</dd>{m.pending > 0 && <small>{`en aprobación ${moneyIn(m.pending, m.currency)}`}</small>}</div>
          {m.retentionHeld > 0 && <div><dt>Fondo de reparo retenido</dt><dd>{moneyIn(m.retentionHeld, m.currency)}</dd></div>}
          {m.advanceBalance > 0 && <div><dt>Anticipo por descontar</dt><dd>{moneyIn(m.advanceBalance, m.currency)}</dd></div>}
        </dl>
      ))}
      <div className="bc-actions">
        {acc.pay && open.length > 0 && <button className="btn primary" onClick={() => setPaying(open.map((r) => r.id))}><Wallet size={15} /> Registrar pago</button>}
      </div>
      <div className="inv-tabs" role="tablist">
        {tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t === "Pendiente" ? `Pendiente (${open.length})` : t === "Pagos" ? `Pagos (${pays.length})` : t === "Obra" ? "Contratos de obra" : `Todas las solicitudes (${reqs.length})`}</button>)}
      </div>
      {(tab === "Pendiente" || tab === "Todo") && (
        <ul className="sl-ops fc-mov">
          {(tab === "Pendiente" ? open : reqs).map((r) => {
            const c = curOf(r, "PYG");
            const st = STATUS_OF(state, r);
            return (
              <li key={r.id}>
                <div className={`fc-mrow ${r.due < SNAPSHOT && requestRemaining(state, r) > 0 && st !== "Pendiente de aprobación" ? "neg" : ""}`}>
                  <button type="button" className="sl-op-main sp-link" onClick={() => onOpenRequest(r.id)}><b>{`${r.id} · ${r.type}`}</b><small>{`${r.name} · ${pname(r.project)} · vence ${date(r.due)} · ${st}`}</small></button>
                  <span className="sl-op-amt">{moneyIn(st === "Pendiente de aprobación" ? r.amount : requestRemaining(state, r), c)}<small>{st === "Pendiente de aprobación" ? "en aprobación" : requestRemaining(state, r) < netPayable(state, r) ? `de ${moneyIn(netPayable(state, r), c)}` : "saldo"}</small></span>
                  {acc.pay && st !== "Pendiente de aprobación" && requestRemaining(state, r) > 0 && <button className="btn small" onClick={() => setPaying([r.id])}>Pagar</button>}
                </div>
              </li>
            );
          })}
          {tab === "Pendiente" && !open.length && <li className="muted small">Nada por pagar a este proveedor.</li>}
        </ul>
      )}
      {tab === "Pagos" && (
        <ul className="sl-ops fc-mov">
          {pays.map((p) => (
            <li key={p.id}>
              <div className={`fc-mrow ${p.reversal ? "rev" : ""}`}>
                <span className="sl-op-main"><b>{`${p.id} · ${p.kind}${p.reversal ? " · ANULADO" : ""}`}</b><small>{`${date(p.date)} · ${p.method} · ${p.reference} · ${p.lines.map((l) => l.requestId ?? l.workId).join(", ")}${p.reversal ? ` · anulado: ${p.reversal.reason}` : ""}`}</small></span>
                <span className="sl-op-amt">{moneyIn(p.lines.reduce((a, l) => a + l.amount, 0), p.currency)}</span>
                {acc.reverse && !p.reversal && <button className="btn small ghost" onClick={() => { setRev(rev === p.id ? null : p.id); setWhy(""); }}><Undo2 size={14} /> Anular</button>}
              </div>
              {rev === p.id && (
                <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "supplier-payment-reverse", id: p.id, reason: why })) setRev(null); }}>
                  <input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Motivo de la anulación (queda en el historial)" aria-label="Motivo" /><button className="btn small" disabled={!why.trim()}>Confirmar anulación</button>
                </form>
              )}
            </li>
          ))}
          {!pays.length && <li className="muted small">Sin pagos registrados en el sistema (los pagos anteriores figuran en cada solicitud).</li>}
          {invs.length > 0 && <li className="muted small">{`Facturas registradas: ${invs.map((x) => `${x.number} (${moneyIn(x.total, x.currency)})`).join(" · ")}`}</li>}
        </ul>
      )}
      {tab === "Obra" && works.map((w) => <WorkBox key={w.id} id={w.id} />)}
      <Attachments record={sp.id} module="hakedis" kind="Documento del proveedor" />
      {paying && (
        <Drawer open title={`Pago a ${sp.name}`} eyebrow="PAGOS A PROVEEDORES" onClose={() => setPaying(null)}>
          <SupplierPayForm supplierId={sp.id} preselect={paying} onDone={() => setPaying(null)} />
        </Drawer>
      )}
    </Drawer>
  );
}

/** Pago a proveedor: una o varias solicitudes de la misma moneda, montos parciales, cuenta con saldo a la vista. */
export function SupplierPayForm({ supplierId, preselect, onDone }: { supplierId: string; preselect: string[]; onDone: () => void }) {
  const { state, act } = useApp();
  const sp = supplierById(state, supplierId)!;
  const open = all(() => requestList(state)).filter((r) => supplierKey(r.company) === supplierKey(sp.name) && requestStatus(state, r) === "Aprobado" && requestRemaining(state, r) > 0);
  const first = open.find((r) => preselect.includes(r.id)) ?? open[0];
  const cur: Currency = first ? curOf(first, "PYG") : "PYG";
  const list = open.filter((r) => curOf(r, "PYG") === cur);
  const [amt, setAmt] = useState<Record<string, string>>(() => Object.fromEntries(list.filter((r) => preselect.includes(r.id)).map((r) => [r.id, String(requestRemaining(state, r))])));
  const accs = accountsOf(state).filter((a) => a.currency === cur && !a.archived);
  const [account, setAccount] = useState(accs.find((a) => a.isDefault)?.id ?? accs[0]?.id ?? "");
  const [method, setMethod] = useState<string>(PAY_METHODS_SUPPLIER[0]);
  const [ref, setRef] = useState("");
  const [day, setDay] = useState(SNAPSHOT);
  const [busy, setBusy] = useState(false);
  const lines = Object.entries(amt).filter(([, v]) => num(v) > 0).map(([requestId, v]) => ({ requestId, amount: num(v) }));
  const total = lines.reduce((a, l) => a + l.amount, 0);
  const bal = account ? accountBalance(state, account) : 0;
  if (!first) return <Empty title="Nada por pagar" />;
  return (
    <form className="sl-stack" onSubmit={(e) => { e.preventDefault(); if (busy) return; setBusy(true); const ok = act({ type: "supplier-pay", supplierId, lines, account, date: day, method, reference: ref }); setBusy(false); if (ok) onDone(); }}>
      <p className="muted small">{`Moneda del pago: ${cur}. Un pago agrupado incluye solo solicitudes en ${cur}. Puede pagar una parte: el resto queda pendiente.`}</p>
      <ul className="sl-ops fc-mov sp-pay">
        {list.map((r) => {
          const on = r.id in amt;
          return (
            <li key={r.id}>
              <label className="fc-mrow fc-check">
                <input type="checkbox" checked={on} onChange={(e) => { const n = { ...amt }; if (e.target.checked) n[r.id] = String(requestRemaining(state, r)); else delete n[r.id]; setAmt(n); }} />
                <span className="sl-op-main"><b>{r.id}</b><small>{`${r.name} · vence ${date(r.due)} · saldo ${moneyIn(requestRemaining(state, r), cur)}`}</small></span>
                {on && <input className="sp-amt" inputMode="decimal" value={amt[r.id]} onChange={(e) => setAmt({ ...amt, [r.id]: e.target.value })} aria-label={`Monto para ${r.id}`} />}
              </label>
            </li>
          );
        })}
      </ul>
      <div className="sl-grid">
        <label className="span2">Cuenta de pago<select value={account} onChange={(e) => setAccount(e.target.value)}>{accs.map((a) => <option key={a.id} value={a.id}>{`${a.name} · ${moneyIn(accountBalance(state, a.id), cur)}`}</option>)}</select></label>
        <label>Medio<select value={method} onChange={(e) => setMethod(e.target.value)}>{PAY_METHODS_SUPPLIER.map((m) => <option key={m}>{m}</option>)}</select></label>
        <label>Fecha<input type="date" max={SNAPSHOT} value={day} onChange={(e) => setDay(e.target.value)} required /></label>
        <label className="span2">N.º de transferencia o cheque<input value={ref} onChange={(e) => setRef(e.target.value)} required={method !== "Efectivo"} /></label>
      </div>
      <p className={total > bal ? "sl-error" : "inv-line"}><span>{total > bal ? "Saldo insuficiente en la cuenta elegida" : "Total del pago"}</span><b>{moneyIn(total, cur)}</b></p>
      {sp.bank && <p className="muted small"><Landmark size={13} /> {`Destino: ${sp.bank}${sp.bankAccount ? ` · cta. ${sp.bankAccount}` : ""}${sp.bankHolder ? ` · ${sp.bankHolder}` : ""}`}</p>}
      <div className="sl-wizard-foot"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary" disabled={busy || !lines.length || total > bal}>Registrar pago</button></div>
    </form>
  );
}

/** Contrato de obra: valor, certificado, anticipos, descuentos y fondo de reparo; condiciones y movimientos. */
function WorkBox({ id }: { id: string }) {
  const { state, act } = useApp();
  const acc = useSupplierAccess();
  const w = all(() => workContracts(state)).find((x) => x.id === id)!;
  const wa = workAccount(state, id);
  const terms = workTermsOf(state, id);
  const [mode, setMode] = useState<"" | "terms" | "advance" | "release">("");
  const [f, setF] = useState({ amort: String(terms.advanceAmortPct), ret: String(terms.retentionPct), note: "", amount: "", account: accountsOf(state).find((a) => a.currency === "PYG" && a.isDefault)?.id ?? "CTA-03", ref: "" });
  const pct = w.value ? Math.round((wa.certified / w.value) * 100) : 0;
  return (
    <section className="inv-card sp-work">
      <h4>{`${w.id} · ${pname(w.project)}`}<small className="muted">{`${w.packages.map((p) => p.name).join(" · ")}`}</small></h4>
      <dl className="bc-money">
        <div><dt>Valor del contrato</dt><dd>{moneyIn(w.value, "PYG")}</dd></div>
        <div><dt>Certificado acumulado</dt><dd>{moneyIn(wa.certified, "PYG")}</dd><small>{`${pct} % · resta ${moneyIn(Math.max(0, w.value - wa.certified), "PYG")}`}</small></div>
        <div><dt>Anticipos pagados</dt><dd>{moneyIn(wa.advances, "PYG")}</dd><small>{`descontado ${moneyIn(wa.amortized, "PYG")}`}</small></div>
        <div><dt>Fondo de reparo retenido</dt><dd>{moneyIn(wa.retentionHeld, "PYG")}</dd>{wa.released > 0 && <small>{`devuelto ${moneyIn(wa.released, "PYG")}`}</small>}</div>
      </dl>
      <p className="muted small">{terms.date ? `Condiciones: descuento de anticipo ${terms.advanceAmortPct} % y fondo de reparo ${terms.retentionPct} % por certificado · ${terms.note} · ${terms.by}` : "Sin condiciones cargadas: los certificados no descuentan anticipo ni retienen fondo de reparo. Cárguelas según el contrato y el contador."}</p>
      {acc.pay && (
        <div className="sl-inline">
          <button className="btn small" onClick={() => setMode(mode === "terms" ? "" : "terms")}>Condiciones</button>
          <button className="btn small" onClick={() => setMode(mode === "advance" ? "" : "advance")}>Pagar anticipo</button>
          {wa.retentionHeld > 0 && <button className="btn small" onClick={() => setMode(mode === "release" ? "" : "release")}>Devolver fondo de reparo</button>}
        </div>
      )}
      {mode === "terms" && (
        <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: "work-terms", workId: id, advanceAmortPct: Number(f.amort.replace(",", ".")) || 0, retentionPct: Number(f.ret.replace(",", ".")) || 0, note: f.note })) setMode(""); }}>
          <input inputMode="decimal" value={f.amort} onChange={(e) => setF({ ...f, amort: e.target.value })} aria-label="Descuento de anticipo (%)" placeholder="Anticipo %" />
          <input inputMode="decimal" value={f.ret} onChange={(e) => setF({ ...f, ret: e.target.value })} aria-label="Fondo de reparo (%)" placeholder="Fondo de reparo %" />
          <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Respaldo: cláusula o indicación del contador" aria-label="Respaldo" />
          <button className="btn small primary" disabled={!f.note.trim()}>Guardar</button>
        </form>
      )}
      {(mode === "advance" || mode === "release") && (
        <form className="sl-noteform" onSubmit={(e) => { e.preventDefault(); if (act({ type: mode === "advance" ? "work-advance" : "retention-release", workId: id, amount: num(f.amount), account: f.account, date: SNAPSHOT, method: "Transferencia bancaria", reference: f.ref })) setMode(""); }}>
          <input inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="Monto (₲)" aria-label="Monto" />
          <select value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })} aria-label="Cuenta">{accountsOf(state).filter((a) => a.currency === "PYG" && !a.archived).map((a) => <option key={a.id} value={a.id}>{`${a.name} · ${moneyIn(accountBalance(state, a.id), "PYG")}`}</option>)}</select>
          <input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} placeholder="N.º de transferencia" aria-label="Referencia" />
          <button className="btn small primary" disabled={!f.amount || !f.ref.trim()}>{mode === "advance" ? "Registrar anticipo" : "Registrar devolución"}</button>
        </form>
      )}
      <p className="muted small">El anticipo es dinero adelantado, no costo: se descuenta de los certificados. El fondo de reparo es parte del costo que se paga al devolverlo.</p>
      <Link className="btn small ghost" href="/presupuestos/">Ver en el presupuesto</Link>
    </section>
  );
}
