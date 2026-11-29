"use client";
// Asistente de venta en 6 pasos (escritorio y teléfono). Los datos se conservan al volver atrás. Desde una reserva o una
// cotización se traen cliente, contacto, documento, unidad, cocheras, precio, moneda, plan y notas. Si el guardado falla,
// no se modifica nada (la reserva y el inventario quedan como estaban) y el asistente conserva lo cargado.
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Check, TriangleAlert, ShieldCheck, FileSignature } from "lucide-react";
import { useApp } from "../enterprise/context";
import {
  projects, pname, clientsOf, reservationsOf, quotesOf, unitTaken, unitParkings, parkingsOf, dealDeviation, salesPolicyOf, activeReservation,
} from "@/lib/enterprise";
import { unitById, units } from "@/lib/units";
import { buildSchedule, type PlanSpec } from "@/lib/plan";
import { DEFAULT_FX, CURRENCY_LABEL, type Currency } from "@/lib/currency";
import { findDuplicates } from "@/lib/sales-model";
import { date } from "@/lib/data";
import ClientPicker, { type ClientChoice } from "./client-picker";
import PlanEditor, { defaultPlan } from "./plan-editor";
import { fmt, pctText, useSalesAccess, today } from "./common";

const STEPS = ["Cliente", "Inmueble", "Precio", "Plan de pagos", "Contrato", "Revisión"] as const;
export const DEFAULT_TERMS =
  "Entrega estimada: a confirmar por la empresa según el avance de obra. Condiciones de entrega, escrituración, gastos y penalidades: completar con el modelo de contrato aprobado por la asesoría legal de la empresa.";

export type WizardStart = { unitId?: string; reservationId?: string; quoteId?: string; clientId?: string };
type Status = "Borrador" | "Pendiente de aprobación" | "Pendiente de firma" | "Firmado";

export default function SaleWizard({ start = {}, onDone, onCancel }: { start?: WizardStart; onDone: (unitId: string, draft: boolean) => void; onCancel: () => void }) {
  const { state, act, project, setCurrency } = useApp();
  const acc = useSalesAccess();
  const fx = state.fx ?? DEFAULT_FX;
  const resv = start.reservationId ? reservationsOf(state).find((r) => r.id === start.reservationId) : undefined;
  const quote = start.quoteId ? quotesOf(state).find((q) => q.id === start.quoteId) : undefined;
  const initUnit = resv?.unitId ?? quote?.unitId ?? start.unitId ?? "";
  const resvClient = resv?.customer.doc ? findDuplicates(clientsOf(state), { doc: resv.customer.doc }).find((h) => h.reasons.includes("mismo documento"))?.client : undefined;
  const [step, setStep] = useState(0);
  const [client, setClient] = useState<ClientChoice>(
    quote ? { id: quote.clientId } : start.clientId ? { id: start.clientId } : resvClient ? { id: resvClient.id } : resv ? { draft: { name: resv.customer.name, doc: resv.customer.doc, phone: resv.customer.phone, email: resv.customer.email } } : {},
  );
  const [unitId, setUnitId] = useState(initUnit);
  const u0 = unitById(initUnit);
  const listIn = (id: string, c: Currency) => {
    const u = unitById(id);
    if (!u) return 0;
    const lc = (u.currency ?? "USD") as Currency;
    return Math.round(c === lc ? u.listPrice : c === "PYG" ? u.listPrice * fx.PYG : u.listPrice / fx.PYG);
  };
  const [cur, setCur] = useState<Currency>(quote?.currency ?? resv?.currency ?? ((u0?.currency ?? "USD") as Currency));
  const [price, setPrice] = useState<number>(quote?.price ?? resv?.price ?? listIn(initUnit, quote?.currency ?? resv?.currency ?? ((u0?.currency ?? "USD") as Currency)));
  const [plan, setPlan] = useState<PlanSpec>(quote?.plan ?? defaultPlan(price || 1, cur));
  const [confirmPrice, setConfirmPrice] = useState(false);
  const [priceReason, setPriceReason] = useState("");
  const [terms, setTerms] = useState(DEFAULT_TERMS);
  const [notes, setNotes] = useState(resv?.notes ?? quote?.notes ?? "");
  const [status, setStatus] = useState<Status>("Pendiente de aprobación");
  const [confirmSigned, setConfirmSigned] = useState(false);
  const [paidNow, setPaidNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const pol = salesPolicyOf(state);

  const clients = clientsOf(state);
  const chosen = client.id ? clients.find((c) => c.id === client.id) : undefined;
  const clientName = chosen?.name ?? client.draft?.name?.trim() ?? "";
  const dups = !client.id && client.draft ? findDuplicates(clients, client.draft) : [];
  const docDup = dups.some((h) => h.reasons.includes("mismo documento"));
  const strongDup = dups.some((h) => h.strong);
  const u = unitById(unitId);
  const scope = project && project !== "all" ? project : undefined;
  const available = useMemo(
    () =>
      units
        .filter((x) => (!scope || x.project === scope) && (acc.projects.length === 0 || acc.projects.includes(x.project)))
        .filter((x) => x.id === initUnit || (!unitTaken(state, x.id) && !activeReservation(state, x.id)))
        .filter((x) => projects.find((p) => p.id === x.project)?.status === "Activo"),
    [state, scope, initUnit, acc.projects],
  );
  const parkings = u ? (resv ? resv.parkings : unitParkings(state, u.id).map((p) => p.id)) : [];
  const pcode = (id: string) => parkingsOf(state).find((p) => p.id === id)?.code ?? id;
  const list = u ? listIn(u.id, cur) : 0;
  const dev = u && price > 0 ? dealDeviation(state, u.id, price, cur) : 0;
  const warn = dev !== null && Math.abs(dev) * 100 > pol.warnPct;
  const needsBoss = dev === null || Math.abs(dev) * 100 > pol.managerPct;
  const resvPriceChanged = !!resv && resv.price !== undefined && (resv.currency !== cur || Math.round(resv.price * 100) !== Math.round(price * 100));
  const sch = useMemo(() => {
    try {
      return { ok: true as const, ...buildSchedule(price, plan, cur) };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : "Plan no válido." };
    }
  }, [price, plan, cur]);
  const depositTotal = plan.deposits.reduce((a, d) => a + d.amount, 0);

  const problems: string[][] = [
    !clientName || clientName.length < 2 ? ["Elija un cliente o cargue el nombre."] : docDup ? ["Ya existe una ficha con ese documento: use esa ficha."] : strongDup && !client.confirmDuplicate ? ["Revise los posibles duplicados o confirme que es otra persona."] : [],
    !u ? ["Elija la unidad."] : [],
    !(price > 0) ? ["Indique el precio."] : [...(warn && !confirmPrice ? ["Confirme el precio especial o corrija el monto."] : []), ...(resvPriceChanged && !priceReason.trim() ? ["Indique el motivo del cambio de precio frente a la reserva."] : [])],
    sch.ok ? [] : [sch.error],
    status === "Firmado" && !confirmSigned ? ["Confirme que el contrato está firmado por ambas partes."] : [],
    [],
  ];
  const canGo = (i: number) => problems.slice(0, i + 1).every((p) => !p.length);
  const statuses: [Status, string, string][] = [
    ["Borrador", "Guardar como borrador", "Bloquea la unidad; no es venta ni cuenta por cobrar."],
    ["Pendiente de aprobación", "Enviar a aprobación", "Un responsable revisa precio, plan y cliente."],
    ...(acc.approve
      ? ([
          ["Pendiente de firma", "Aprobar y enviar a firma", "Usted aprueba como responsable; queda pendiente de firma."],
          ["Firmado", "Registrar como firmado", "Solo si el contrato ya está firmado por ambas partes."],
        ] as [Status, string, string][])
      : []),
  ];

  function changeUnit(id: string) {
    setUnitId(id);
    const lp = listIn(id, cur);
    setPrice(lp);
    setPlan(defaultPlan(lp, cur));
    setConfirmPrice(false);
  }
  function changeCur(c: Currency) {
    setCur(c);
    const lp = u ? listIn(u.id, c) : 0;
    setPrice(lp);
    setPlan(defaultPlan(lp, c));
    setConfirmPrice(false);
  }

  function save() {
    if (!u || !sch.ok || !canGo(5)) return;
    setBusy(true);
    const signed = status === "Firmado";
    const ok = act({
      type: "contract",
      status: signed ? undefined : status,
      reservationId: resv?.id,
      quoteId: quote?.id,
      clientId: client.id,
      client: client.id ? undefined : client.draft,
      priceConfirmed: confirmPrice || !warn,
      priceReason: priceReason.trim() || undefined,
      confirmSigned: signed ? confirmSigned : undefined,
      terms,
      notes,
      record: {
        id: u.id,
        project: u.project,
        name: clientName,
        unit: u.label,
        price,
        deposit: signed ? Math.min(paidNow, depositTotal) : 0,
        depositExpected: sch.depositTotal,
        depositDue: plan.deposits[0]?.due,
        depositDate: signed && paidNow > 0 ? today : undefined,
        installment: sch.installment,
        paidMonths: 0,
        plan,
        listPrice: list,
        currency: cur,
      },
    });
    setBusy(false);
    if (ok) {
      setCurrency(cur);
      onDone(u.id, !signed);
    }
  }

  return (
    <div className="sl-wizard">
      <ol className="sl-steps" aria-label="Pasos de la venta">
        {STEPS.map((s, i) => (
          <li key={s} className={i === step ? "on" : i < step ? "done" : ""}>
            <button type="button" disabled={i > step && !canGo(i - 1)} onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined}>
              <span>{i < step ? <Check size={13} /> : i + 1}</span>
              <em>{s}</em>
            </button>
          </li>
        ))}
      </ol>
      <p className="sl-stepname">{`Paso ${step + 1} de ${STEPS.length} · ${STEPS[step]}`}</p>

      <div className="sl-stepbody">
        {step === 0 && <ClientPicker value={client} onChange={setClient} />}

        {step === 1 && (
          <div className="sl-stack">
            <label className="sl-field">Unidad disponible
              <select value={unitId} onChange={(e) => changeUnit(e.target.value)} disabled={!!resv}>
                <option value="">Elegir…</option>
                {projects.filter((p) => available.some((x) => x.project === p.id)).map((p) => (
                  <optgroup key={p.id} label={p.name}>
                    {available.filter((x) => x.project === p.id).map((x) => (
                      <option key={x.id} value={x.id}>{x.label} · {x.type} · {Math.round(x.gross)} m² · {x.floorLabel}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {resv && <p className="muted small">Unidad de la reserva {resv.id}; para cambiarla, libere o cancele la reserva.</p>}
            {u && (
              <div className="inv-card">
                <h4>{pname(u.project)} · Depto. {u.label}</h4>
                <dl className="inv-facts">
                  <div><dt>Tipología</dt><dd>{u.type}</dd></div>
                  <div><dt>Superficie</dt><dd>{Math.round(u.gross)} m²</dd></div>
                  <div><dt>Piso · orientación</dt><dd>{u.floorLabel} · {u.facade}</dd></div>
                  <div><dt>Cocheras incluidas</dt><dd>{parkings.length ? parkings.map(pcode).join(", ") : "Sin cochera"}</dd></div>
                </dl>
                <p className="muted small">Las cocheras vinculadas se incluyen en el contrato. La venta independiente de cocheras está deshabilitada (política a confirmar).</p>
              </div>
            )}
          </div>
        )}

        {step === 2 && u && (
          <div className="sl-stack">
            <div className="sl-grid">
              <label>Moneda del contrato
                <select value={cur} onChange={(e) => changeCur(e.target.value as Currency)}>
                  <option value="USD">{CURRENCY_LABEL.USD}</option>
                  <option value="PYG">{CURRENCY_LABEL.PYG}</option>
                </select>
              </label>
              <label>{`Precio de lista (${cur})`}<input value={fmt(list, cur)} readOnly /></label>
              <label>{`Precio acordado (${cur})`}
                <input inputMode="decimal" value={price || ""} onChange={(e) => { setPrice(Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0); setConfirmPrice(false); }} />
              </label>
              <div className="sl-kv">
                <span>Diferencia</span>
                <b className={price < list ? "warn" : ""}>{fmt(Math.abs(list - price), cur)} {price < list ? "de descuento" : price > list ? "sobre la lista" : ""}</b>
                <small>{dev === null ? "Moneda distinta de la lista sin tipo de cambio definido por la empresa" : pctText(dev)}</small>
              </div>
            </div>
            {(u.currency ?? "USD") !== cur && (
              <p className="muted small">El precio de lista está en {u.currency ?? "USD"}. La referencia en {cur} usa el tipo de cambio de Configuración ({fx.by ? "definido por la empresa" : "valor de ejemplo"}); el contrato no se convierte.</p>
            )}
            {warn && (
              <div className="callout warn">
                <p><TriangleAlert size={15} /> El precio difiere {pctText(dev!)} de la lista (regla de la demo: aviso desde {pol.warnPct} %).</p>
                <label className="sl-check"><input type="checkbox" checked={confirmPrice} onChange={(e) => setConfirmPrice(e.target.checked)} /> Confirmo que es un precio especial acordado</label>
              </div>
            )}
            {needsBoss && (
              <p className="callout info"><ShieldCheck size={15} /> {dev === null ? "Sin un tipo de cambio definido no se compara con la lista: la venta requiere aprobación de un responsable." : `Desvío mayor a ${pol.managerPct} %: la venta requiere aprobación de un responsable.`}</p>
            )}
            {resv && resv.price !== undefined && (
              <p className="muted small">Precio acordado en la reserva {resv.id}: <b>{fmt(resv.price, resv.currency)}</b>.</p>
            )}
            {resvPriceChanged && (
              <label className="sl-field">Motivo del cambio de precio frente a la reserva (obligatorio)
                <textarea rows={2} value={priceReason} onChange={(e) => setPriceReason(e.target.value)} />
              </label>
            )}
            <p className="muted small">Los umbrales {pol.warnPct} % y {pol.managerPct} % son reglas editables de la demo, no la política de la empresa.</p>
          </div>
        )}

        {step === 3 && u && <PlanEditor price={price} currency={cur} value={plan} onChange={setPlan} />}

        {step === 4 && u && (
          <div className="sl-stack">
            <fieldset className="sl-fs">
              <legend>¿Cómo se guarda?</legend>
              <div className="sl-options">
                {statuses.map(([k, l, d]) => (
                  <label key={k} className={`sl-option ${status === k ? "on" : ""}`}>
                    <input type="radio" name="st" checked={status === k} onChange={() => setStatus(k)} disabled={(k === "Pendiente de firma" || k === "Firmado") && !acc.approve} />
                    <span><b>{l}</b><small>{d}</small></span>
                  </label>
                ))}
              </div>
              {status === "Firmado" && (
                <div className="callout warn">
                  <label className="sl-field">Anticipo cobrado en la firma ({cur})
                    <input inputMode="decimal" value={paidNow || ""} onChange={(e) => setPaidNow(Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0)} />
                  </label>
                  <label className="sl-check"><input type="checkbox" checked={confirmSigned} onChange={(e) => setConfirmSigned(e.target.checked)} /> El contrato está firmado por ambas partes. Registrar la firma no es una firma electrónica.</label>
                </div>
              )}
            </fieldset>
            <label className="sl-field">Condiciones de entrega y cláusulas particulares (editable)
              <textarea rows={4} value={terms} onChange={(e) => setTerms(e.target.value)} />
            </label>
            <label className="sl-field">Notas internas (no figuran en el contrato)
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
            <p className="callout info"><FileSignature size={15} /> El contrato se genera con el modelo de demostración. Las cláusulas deben ser revisadas y aprobadas por la asesoría legal de la empresa antes de usarse; la demo no incluye texto legal validado para Paraguay.</p>
          </div>
        )}

        {step === 5 && u && (
          <div className="sl-review">
            <section>
              <h4>Cliente</h4>
              <p><b>{clientName}</b>{chosen ? ` · ficha ${chosen.id}` : " · ficha nueva"}</p>
              <p className="muted small">{[chosen?.doc ?? client.draft?.doc, chosen?.phone ?? client.draft?.phone, chosen?.email ?? client.draft?.email].filter(Boolean).join(" · ") || "Sin datos de contacto"}</p>
            </section>
            <section>
              <h4>Inmueble</h4>
              <p><b>{pname(u.project)} · Depto. {u.label}</b> · {u.type} · {Math.round(u.gross)} m²</p>
              <p className="muted small">Cocheras: {parkings.length ? parkings.map(pcode).join(", ") : "sin cochera"}{resv ? ` · desde la reserva ${resv.id}` : ""}{quote ? ` · desde la cotización ${quote.id}` : ""}</p>
            </section>
            <section>
              <h4>Precio</h4>
              <p><b>{fmt(price, cur)}</b> · lista {fmt(list, cur)} {dev !== null ? `(${pctText(dev)})` : ""}</p>
            </section>
            <section>
              <h4>Plan de pagos</h4>
              {sch.ok && (
                <p>
                  Anticipo {fmt(sch.depositTotal, cur)}
                  {plan.deposits.length > 1 ? ` en ${plan.deposits.length} partes` : ""} · {plan.count ? `${plan.count} cuotas` : "contado"}
                  {plan.interim.length ? ` · ${plan.interim.length} pago(s) intermedio(s) por ${fmt(sch.interimTotal, cur)}` : ""}
                </p>
              )}
              <p className="muted small">Primer vencimiento {date(plan.deposits[0]?.due ?? today)} · total {fmt(price, cur)}</p>
            </section>
            <section>
              <h4>Estado al guardar</h4>
              <p><b>{statuses.find((x) => x[0] === status)?.[1]}</b></p>
              <p className="muted small">{status === "Firmado" ? "Se generan el plan de pagos y la cuenta por cobrar." : "La unidad queda bloqueada; no cuenta como venta ni como cuenta por cobrar hasta la firma."}</p>
            </section>
          </div>
        )}
        {problems[step].length > 0 && step < 5 && <p className="sl-hint">{problems[step][0]}</p>}
      </div>

      <div className="sl-wizard-foot">
        <button type="button" className="btn ghost" onClick={() => (step ? setStep(step - 1) : onCancel())}>
          <ChevronLeft size={16} /> {step ? "Atrás" : "Cancelar"}
        </button>
        {step < STEPS.length - 1 ? (
          <button type="button" className="btn primary" disabled={!canGo(step)} onClick={() => setStep(step + 1)}>
            Siguiente <ChevronRight size={16} />
          </button>
        ) : (
          <button type="button" className="btn primary" disabled={!canGo(5) || busy} onClick={save}>
            <Check size={16} /> {status === "Firmado" ? "Registrar venta firmada" : status === "Borrador" ? "Guardar borrador" : status === "Pendiente de firma" ? "Aprobar y enviar a firma" : "Enviar a aprobación"}
          </button>
        )}
      </div>
    </div>
  );
}
