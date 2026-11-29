"use client";
// Asistente para una torre nueva: 1) torre y pisos · 2) unidades por piso (tipologías mixtas) · 3) numeración y
// cocheras · 4) vista previa con validación de conflictos. Nada se guarda hasta confirmar la vista previa.
import { useMemo, useState } from "react";
import { Plus, Trash2, Copy } from "lucide-react";
import { useApp } from "../context";
import { Drawer } from "../shared";
import { projects, parkingsOf, pname } from "@/lib/enterprise";
import { profileOf } from "@/lib/project-profile";
import { units } from "@/lib/units";
import { buildBlockPlan, planProblems, floorName, type BlockPlanInput, type FloorPlanRow } from "@/lib/inventory-model";
import { CURRENCIES, type Currency } from "@/lib/currency";
import { moneyIn } from "@/lib/data";

type Cell = { type: string; gross: number; listPrice: number };

export default function BlockWizard({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { act, state } = useApp();
  const pj = projects.find((p) => p.id === projectId)!;
  const typologies = profileOf(state, pj).typologies;
  const existingBlocks = [...new Set(units.filter((u) => u.project === projectId).map((u) => u.block))];
  const t0: Cell = { type: typologies[0]?.name ?? "2 dormitorios", gross: typologies[0]?.m2 ?? 70, listPrice: typologies[0]?.priceFrom ?? 100000 };
  const [step, setStep] = useState(1);
  const [block, setBlock] = useState(String.fromCharCode(65 + existingBlocks.length));
  const [startFloor, setStartFloor] = useState(0);
  const [floors, setFloors] = useState(4);
  const [pattern, setPattern] = useState<Cell[]>([t0, t0, t0, t0]);
  const [rows, setRows] = useState<FloorPlanRow[]>([]);
  const [numbering, setNumbering] = useState("{torre}-{piso}{n}");
  const [currency, setCurrency] = useState<Currency>(typologies[0]?.currency ?? "USD");
  const [facade, setFacade] = useState("A definir");
  const [ppu, setPpu] = useState(1);
  const [extra, setExtra] = useState(0);
  const [ptpl, setPtpl] = useState("{torre}-{n}");
  const [plevel, setPlevel] = useState("Subsuelo 1");

  const input: BlockPlanInput = { block: block.trim().toLocaleUpperCase("es"), rows, numbering, currency, facade, parkingPerUnit: ppu, parkingExtra: extra, parkingTemplate: ptpl, parkingLevel: plevel };
  const plan = useMemo(() => buildBlockPlan(input), [JSON.stringify(input)]); // eslint-disable-line react-hooks/exhaustive-deps
  const problems = useMemo(
    () =>
      planProblems(input, plan, {
        unitLabels: units.filter((u) => u.project === projectId).map((u) => u.label),
        parkingCodes: parkingsOf(state).filter((p) => p.project === projectId).map((p) => p.code),
        blocks: existingBlocks,
      }),
    [plan, state], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const genRows = () => setRows(Array.from({ length: floors }, (_, i) => ({ floor: startFloor + i, units: pattern.map((c) => ({ ...c })) })).reverse());
  const setCell = (fi: number, ui: number, patch: Partial<Cell>) => setRows(rows.map((r, i) => (i === fi ? { ...r, units: r.units.map((u, j) => (j === ui ? { ...u, ...patch } : u)) } : r)));
  const typeChange = (v: string) => { const t = typologies.find((x) => x.name === v); return t ? { type: v, gross: t.m2, ...(t.priceFrom ? { listPrice: t.priceFrom } : {}) } : { type: v }; };
  const steps = ["Torre y pisos", "Unidades por piso", "Numeración y cocheras", "Vista previa"];
  const save = () => {
    if (act({ type: "units-create", project: projectId, block: input.block, units: plan.units, parkings: plan.parkings, currency, facade })) onClose();
  };
  return (
    <Drawer open onClose={onClose} title="Agregar torre" eyebrow={pname(projectId)} wide>
      <ol className="inv-wiz-steps">{steps.map((s, i) => <li key={s} className={step === i + 1 ? "on" : step > i + 1 ? "done" : ""}>{i + 1}. {s}</li>)}</ol>
      <datalist id="wiz-typologies">{typologies.map((t) => <option key={t.id} value={t.name}>{t.m2} m²</option>)}</datalist>
      {step === 1 && (
        <div className="e-form">
          <div className="form-row">
            <label>Nombre de la torre<input value={block} onChange={(e) => setBlock(e.target.value)} maxLength={4} required /></label>
            <label>Primer piso<input type="number" min={-5} max={60} value={startFloor} onChange={(e) => setStartFloor(Number(e.target.value))} /><small className="muted">0 = planta baja · −1 = subsuelo</small></label>
            <label>Cantidad de pisos<input type="number" min={1} max={60} value={floors} onChange={(e) => setFloors(Number(e.target.value))} /></label>
          </div>
          <fieldset className="inv-pattern">
            <legend>Unidades de un piso tipo ({pattern.length}) · luego se ajusta cada piso</legend>
            {pattern.map((c, i) => (
              <div key={i} className="inv-cell">
                <input aria-label={`Tipología ${i + 1}`} list="wiz-typologies" value={c.type} onChange={(e) => setPattern(pattern.map((x, j) => (j === i ? { ...x, ...typeChange(e.target.value) } : x)))} />
                <input aria-label={`m² ${i + 1}`} type="number" min={10} step="0.1" value={c.gross} onChange={(e) => setPattern(pattern.map((x, j) => (j === i ? { ...x, gross: Number(e.target.value) } : x)))} />
                <button type="button" className="btn ghost small" aria-label="Quitar unidad" onClick={() => setPattern(pattern.filter((_, j) => j !== i))} disabled={pattern.length < 2}><Trash2 size={14} /></button>
              </div>
            ))}
            <button type="button" className="btn small" onClick={() => setPattern([...pattern, { ...(pattern[pattern.length - 1] ?? t0) }])}><Plus size={14} /> Unidad</button>
          </fieldset>
          {existingBlocks.length > 0 && <p className="muted small">Torres existentes: {existingBlocks.join(", ")}.</p>}
          <div className="form-actions"><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="button" className="btn primary" onClick={() => { genRows(); setStep(2); }} disabled={floors < 1 || !pattern.length}>Siguiente</button></div>
        </div>
      )}
      {step === 2 && (
        <div className="e-form">
          <p className="drawer-intro">Cada piso puede tener otra cantidad de unidades y tipologías mezcladas. Precio de lista en {currency}.</p>
          <div className="inv-wiz-floors">
            {rows.map((r, fi) => (
              <div key={r.floor} className="inv-wiz-floor">
                <b>{floorName(r.floor)} <small>{r.units.length} u.</small></b>
                <div className="inv-wiz-cells">
                  {r.units.map((c, ui) => (
                    <div key={ui} className="inv-cell">
                      <input aria-label={`${floorName(r.floor)} unidad ${ui + 1} tipología`} list="wiz-typologies" value={c.type} onChange={(e) => setCell(fi, ui, typeChange(e.target.value))} />
                      <input aria-label="m²" type="number" min={10} step="0.1" value={c.gross} onChange={(e) => setCell(fi, ui, { gross: Number(e.target.value) })} />
                      <input aria-label="Precio" type="number" min={1} value={c.listPrice} onChange={(e) => setCell(fi, ui, { listPrice: Number(e.target.value) })} />
                      <button type="button" className="btn ghost small" aria-label="Quitar" onClick={() => setRows(rows.map((x, i) => (i === fi ? { ...x, units: x.units.filter((_, j) => j !== ui) } : x)))}><Trash2 size={13} /></button>
                    </div>
                  ))}
                  <button type="button" className="btn small" onClick={() => setRows(rows.map((x, i) => (i === fi ? { ...x, units: [...x.units, { ...(x.units[x.units.length - 1] ?? t0) }] } : x)))}><Plus size={13} /> Unidad</button>
                  {fi > 0 && <button type="button" className="btn ghost small" onClick={() => setRows(rows.map((x, i) => (i === fi ? { ...x, units: rows[fi - 1].units.map((u) => ({ ...u })) } : x)))}><Copy size={13} /> Igual al piso de arriba</button>}
                </div>
              </div>
            ))}
          </div>
          <div className="form-actions"><button type="button" className="btn" onClick={() => setStep(1)}>Atrás</button><button type="button" className="btn primary" onClick={() => setStep(3)}>Siguiente</button></div>
        </div>
      )}
      {step === 3 && (
        <div className="e-form">
          <div className="form-row">
            <label>Numeración<input value={numbering} onChange={(e) => setNumbering(e.target.value)} required /><small className="muted">{"{piso}"} piso (PB, S1) · {"{n}"} orden en el piso · {"{torre}"} · {"{seq}"} correlativo</small></label>
            <label>Moneda de la lista<select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>Orientación<input value={facade} onChange={(e) => setFacade(e.target.value)} maxLength={20} /></label>
          </div>
          <fieldset className="inv-checks">
            <legend>Cocheras (inventario propio)</legend>
            <div className="form-row">
              <label>Cocheras por unidad<input type="number" min={0} max={4} value={ppu} onChange={(e) => setPpu(Number(e.target.value))} /></label>
              <label>Cocheras sin unidad<input type="number" min={0} max={200} value={extra} onChange={(e) => setExtra(Number(e.target.value))} /></label>
              <label>Código<input value={ptpl} onChange={(e) => setPtpl(e.target.value)} /><small className="muted">{"{torre}"} · {"{n}"} número</small></label>
              <label>Nivel<input value={plevel} onChange={(e) => setPlevel(e.target.value)} maxLength={30} /></label>
            </div>
          </fieldset>
          <div className="form-actions"><button type="button" className="btn" onClick={() => setStep(2)}>Atrás</button><button type="button" className="btn primary" onClick={() => setStep(4)}>Vista previa</button></div>
        </div>
      )}
      {step === 4 && (
        <div className="e-form">
          <p className="form-preview">Torre <b>{input.block}</b> · {rows.length} pisos · <b>{plan.units.length} unidades</b> · <b>{plan.parkings.length} cocheras</b> ({plan.parkings.filter((p) => !p.unitLabel).length} sin unidad).</p>
          {problems.length > 0 ? (
            <div className="callout danger" role="alert"><b>Corrija antes de guardar:</b><ul>{problems.slice(0, 8).map((p) => <li key={p}>{p}</li>)}</ul></div>
          ) : (
            <p className="callout success">Sin conflictos de numeración. Las unidades existentes no se modifican.</p>
          )}
          <div className="table-wrap inv-wiz-preview">
            <table className="data">
              <caption className="sr-only">Vista previa de unidades</caption>
              <thead><tr><th>Unidad</th><th>Piso</th><th>Tipología</th><th>m²</th><th>Lista</th><th>Cocheras</th></tr></thead>
              <tbody>
                {plan.units.map((u) => (
                  <tr key={u.label + u.floor}><td>{u.label}</td><td>{floorName(u.floor)}</td><td>{u.type}</td><td>{u.gross}</td><td className="num">{moneyIn(u.listPrice, currency)}</td><td>{plan.parkings.filter((p) => p.unitLabel === u.label).map((p) => p.code).join(", ") || "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="form-actions"><button type="button" className="btn" onClick={() => setStep(3)}>Atrás</button><button type="button" className="btn primary" disabled={problems.length > 0} onClick={save}>Crear {plan.units.length} unidades</button></div>
        </div>
      )}
    </Drawer>
  );
}
