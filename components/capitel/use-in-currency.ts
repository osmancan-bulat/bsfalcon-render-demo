import { currencyView, setCurrencyView, type Currency } from "@/lib/currency";
/** Ejecuta un cálculo en la vista de una moneda y restaura la vista anterior. */
export function inCurrency<T>(c: Currency | null, fn: () => T): T {
  const prev = currencyView();
  setCurrencyView(c);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
}
