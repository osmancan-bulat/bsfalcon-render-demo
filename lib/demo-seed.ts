// Grupo Capitel Urbano · ESCENARIO DE DEMOSTRACIÓN (15 nov 2026). Personas, empresas, contratos y montos son
// DATOS DE DEMOSTRACIÓN; no son clientes, ventas ni finanzas reales de la empresa.
// Cada contrato se lleva en su moneda (USD o PYG); cada plan suma exactamente el precio del contrato y los
// cobros se imputan a cuotas del plan. Los costos de obra se registran en guaraníes.
import type { Customer } from "./data.ts";
import type { PlanSpec } from "./plan.ts";
import { personName, FIRM } from "./names.ts";

type Meta = {
  status: "Borrador" | "Pendiente de firma" | "Activo";
  created: string;
  signedAt?: string;
  history: { date: string; status: string; note: string }[];
};
const plan = (p: PlanSpec) => p;
const ENTREGA = { due: "2028-11-15", label: "Saldo contra entrega · fecha de referencia (entrega a confirmar)" };
const signed = (created: string, signedAt: string, deposit: string): Meta => ({
  status: "Activo",
  created,
  signedAt,
  history: [
    { date: created, status: "Borrador", note: "Borrador de contrato creado" },
    { date: signedAt, status: "Activo", note: `Firmado · anticipo cobrado en la firma ${deposit}` },
  ],
});

/** Contratos firmados con plan flexible (ejemplo 20 % anticipo · cuotas en obra · 20 % a la entrega). */
export const demoContracts: Customer[] = [
  {
    // LUZZO 104 (2 dormitorios): cuota pagada parcialmente y cuotas vencidas (ejemplo de mora) · USD
    id: "luzzo-4",
    project: "luzzo",
    name: personName(81),
    unit: "104",
    price: 138000,
    listPrice: 141750,
    deposit: 27600,
    depositExpected: 27600,
    depositDue: "2026-06-10",
    depositDate: "2026-06-10",
    installment: 2760,
    paidMonths: 0,
    currency: "USD",
    nationality: "Paraguay",
    plan: plan({ deposits: [{ amount: 27600, due: "2026-06-10" }], count: 30, firstDue: "2026-07-10", interim: [{ amount: 27600, ...ENTREGA }] }),
  },
  {
    // LUZZO 204 (2 dormitorios): anticipo en tres partes (la segunda vencida) · USD
    id: "luzzo-9",
    project: "luzzo",
    name: personName(82),
    unit: "204",
    price: 140000,
    listPrice: 142750,
    deposit: 14000,
    depositExpected: 28000,
    depositDue: "2026-10-20",
    depositDate: "2026-10-20",
    installment: 2800,
    paidMonths: 0,
    currency: "USD",
    nationality: "Argentina",
    plan: plan({
      deposits: [
        { amount: 14000, due: "2026-10-20" },
        { amount: 7000, due: "2026-11-10" },
        { amount: 7000, due: "2026-12-10" },
      ],
      count: 30,
      firstDue: "2026-11-20",
      interim: [{ amount: 28000, ...ENTREGA }],
    }),
  },
  {
    // LUZZO 304 (2 dormitorios): pago intermedio al terminar la estructura · USD
    id: "luzzo-14",
    project: "luzzo",
    name: personName(83),
    unit: "304",
    price: 139500,
    listPrice: 143750,
    deposit: 27900,
    depositExpected: 27900,
    depositDue: "2026-08-25",
    depositDate: "2026-08-25",
    installment: 2904,
    paidMonths: 0,
    currency: "USD",
    nationality: "Brasil",
    plan: plan({
      deposits: [{ amount: 27900, due: "2026-08-25" }],
      count: 24,
      firstDue: "2026-09-25",
      interim: [
        { amount: 14000, due: "2027-06-15", label: "Pago intermedio · fin de estructura" },
        { amount: 27900, ...ENTREGA },
      ],
    }),
  },
  {
    // LUZZO 305 (1 dormitorio): comprador local, contrato en guaraníes · PYG
    id: "luzzo-15",
    project: "luzzo",
    name: personName(84),
    unit: "305",
    price: 590000000,
    listPrice: 606995000,
    deposit: 118000000,
    depositExpected: 118000000,
    depositDue: "2026-09-15",
    depositDate: "2026-09-15",
    installment: 11800000,
    paidMonths: 0,
    currency: "PYG",
    nationality: "Paraguay",
    plan: plan({ deposits: [{ amount: 118000000, due: "2026-09-15" }], count: 30, firstDue: "2026-10-15", interim: [{ amount: 118000000, ...ENTREGA }] }),
  },
  {
    // LUZZO 404 (2 dormitorios): firmado este mes · USD
    id: "luzzo-19",
    project: "luzzo",
    name: personName(85),
    unit: "404",
    price: 141000,
    listPrice: 144750,
    deposit: 28200,
    depositExpected: 28200,
    depositDue: "2026-11-05",
    depositDate: "2026-11-05",
    installment: 2820,
    paidMonths: 0,
    currency: "USD",
    nationality: "Paraguay",
    plan: plan({ deposits: [{ amount: 28200, due: "2026-11-05" }], count: 30, firstDue: "2026-12-05", interim: [{ amount: 28200, ...ENTREGA }] }),
  },
];

/** Contratos en proceso de firma (bloquean la unidad; sin impacto financiero). */
export const demoDrafts: Customer[] = [
  {
    id: "luzzo-20",
    project: "luzzo",
    name: personName(86),
    unit: "405",
    price: 81500,
    listPrice: 83700,
    deposit: 0,
    depositExpected: 16300,
    depositDue: "2026-11-20",
    installment: 1630,
    paidMonths: 0,
    currency: "USD",
    nationality: "Argentina",
    plan: plan({ deposits: [{ amount: 16300, due: "2026-11-20" }], count: 30, firstDue: "2026-12-20", interim: [{ amount: 16300, ...ENTREGA }] }),
  },
  {
    id: "luzzo-24",
    project: "luzzo",
    name: personName(87),
    unit: "504",
    price: 142000,
    listPrice: 145700,
    deposit: 0,
    depositExpected: 28400,
    depositDue: "2026-11-28",
    installment: 2840,
    paidMonths: 0,
    currency: "USD",
    nationality: "Paraguay",
    plan: plan({ deposits: [{ amount: 28400, due: "2026-11-28" }], count: 30, firstDue: "2027-01-05", interim: [{ amount: 28400, ...ENTREGA }] }),
  },
];

export const demoContractMeta: Record<string, Meta> = {
  "luzzo-4": signed("2026-06-05", "2026-06-10", "US$ 27.600"),
  "luzzo-9": signed("2026-10-16", "2026-10-20", "US$ 14.000"),
  "luzzo-14": signed("2026-08-20", "2026-08-25", "US$ 27.900"),
  "luzzo-15": signed("2026-09-10", "2026-09-15", "₲ 118.000.000"),
  "luzzo-19": signed("2026-11-01", "2026-11-05", "US$ 28.200"),
  "luzzo-20": {
    status: "Pendiente de firma",
    created: "2026-11-11",
    history: [
      { date: "2026-11-11", status: "Borrador", note: "Borrador de contrato creado" },
      { date: "2026-11-13", status: "Pendiente de firma", note: "Enviado a firma · cita en escribanía el 20 de noviembre" },
    ],
  },
  "luzzo-24": {
    status: "Borrador",
    created: "2026-11-14",
    history: [{ date: "2026-11-14", status: "Borrador", note: "Borrador de contrato creado · el cliente pidió 30 cuotas" }],
  },
};

/** Cobros de cuotas (vinculados a filas del plan; montos en la moneda del contrato). */
export const demoReceipts = [
  { id: "REC-D01", installmentId: "luzzo-4-1", amount: 2760, date: "2026-07-10", method: "Transferencia bancaria", reference: "TRF-260710-LZ104" },
  { id: "REC-D02", installmentId: "luzzo-4-2", amount: 2760, date: "2026-08-10", method: "Transferencia bancaria", reference: "TRF-260810-LZ104" },
  { id: "REC-D03", installmentId: "luzzo-4-3", amount: 2760, date: "2026-09-10", method: "Tarjeta de crédito", reference: "POS-260910-LZ104" },
  { id: "REC-D04", installmentId: "luzzo-4-4", amount: 1380, date: "2026-10-12", method: "Transferencia bancaria", reference: "TRF-261012-LZ104 · parcial" },
  { id: "REC-D05", installmentId: "luzzo-14-1", amount: 2904, date: "2026-09-25", method: "Transferencia bancaria", reference: "TRF-260925-LZ304" },
  { id: "REC-D06", installmentId: "luzzo-14-2", amount: 2904, date: "2026-10-24", method: "Transferencia bancaria", reference: "TRF-261024-LZ304" },
  { id: "REC-D07", installmentId: "luzzo-15-1", amount: 11800000, date: "2026-10-15", method: "Depósito bancario", reference: "DEP-261015-LZ305" },
];

/** En el escenario de Capitel Urbano no se usan canjes por obra. */
export const demoBarters = [] as {
  id: string; project: string; unitId: string; company: string; work: string; amount: number;
  start: string; end: string; progress: number; transfer: string;
}[];

/** Certificados de obra, compras y gastos de obra (PYG). */
export const demoRequests = [
  {
    id: "CER-015",
    project: "luzzo",
    company: FIRM.yapi,
    name: "Certificado de obra · estructura piso 6",
    type: "Certificado de obra",
    amount: 624000000,
    due: "2026-11-25",
    status: "Aprobado",
    description: "Losa y columnas del piso 6.",
  },
  {
    id: "CER-012",
    project: "luzzo",
    company: FIRM.yapi,
    name: "Certificado de obra · estructura piso 3",
    type: "Certificado de obra",
    amount: 585000000,
    due: "2026-11-08",
    status: "Aprobado",
    description: "Pagado el 8 de noviembre.",
  },
  {
    id: "CER-016",
    project: "luzzo",
    company: FIRM.teknik,
    name: "Instalación sanitaria pisos 1–3 · primer certificado",
    type: "Certificado de obra",
    amount: 186000000,
    due: "2026-11-28",
    status: "Pendiente de aprobación",
    description: "Cañerías y bajadas pluviales.",
  },
  {
    id: "OC-023",
    project: "luzzo",
    company: FIRM.cephe,
    name: "Aberturas de aluminio · muestra y primer lote",
    type: "Compra",
    amount: 312000000,
    due: "2026-11-30",
    status: "Pendiente de aprobación",
  },
  {
    // Gasto de obra pagado directamente: impacta caja y presupuesto
    id: "GTO-001",
    project: "luzzo",
    company: "Alquiler de equipos (ejemplo)",
    name: "Alquiler de grúa torre · octubre",
    type: "Gasto de obra",
    amount: 48500000,
    due: "2026-11-06",
    status: "Pagada",
    description: "Alquiler de equipos",
  },
];

export const demoOffsets = [] as { id: string; barterId: string; requestId: string; amount: number; date: string }[];

export const demoReminders = [
  { id: "REM-R01", project: "luzzo", title: `Firma de contrato en escribanía · ${personName(86)} · Depto. 405`, due: "2026-11-20", done: false },
  { id: "REM-R02", project: "luzzo", title: "Revisión del reglamento de copropiedad con el escribano (borrador)", due: "2026-11-25", done: false },
  { id: "REM-R03", project: "luzzo", title: `Aprobación del certificado CER-016 · ${FIRM.teknik}`, due: "2026-11-26", done: false },
  { id: "REM-R04", project: "luzzo", title: `Llamar a ${personName(81)} · Depto. 104 (cuotas vencidas)`, due: "2026-11-17", done: false },
];

export const demoAudit = [
  { id: "AUD-D01", entity: "luzzo-9", message: "Contrato firmado; plan de pagos y cuentas por cobrar generados", time: "20 oct", project: "luzzo", module: "satis" as const },
  { id: "AUD-D02", entity: "luzzo-20", message: "Contrato enviado a firma", time: "13 nov", project: "luzzo", module: "satis" as const },
  { id: "AUD-D03", entity: "luzzo-19", message: "Venta firmada en LUZZO; plan de pagos y cuentas por cobrar generados", time: "5 nov", project: "luzzo", module: "satis" as const },
  { id: "AUD-D04", entity: "CER-012", message: "Pago registrado; caja y plan de pagos actualizados", time: "8 nov", project: "luzzo", module: "hakedis" as const },
  { id: "AUD-D05", entity: "luzzo-4", message: "Cobro parcial registrado (US$ 1.380)", time: "12 oct", project: "luzzo", module: "tahsilat" as const },
];
