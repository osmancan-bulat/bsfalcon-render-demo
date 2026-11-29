"use client";
// Cotización para un cliente: unidad, cocheras, precio, plan y validez. No reserva ni vende la unidad. El precio sigue las
// mismas reglas que la venta (aviso y aprobación por desvío). Luego se convierte en reserva o en contrato con sus datos.
import { useMemo, useState } from "react";
import { Check, TriangleAlert, ShieldCheck } from "lucide-react";
import { useApp } from "../enterprise/context";
import { projects, pname, quotesOf, unitTaken, unitParkings, parkingsOf, dealDeviation, salesPolicyOf, activeReservation, SNAPSHOT } from "@/lib/enterprise";
import { unitById, units } from "@/lib/units";
import { DEFAULT_FX, CURRENCY_LABEL, type Currency } from "@/lib/currency";
import type { PlanSpec } from "@/lib/plan";
import { buildSchedule } from "@/lib/plan";
import ClientPicker, { type ClientChoice } from "./client-picker";
import PlanEditor, { defaultPlan } from "./plan-editor";
import { fmt, pctText, useSalesAccess } from "./common";

const plusDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

export default function QuoteForm({ clientId, leadId, unitId: initUnit, onDone, onCancel }: { clientId?: string; leadId?: string; unitId?: string; onDone: (id: string) => void; onCancel: () => void }) {
  const { state, act, project } = useApp();
  const acc = useSalesAccess();
  const fx = state.fx ?? DEFAULT_FX;
  const pol = salesPolicyOf(state);
  const [client, setClient] = useState<ClientChoice>(clientId ? { id: clientId } : {});
  const [unitId, setUnitId] = useState(initUnit ?? "");
  const u = unitById(unitId);
  const listIn = (c: Currency) => (u ? Math.round(c === (u.currency ?? "USD") ? u.listPrice : c === "PYG" ? u.listPrice * fx.PYG : u.listPrice / fx.PYG) : 0);
  const [cur, setCur] = useState<Currency>((u?.currency ?? "USD") as Currency);
  const [price, setPrice] = useState(listIn(cur));
  const [plan, setPlan] = useState<PlanSpec>(defaultPlan(price || 1, cur));
  const [valid, setValid] = useState(plusDays(SNAPSHOT, pol.quoteDays));
  const [notes, setNotes] = useState("");
  const [confirm, setConfirm] = useState(false);
  const scope = project && project !== "all" ? project : undefined;
  const avail = useMemo(
    () => units.filter((x) => (!scope || x.project === scope) && (acc.projects.length === 0 || acc.projects.includes(x.project)) && (x.id === initUnit || !unitTaken(state, x.id))),
    [state, scope, initUnit, acc.projects],
  );
  const dev = u && price > 0 ? dealDeviation(state, u.id, price, cur) : 0;
  const warn = dev !== null && Math.abs(dev) * 100 > pol.warnPct;
  const needsBoss = dev === null || Math.abs(dev) * 100 > pol.managerPct;
  const ok = useMemo(() => { try { buildSchedule(price, plan, cur); return null; } catch (e) { return e instanceof Error ? e.message : "Plan no válido."; } }, [price, plan, cur]);
  const resv = u ? activeReservation(state, u.id) : undefined;
  const pcode = (id: string) => parkingsOf(state).find((p) => p.id === id)?.code ?? id;

  function pickUnit(id: string) {
    setUnitId(id);
    const nu = unitById(id);
    const c = (nu?.currency ?? "USD") as Currency;
    setCur(c);
    const lp = nu ? nu.listPrice : 0;
    setPrice(lp);
    setPlan(defaultPlan(lp, c));
    setConfirm(false);
  }
  function save() {
    if (!u) return;
    if (act({ type: "quote-create", quote: { ...(client.id ? { clientId: client.id } : {}), ...(leadId ? { leadId } : {}), unitId: u.id, currency: cur, price, plan, notes, validUntil: valid }, client: client.id ? undefined : client.draft, confirmDuplicate: client.confirmDuplicate, priceConfirmed: confirm || !warn }))
      onDone(`${quotesOf(state).length + 1}`);
  }
  const ready = (client.id || (client.draft?.name?.trim()?.length ?? 0) >= 2) && u && price > 0 && !ok && (!warn || confirm) && valid >= SNAPSHOT;

  return (
    <div className="sl-stack sl-quoteform">
      {!clientId && (
        <fieldset className="sl-fs"><legend>Cliente</legend><ClientPicker value={client} onChange={setClient} /></fieldset>
      )}
      <div className="sl-grid">
        <label className="span2">Unidad
          <select value={unitId} onChange={(e) => pickUnit(e.target.value)}>
            <option value="">Elegir…</option>
            {projects.filter((p) => avail.some((x) => x.project === p.id)).map((p) => (
              <optgroup key={p.id} label={p.name}>
                {avail.filter((x) => x.project === p.id).map((x) => <option key={x.id} value={x.id}>{x.label} · {x.type} · {Math.round(x.gross)} m² · {x.floorLabel}{activeReservation(state, x.id) ? " · reservada" : ""}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <label>Válida hasta<input type="date" min={SNAPSHOT} value={valid} onChange={(e) => setValid(e.target.value)} /></label>
      </div>
      {u && (
        <>
          <p className="muted small">{pname(u.project)} · Depto. {u.label} · cocheras incluidas: {unitParkings(state, u.id).map((p) => pcode(p.id)).join(", ") || "sin cochera"}{resv ? ` · reservada (${resv.id}): la cotización no cambia la reserva` : ""}</p>
          <div className="sl-grid">
            <label>Moneda
              <select value={cur} onChange={(e) => { const c = e.target.value as Currency; setCur(c); const lp = listIn(c); setPrice(lp); setPlan(defaultPlan(lp, c)); setConfirm(false); }}>
                <option value="USD">{CURRENCY_LABEL.USD}</option><option value="PYG">{CURRENCY_LABEL.PYG}</option>
              </select>
            </label>
            <label>Precio de lista<input readOnly value={fmt(listIn(cur), cur)} /></label>
            <label>Precio ofrecido<input inputMode="decimal" value={price || ""} onChange={(e) => { setPrice(Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0); setConfirm(false); }} /></label>
            <div className="sl-kv"><span>Descuento</span><b>{fmt(Math.max(0, listIn(cur) - price), cur)}</b><small>{dev === null ? "sin tipo de cambio definido" : pctText(dev)}</small></div>
          </div>
          {warn && (
            <div className="callout warn">
              <p><TriangleAlert size={15} /> El precio difiere {pctText(dev!)} de la lista.</p>
              <label className="sl-check"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> Confirmo que es un precio especial acordado</label>
            </div>
          )}
          {needsBoss && !acc.approve && <p className="callout info"><ShieldCheck size={15} /> La cotización quedará pendiente de aprobación de un responsable antes de entregarse.</p>}
          <PlanEditor price={price} currency={cur} value={plan} onChange={setPlan} />
          <label className="sl-field">Notas para el cliente<textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        </>
      )}
      <div className="sl-wizard-foot">
        <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>
        <button type="button" className="btn primary" disabled={!ready} onClick={save}><Check size={16} /> Crear cotización</button>
      </div>
      <p className="muted small">La cotización no reserva ni vende la unidad.</p>
    </div>
  );
}
