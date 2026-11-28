"use client";
// Tipo de cambio de referencia: las equivalencias en guaraníes o dólares se calculan solo con este valor.
// No se consulta ninguna cotización; los montos de contratos, planes y cobros nunca se convierten.
import { useState } from "react";
import { useApp } from "../enterprise/context";
import { Panel } from "../enterprise/shared";
import { DEFAULT_FX } from "@/lib/currency";
import { date } from "@/lib/data";

export default function FxPanel() {
  const { state, act } = useApp();
  const fx = state.fx ?? DEFAULT_FX;
  const [pyg, setPyg] = useState(String(fx.PYG));
  const [d, setD] = useState(fx.date);
  return (
    <Panel title="Monedas y tipo de cambio de referencia" subtitle="Cada contrato queda en su moneda; el tipo de cambio solo se usa para equivalencias informativas">
      <form
        className="bg-fx"
        onSubmit={(e) => {
          e.preventDefault();
          act({ type: "fx-set", PYG: Number(pyg.replace(/[.\s]/g, "").replace(",", ".")), date: d });
        }}
      >
        <label>₲ por 1 USD<input inputMode="numeric" value={pyg} onChange={(e) => setPyg(e.target.value)} required /></label>
        <label>Vigente desde<input type="date" value={d} onChange={(e) => setD(e.target.value)} required /></label>
        <button className="btn primary" type="submit">Guardar tipo de cambio</button>
      </form>
      <p className="fc-note">
        Actual: {date(fx.date)} · 1 USD = ₲ {fx.PYG.toLocaleString("es-PY")}. El valor inicial es un ejemplo, no una cotización oficial.
        Cambiarlo no modifica ningún contrato, cuota ni cobro; solo afecta las líneas “≈ equivalente” y el precio sugerido en guaraníes
        del formulario de venta.
      </p>
    </Panel>
  );
}
