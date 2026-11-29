// Modelos de contrato. La empresa podrá registrar sus propios modelos (texto aprobado por su asesoría legal) con los
// mismos marcadores; el sistema solo completa los datos. El modelo incluido es de DEMOSTRACIÓN: no contiene cláusulas
// validadas para la legislación paraguaya y no debe usarse sin revisión legal.
export type ContractTemplate = {
  id: string;
  name: string;
  version: string;
  /** true solo cuando la empresa cargue un texto aprobado por su asesoría legal. */
  legalApproved: boolean;
  clauses: { title: string; text: string }[];
};

/** Marcadores disponibles: {comprador}, {documento}, {proyecto}, {direccion}, {unidad}, {tipologia}, {superficie},
 *  {cocheras}, {precio}, {moneda}, {plan}, {entrega}. */
export const DEMO_TEMPLATE: ContractTemplate = {
  id: "demo-compraventa",
  name: "Modelo de demostración · compraventa en pozo",
  version: "demo-1",
  legalApproved: false,
  clauses: [
    { title: "Objeto", text: "El vendedor se compromete a vender y el comprador a comprar la unidad {unidad} ({tipologia}, {superficie}) del proyecto {proyecto}, ubicado en {direccion}, con las cocheras {cocheras}." },
    { title: "Precio", text: "El precio total convenido es {precio} ({moneda}). Los montos se pagan en la moneda del contrato y no se convierten a otra moneda." },
    { title: "Forma de pago", text: "El precio se paga según el plan de pagos de este documento: {plan}. No se aplican intereses, recargos ni ajustes que no estén expresamente pactados y aprobados por escrito." },
    { title: "Entrega", text: "{entrega}" },
    { title: "Cláusulas a completar por la empresa", text: "Mora, rescisión y devoluciones, escrituración, gastos e impuestos, reglamento de copropiedad y jurisdicción: según el modelo aprobado por la asesoría legal de la empresa (pendiente)." },
  ],
};

export const templateFor = (_project: string): ContractTemplate => DEMO_TEMPLATE;

export const fillTemplate = (text: string, v: Record<string, string>) => text.replace(/\{(\w+)\}/g, (m, k) => v[k] ?? m);
