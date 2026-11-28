"use client";
// Moneda de la vista en la barra superior: los montos se calculan solo con contratos y registros de esa moneda.
import { useApp } from "../enterprise/context";
import { CURRENCIES, CURRENCY_LABEL, SYMBOL } from "@/lib/currency";

export default function CurrencySwitch() {
  const { currency, setCurrency } = useApp();
  return (
    <div className="bg-cur" role="group" aria-label="Moneda de la vista" title="Las monedas no se suman: se muestran solo los registros de la moneda elegida">
      {CURRENCIES.map((c) => (
        <button
          key={c}
          type="button"
          className={c === currency ? "active" : ""}
          aria-pressed={c === currency}
          aria-label={CURRENCY_LABEL[c]}
          onClick={() => setCurrency(c)}
        >
          <span aria-hidden>{SYMBOL[c]}</span> {c}
        </button>
      ))}
    </div>
  );
}
