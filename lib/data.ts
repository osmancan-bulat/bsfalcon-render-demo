// Inventario de demostración — Grupo Capitel Urbano S.A. (Ciudad del Este, Paraguay).
// Clientes, proveedores, contratos, cobros y gastos son DATOS DE DEMOSTRACIÓN (no son registros reales).
// Los datos publicados de LUZZO (13 niveles, 60 departamentos, 60 cocheras, tipologías y amenities) provienen de
// grupocapitelurbano.com.py y del brochure oficial; ver RESEARCH.md y lib/portfolio.ts.
import { personName, FIRM } from "./names.ts";
import { unitById } from "./units.ts";
import { SYMBOL, currencyView, inView, type Currency } from "./currency.ts";
import { operatingDay as SNAPSHOT } from "./operating-clock.ts";
export { SNAPSHOT };
export type ProjectStatus = "Activo" | "Finalizado" | "Archivado";
/** Proyecto de la empresa. Los proyectos precargados y los que agrega el usuario comparten la estructura. */
export type Project = {
  id: string;
  name: string;
  location: string;
  image: string;
  /** Cantidad de unidades cargadas (se calcula desde el catálogo). */
  total: number;
  /** Unidades reservadas en el escenario inicial (solo proyectos precargados). */
  reserved: number;
  /** Presupuesto y costo de obra de ejemplo (PYG). */
  budget: number;
  cost: number;
  delivery: string;
  progress: number;
  description: string;
  terms: string;
  mix: string;
  commercial: string;
  /** Código corto usado en la numeración de contratos (CTR-LZ-001). */
  code: string;
  status: ProjectStatus;
  builtIn?: boolean;
  created?: string;
};
export const projects: Project[] = [
  {
    id: "luzzo",
    name: "LUZZO",
    location: "Calle José Bozzano, Barrio Boquerón · Ciudad del Este",
    image: "/images/capitel/fachada-hum-1.webp",
    total: 60,
    reserved: 3,
    budget: 46500000000,
    cost: 14200000000,
    delivery: "A confirmar (fuentes: nov 2027 / oct 2028)",
    progress: 35,
    description:
      "Primer proyecto y proyecto insignia de Grupo Capitel Urbano: edificio residencial de 13 niveles con 60 departamentos de 1 y 2 dormitorios, 60 cocheras, coworking y lobby con minimarket en planta baja, y terraza con gimnasio panorámico, sauna, laundry, SUM, dos quinchos y piscina.",
    terms:
      "Publicado: 60 unidades en 13 pisos · 20 de 1 dormitorio (47 m²) y 40 de 2 dormitorios (81 m²) · 60 cocheras · venta en pozo. Plan 20 % anticipo / 60 % en obra / 20 % a la entrega tomado de un aviso inmobiliario: se usa como ejemplo, no como condición oficial.",
    mix: "Pisos 1–12 × 5 unidades (A–E) · distribución por piso de demostración",
    commercial: "Planta baja: coworking y sala de reuniones, lobby con minimarket self check-out, cocheras.",
    code: "LZ",
    status: "Activo",
    builtIn: true,
  },
];
export type Customer = {
  id: string;
  project: string;
  name: string;
  unit: string;
  price: number;
  deposit: number;
  installment: number;
  paidMonths: number;
  depositExpected?: number;
  depositDue?: string;
  depositDate?: string;
  /** Plan de pagos flexible (contratos nuevos). Si no existe se aplica el plan clásico de la demo. */
  plan?: import("./plan.ts").PlanSpec;
  /** Precio de lista al momento de la venta; para calcular el descuento. */
  listPrice?: number;
  /** Moneda del contrato. El plan, los cobros y el estado de cuenta se llevan en esta moneda. */
  currency?: Currency;
  /** Nacionalidad del comprador (dato de demostración). */
  nationality?: string;
};
/**
 * Esquema de precios de las ventas previas a la implementación del sistema.
 * - "katalog": escenario limpio; el precio se deriva del precio de lista con un margen de negociación.
 * - "v3.1": esquema anterior conservado por compatibilidad de datos guardados.
 */
export type BasePricing = "katalog" | "v3.1";
/** Ventas anteriores a la implementación del sistema (DATOS DE DEMOSTRACIÓN). 12 cuotas ya pagadas. */
const BASE_SALES: Record<string, { units: number[]; paid: number; person: number }> = {
  luzzo: { units: [1, 2, 3, 5, 6, 7, 8, 10, 11, 12, 13, 16, 17, 18, 21, 22, 26, 27, 31, 32, 36, 41, 46, 51], paid: 12, person: 0 },
};
const NATIONS = ["Paraguay", "Paraguay", "Argentina", "Paraguay", "Brasil", "Paraguay", "Argentina", "Uruguay"];
/** Moneda de ejemplo: la mayoría de los contratos en USD; algunos compradores contratan en guaraníes. */
const baseCurrency = (_project: string, i: number): Currency => (i % 6 === 5 ? "PYG" : "USD");
/** Factor fijo solo para generar montos de ejemplo en guaraníes (no es una cotización). */
export const SEED_RATE: Record<Currency, number> = { USD: 1, PYG: 7300 };
const ROUND: Record<Currency, number> = { USD: 500, PYG: 1000000 };
const STEP: Record<Currency, number> = { USD: 5, PYG: 10000 };
/** Plan de ejemplo 20 / 60 / 20: anticipo, 36 cuotas durante la obra y saldo contra entrega. */
const catalogPlan = (project: string, no: number, i: number) => {
  const cur = baseCurrency(project, i);
  const list = (unitById(`${project}-${no}`)?.listPrice ?? 0) * SEED_RATE[cur];
  const price = Math.round((list * (0.96 + ((no * 3) % 5) * 0.005)) / ROUND[cur]) * ROUND[cur];
  const deposit = Math.round((price * 0.2) / ROUND[cur]) * ROUND[cur];
  const installment = Math.round((price * 0.6) / 36 / STEP[cur]) * STEP[cur];
  return { deposit, installment, price, currency: cur };
};
const legacyPlan = () => ({ price: 140000, deposit: 28000, installment: 2335, currency: "USD" as Currency });
function buildCustomers(pricing: BasePricing): Customer[] {
  return projects.flatMap((p) => {
    const b = BASE_SALES[p.id];
    if (!b) return [];
    return b.units.map((no, i) => ({
      id: `${p.id}-${no}`,
      project: p.id,
      name: personName(i + b.person + 1),
      unit: unitById(`${p.id}-${no}`)?.label ?? String(no),
      ...(pricing === "katalog" ? catalogPlan(p.id, no, i) : legacyPlan()),
      paidMonths: b.paid,
      nationality: NATIONS[(i + b.person) % NATIONS.length],
    }));
  });
}
export type Installment = {
  id: string;
  customerId: string;
  project: string;
  due: string;
  amount: number;
  kind?: "Cuota" | "Pago intermedio";
  label?: string;
};
/** Fecha de referencia del saldo contra entrega (la fecha real de entrega no está confirmada). */
export const DELIVERY_REFERENCE = "2028-11-15";
const buildInstallments = (cs: Customer[]): Installment[] =>
  cs.flatMap((c, i) => {
    const rows: Installment[] = Array.from({ length: 36 - c.paidMonths }, (_, j) => ({
      id: `${c.id}-${j + c.paidMonths + 1}`,
      customerId: c.id,
      project: c.project,
      due: `${2026 + Math.floor((10 + j) / 12)}-${String(((10 + j) % 12) + 1).padStart(2, "0")}-${String(i % 10 === 0 ? 10 : 16 + (i % 12)).padStart(2, "0")}`,
      amount: c.installment,
    }));
    const balloon = Math.round((c.price - c.deposit - 36 * c.installment) * 100) / 100;
    if (balloon > 0)
      rows.push({
        id: `${c.id}-E`,
        customerId: c.id,
        project: c.project,
        due: DELIVERY_REFERENCE,
        amount: balloon,
        kind: "Pago intermedio",
        label: "Saldo contra entrega (fecha de entrega a confirmar)",
      });
    return rows;
  });
const BASE = {
  katalog: buildCustomers("katalog"),
  "v3.1": buildCustomers("v3.1"),
};
const BASE_INSTALLMENTS = {
  katalog: buildInstallments(BASE.katalog),
  "v3.1": buildInstallments(BASE["v3.1"]),
};
export const baseCustomers = (pricing: BasePricing = "katalog") => BASE[pricing];
export const baseInstallments = (pricing: BasePricing = "katalog") => BASE_INSTALLMENTS[pricing];
/** Escenario limpio de la demo (precios de catálogo). */
export const customers: Customer[] = BASE.katalog;
export const installments: Installment[] = BASE_INSTALLMENTS.katalog;
// Paquetes de obra, certificados, compras y documentos: DATOS DE DEMOSTRACIÓN (montos en PYG).
const wp = (
  id: string,
  project: string,
  name: string,
  company: string,
  progress: number,
  weight: number,
  value: number,
  status: string,
  material: string,
) => ({ id, project, name, company, progress, weight, value, status, material });
export const workItems = [
  wp("w1", "luzzo", "Fundaciones y subsuelo", FIRM.yapi, 100, 15, 5200000000, "Finalizado", "Recibido"),
  wp("w2", "luzzo", "Estructura de hormigón · 13 niveles", FIRM.yapi, 48, 35, 16800000000, "En curso", "Losa del piso 6 programada"),
  wp("w3", "luzzo", "Instalaciones eléctricas, sanitarias y ascensores", FIRM.teknik, 12, 20, 9300000000, "En curso", "Cañerías en pisos 1–3"),
  wp("w4", "luzzo", "Mampostería, fachada y aberturas", FIRM.cephe, 4, 20, 9800000000, "En curso", "Muestras de revestimiento"),
  wp("w5", "luzzo", "Terraza y amenities (piscina, quinchos, gimnasio, sauna)", FIRM.aluminyum, 0, 10, 5400000000, "Planificado", "Proyecto ejecutivo en revisión"),
];
export const approvals = [
  { id: "CER-014", project: "luzzo", company: FIRM.yapi, name: "Certificado de obra · estructura piso 5", type: "Certificado de obra", amount: 612000000, due: "2026-11-18", status: "Pendiente de aprobación" },
  { id: "OC-021", project: "luzzo", company: FIRM.demir, name: "Acero para losas · 32 t", type: "Compra", amount: 248000000, due: "2026-11-18", status: "Pendiente de aprobación" },
  { id: "OC-022", project: "luzzo", company: FIRM.teknik, name: "Tableros eléctricos provisorios de obra", type: "Compra", amount: 71500000, due: "2026-11-22", status: "Pendiente de aprobación" },
  { id: "CER-013", project: "luzzo", company: FIRM.yapi, name: "Certificado de obra · estructura piso 4", type: "Certificado de obra", amount: 598000000, due: "2026-11-20", status: "Aprobado" },
];
export const documents = [
  { id: "DOC-001", project: "luzzo", name: "Planos de tipologías 47 m² y 81 m² (brochure oficial)", type: "Técnico", date: "2026-11-20", owner: "Dirección técnica", status: "Pendiente de revisión" },
  { id: "DOC-002", project: "luzzo", name: "Modelo de boleto de compraventa · revisión legal", type: "Contrato", date: "2026-11-18", owner: "Legal", status: "En revisión" },
  { id: "DOC-003", project: "luzzo", name: "Reglamento de copropiedad y uso de amenities (borrador)", type: "Comercial", date: "2026-11-30", owner: "Administración de edificios", status: "Borrador" },
  { id: "DOC-004", project: "luzzo", name: "Acta de reunión de obra · noviembre", type: "Acta", date: "2026-11-16", owner: "Dirección de obra", status: "Listo" },
];
const nf = (d: number) => new Intl.NumberFormat("es-PY", { minimumFractionDigits: d, maximumFractionDigits: d });
/** Monto en una moneda: "US$ 82.000", "US$ 1.565,19" o "₲ 598.000.000" (guaraníes sin decimales). */
export const moneyIn = (n: number, c: Currency) => {
  const cents = c === "USD" && Math.round(Math.abs(n) * 100) % 100 !== 0;
  const v = c === "PYG" ? Math.round(Math.abs(n)) : Math.abs(n);
  return `${n < 0 ? "-" : ""}${SYMBOL[c]} ${nf(cents ? 2 : 0).format(v)}`;
};
/** Monto en la vista de moneda activa (USD si no hay vista). */
export const money = (n: number) => moneyIn(n, currencyView() ?? "USD");
export const compact = (n: number) => {
  const c = currencyView() ?? "USD";
  const lim = c === "PYG" ? 1e9 : 1e6;
  if (Math.abs(n) < lim) return moneyIn(n, c);
  return c === "PYG"
    ? `₲ ${new Intl.NumberFormat("es-PY", { maximumFractionDigits: 1 }).format(n / 1e9)} mil M`
    : `US$ ${new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 }).format(n / 1e6)} M`;
};
export const date = (d: string) =>
  new Date(d + "T12:00:00")
    .toLocaleDateString("es-PY", { day: "numeric", month: "short", year: "numeric" })
    .replace(".", "");
/** Resumen v1; usado por la prueba del conjunto de datos inicial (verify-data). */
export function stats(project = "all", paid: string[] = []) {
  const cs = customers.filter((c) => (project === "all" || c.project === project) && inView(c.currency ?? "USD"));
  const ids = new Set(cs.map((c) => c.id));
  const ps = projects.filter((p) => project === "all" || p.id === project);
  const ins = installments.filter((i) => ids.has(i.customerId));
  const revenue = cs.reduce((a, c) => a + c.price, 0);
  const collected =
    cs.reduce((a, c) => a + c.deposit + c.installment * c.paidMonths, 0) +
    ins.filter((i) => paid.includes(i.id)).reduce((a, i) => a + i.amount, 0);
  return {
    sold: cs.length,
    total: ps.reduce((a, p) => a + p.total, 0),
    reserved: ps.reduce((a, p) => a + p.reserved, 0),
    revenue,
    collected,
    balance: revenue - collected,
    budget: ps.reduce((a, p) => a + p.budget, 0),
    cost: ps.reduce((a, p) => a + p.cost, 0),
    overdue: ins.filter((i) => i.due < SNAPSHOT && !paid.includes(i.id)).reduce((a, i) => a + i.amount, 0),
    month: ins.filter((i) => i.due.startsWith("2026-11") && !paid.includes(i.id)).reduce((a, i) => a + i.amount, 0),
  };
}
