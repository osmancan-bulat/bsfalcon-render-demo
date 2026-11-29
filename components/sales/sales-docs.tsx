"use client";
// Documentos comerciales imprimibles: cotización, contrato de compraventa (lo firmado se toma de la copia guardada al
// firmar) y adenda. Diseño sobrio; los cronogramas largos continúan en páginas siguientes sin cortar filas.
import type { ReactNode } from "react";
import {
  pname, projects, quotesOf, clientById, clientOfContract, adendasOf, contractNumber, contractCurrency, contractParkingCodes, signedContractById, parkingsOf, SNAPSHOT,
  type EnterpriseState,
} from "@/lib/enterprise";
import { profileOf, typologyForUnit, mediaById } from "@/lib/project-profile";
import { buildSchedule } from "@/lib/plan";
import { unitById } from "@/lib/units";
import { moneyIn, date } from "@/lib/data";
import { CURRENCY_LABEL, type Currency } from "@/lib/currency";
import { templateFor, fillTemplate } from "@/lib/contract-templates";
import { MediaImg } from "../capitel/media-viewer";
import { DEFAULT_TERMS } from "./sale-wizard";

type Doc = { title: string; cur: Currency; body: ReactNode };
const Kv = ({ rows }: { rows: [string, ReactNode][] }) => (
  <table className="doc-kv"><tbody>{rows.map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
);
const Schedule = ({ rows, cur }: { rows: { label: string; due: string; amount: number }[]; cur: Currency }) => (
  <table className="doc-table doc-schedule">
    <thead><tr><th>#</th><th>Pago</th><th>Vencimiento</th><th className="r">Monto</th></tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i}><td>{i + 1}</td><td>{r.label}</td><td>{date(r.due)}</td><td className="r">{moneyIn(r.amount, cur)}</td></tr>)}</tbody>
    <tfoot><tr><th colSpan={3}>Total</th><th className="r">{moneyIn(rows.reduce((a, r) => a + r.amount, 0), cur)}</th></tr></tfoot>
  </table>
);
const Signatures = ({ buyer }: { buyer: string }) => (
  <div className="doc-signatures doc-sign3">
    <div><span>Por Grupo Capitel Urbano S.A.</span><i /><small>Firma, aclaración y cargo</small></div>
    <div><span>Comprador · {buyer}</span><i /><small>Firma y aclaración</small></div>
    <div><span>Lugar y fecha</span><i /><small>&nbsp;</small></div>
  </div>
);
const LegalNote = () => (
  <p className="doc-legal">Modelo de demostración: las cláusulas deben ser revisadas y aprobadas por la asesoría legal de la empresa. No contiene texto legal validado para Paraguay. Registrar una firma en el sistema no es una firma electrónica.</p>
);

export function salesDocument(state: EnterpriseState, tur: string, id: string): Doc | null {
  if (tur === "cotizacion") {
    const q = quotesOf(state).find((x) => x.id === id);
    if (!q) return null;
    const u = unitById(q.unitId);
    const pj = projects.find((p) => p.id === q.project);
    const cl = clientById(state, q.clientId);
    const pr = pj ? profileOf(state, pj) : undefined;
    const t = pr && u ? typologyForUnit(pr, u) : undefined;
    const plan = pr && t ? mediaById(pr, t.plan) : undefined;
    const hero = pr ? mediaById(pr, pr.gallery[0]) : undefined;
    const sch = buildSchedule(q.price, q.plan);
    const rows = [
      ...q.plan.deposits.map((d, i) => ({ label: q.plan.deposits.length > 1 ? `Anticipo ${i + 1}` : "Anticipo", due: d.due, amount: d.amount })),
      ...sch.rows.map((r) => ({ label: r.label, due: r.due, amount: r.amount })),
    ].sort((a, b) => a.due.localeCompare(b.due));
    const delivery = q.plan.interim.filter((x) => x.label.toLowerCase().includes("entrega")).reduce((a, x) => a + x.amount, 0);
    const pk = q.parkings.map((p) => parkingsOf(state).find((x) => x.id === p)?.code ?? p);
    return {
      title: `Cotización ${q.id}`,
      cur: q.currency,
      body: (
        <>
          <div className="doc-quote-hero">
            {hero && <MediaImg m={hero} alt={`${pname(q.project)} · imagen del proyecto`} />}
            <div>
              <span className="doc-eyebrow">{pname(q.project)}</span>
              <h2>Depto. {u?.label} · {u?.type}</h2>
              <p>{pr?.address ?? pj?.location}</p>
              <p className="doc-small">Entrega: {pr?.delivery ?? pj?.delivery ?? "a confirmar"}</p>
            </div>
          </div>
          <dl className="doc-meta">
            <div><dt>Cliente</dt><dd>{cl?.name ?? "—"}</dd></div>
            <div><dt>Fecha</dt><dd>{date(q.created)}</dd></div>
            <div><dt>Válida hasta</dt><dd>{date(q.validUntil)}</dd></div>
            <div><dt>Asesor</dt><dd>{q.seller}</dd></div>
          </dl>
          <div className="doc-two">
            <section>
              <h3>La unidad</h3>
              <Kv rows={[["Unidad", `${u?.label} · ${u?.floorLabel}`], ["Tipología", u?.type ?? "—"], ["Superficie", `${Math.round(u?.gross ?? 0)} m²`], ["Orientación", u?.facade ?? "—"], ["Cocheras incluidas", pk.join(", ") || "Sin cochera"]]} />
            </section>
            {plan && (
              <figure className="doc-plan">
                <MediaImg m={plan} alt={`Plano oficial ${t?.name ?? ""}`} />
                <figcaption>{plan.label}</figcaption>
              </figure>
            )}
          </div>
          <h3>Precio</h3>
          <Kv rows={[
            ["Precio de lista", moneyIn(q.listPrice, q.listCurrency)],
            ["Precio ofrecido", <b key="p">{moneyIn(q.price, q.currency)}</b>],
            ...(q.listCurrency === q.currency && q.price < q.listPrice ? ([["Descuento", `${moneyIn(q.listPrice - q.price, q.currency)} (${Math.round((1 - q.price / q.listPrice) * 1000) / 10} %)`]] as [string, ReactNode][]) : []),
            ["Moneda", CURRENCY_LABEL[q.currency]],
          ]} />
          <h3>Forma de pago</h3>
          <Kv rows={[
            ["Anticipo", `${moneyIn(sch.depositTotal, q.currency)}${q.plan.deposits.length > 1 ? ` en ${q.plan.deposits.length} partes` : ""}`],
            ["Cuotas", q.plan.count ? `${q.plan.count} cuotas${q.plan.amounts?.length ? " (montos a medida)" : ` de ${moneyIn(sch.installment, q.currency)}`}` : "Contado"],
            ["Pagos intermedios", q.plan.interim.filter((x) => !x.label.toLowerCase().includes("entrega")).length ? moneyIn(sch.interimTotal - delivery, q.currency) : "—"],
            ["Pago contra entrega", delivery ? moneyIn(delivery, q.currency) : "—"],
          ]} />
          <Schedule rows={rows} cur={q.currency} />
          {q.notes && <p className="doc-small">{q.notes}</p>}
          <p className="doc-small">Esta cotización no reserva la unidad ni constituye un contrato. Precios y disponibilidad sujetos a confirmación de la empresa al momento de reservar. Sin intereses ni ajustes no indicados.</p>
        </>
      ),
    };
  }

  if (tur === "contrato") {
    const snap = state.contractSnapshots?.[id];
    const signed = signedContractById(state, id);
    const draft = (state.drafts ?? []).find((d) => d.id === id) ?? (state.cancelled ?? []).find((d) => d.id === id);
    const c = signed ?? draft;
    if (!c) return null;
    const cur = contractCurrency(state, id);
    const meta = state.contractMeta[id];
    const u = unitById(id);
    const pj = projects.find((p) => p.id === c.project);
    const pr = pj ? profileOf(state, pj) : undefined;
    const cl = clientOfContract(state, id);
    const buyer = snap?.buyer ?? c.name;
    const parkings = snap?.parkings ?? contractParkingCodes(state, id);
    const price = snap?.price ?? c.price;
    const rows =
      snap?.rows.length
        ? snap.rows
        : c.plan
          ? buildSchedule(c.price, c.plan).rows.map((r) => ({ label: r.label, due: r.due, amount: r.amount }))
          : [];
    const deposits = c.plan?.deposits ?? [{ amount: c.depositExpected ?? c.deposit, due: c.depositDue ?? SNAPSHOT }];
    const all = [...deposits.map((d, i) => ({ label: deposits.length > 1 ? `Anticipo ${i + 1}` : "Anticipo", due: d.due, amount: d.amount })), ...rows].sort((a, b) => a.due.localeCompare(b.due));
    const terms = snap?.terms ?? state.contractWorkflow?.[id]?.terms ?? DEFAULT_TERMS;
    const tpl = templateFor(c.project);
    const vars = {
      comprador: buyer,
      documento: snap?.doc ?? cl?.doc ?? "(documento a completar)",
      proyecto: pname(c.project),
      direccion: pr?.address ?? pj?.location ?? "",
      unidad: `Depto. ${u?.label ?? c.unit}`,
      tipologia: u?.type ?? "",
      superficie: `${Math.round(u?.gross ?? 0)} m²`,
      cocheras: parkings.join(", ") || "(sin cochera)",
      precio: moneyIn(price, cur),
      moneda: CURRENCY_LABEL[cur],
      plan: c.plan ? (c.plan.count ? `anticipo y ${c.plan.count} cuotas${c.plan.interim.length ? ` con ${c.plan.interim.length} pago(s) intermedio(s)` : ""}` : "pago al contado") : "anticipo y cuotas",
      entrega: terms,
    };
    const ads = adendasOf(state, id).filter((a) => a.status === "Aprobada");
    const status = meta?.status === "Activo" || signed ? "Firmado" : meta?.status === "Anulado" ? "Cancelado" : meta?.status ?? "Borrador";
    return {
      title: status === "Firmado" ? "Contrato de compraventa" : `Contrato de compraventa · ${status.toLowerCase()}`,
      cur,
      body: (
        <>
          {status !== "Firmado" && <p className="doc-draftmark">{status.toUpperCase()} · NO FIRMADO</p>}
          <dl className="doc-meta">
            <div><dt>N.º de contrato</dt><dd>{contractNumber(id)}</dd></div>
            <div><dt>Fecha</dt><dd>{meta?.signedAt ? `Firmado el ${date(meta.signedAt)}` : `Borrador del ${date(meta?.created ?? SNAPSHOT)}`}</dd></div>
            <div><dt>Proyecto</dt><dd>{pname(c.project)}</dd></div>
            <div><dt>Moneda</dt><dd>{CURRENCY_LABEL[cur]}</dd></div>
          </dl>
          <h3>Partes</h3>
          <Kv rows={[
            ["Vendedor", "Grupo Capitel Urbano S.A. · Ciudad del Este, Paraguay (datos registrales a completar)"],
            ["Comprador", <span key="b"><b>{buyer}</b> · {vars.documento}{cl?.address ? ` · ${cl.address}` : ""}</span>],
          ]} />
          <h3>Inmueble</h3>
          <Kv rows={[
            ["Unidad", `${vars.unidad} · ${u?.floorLabel ?? ""} · ${u?.facade ?? ""}`],
            ["Tipología y superficie", `${vars.tipologia} · ${vars.superficie}`],
            ["Ubicación", vars.direccion],
            ["Cocheras (según el contrato)", vars.cocheras],
          ]} />
          <h3>Precio y forma de pago</h3>
          <Kv rows={[
            ["Precio total", <b key="p">{vars.precio}</b>],
            ...(c.listPrice && c.listPrice > price ? ([["Precio de lista · descuento", `${moneyIn(c.listPrice, cur)} · ${moneyIn(c.listPrice - price, cur)}`]] as [string, ReactNode][]) : []),
            ["Plan", vars.plan],
          ]} />
          <Schedule rows={all} cur={cur} />
          <h3>Cláusulas</h3>
          <ol className="doc-clauses">
            {tpl.clauses.map((k) => <li key={k.title}><b>{k.title}.</b> {fillTemplate(k.text, vars)}</li>)}
          </ol>
          {ads.length > 0 && (
            <>
              <h3>Adendas posteriores</h3>
              <p className="doc-small">Este documento reproduce lo firmado. Los cambios aprobados constan en sus adendas:</p>
              <ul className="doc-small">{ads.map((a) => <li key={a.id}>{a.id} · {a.type} · {date((a.decidedAt ?? "").slice(0, 10))}: {a.before} → {a.after}</li>)}</ul>
            </>
          )}
          <LegalNote />
          <Signatures buyer={buyer} />
        </>
      ),
    };
  }

  if (tur === "adenda") {
    const a = adendasOf(state).find((x) => x.id === id);
    if (!a) return null;
    const c = signedContractById(state, a.contractId);
    const cur = contractCurrency(state, a.contractId);
    return {
      title: `Adenda ${a.id} · ${a.type}`,
      cur,
      body: (
        <>
          <dl className="doc-meta">
            <div><dt>Contrato</dt><dd>{contractNumber(a.contractId)}</dd></div>
            <div><dt>Unidad</dt><dd>{pname(a.contractId.split("-")[0])} · Depto. {unitById(a.contractId)?.label}</dd></div>
            <div><dt>Estado</dt><dd>{a.status}</dd></div>
            <div><dt>Fecha</dt><dd>{date((a.decidedAt ?? a.requestedAt).slice(0, 10))}</dd></div>
          </dl>
          <h3>Modificación</h3>
          <Kv rows={[["Tipo", a.type], ["Valor anterior", a.before], ["Valor nuevo", a.after], ["Motivo", a.reason], ["Pedida por", `${a.requestedBy} · ${date(a.requestedAt.slice(0, 10))}`], ["Aprobada por", a.decidedBy ?? "—"], ...(a.document ? ([["Documento firmado", a.document]] as [string, ReactNode][]) : [])]} />
          {a.change.rows?.length ? (<><h3>Cuotas nuevas</h3><Schedule rows={a.change.rows} cur={cur} /></>) : null}
          <p className="doc-small">Las demás condiciones del contrato firmado no cambian. Los cobros registrados se conservan.</p>
          <LegalNote />
          <Signatures buyer={c?.name ?? ""} />
        </>
      ),
    };
  }
  return null;
}
