// Modelo de monedas (Grupo Capitel Urbano): cada contrato, cobro y gasto se registra en su propia moneda
// (USD o PYG). Las pantallas y los informes trabajan en una sola moneda a la vez: nunca se suman monedas distintas.
// La equivalencia solo se muestra como referencia, con el tipo de cambio que define el usuario.
export type Currency = "USD" | "PYG";
export const CURRENCIES: Currency[] = ["USD", "PYG"];
export const CURRENCY_LABEL: Record<Currency, string> = { USD: "Dólares (USD)", PYG: "Guaraníes (PYG)" };
export const SYMBOL: Record<Currency, string> = { USD: "US$", PYG: "₲" };

/** Vista activa. null = sin filtro (solo pruebas y cálculos internos; la interfaz siempre elige una moneda). */
let VIEW: Currency | null = null;
export const setCurrencyView = (c: Currency | null) => {
  VIEW = c;
};
export const currencyView = () => VIEW;
/** Moneda del registro; los registros antiguos sin el campo usan la moneda por defecto. */
export const curOf = (x: { currency?: Currency } | undefined, fallback: Currency = "USD"): Currency => x?.currency ?? fallback;
/** ¿El registro pertenece a la vista activa? */
export const inView = (c: Currency) => VIEW === null || VIEW === c;
/** Etiqueta de moneda en formularios: "Monto (USD)". */
export const viewCode = () => VIEW ?? "USD";

/** Tipo de cambio de referencia (guaraníes por 1 USD). Lo define el usuario; no se consulta ninguna cotización. */
export type FxTable = { PYG: number; date: string; /** Quién lo definió (ausente = valor de ejemplo inicial). */ by?: string };
export const DEFAULT_FX: FxTable = { PYG: 7300, date: "2026-11-15" };
/** Equivalente informativo en guaraníes. */
export const toPyg = (amount: number, c: Currency, fx: FxTable) => (c === "PYG" ? amount : amount * fx.PYG);
/** Equivalente informativo en dólares. */
export const toUsd = (amount: number, c: Currency, fx: FxTable) => (c === "USD" ? amount : amount / fx.PYG);
