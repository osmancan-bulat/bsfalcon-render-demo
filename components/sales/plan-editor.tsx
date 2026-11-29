"use client";
// Editor del plan de pagos sobre el motor existente (lib/plan.ts): contado, cuotas iguales o a medida, anticipo en partes,
// pagos intermedios, pago contra entrega e intervalos. Totales en vivo: precio, planificado y monto sin asignar.
// No agrega intereses, recargos, ajustes por tipo de cambio ni aumentos automáticos.
import { useMemo, useState } from "react";
import { Plus, Trash2, Wand2, CalendarRange } from "lucide-react";
import { buildSchedule, planTotals, fitLastAmount, addMonths, type PlanSpec } from "@/lib/plan";
import type { Currency } from "@/lib/currency";
import { date } from "@/lib/data";
import { fmt } from "./common";

export type PlanMode = "contado" | "iguales" | "medida";
export const modeOf = (p: PlanSpec): PlanMode => (p.count === 0 ? "contado" : p.amounts?.length ? "medida" : "iguales");
const DELIVERY = "Pago contra entrega (fecha a confirmar)";

export function defaultPlan(price: number, cur: Currency): PlanSpec {
  const unit = cur === "PYG" ? 1_000_000 : 500;
  const dep = Math.round((price * 0.2) / unit) * unit;
  const del = Math.round((price * 0.2) / unit) * unit;
  return { deposits: [{ amount: dep, due: "2026-11-20" }], count: 30, firstDue: "2026-12-15", interim: [{ amount: del, due: "2028-11-15", label: DELIVERY }], every: 1 };
}

const n = (v: string) => {
  const x = Number(String(v).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(x) ? x : 0;
};

export default function PlanEditor({ price, currency, value, onChange, readOnly = false }: { price: number; currency: Currency; value: PlanSpec; onChange: (p: PlanSpec) => void; readOnly?: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const [bulk, setBulk] = useState("");
  const mode = modeOf(value);
  const t = planTotals(price, value);
  const preview = useMemo(() => {
    try {
      return { ok: true as const, ...buildSchedule(price, value, currency) };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : "Plan no válido." };
    }
  }, [price, value, currency]);
  const set = (p: Partial<PlanSpec>) => onChange({ ...value, ...p });
  const toCustom = (count = value.count || 12) => {
    const fin = Math.max(0, t.financed);
    const unit = currency === "PYG" ? 1 : 1;
    const base = Math.floor(fin / count / unit) * unit;
    const amounts = Array.from({ length: count }, (_, i) => (i === count - 1 ? Math.round((fin - base * (count - 1)) * 100) / 100 : base));
    const dues = Array.from({ length: count }, (_, i) => value.dues?.[i] ?? addMonths(value.firstDue, i * (value.every ?? 1)));
    set({ count, amounts, dues });
  };
  const setMode = (m: PlanMode) => {
    if (m === "contado") set({ count: 0, amounts: undefined, dues: undefined, deposits: [{ amount: Math.max(0, price - t.interim), due: value.deposits[0]?.due ?? "2026-11-20" }] });
    else if (m === "iguales") set({ count: value.count || 30, amounts: undefined, dues: undefined });
    else toCustom(value.count || 12);
  };
  const setCount = (c: number) => {
    const count = Math.max(1, Math.min(120, Math.round(c) || 1));
    if (mode === "medida") {
      const amounts = Array.from({ length: count }, (_, i) => value.amounts?.[i] ?? 0);
      const dues = Array.from({ length: count }, (_, i) => value.dues?.[i] ?? addMonths(value.firstDue, i * (value.every ?? 1)));
      set({ count, amounts, dues });
    } else set({ count });
  };
  const off = Math.abs(t.unassigned) >= 0.005;
  return (
    <div className="sl-plan">
      <div className="inv-seg" role="group" aria-label="Tipo de plan">
        {([["contado", "Contado"], ["iguales", "Cuotas iguales"], ["medida", "Plan a medida"]] as const).map(([k, l]) => (
          <button key={k} type="button" className={mode === k ? "on" : ""} aria-pressed={mode === k} disabled={readOnly} onClick={() => setMode(k)}>{l}</button>
        ))}
      </div>

      <fieldset className="sl-fs">
        <legend>Anticipo {value.deposits.length > 1 ? `en ${value.deposits.length} partes` : ""}</legend>
        {value.deposits.map((d, i) => (
          <div className="sl-row" key={i}>
            <label>Monto<input inputMode="decimal" value={d.amount || ""} disabled={readOnly} onChange={(e) => set({ deposits: value.deposits.map((x, k) => (k === i ? { ...x, amount: n(e.target.value) } : x)) })} /></label>
            <label>Vence<input type="date" value={d.due} disabled={readOnly} onChange={(e) => set({ deposits: value.deposits.map((x, k) => (k === i ? { ...x, due: e.target.value } : x)) })} /></label>
            {value.deposits.length > 1 && !readOnly && (
              <button type="button" className="icon-button" aria-label="Quitar parte del anticipo" onClick={() => set({ deposits: value.deposits.filter((_, k) => k !== i) })}><Trash2 size={15} /></button>
            )}
          </div>
        ))}
        {!readOnly && (
          <button type="button" className="btn small ghost" onClick={() => set({ deposits: [...value.deposits, { amount: 0, due: addMonths(value.deposits.at(-1)?.due ?? "2026-11-20", 1) }] })}>
            <Plus size={14} /> Agregar parte del anticipo
          </button>
        )}
      </fieldset>

      <fieldset className="sl-fs">
        <legend>Pagos intermedios y contra entrega</legend>
        {value.interim.map((p, i) => (
          <div className="sl-row" key={i}>
            <label className="grow">Descripción<input value={p.label} disabled={readOnly} onChange={(e) => set({ interim: value.interim.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) })} /></label>
            <label>Monto<input inputMode="decimal" value={p.amount || ""} disabled={readOnly} onChange={(e) => set({ interim: value.interim.map((x, k) => (k === i ? { ...x, amount: n(e.target.value) } : x)) })} /></label>
            <label>Vence<input type="date" value={p.due} disabled={readOnly} onChange={(e) => set({ interim: value.interim.map((x, k) => (k === i ? { ...x, due: e.target.value } : x)) })} /></label>
            {!readOnly && <button type="button" className="icon-button" aria-label="Quitar pago" onClick={() => set({ interim: value.interim.filter((_, k) => k !== i) })}><Trash2 size={15} /></button>}
          </div>
        ))}
        {!readOnly && (
          <div className="sl-inline">
            <button type="button" className="btn small ghost" onClick={() => set({ interim: [...value.interim, { amount: 0, due: "2027-06-15", label: "Pago intermedio" }] })}><Plus size={14} /> Pago intermedio</button>
            {!value.interim.some((x) => x.label.startsWith("Pago contra entrega")) && (
              <button type="button" className="btn small ghost" onClick={() => set({ interim: [...value.interim, { amount: 0, due: "2028-11-15", label: DELIVERY }] })}><Plus size={14} /> Pago contra entrega</button>
            )}
          </div>
        )}
      </fieldset>

      {mode !== "contado" && (
        <fieldset className="sl-fs">
          <legend>Cuotas</legend>
          <div className="sl-row">
            <label>Cantidad (1–120)<input type="number" min={1} max={120} value={value.count} disabled={readOnly} onChange={(e) => setCount(Number(e.target.value))} /></label>
            {mode === "iguales" && (
              <>
                <label>Primera cuota<input type="date" value={value.firstDue} disabled={readOnly} onChange={(e) => set({ firstDue: e.target.value })} /></label>
                <label>
                  Cada
                  <select value={value.every ?? 1} disabled={readOnly} onChange={(e) => set({ every: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 6, 12].map((m) => <option key={m} value={m}>{m === 1 ? "mes" : `${m} meses`}</option>)}
                  </select>
                </label>
              </>
            )}
          </div>
          {mode === "iguales" && preview.ok && (
            <p className="muted small">
              {value.count} cuotas de {fmt(preview.installment, currency)}
              {preview.lastInstallment !== preview.installment ? ` · la última de ${fmt(preview.lastInstallment, currency)} (ajuste de redondeo)` : ""}
            </p>
          )}
          {mode === "medida" && (
            <>
              {!readOnly && (
                <div className="sl-inline sl-bulk">
                  <label>Monto para todas<input inputMode="decimal" value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={currency === "PYG" ? "₲" : "US$"} /></label>
                  <button type="button" className="btn small" disabled={!n(bulk)} onClick={() => set({ amounts: value.amounts!.map(() => n(bulk)) })}>Aplicar a todas</button>
                  <button type="button" className="btn small" onClick={() => toCustom(value.count)}><CalendarRange size={14} /> Repartir en partes iguales</button>
                  <button type="button" className="btn small" disabled={!off || !fitLastAmount(price, value)} onClick={() => { const a = fitLastAmount(price, value); if (a) set({ amounts: a }); }}>
                    <Wand2 size={14} /> Ajustar la última cuota
                  </button>
                </div>
              )}
              <div className="sl-table-wrap">
                <table className="sl-table sl-plain">
                  <thead><tr><th>#</th><th>Vencimiento</th><th className="r">Monto</th>{!readOnly && <th />}</tr></thead>
                  <tbody>
                    {value.amounts!.map((a, i) => (
                      <tr key={i}>
                        <td>{i + 1}</td>
                        <td><input type="date" aria-label={`Vencimiento de la cuota ${i + 1}`} value={value.dues?.[i] ?? ""} disabled={readOnly} onChange={(e) => set({ dues: value.dues!.map((x, k) => (k === i ? e.target.value : x)) })} /></td>
                        <td className="r"><input inputMode="decimal" aria-label={`Monto de la cuota ${i + 1}`} value={a || ""} disabled={readOnly} onChange={(e) => set({ amounts: value.amounts!.map((x, k) => (k === i ? n(e.target.value) : x)) })} /></td>
                        {!readOnly && (
                          <td>
                            {value.count > 1 && (
                              <button type="button" className="icon-button" aria-label={`Quitar cuota ${i + 1}`} onClick={() => set({ count: value.count - 1, amounts: value.amounts!.filter((_, k) => k !== i), dues: value.dues!.filter((_, k) => k !== i) })}>
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!readOnly && value.count < 120 && (
                <button type="button" className="btn small ghost" onClick={() => set({ count: value.count + 1, amounts: [...value.amounts!, 0], dues: [...value.dues!, addMonths(value.dues?.at(-1) ?? value.firstDue, 1)] })}>
                  <Plus size={14} /> Agregar cuota
                </button>
              )}
            </>
          )}
        </fieldset>
      )}

      <div className={`sl-totals ${off ? "off" : "ok"}`} role="status" aria-live="polite">
        <div><span>Precio del contrato</span><b>{fmt(t.price, currency)}</b></div>
        <div><span>Planificado</span><b>{fmt(t.planned, currency)}</b></div>
        <div><span>{t.unassigned >= 0 ? "Sin asignar" : "Excede el precio"}</span><b>{fmt(Math.abs(t.unassigned), currency)}</b></div>
      </div>
      {!preview.ok && <p className="sl-error" role="alert">{preview.error}</p>}
      {preview.ok && preview.rows.length > 0 && (
        <details className="sl-preview" open={showAll} onToggle={(e) => setShowAll((e.target as HTMLDetailsElement).open)}>
          <summary>Calendario de pagos ({preview.rows.length + value.deposits.length} vencimientos)</summary>
          <div className="sl-table-wrap">
            <table className="sl-table sl-plain">
              <thead><tr><th>Pago</th><th>Vencimiento</th><th className="r">Monto</th></tr></thead>
              <tbody>
                {value.deposits.map((d, i) => <tr key={`d${i}`}><td>{value.deposits.length > 1 ? `Anticipo ${i + 1}` : "Anticipo"}</td><td>{date(d.due)}</td><td className="r">{fmt(d.amount, currency)}</td></tr>)}
                {preview.rows.map((r) => <tr key={r.seq}><td>{r.label}</td><td>{date(r.due)}</td><td className="r">{fmt(r.amount, currency)}</td></tr>)}
              </tbody>
            </table>
          </div>
        </details>
      )}
      <p className="muted small">Sin intereses, recargos, ajustes por tipo de cambio ni aumentos automáticos: solo se aplican si la empresa los define y aprueba.</p>
    </div>
  );
}
