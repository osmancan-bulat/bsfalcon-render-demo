import {
  projects,
  customers,
  installments,
  baseCustomers,
  baseInstallments,
  approvals,
  workItems,
  documents,
  SNAPSHOT,
  type Customer,
  type Installment,
  type BasePricing,
} from "./data.ts";
import {
  buildSchedule,
  depositStatus,
  addMonths,
  r2,
  toKurus,
  isIsoDate,
  type PlanSpec,
} from "./plan.ts";
import { unitById, unitShort, units } from "./units.ts";
import { renameLegacy } from "./names.ts";
import {
  syncCatalog,
  projectCode,
  makeBlockUnits,
  floorLabel,
  BUILTIN_PROJECT_IDS,
  allUnits,
} from "./catalog.ts";
import type { Unit } from "./units.ts";
import {
  CONTRACTOR,
  seedLandShare,
  seedProcess,
  type LandShareState,
  type ProcessState,
  type StepStatus,
} from "./falcon.ts";
import type { Project, ProjectStatus } from "./data.ts";
import {
  demoContracts,
  demoDrafts,
  demoContractMeta,
  demoReceipts,
  demoBarters,
  demoRequests,
  demoOffsets,
  demoReminders,
  demoAudit,
} from "./demo-seed.ts";
import { applyBuilding, seedBuildings, type BuildingAction, type BuildingState } from "./buildings.ts";
import { applyTax, seedTaxes, type TaxAction, type TaxState } from "./taxes.ts";
import { markAdministration, isDelivered } from "./aftersales.ts";
import { validateProfile, type ProjectProfile } from "./project-profile.ts";
import {
  DEMO_NOW,
  DEFAULT_INVENTORY_SETTINGS,
  addHours,
  fmtDateTime,
  PARKING_SALE_FLOW_READY,
  priceDeviation,
  PRICE_WARN,
  PRICE_MANAGER,
  pct,
  reservationStatus,
  reservationHolds,
  validateReservationInput,
  planProblems,
  type Reservation,
  type Parking,
  type InventorySettings,
  type PlannedUnit,
  type PlannedParking,
} from "./inventory-model.ts";
import { actionRequirement, type ModuleId } from "./security.ts";
import { applyFleetAction, seedFleet, type FleetAction, type FleetState } from "./fleet.ts";
import { SEED_SCHEDULE, SEED_TASKS, SEED_SITE_LOGS, isoDay as isoDate, type WorkSchedule, type SiteTask, type SiteLog, type ProgressEntry } from "./progress-model.ts";
import { supplierKey, rucKey, roundIn, DEFAULT_PROCUREMENT_POLICY, type Supplier, type SupplierPayment, type SupplierInvoice, type Reception, type Quote as SupplierQuote, type WorkTerms, type CertDeduction, type ProcurementPolicy } from "./suppliers.ts";
import { CURRENCIES, curOf, inView, DEFAULT_FX, currencyView, setCurrencyView, type Currency, type FxTable } from "./currency.ts";
import {
  DEFAULT_SALES_POLICY,
  SEED_LEADS,
  findDuplicates,
  nextId,
  quoteStatus,
  docKey,
  type Client,
  type ClientNote,
  type Lead,
  type Quote,
  type Adenda,
  type AdendaType,
  type Rescission,
  type RestructureRow,
  type ContractSnapshot,
  type SalesPolicy,
} from "./sales-model.ts";
import { allocate, nextPaymentId, PAY_METHODS, type Payment, type OpenItem } from "./collections.ts";
import { SEED_ACCOUNTS, DEFAULT_TREASURY_POLICY, monthOf, type CashAccount, type CashOp, type CashCount, type Reconciliation, type PeriodClose, type PeriodEvent, type CompanyPayment, type TreasuryPolicy } from "./treasury.ts";
import { SEED_BUDGET, suggestLine, type BudgetLine } from "./budget.ts";
import { applyAftersales, seedAftersales, type AftersalesAction, type AftersalesState } from "./aftersales.ts";
/** Ay başı: bu tarihten önceki tahsilatlar demo açılış kasasına dahildir. */
import { isReminderTime, REMINDER_LEADS, REMINDER_REPEATS, nextReminderDate, type ReminderRepeat } from "./reminder-schedule.ts";
import { SCENARIO_DAY, SCENARIO_TIME } from "./operating-clock.ts";
export const MONTH_START = "2026-11-01";
export { projects, customers, installments, workItems, documents, SNAPSHOT };
export type ContractStatus =
  | "Borrador"
  | "Pendiente de aprobación"
  | "Aprobado"
  | "Pendiente de firma"
  | "Activo"
  | "Finalizado"
  | "Anulado";
/** Estados de un contrato todavía no firmado (bloquean la unidad; no son venta ni cuenta por cobrar). */
export const DRAFT_STATUSES: ContractStatus[] = ["Borrador", "Pendiente de aprobación", "Aprobado", "Pendiente de firma"];
export type ContractEvent = { date: string; status: string; note: string };
export type ContractMeta = {
  status: ContractStatus;
  signedAt?: string;
  created: string;
  history: ContractEvent[];
};
export type Offset = {
  id: string;
  barterId: string;
  requestId: string;
  amount: number;
  date: string;
};
export type RequestRecord = {
  id: string;
  project: string;
  company: string;
  name: string;
  type: string;
  amount: number;
  due: string;
  status: string;
  description?: string;
  /** Gider para birimi (varsayılan TRY). */
  currency?: Currency;
};
export type Receipt = {
  id: string;
  installmentId: string;
  amount: number;
  date: string;
  method: string;
  reference: string;
  /**
   * Hatalı tahsilatın izlenebilir düzeltmesi: kayıt silinmez, iptal tarihi ve gerekçesiyle işaretlenir.
   * İptal edilen tutar bakiyeye geri eklenir; cari hesapta hem tahsilat hem iptal satırı görünür.
   */
  reversal?: { date: string; reason: string };
  /** Cobro (COB-####) al que pertenece esta línea; un cobro puede cubrir varias cuotas. */
  paymentId?: string;
};
/** Çakışmasız makbuz numarası: mevcut REC-#### numaralarının en büyüğünden devam eder. */
export function nextReceiptId(s: { receipts: { id: string }[] }) {
  const max = Math.max(
    s.receipts.length,
    ...s.receipts.map((r) => Number(/^REC-(\d{4})$/.exec(r.id)?.[1] ?? 0)),
  );
  return `REC-${String(max + 1).padStart(4, "0")}`;
}
/** Geçerli (iptal edilmemiş) tahsilatlar: bütün bakiye ve rapor hesapları bunları kullanır. */
export const activeReceipts = (s: { receipts: Receipt[] }) =>
  s.receipts.filter((r) => !r.reversal);
export type Audit = {
  id: string;
  entity: string;
  message: string;
  time: string;
  project: string;
  /** İşlemi yapan kullanıcı (demo oturumu; sunucu doğrulaması yoktur). */
  user?: string;
  /** Fecha de la demo del registro. */
  date?: string;
  /** Unidad relacionada (historial de la unidad). */
  unit?: string;
  /** Módulo requerido para ver el registro (el historial respeta los permisos). */
  module?: ModuleId;
  before?: string;
  after?: string;
  reason?: string;
};
export type Barter = {
  id: string;
  project: string;
  unitId: string;
  company: string;
  work: string;
  amount: number;
  start: string;
  end: string;
  progress: number;
  transfer: string;
};
export type Reminder = {
  id: string;
  project: string;
  title: string;
  due: string;
  done: boolean;
  /** Sorumlu kişi veya ekip (demo: kurgusal adlar ve ekip adları; kullanıcı hesabı değildir). */
  owner?: string;
  time?: string;
  repeat?: ReminderRepeat;
  lead?: number;
  anchorDay?: number;
};
export type EnterpriseState = {
  /** İmzası tamamlanmamış sözleşmeler: konutu bloke eder, finansal etkisi yoktur. */
  drafts: Customer[];
  /** İptal edilen taslaklar (arşiv). */
  cancelled: Customer[];
  contractMeta: Record<string, ContractMeta>;
  /** Barter karşılığı hakediş mahsupları (nakitsiz kapatma). */
  offsets: Offset[];
  barters: Barter[];
  reminders: Reminder[];
  depositPayments: {
    id: string;
    customerId: string;
    amount: number;
    date: string;
    /** İzlenebilir iptal: kayıt silinmez; tutar sözleşmenin tahsil edilen peşinatından düşülür. */
    reversal?: { date: string; reason: string };
    paymentId?: string;
  }[];
  version: 2;
  /** Demo veri kataloğu sürümü. 2: kurgusal kişi/firma adları (Demo Müşteri / Örnek firma yerine). */
  dataset?: number;
  /**
   * Örnek satışların fiyat şeması. Kayıt hangi şemayla oluştuysa korunur:
   * önceki sürümden aktarılan tarayıcı verisi "v3.1", temiz başlangıç "katalog".
   */
  basePricing?: BasePricing;
  receipts: Receipt[];
  approved: string[];
  rejected: string[];
  paidOrders: string[];
  /**
   * Gerçek ödeme tarihi (ödeme kaydedildiği gün). Hakediş vadesinden farklı olabilir.
   * Önceki sürümlerde ödenen kayıtlar için tarih yoksa "kayıt yok" gösterilir; tarih uydurulmaz.
   */
  paidDates?: Record<string, string>;
  delivered: string[];
  requests: RequestRecord[];
  requestEdits: Record<string, Partial<RequestRecord>>;
  customerEdits: Record<
    string,
    { name: string; phone: string; email: string; owner: string; note: string }
  >;
  dueEdits: Record<string, string>;
  workEdits: Record<
    string,
    { progress: number; note: string; material: string }
  >;
  documentEdits: Record<
    string,
    { status: string; owner: string; date: string }
  >;
  notes: { id: string; text: string; project: string }[];
  reserved: string[];
  released: string[];
  contracts: Customer[];
  audit: Audit[];
  /** Kullanıcının eklediği projeler (yerleşik iki proje dışında). */
  projectsCustom?: Project[];
  /** Proje bilgisi ve durum değişiklikleri (yerleşik ve yeni projeler). */
  projectEdits?: Record<string, Partial<Project>>;
  /** Kullanıcının eklediği blok ve daireler. */
  unitsCustom?: Unit[];
  /** Daire bilgisi düzenlemeleri (satılmamış daireler; satış bedelini değiştirmez). */
  unitEdits?: Record<string, Partial<Unit>>;
  /** Kullanıcının eklediği iş paketleri (taşeron firma + iş + sözleşme bedeli). */
  workCustom?: WorkItem[];
  /** By Güzel: kat karşılığı paylaşımı (arsa sahibi / yüklenici), aşamalar ve değişiklik geçmişi. */
  landshare?: LandShareState;
  /** By Güzel: proje süreci adımları ve güvence belge takibi (temsili). */
  process?: ProcessState;
  /** Vehículos de la empresa (datos de demostración). */
  fleet?: FleetState;
  /** Entregas, escrituras y reclamos de postventa. */
  aftersales?: AftersalesState;
  /** Tipo de cambio de referencia definido por el usuario (₲ por 1 USD). */
  fx?: FxTable;
  /** Administración de edificios (escenario futuro simulado de LUZZO). */
  buildings?: BuildingState;
  /** Obligaciones tributarias y ajustes del Centro de Vencimientos. */
  taxes?: TaxState;
  /** Perfiles de proyecto editados en el sistema (identidad, fotos, tipologías, planos, amenities, pago). */
  profiles?: Record<string, ProjectProfile>;
  /** Reservas con ciclo de vida (si falta, se migran desde `reserved`/`released` y el escenario de ejemplo). */
  reservations?: Reservation[];
  /** Cocheras: cambios sobre los registros derivados (asignación, nivel, archivo) y cocheras nuevas. */
  parkingEdits?: Record<string, { unitId?: string | null; level?: string; archived?: boolean }>;
  parkingsCustom?: Parking[];
  /** Cocheras incluidas en cada contrato al firmarse (no cambian si luego se reasignan). */
  contractParkings?: Record<string, string[]>;
  inventorySettings?: InventorySettings;
  /** Revisión del estado guardado (protege contra sobrescribir cambios de otra pestaña). */
  rev?: number;
  /** Ficha maestra de clientes (si falta, se genera desde las ventas existentes sin fusionar personas). */
  clients?: Client[];
  /** Cliente de cada contrato, borrador o contrato anulado (clave: id del contrato = unidad). */
  contractClient?: Record<string, string>;
  /** Interesados (seguimiento comercial simple). */
  leads?: Lead[];
  quotes?: Quote[];
  adendas?: Adenda[];
  rescissions?: Rescission[];
  /** Contenido del contrato al firmarse: el documento firmado no cambia con adendas posteriores. */
  contractSnapshots?: Record<string, ContractSnapshot>;
  /** Cambios aprobados por adenda sobre el contrato firmado. */
  contractEdits?: Record<string, { name?: string; price?: number }>;
  /** Reestructuraciones aprobadas del saldo: cuotas reemplazadas (sin cobros) y cuotas nuevas. */
  restructures?: Record<string, { replace: string[]; rows: RestructureRow[] }>;
  /** Reglas comerciales de la demo (umbrales de precio, vigencia de cotizaciones). */
  salesPolicy?: SalesPolicy;
  /** Datos comerciales de cada contrato: vendedor, aprobación, desvío de precio, condiciones y notas. */
  contractWorkflow?: Record<string, ContractWorkflow>;
  /** Cobros (etapa 7): una operación por pago del cliente, distribuida entre sus cuotas. */
  payments?: Payment[];
  /** Caja y bancos (etapa 8). Si falta, se usan las cuentas iniciales con los saldos de apertura de la demo. */
  accounts?: CashAccount[];
  cashOps?: CashOp[];
  cashCounts?: CashCount[];
  reconciliations?: Reconciliation[];
  closedPeriods?: PeriodClose[];
  treasuryPolicy?: TreasuryPolicy;
  /** Cuenta desde la que se pagó cada certificado, compra o gasto. */
  paidAccounts?: Record<string, string>;
  /** Historial de cierres y reaperturas (no se borra). */
  periodLog?: PeriodEvent[];
  /** Pagos de impuestos y gastos de vehículos registrados desde una cuenta (etapa 8). */
  companyPayments?: CompanyPayment[];
  /** Estimación del costo para terminar cada rubro (la carga un responsable; sin ella el estimado final es un mínimo). */
  budgetEtc?: Record<string, { amount: number; note: string; by: string; date: string }>;
  /** Presupuesto por rubro (si falta, rubros de ejemplo de LUZZO) e imputación explícita de cada costo. */
  budgetLines?: BudgetLine[];
  requestLines?: Record<string, string>;
  /** Etapa 9 · proveedores y contratistas (una ficha por firma), pagos parciales/agrupados, facturas, recepciones. */
  suppliers?: Supplier[];
  supplierPayments?: SupplierPayment[];
  invoices?: SupplierInvoice[];
  receptions?: Reception[];
  supplierQuotes?: Record<string, SupplierQuote[]>;
  workTerms?: Record<string, WorkTerms>;
  certDeductions?: Record<string, CertDeduction>;
  procurementPolicy?: ProcurementPolicy;
  /** Etapa 10 · programa de obra, tareas, bitácora e historial de avance (si faltan: ejemplos de LUZZO). */
  schedule?: Record<string, WorkSchedule>;
  siteTasks?: SiteTask[];
  siteLogs?: SiteLog[];
  progressLog?: ProgressEntry[];
};
export type ContractWorkflow = {
  seller?: string;
  sellerId?: string;
  approvedBy?: string;
  approvedAt?: string;
  /** Desvío frente a la lista (fracción); null si no se pudo comparar (monedas distintas sin tipo de cambio definido). */
  deviation?: number | null;
  priceReason?: string;
  terms?: string;
  notes?: string;
  quoteId?: string;
  reservationId?: string;
};
export type WorkItem = {
  id: string;
  project: string;
  name: string;
  company: string;
  progress: number;
  weight: number;
  /** Kurgusal iş sözleşmesi bedeli (KDV hariç). */
  value: number;
  status: string;
  material: string;
};
export const DATASET = 2;
export const seedState: EnterpriseState = {
  version: 2,
  dataset: DATASET,
  basePricing: "katalog",
  drafts: demoDrafts,
  cancelled: [],
  contractMeta: demoContractMeta,
  offsets: demoOffsets,
  barters: demoBarters,
  reminders: demoReminders,
  depositPayments: [],
  receipts: [
    ...installments
      .filter((i) => i.due.startsWith("2026-11") && i.due.slice(-2) === "10")
      .slice(0, 1)
      .map((i, n) => ({
        id: `REC-00${n + 1}`,
        installmentId: i.id,
        amount: i.amount,
        date: "2026-11-10",
        method: "Transferencia bancaria",
        reference: `HVL-261110-00${n + 1}`,
      })),
    ...demoReceipts,
  ],
  // GTO-001: gasto de obra pagado directamente; CER-012 pagado el día del vencimiento (historial AUD-D04)
  approved: ["GTO-001"],
  rejected: [],
  paidOrders: ["CER-012", "GTO-001"],
  paidDates: { "CER-012": "2026-11-08", "GTO-001": "2026-11-06" },
  delivered: [],
  requests: demoRequests,
  requestEdits: {},
  customerEdits: {},
  dueEdits: {},
  workEdits: {},
  documentEdits: {},
  notes: [],
  reserved: [],
  released: [],
  contracts: demoContracts,
  audit: demoAudit,
  projectsCustom: [],
  projectEdits: {},
  unitsCustom: [],
  unitEdits: {},
  workCustom: [],
  landshare: seedLandShare,
  process: seedProcess,
  fleet: seedFleet,
  aftersales: seedAftersales,
  fx: DEFAULT_FX,
  buildings: seedBuildings,
  taxes: seedTaxes,
};
/**
 * Tarayıcıda kayıtlı durumu güvenle okur. Önceki demo sürümünün jenerik adları
 * (Demo Müşteri 081, Örnek Yapı …) aynı kayıt numarasındaki kurgusal kimliğe taşınır;
 * kimlikler, tahsilatlar ve tüm kullanıcı işlemleri korunur. Geçersiz veri için null döner.
 */
const isObj = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const str = (x: unknown) => typeof x === "string" && x.length > 0;
const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
/** Kayıt türüne göre zorunlu alan denetimi: bozuk tek kayıt bütün uygulamayı çökertmesin. */
const RECORD_CHECKS: Partial<Record<keyof EnterpriseState, (x: Record<string, unknown>) => boolean>> = {
  contracts: (x) => str(x.id) && str(x.project) && str(x.name) && str(x.unit) && num(x.price) && num(x.deposit) && num(x.installment) && num(x.paidMonths),
  drafts: (x) => str(x.id) && str(x.project) && str(x.name) && str(x.unit) && num(x.price) && num(x.deposit) && num(x.installment),
  cancelled: (x) => str(x.id) && str(x.project) && str(x.name) && num(x.price),
  receipts: (x) => str(x.id) && str(x.installmentId) && num(x.amount) && (x.amount as number) > 0 && str(x.date),
  depositPayments: (x) => str(x.id) && str(x.customerId) && num(x.amount) && (x.amount as number) > 0 && str(x.date),
  barters: (x) => str(x.id) && str(x.project) && str(x.unitId) && str(x.company) && num(x.amount),
  offsets: (x) => str(x.id) && str(x.barterId) && str(x.requestId) && num(x.amount),
  requests: (x) => str(x.id) && str(x.project) && str(x.company) && str(x.name) && num(x.amount) && str(x.due),
  reminders: (x) => str(x.id) && str(x.project) && str(x.title) && str(x.due),
  audit: (x) => str(x.id) && typeof x.message === "string",
  notes: (x) => str(x.id) && typeof x.text === "string",
  projectsCustom: (x) => str(x.id) && str(x.name) && str(x.code),
  workCustom: (x) => str(x.id) && str(x.project) && str(x.name) && str(x.company) && num(x.value) && num(x.weight) && num(x.progress),
  unitsCustom: (x) => str(x.id) && str(x.project) && str(x.label) && num(x.no) && num(x.listPrice),
};
/**
 * Tarayıcı verisini şemaya göre onarır: eksik alan başlangıç değerini alır, türü bozuk alan boşaltılır,
 * zorunlu alanı eksik kayıt atlanır. Atlanan kayıt sayısı `repaired` olarak bildirilir.
 */
function sanitize(p: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...p };
  let repaired = 0;
  const fields = new Set<string>();
  for (const [k, def] of Object.entries(seedState)) {
    const v = p[k];
    if (v === undefined) {
      out[k] = structuredClone(def);
      continue;
    }
    if (Array.isArray(def)) {
      if (!Array.isArray(v)) {
        out[k] = [];
        repaired++;
        fields.add(k);
        continue;
      }
      const check = RECORD_CHECKS[k as keyof EnterpriseState];
      const kept = v.filter((x) =>
        typeof def[0] === "string" || (def.length === 0 && typeof x === "string")
          ? typeof x === "string"
          : isObj(x) && (!check || check(x)),
      );
      repaired += v.length - kept.length;
      if (kept.length !== v.length) fields.add(k);
      out[k] = kept;
    } else if (isObj(def)) {
      if (!isObj(v)) {
        out[k] = {};
        repaired++;
        fields.add(k);
      }
    }
  }
  return { state: out as unknown as EnterpriseState, repaired, fields: [...fields] };
}
/** Onarılmış durumun temel hesaplarla açılabildiğini doğrular. */
function smokeTest(s: EnterpriseState) {
  summary(s);
  paymentRows(s);
  contractList(s);
  workContracts(s);
}
export function migrateSaved(
  raw: string,
): { state: EnterpriseState; migrated: boolean; repaired: number; fields: string[] } | null {
  let p: unknown;
  try {
    p = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(p) || p.version !== 2) return null;
  const legacy = ((p.dataset as number | undefined) ?? 1) < DATASET;
  // Önceki sürüm: yalnızca adlar taşınır. Örnek satışlar o sürümün bedelleriyle kalır;
  // tahsilat, peşinat, vade ve sözleşme kayıtları olduğu gibi korunur.
  const source = legacy ? JSON.parse(renameLegacy(raw)) : p;
  const { state, repaired, fields } = sanitize(source);
  const result: EnterpriseState = legacy
    ? { ...state, dataset: DATASET, basePricing: "v3.1" }
    : { ...state, basePricing: state.basePricing ?? "katalog" };
  try {
    smokeTest(result);
  } catch {
    return null;
  }
  return { state: result, migrated: legacy, repaired, fields };
}
export type Action =
  | { type: "barter"; record: Barter }
  | { type: "barter-progress"; id: string; progress: number; transfer: string }
  | { type: "reminder"; record: Reminder }
  | { type: "reminder-done"; id: string; complete?: true }
  | { type: "reminder-update"; id: string; patch: Pick<Reminder, "title" | "due" | "time" | "repeat" | "owner" | "lead"> }
  | { type: "deposit-receipt"; id: string; amount: number }
  | {
      type: "receipt";
      installmentId: string;
      amount: number;
      method: string;
      reference: string;
    }
  | { type: "approve" | "reject" | "pay-order" | "deliver"; id: string; account?: string; actor?: Actor }
  | { type: "request"; record: RequestRecord }
  | { type: "work-progress"; id: string; progress: number; date: string; note: string; actor?: Actor }
  | { type: "work-schedule"; id: string; patch: Partial<Pick<WorkSchedule, "plannedStart" | "plannedEnd" | "actualStart" | "actualEnd" | "responsible" | "delayReason">>; actor?: Actor }
  | { type: "task-create"; record: { workId: string; name: string; due: string; responsible: string }; actor?: Actor }
  | { type: "task-done"; id: string; done: boolean; actor?: Actor }
  | { type: "site-log"; record: { project: string; date: string; workId?: string; text: string; weather?: string; crew?: number }; actor?: Actor }
  | { type: "supplier-create"; record: Omit<Supplier, "id" | "created" | "updated" | "migrated">; actor?: Actor }
  | { type: "supplier-update"; id: string; patch: Partial<Omit<Supplier, "id" | "created">>; actor?: Actor }
  | { type: "supplier-pay"; supplierId: string; lines: { requestId: string; amount: number }[]; account: string; date: string; method: string; reference: string; actor?: Actor }
  | { type: "supplier-payment-reverse"; id: string; reason: string; actor?: Actor }
  | { type: "work-advance"; workId: string; amount: number; account: string; date: string; method: string; reference: string; actor?: Actor }
  | { type: "retention-release"; workId: string; amount: number; account: string; date: string; method: string; reference: string; actor?: Actor }
  | { type: "work-terms"; workId: string; advanceAmortPct: number; retentionPct: number; note: string; actor?: Actor }
  | { type: "invoice-create"; record: { requestId: string; number: string; date: string; net: number; tax: number; total: number }; actor?: Actor }
  | { type: "invoice-void"; id: string; reason: string; actor?: Actor }
  | { type: "reception-create"; requestId: string; amount: number; date: string; note: string; actor?: Actor }
  | { type: "quote-add"; requestId: string; supplier: string; amount: number; note: string; actor?: Actor }
  | { type: "quote-pick"; requestId: string; index: number; actor?: Actor }
  | { type: "procurement-policy"; policy: ProcurementPolicy; actor?: Actor }
  | { type: "edit-request"; id: string; patch: Partial<RequestRecord> }
  | {
      type: "customer";
      id: string;
      patch: EnterpriseState["customerEdits"][string];
    }
  | { type: "reschedule"; id: string; date: string; reason?: string; actor?: Actor }
  | { type: "work"; id: string; patch: EnterpriseState["workEdits"][string] }
  | {
      type: "document";
      id: string;
      patch: EnterpriseState["documentEdits"][string];
    }
  | { type: "note"; text: string; project: string }
  | { type: "delete-note"; id: string }
  | { type: "reserve" | "release"; id: string; actor?: Actor }
  | {
      type: "contract";
      record: Customer;
      status?: "Borrador" | "Pendiente de aprobación" | "Pendiente de firma";
      reservationId?: string;
      /** Cliente existente o datos de un cliente nuevo (se crea la ficha). */
      clientId?: string;
      client?: Partial<Client>;
      quoteId?: string;
      /** El desvío de precio fue revisado y es un precio especial acordado. */
      priceConfirmed?: boolean;
      /** Motivo si el precio difiere del de la reserva. */
      priceReason?: string;
      /** Un responsable confirma expresamente registrar la venta ya firmada. */
      confirmSigned?: boolean;
      terms?: string;
      notes?: string;
      parkings?: string[];
      actor?: Actor;
    }
  | { type: "contract-status"; id: string; status: "Pendiente de firma"; actor?: Actor }
  | { type: "contract-sign"; id: string; depositPaid: number; confirmed?: boolean; actor?: Actor }
  | { type: "contract-submit"; id: string; note?: string; actor?: Actor }
  | { type: "contract-approve"; id: string; note?: string; confirmed?: boolean; actor?: Actor }
  | { type: "contract-reject"; id: string; reason: string; actor?: Actor }
  | { type: "client-create"; client: Partial<Client>; confirmDuplicate?: boolean; actor?: Actor }
  | { type: "client-update"; id: string; patch: Partial<Client>; actor?: Actor }
  | { type: "client-note"; id: string; text: string; kind?: ClientNote["kind"]; actor?: Actor }
  | { type: "lead-create"; lead: Omit<Lead, "id" | "status" | "created" | "history" | "seller"> & { seller?: string }; actor?: Actor }
  | { type: "lead-note"; id: string; text: string; kind?: ClientNote["kind"]; nextContact?: string; actor?: Actor }
  | { type: "lead-close"; id: string; reason: string; actor?: Actor }
  | { type: "lead-convert"; id: string; clientId?: string; client?: Partial<Client>; confirmDuplicate?: boolean; actor?: Actor }
  | { type: "quote-create"; quote: Pick<Quote, "unitId" | "currency" | "price" | "plan" | "notes"> & { clientId?: string; leadId?: string; validUntil?: string; parkings?: string[] }; client?: Partial<Client>; confirmDuplicate?: boolean; priceConfirmed?: boolean; actor?: Actor }
  | { type: "quote-approve"; id: string; actor?: Actor }
  | { type: "quote-cancel"; id: string; reason: string; actor?: Actor }
  | { type: "adenda-create"; contractId: string; adendaType: AdendaType; reason: string; change: Adenda["change"] & { clientId?: string }; actor?: Actor }
  | { type: "adenda-decide"; id: string; approve: boolean; note?: string; document?: string; actor?: Actor }
  | { type: "rescission-create"; contractId: string; reason: string; actor?: Actor }
  | { type: "rescission-decide"; id: string; approve: boolean; note: string; actor?: Actor }
  | { type: "rescission-refund"; id: string; amount: number; date: string; reference: string; account?: string; actor?: Actor }
  | { type: "sales-policy"; policy: SalesPolicy; actor?: Actor }
  | { type: "payment"; contractId: string; amount: number; date: string; method: string; account: string; reference: string; note?: string; lines?: { target: string; amount: number }[]; actor?: Actor }
  | { type: "payment-reverse"; id: string; reason: string; actor?: Actor }
  | { type: "account-create"; account: Pick<CashAccount, "name" | "kind" | "currency" | "opening" | "openingDate"> & { bank?: string; number?: string }; actor?: Actor }
  | { type: "account-update"; id: string; patch: Partial<Pick<CashAccount, "name" | "bank" | "number" | "opening" | "openingDate" | "isDefault">>; actor?: Actor }
  | { type: "account-archive"; id: string; archived: boolean; actor?: Actor }
  | { type: "account-delete"; id: string; actor?: Actor }
  | { type: "cash-op"; op: Omit<CashOp, "id" | "by" | "at" | "reversal">; actor?: Actor }
  | { type: "cash-op-reverse"; id: string; reason: string; actor?: Actor }
  | { type: "cash-count"; account: string; date: string; counted: number; note: string; adjust?: boolean; actor?: Actor }
  | { type: "reconcile"; account: string; month: string; statement: number; matched: string[]; note: string; actor?: Actor }
  | { type: "period-close"; month: string; actor?: Actor }
  | { type: "period-reopen"; month: string; reason: string; actor?: Actor }
  | { type: "treasury-policy"; policy: TreasuryPolicy; actor?: Actor }
  | { type: "budget-line-create"; project: string; name: string; amount: number; actor?: Actor }
  | { type: "budget-revise"; id: string; amount: number; reason: string; actor?: Actor }
  | { type: "budget-assign"; requestId: string; lineId: string; actor?: Actor }
  | { type: "budget-etc"; id: string; amount: number | null; note: string; actor?: Actor }
  | { type: "contract-cancel"; id: string; reason: string }
  | { type: "contract-transfer"; id: string; name: string; note: string }
  | {
      type: "barter-offset";
      barterId: string;
      requestId: string;
      amount: number;
    }
  | { type: "reset" }
  | FleetAction
  | AftersalesAction
  | { type: "fx-set"; PYG: number; date: string }
  | BuildingAction
  | TaxAction
  | { type: "share-assign"; unit: string; owner: string; note?: string }
  | { type: "share-step"; project: string; key: string; status: StepStatus }
  | { type: "obligation-toggle"; project: string; id: string }
  | { type: "process-step"; project: string; key: string; status: StepStatus; note?: string }
  | {
      type: "expense";
      record: { project: string; category: string; company: string; name: string; amount: number; date: string };
      account?: string;
      budgetLine?: string;
      /** Gasto ya pagado (solo un responsable): se aprueba y se paga en la misma operación. Por defecto queda pendiente de aprobación. */
      payNow?: boolean;
      actor?: Actor;
    }
  | { type: "receipt-reverse"; id: string; reason: string }
  | { type: "deposit-reverse"; id: string; reason: string }
  | {
      type: "work-create";
      record: { project: string; name: string; company: string; value: number; weight: number };
    }
  | {
      type: "project-create";
      record: { name: string; location: string; code: string; delivery: string; description: string };
    }
  | {
      type: "project-update";
      id: string;
      patch: { name: string; location: string; delivery: string; description: string };
    }
  | { type: "project-status"; id: string; status: ProjectStatus }
  | { type: "project-delete"; id: string }
  | {
      type: "block-create";
      project: string;
      block: string;
      floors: number;
      perFloor: number;
      startFloor: number;
      unitType: string;
      gross: number;
      listPrice: number;
      facade: string;
      /** Una cochera por unidad (numeración de la torre). */
      parking?: boolean;
    }
  | { type: "profile-set"; project: string; profile: ProjectProfile }
  | { type: "reservation-create"; unitId: string; customer: Reservation["customer"]; expiresAt?: string; price?: number; currency: Currency; notes?: string; parkings?: string[]; priceConfirmed?: boolean; actor?: Actor }
  | { type: "reservation-extend"; id: string; expiresAt: string; reason: string; actor?: Actor }
  | { type: "reservation-cancel"; id: string; reason: string; actor?: Actor }
  | { type: "reservation-release"; id: string; actor?: Actor }
  | { type: "parking-assign"; parkingId: string; unitId: string | null; reason: string; actor?: Actor }
  | { type: "units-create"; project: string; block: string; units: PlannedUnit[]; parkings: PlannedParking[]; currency: Currency; facade: string }
  | { type: "unit-archive"; id: string; reason: string }
  | { type: "inventory-settings"; settings: InventorySettings }
  | {
      type: "unit-update";
      id: string;
      patch: { type: string; gross: number; listPrice: number; facade: string };
      reason?: string;
    };
export const pname = (id: string) =>
  projects.find((p) => p.id === id)?.name ?? "Todos los proyectos";
export const customerList = (s: EnterpriseState) => {
  syncCatalog(s);
  return customerListRaw(s);
};
/** Contratos rescindidos (aprobados): dejan de ser venta y cuenta por cobrar; sus cobros se conservan. */
export const rescindedIds = (s: EnterpriseState) =>
  new Set(
    (s.rescissions ?? [])
      .filter((r) => r.status === "Aprobada · devolución pendiente" || r.status === "Cerrada")
      .map((r) => r.contractId),
  );
/** Todos los contratos firmados, incluso rescindidos (para historial y moneda). */
const signedAllRaw = (s: EnterpriseState) =>
  [...baseCustomers(s.basePricing), ...s.contracts].map((c) => ({
    ...c,
    ...s.customerEdits[c.id],
    ...(s.contractEdits?.[c.id] ?? {}),
  }));
export const allCustomersRaw = (s: EnterpriseState) => {
  const gone = rescindedIds(s);
  return gone.size ? signedAllRaw(s).filter((c) => !gone.has(c.id)) : signedAllRaw(s);
};
export const signedContractById = (s: EnterpriseState, id: string) => signedAllRaw(s).find((c) => c.id === id);
/** Etkin para birimi görünümündeki müşteriler (finansal hesapların tamamı bunu kullanır). */
const customerListRaw = (s: EnterpriseState) => allCustomersRaw(s).filter((c) => inView(curOf(c)));
/** Para biriminden bağımsız tüm satışlar: stok ve daire durumu için (fiziksel bölüm para biriminden bağımsızdır). */
export const allCustomers = (s: EnterpriseState) => {
  syncCatalog(s);
  return allCustomersRaw(s);
};
/** Sözleşmenin para birimi (taslaklar dahil). */
export const contractCurrency = (s: EnterpriseState, id: string): Currency =>
  curOf([...signedAllRaw(s), ...s.drafts, ...s.cancelled].find((c) => c.id === id));
/** Etkin görünümdeki imzalı sözleşmeler (kayıt sözleşmeleri; örnek müşteriler customerList ile filtrelenir). */
export const contractsInView = (s: EnterpriseState) => {
  const gone = rescindedIds(s);
  return s.contracts.filter((c) => inView(curOf(c)) && !gone.has(c.id));
};
/** Etkin görünümdeki taslak / imza bekleyen sözleşmeler. */
export const draftsInView = (s: EnterpriseState) => (s.drafts ?? []).filter((d) => inView(curOf(d)));
const scheduleCache = new WeakMap<Customer, Installment[]>();
function planRows(c: Customer): Installment[] {
  let rows = scheduleCache.get(c);
  if (!rows) {
    rows = buildSchedule(c.price, c.plan!).rows.map((r) => ({
      id: `${c.id}-${r.seq}`,
      customerId: c.id,
      project: c.project,
      due: r.due,
      amount: r.amount,
      kind: r.kind,
      label: r.label,
    }));
    scheduleCache.set(c, rows);
  }
  return rows;
}
export function installmentList(s: EnterpriseState): Installment[] {
  syncCatalog(s);
  const curs = new Map(allCustomersRaw(s).map((c) => [c.id, curOf(c)]));
  const replaced = new Set(Object.values(s.restructures ?? {}).flatMap((r) => r.replace));
  return [
    ...baseInstallments(s.basePricing),
    ...s.contracts.flatMap((c) =>
      c.plan
        ? planRows(c)
        : Array.from({ length: 36 }, (_, i) => ({
            id: `${c.id}-${i + 1}`,
            customerId: c.id,
            project: c.project,
            due: `${2026 + Math.floor((11 + i) / 12)}-${String(((11 + i) % 12) + 1).padStart(2, "0")}-15`,
            amount: c.installment,
          })),
    ),
  ]
    .filter((i) => curs.has(i.customerId) && inView(curs.get(i.customerId)!))
    .flatMap((i) => (replaced.has(i.id) ? [] : [i]))
    .concat(
      Object.entries(s.restructures ?? {})
        .filter(([cid]) => curs.has(cid) && inView(curs.get(cid)!))
        .flatMap(([cid, r]) =>
          r.rows.map((x) => ({ id: x.id, customerId: cid, project: cid.split("-")[0], due: x.due, amount: x.amount, kind: "Cuota" as const, label: x.label })),
        ),
    )
    .map((i) => ({ ...i, due: s.dueEdits[i.id] ?? i.due }));
}
/** Kaydedilmiş gerçek ödeme tarihi; yoksa undefined (vade tarihi ödeme tarihi yerine kullanılmaz). */
export const paidDate = (s: EnterpriseState, id: string) =>
  s.paidOrders.includes(id) ? s.paidDates?.[id] : undefined;
export const requestList = (s: EnterpriseState): RequestRecord[] =>
  [...approvals, ...s.requests]
    .map((r) => ({ ...r, ...s.requestEdits[r.id] }) as RequestRecord)
    .filter((r) => inView(curOf(r, "PYG")));
/** Bir hakedişe barter ile mahsup edilen toplam tutar. */
export const offsetFor = (s: EnterpriseState, requestId: string) =>
  r2(
    (s.offsets ?? [])
      .filter((o) => o.requestId === requestId)
      .reduce((a, o) => a + o.amount, 0),
  );
/** Bir barter anlaşmasının hakedişlere mahsup edilmiş kısmı. */
export const barterOffset = (s: EnterpriseState, barterId: string) =>
  r2(
    (s.offsets ?? [])
      .filter((o) => o.barterId === barterId)
      .reduce((a, o) => a + o.amount, 0),
  );
/** Hakedişin nakit olarak ödenecek / ödenen kısmı. */
export const netPayable = (s: EnterpriseState, r: RequestRecord) => {
  // A pagar en efectivo = monto − canje − descuento de anticipo − fondo de reparo retenido (fijados al aprobar).
  const d = s.certDeductions?.[r.id];
  return r2(r.amount - offsetFor(s, r.id) - (d ? d.amort + d.retention : 0));
};
/** Pagado en efectivo a una solicitud mediante pagos a proveedor (parciales o agrupados), sin anulaciones. */
export const requestPaidCash = (s: EnterpriseState, id: string) =>
  r2((s.supplierPayments ?? []).filter((p) => p.kind === "Pago" && !p.reversal).reduce((a, p) => a + p.lines.filter((l) => l.requestId === id).reduce((x, l) => x + l.amount, 0), 0));
/** Saldo por pagar de una solicitud aprobada (0 si ya se pagó completa). */
export const requestRemaining = (s: EnterpriseState, r: RequestRecord) =>
  s.paidOrders.includes(r.id) ? 0 : Math.max(0, r2(netPayable(s, r) - requestPaidCash(s, r.id)));
export const requestStatus = (s: EnterpriseState, r: RequestRecord) =>
  s.paidOrders.includes(r.id) || ((s.approved.includes(r.id) || r.status === "Aprobado") && netPayable(s, r) > 0 && requestPaidCash(s, r.id) >= netPayable(s, r) - 0.005)
    ? "Pagada"
    : s.rejected.includes(r.id)
      ? "Devuelto"
      : s.approved.includes(r.id) || r.status === "Aprobado"
        ? netPayable(s, r) <= 0
          ? "Compensado"
          : "Aprobado"
        : "Pendiente de aprobación";
export const outstanding = (s: EnterpriseState, i: Installment) =>
  Math.max(
    0,
    r2(
      i.amount -
        activeReceipts(s)
          .filter((r) => r.installmentId === i.id)
          .reduce((a, r) => a + r.amount, 0),
    ),
  );
/** Konut satış, taslak sözleşme veya barter nedeniyle bloke mi? */
/** Bağımsız bölümün paydaşı: arsa sahibi kimliği veya "yuklenici". */
export const unitOwner = (s: EnterpriseState, id: string) => s.landshare?.owners?.[id] ?? CONTRACTOR;
export const isLandownerUnit = (s: EnterpriseState, id: string) => unitOwner(s, id) !== CONTRACTOR;
export const unitTaken = (s: EnterpriseState, id: string) =>
  isLandownerUnit(s, id) ||
  allCustomersRaw(s).some((c) => c.id === id) ||
  s.barters.some((b) => b.unitId === id) ||
  (s.drafts ?? []).some((d) => d.id === id) ||
  // Rescisión con cobros: la unidad no vuelve a la venta hasta cerrar la devolución.
  (s.rescissions ?? []).some((r) => r.contractId === id && r.status === "Aprobada · devolución pendiente");
export const workList = (s: EnterpriseState) =>
  [...(workItems as WorkItem[]), ...(s.workCustom ?? [])].map((w) => ({
    ...w,
    ...s.workEdits[w.id],
  }));
export const projectProgress = (s: EnterpriseState, id: string) =>
  Math.round(
    workList(s)
      .filter((w) => w.project === id)
      .reduce((a, w) => a + (w.weight * w.progress) / 100, 0),
  );
/**
 * Şantiye ilerlemesinin kaynağı: projedeki iş paketleri ve ağırlıkları. Ağırlıklar toplamı %100 değilse
 * ilerleme yüzdesi anlamlı değildir; bu durumda `value` null döner ve arayüz kesin yüzde göstermez.
 * (Şantiye ilerlemesi finansal ilerlemeden — tahsilat oranından — bağımsızdır.)
 */
export function progressInfo(s: EnterpriseState, id: string) {
  const ws = workList(s).filter((w) => w.project === id);
  const weight = ws.reduce((a, w) => a + w.weight, 0);
  return {
    packages: ws.length,
    weight,
    value: ws.length && weight === 100 ? projectProgress(s, id) : null,
  };
}
/** Usuario que opera (lo agrega la sesión; el motor lo usa para reglas de propiedad de reservas). */
export type Actor = { id: string; name: string; manager: boolean; role?: string; projects?: string[] };
export const inventorySettingsOf = (s: EnterpriseState): InventorySettings => ({ ...DEFAULT_INVENTORY_SETTINGS, ...(s.inventorySettings ?? {}) });

const SEED_RES_PEOPLE = [
  { name: "Gabriela Ocampo", phone: "+595 981 000 101", seller: "Ventas · Laura Gómez (ejemplo)", hours: 54, created: "2026-11-13T10:30" },
  { name: "Ricardo Benegas", phone: "+595 982 000 202", seller: "Ventas · Laura Gómez (ejemplo)", hours: 6 * 24 + 6, created: "2026-11-14T16:00" },
  { name: "Mirta Cáceres", phone: "+595 983 000 303", seller: "Ventas · Diego Acosta (ejemplo)", hours: -20, created: "2026-11-11T09:15" },
];
/** Reservas del escenario inicial y migración de versiones anteriores (`reserved`/`released`): sin duplicados. */
export function reservationsOf(s: EnterpriseState): Reservation[] {
  if (s.reservations) return s.reservations;
  syncCatalog(s);
  const out: Reservation[] = [];
  for (const p of projects) {
    const ids = baseReservedUnits(s, p.id);
    ids.forEach((unitId, i) => {
      const seed = p.builtIn ? SEED_RES_PEOPLE[i % SEED_RES_PEOPLE.length] : undefined;
      const migrated = !seed || s.reserved.includes(unitId) && !baseSeedIds(p.id).includes(unitId);
      const u = unitById(unitId);
      out.push({
        id: `RES-${String(out.length + 1).padStart(4, "0")}`,
        project: p.id,
        unitId,
        parkings: [],
        customer: migrated ? { name: "Cliente sin registrar (migrada)" } : { name: seed!.name, phone: seed!.phone },
        seller: { id: "demo", name: migrated ? "Sin dato (versión anterior)" : seed!.seller },
        createdAt: migrated ? DEMO_NOW : seed!.created,
        expiresAt: migrated ? addHours(DEMO_NOW, DEFAULT_INVENTORY_SETTINGS.reservationHours) : addHours(SCENARIO_TIME, seed!.hours),
        price: u?.listPrice,
        currency: u?.currency ?? "USD",
        status: "Activa",
        history: [{ at: migrated ? DEMO_NOW : seed!.created, by: migrated ? "Migración" : seed!.seller, action: migrated ? "Migrada desde la versión anterior" : "Creada (ejemplo)" }],
        origin: migrated ? "migrada" : "ejemplo",
      });
    });
  }
  return out;
}
/** Unidades del escenario base que empiezan reservadas (fijas). */
function baseSeedIds(id: string) {
  const p = projects.find((p) => p.id === id);
  if (!p || !p.builtIn) return [];
  const seedTaken = new Set([...customers, ...demoContracts, ...demoDrafts].map((c) => c.id));
  return units
    .filter((u) => u.project === id && !seedTaken.has(u.id))
    .sort((x, y) => x.no - y.no)
    .slice(0, p.reserved)
    .map((u) => u.id);
}
/** Reserva que hoy bloquea la unidad (activa, o vencida todavía sin liberar). */
export const activeReservation = (s: EnterpriseState, unitId: string) =>
  reservationsOf(s).find((r) => r.unitId === unitId && reservationHolds(r));
export function reservedUnits(s: EnterpriseState, id: string) {
  syncCatalog(s);
  return reservationsOf(s)
    .filter((r) => r.project === id && reservationHolds(r) && units.some((u) => u.id === r.unitId))
    .map((r) => r.unitId)
    .filter((k) => !s.contracts.some((c) => c.id === k) && !s.barters.some((b) => b.unitId === k) && !(s.drafts ?? []).some((d) => d.id === k));
}
/** Cocheras: registros derivados de las asignaciones existentes + cocheras nuevas, con sus cambios aplicados. */
export function parkingsOf(s: EnterpriseState): Parking[] {
  syncCatalog(s);
  // Las cocheras se derivan de todas las unidades (también archivadas): archivar una unidad no borra su cochera.
  const base: Parking[] = allUnits
    .filter((u) => u.parking)
    .map((u) => ({ id: `${u.project}:${u.block}:${u.parking}`, project: u.project, block: u.block, code: u.parking!, level: "Nivel a confirmar", unitId: u.id, demo: true }));
  return [...base, ...(s.parkingsCustom ?? [])].map((p) => {
    const e = s.parkingEdits?.[p.id];
    if (!e) return p;
    return { ...p, ...(e.level ? { level: e.level } : {}), ...(e.archived ? { archived: true } : {}), unitId: e.unitId === null ? undefined : (e.unitId ?? p.unitId) };
  }).map((p) => (p.unitId && !units.some((u) => u.id === p.unitId) ? { ...p, unitId: undefined } : p));
}
/** Cocheras de una unidad tal como figuran en su contrato (copia al firmar); sin contrato, las vinculadas hoy.
 *  Reasignar cocheras después no cambia lo que dice un contrato existente. */
export function contractParkingCodes(s: EnterpriseState, unitId: string): string[] {
  const snap = s.contractParkings?.[unitId];
  const all = parkingsOf(s);
  if (snap && unitTaken(s, unitId)) return snap.map((id) => all.find((p) => p.id === id)?.code ?? id.split(":").pop()!);
  return all.filter((p) => p.unitId === unitId && !p.archived).map((p) => p.code);
}
export const unitParkings = (s: EnterpriseState, unitId: string) => parkingsOf(s).filter((p) => p.unitId === unitId && !p.archived);
/** ¿La cochera está tomada por una reserva activa (como adicional) o por un contrato? */
export function parkingHeld(s: EnterpriseState, parkingId: string) {
  const inRes = reservationsOf(s).some((r) => reservationHolds(r) && r.parkings.includes(parkingId));
  const inContract = Object.entries(s.contractParkings ?? {}).some(([unit, ids]) => ids.includes(parkingId) && unitTaken(s, unit));
  return inRes || inContract;
}
/** Unidades que antes se calculaban como reservadas (escenario base + `reserved` − `released`). */
function baseReservedUnits(s: EnterpriseState, id: string) {
  syncCatalog(s);
  const p = projects.find((p) => p.id === id);
  if (!p) return [];
  // Reservas iniciales: las primeras unidades libres del escenario base (fijas, no se desplazan con nuevas ventas).
  const seedTaken = new Set([...customers, ...demoContracts, ...demoDrafts].map((c) => c.id));
  const seeded = units
    .filter((u) => u.project === id && !seedTaken.has(u.id))
    .sort((x, y) => x.no - y.no)
    .slice(0, p.builtIn ? p.reserved : 0)
    .map((u) => u.id);
  return [
    ...new Set([
      ...seeded,
      ...s.reserved.filter((k) => k.startsWith(id + "-")),
    ]),
  ].filter(
    (k) =>
      !s.released.includes(k) &&
      !s.contracts.some((c) => c.id === k) &&
      !s.barters.some((b) => b.unitId === k) &&
      !(s.drafts ?? []).some((d) => d.id === k),
  );
}
/** Temsili ay başı kasa bakiyesi (yalnızca yerleşik projeler; demo varsayımı). */
/** Saldos de apertura de caja y bancos por moneda (DATOS DE DEMOSTRACIÓN). */
const OPENING_CASH: Record<string, Partial<Record<Currency, number>>> = {
  luzzo: { USD: 640000, PYG: 1850000000 },
};
const openingCash = (id: string) => {
  const o = OPENING_CASH[id] ?? {};
  return (["USD", "PYG"] as Currency[]).filter((c) => inView(c)).reduce((a, c) => a + (o[c] ?? 0), 0);
};
export function summary(s: EnterpriseState, project = "all") {
  syncCatalog(s);
  const inScope = (id: string) => project === "all" || id === project;
  const ps = projects.filter((p) => inScope(p.id)),
    cs = customerList(s).filter((c) => inScope(c.project)),
    ins = installmentList(s).filter((i) => inScope(i.project));
  const requests = requestList(s).filter((r) => inScope(r.project));
  const insIds = new Set(ins.map((i) => i.id));
  const receipts = activeReceipts(s).filter((r) => insIds.has(r.installmentId));
  // Bu ay kaydedilen iptaller (önceki aylarda tahsil edilmiş olsa bile) bu ayın kasasından düşer.
  const reversedThisMonth = s.receipts
    .filter(
      (r) =>
        r.reversal &&
        r.reversal.date >= MONTH_START &&
        insIds.has(r.installmentId) &&
        !r.date.startsWith("2026-11"),
    )
    .reduce((a, r) => a + r.amount, 0);
  const revenue = cs.reduce((a, c) => a + c.price, 0),
    collected =
      cs.reduce((a, c) => a + c.deposit + c.installment * c.paidMonths, 0) +
      receipts.reduce((a, r) => a + r.amount, 0);
  const collectedR = r2(collected);
  const planned = ins
    .filter((i) => i.due.startsWith("2026-11"))
    .reduce((a, i) => a + i.amount, 0);
  const received = receipts
    .filter((r) => r.date.startsWith("2026-11"))
    .reduce((a, r) => a + r.amount, 0);
  const payable = r2(
      requests
        .filter((r) => requestStatus(s, r) === "Aprobado")
        .reduce((a, r) => a + netPayable(s, r), 0),
    ),
    paid = r2(
      requests
        .filter((r) => requestStatus(s, r) === "Pagada")
        .reduce((a, r) => a + netPayable(s, r), 0),
    ),
    offset = r2(
      (s.offsets ?? [])
        .filter((o) => requests.some((r) => r.id === o.requestId))
        .reduce((a, o) => a + o.amount, 0),
    );
  const drafts = draftsInView(s).filter((d) => inScope(d.project));
  const depositOverdue = r2(
    contractsInView(s)
      .filter((c) => inScope(c.project))
      .reduce(
        (a, c) =>
          a +
          depositSchedule(c, contractSignedAt(s, c))
            .filter((p) => p.due < SNAPSHOT)
            .reduce((x, p) => x + p.remaining, 0),
        0,
      ),
  );
  const overdueInstallments = ins
    .filter((i) => i.due < SNAPSHOT)
    .reduce((a, i) => a + outstanding(s, i), 0);
  const depositPending = r2(
    contractsInView(s)
      .filter((c) => inScope(c.project))
      .reduce(
        (a, c) => a + Math.max(0, (c.depositExpected ?? c.deposit) - c.deposit),
        0,
      ),
  );
  const opening = ps.reduce(
    // Temsili ay başı kasa bakiyesi yalnızca yerleşik projelerde vardır; yeni projeler sıfırdan başlar.
    (a, p) => a + openingCash(p.id),
    0,
  );
  // Kasaya bu ay giren peşinat: ay başından önce imzada alınan peşinat açılış kasasına dahildir.
  const deposits = contractsInView(s)
    .filter((c) => inScope(c.project))
    .reduce((a, c) => {
      const later = s.depositPayments
        .filter((d) => d.customerId === c.id && !d.reversal)
        .reduce((x, d) => x + d.amount, 0);
      return (
        a + (c.depositDate && c.depositDate < MONTH_START ? later : c.deposit)
      );
    }, 0);
  // Cobros de contratos rescindidos: siguen en caja hasta que se registre la devolución (que no se estima).
  const rescCash = r2(
    (s.rescissions ?? [])
      .filter((r) => (r.status === "Aprobada · devolución pendiente" || r.status === "Cerrada") && inScope(r.project) && inView(r.snapshot.currency))
      .reduce((a, r) => {
        const c = s.contracts.find((x) => x.id === r.contractId) ?? baseCustomers(s.basePricing).find((x) => x.id === r.contractId);
        const later = s.depositPayments.filter((d) => d.customerId === r.contractId && !d.reversal).reduce((x, d) => x + d.amount, 0);
        const dep = c ? (c.depositDate && c.depositDate < MONTH_START ? later : c.deposit) : 0;
        const nov = activeReceipts(s)
          .filter((x) => x.installmentId.startsWith(r.contractId + "-") && x.date.startsWith("2026-11"))
          .reduce((x, y) => x + y.amount, 0);
        const refund = r.refund && r.refund.date >= MONTH_START ? r.refund.amount : 0;
        return a + dep + nov - refund;
      }, 0),
  );
  return {
    sold: cs.length,
    barterCount: s.barters.filter((b) => inScope(b.project)).length,
    barterValue: s.barters
      .filter((b) => inScope(b.project))
      .reduce((sum, b) => sum + b.amount, 0),
    total: ps.reduce((a, p) => a + p.total, 0),
    reserved: ps.reduce((a, p) => a + reservedUnits(s, p.id).length, 0),
    revenue,
    collected: collectedR,
    balance: r2(revenue - collectedR),
    budget: ps.reduce((a, p) => a + p.budget, 0),
    cost: ps.reduce((a, p) => a + p.cost, 0),
    overdue: r2(
      ins
        .filter((i) => i.due < SNAPSHOT)
        .reduce((a, i) => a + outstanding(s, i), 0),
    ),
    planned,
    received,
    month: r2(
      ins
        .filter((i) => i.due.startsWith("2026-11"))
        .reduce((a, i) => a + outstanding(s, i), 0),
    ),
    payable,
    paid,
    offset,
    drafts: drafts.length,
    draftValue: drafts.reduce((a, d) => a + d.price, 0),
    depositPending,
    /** Vadesi geçmiş peşinat parçaları (kademeli peşinat). */
    depositOverdue,
    /** Yönetici görünümü: vadesi geçmiş taksit + ara ödeme + peşinat. */
    overdueTotal: r2(overdueInstallments + depositOverdue),
    opening,
    cash: r2(opening + received - reversedThisMonth + deposits - paid + rescCash + opMovements(s).filter((m) => (m.date || SNAPSHOT) >= MONTH_START && inScope(m.project === "all" ? (project === "all" ? "all" : "__company") : m.project) && inView(m.currency)).reduce((a, m) => a + m.amount, 0)),
    pending: requests.filter((r) => requestStatus(s, r) === "Pendiente de aprobación")
      .length,
    progress: (() => {
      const budget = ps.reduce((a, p) => a + p.budget, 0);
      return budget
        ? Math.round(
            ps.reduce((a, p) => a + projectProgress(s, p.id) * p.budget, 0) /
              budget,
          )
        : 0;
    })(),
  };
}
/* ------------------------------------------------------------------ */
/* Clientes (ficha maestra), cartera comercial y reglas de precio      */
/* ------------------------------------------------------------------ */
/**
 * Fichas generadas a partir de las ventas existentes: una ficha por contrato, sin fusionar personas por el nombre.
 * Se usa al migrar datos guardados (y para el escenario inicial); los contratos, cobros y montos no se modifican.
 */
export function deriveClients(s: EnterpriseState): { clients: Client[]; contractClient: Record<string, string> } {
  const rows = [...baseCustomers(s.basePricing), ...s.contracts, ...(s.drafts ?? []), ...(s.cancelled ?? [])];
  const seen = new Set<string>();
  const clients: Client[] = [];
  const map: Record<string, string> = {};
  for (const c of rows) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const e = s.customerEdits[c.id];
    const meta = s.contractMeta[c.id];
    const created = meta?.signedAt ?? meta?.created ?? SNAPSHOT;
    const cl: Client = {
      id: `CLI-${String(clients.length + 1).padStart(4, "0")}`,
      kind: "Persona",
      name: (e?.name || c.name).trim(),
      ...(e?.phone ? { phone: e.phone } : {}),
      ...(e?.email ? { email: e.email } : {}),
      seller: e?.owner || "Equipo de ventas",
      ...(e?.note ? { notes: e.note } : {}),
      interactions: [],
      created,
      updated: created,
      migrated: true,
    };
    clients.push(cl);
    map[c.id] = cl.id;
  }
  return { clients, contractClient: map };
}
const derivedCache = new WeakMap<EnterpriseState, ReturnType<typeof deriveClients>>();
const derived = (s: EnterpriseState) => {
  let d = derivedCache.get(s);
  if (!d) derivedCache.set(s, (d = deriveClients(s)));
  return d;
};
export const clientsOf = (s: EnterpriseState): Client[] => s.clients ?? derived(s).clients;
export const contractClientOf = (s: EnterpriseState): Record<string, string> => s.contractClient ?? derived(s).contractClient;
export const clientById = (s: EnterpriseState, id: string) => clientsOf(s).find((c) => c.id === id);
export const clientOfContract = (s: EnterpriseState, contractId: string) => {
  const cid = contractClientOf(s)[contractId];
  return cid ? clientById(s, cid) : undefined;
};
export const salesPolicyOf = (s: EnterpriseState): SalesPolicy => ({ ...DEFAULT_SALES_POLICY, ...(s.salesPolicy ?? {}) });
export const leadsOf = (s: EnterpriseState): Lead[] => s.leads ?? SEED_LEADS;
export const quotesOf = (s: EnterpriseState): Quote[] => s.quotes ?? [];
export const adendasOf = (s: EnterpriseState, contractId?: string) =>
  (s.adendas ?? []).filter((a) => !contractId || a.contractId === contractId);
export const rescissionsOf = (s: EnterpriseState) => s.rescissions ?? [];
export const contractStatusOf = (s: EnterpriseState, id: string): ContractStatus | "Rescindido" =>
  rescindedIds(s).has(id) ? "Rescindido" : (s.contractMeta[id]?.status ?? (signedAllRaw(s).some((c) => c.id === id) ? "Activo" : "Borrador"));

/**
 * Desvío del precio frente a la lista. Si las monedas son distintas solo se compara con un tipo de cambio definido por
 * la empresa (Configuración); si no hay, devuelve null y la operación requiere aprobación de un responsable.
 */
export function dealDeviation(s: EnterpriseState, unitId: string, price: number, cur: Currency): number | null {
  const u = unitById(unitId);
  if (!u) return null;
  const listCur = (u.currency ?? "USD") as Currency;
  if (listCur !== cur && !s.fx?.by) return null;
  return priceDeviation(u.listPrice, listCur, price, cur, (s.fx ?? DEFAULT_FX).PYG);
}

/** Cálculos con todas las monedas (la ficha del cliente muestra USD y PYG por separado, nunca sumados). */
function allCurrencies<T>(fn: () => T): T {
  const prev = currencyView();
  setCurrencyView(null);
  try {
    return fn();
  } finally {
    setCurrencyView(prev);
  }
}

export type PortfolioContract = {
  id: string;
  number: string;
  project: string;
  unit: string;
  status: ContractStatus | "Rescindido";
  currency: Currency;
  price: number;
  buyer: string;
  parkings: string[];
  account?: Account;
  /** Vencido total del contrato: cuotas y pagos intermedios + partes del anticipo vencidas (misma regla que el panel). */
  overdue: number;
  rescission?: Rescission;
  adendas: Adenda[];
};
/** Último cobro vigente (no anulado) de un contrato, tomado de la lista única de caja. */
export function lastCollection(s: EnterpriseState, contractId: string): { date: string; amount: number; currency: Currency } | null {
  const ids = new Set<string>([`PES-${contractId}`]);
  for (const p of paymentsOf(s)) if (p.contractId === contractId && !p.reversal) ids.add(p.id);
  for (const r of s.receipts) if (r.installmentId.startsWith(`${contractId}-`) && !r.reversal && !r.paymentId) ids.add(r.id);
  for (const d of s.depositPayments) if (d.customerId === contractId && !d.reversal && !d.paymentId) ids.add(d.id);
  const m = allCurrencies(() => cashMovements(s, "all")).filter((x) => ids.has(x.id) && x.amount > 0).sort((x, y) => (y.date || "").localeCompare(x.date || ""))[0];
  return m ? { date: m.date, amount: m.amount, currency: m.currency } : null;
}
/* ------------------------------ Etapa 10 · avance de obra ------------------------------ */
export const scheduleOf = (s: EnterpriseState) => ({ ...SEED_SCHEDULE, ...(s.schedule ?? {}) });
export const siteTasksOf = (s: EnterpriseState) => s.siteTasks ?? SEED_TASKS;
export const siteLogsOf = (s: EnterpriseState) => s.siteLogs ?? SEED_SITE_LOGS;

/* ------------------------------ Etapa 9 · proveedores ------------------------------ */
/** Proveedores y contratistas: fichas cargadas o, si aún no hay, una por firma de las solicitudes y contratos de obra. */
export function suppliersOf(s: EnterpriseState): Supplier[] {
  if (s.suppliers) return s.suppliers;
  const seen = new Map<string, Supplier>();
  const contractors = new Set(workList(s).map((w) => supplierKey(w.company)));
  const names = [...allCurrencies(() => requestList(s)).map((r) => r.company), ...workList(s).map((w) => w.company)];
  for (const n of names) {
    const k = supplierKey(n);
    if (!k || seen.has(k)) continue;
    seen.set(k, { id: `PRV-${String(seen.size + 1).padStart(3, "0")}`, kind: contractors.has(k) ? "Contratista" : "Proveedor", name: n.trim(), migrated: true, created: SNAPSHOT, updated: SNAPSHOT });
  }
  return [...seen.values()];
}
export const supplierById = (s: EnterpriseState, id: string) => suppliersOf(s).find((x) => x.id === id);
export const supplierOfName = (s: EnterpriseState, name: string) => suppliersOf(s).find((x) => supplierKey(x.name) === supplierKey(name));
/** Lo recibido de una compra (recepciones parciales); una compra marcada como recibida cuenta completa. */
export const receivedAmount = (s: EnterpriseState, r: RequestRecord) =>
  s.delivered.includes(r.id) ? r.amount : r2((s.receptions ?? []).filter((x) => x.requestId === r.id).reduce((a, x) => a + x.amount, 0));
export const invoicedAmount = (s: EnterpriseState, requestId: string) =>
  r2((s.invoices ?? []).filter((x) => x.requestId === requestId && !x.voided).reduce((a, x) => a + x.total, 0));
/** Contrato de obra (IS-…) de un certificado: mismo proyecto y misma firma. */
export const workIdOf = (s: EnterpriseState, r: Pick<RequestRecord, "project" | "company">) =>
  workContracts(s, r.project).find((w) => supplierKey(w.company) === supplierKey(r.company))?.id;
export const workTermsOf = (s: EnterpriseState, workId: string): WorkTerms => s.workTerms?.[workId] ?? { advanceAmortPct: 0, retentionPct: 0, note: "Sin condiciones cargadas", by: "", date: "" };
export const procurementPolicyOf = (s: EnterpriseState) => s.procurementPolicy ?? DEFAULT_PROCUREMENT_POLICY;
/** Anticipos, descuentos y fondo de reparo de un contrato de obra (en guaraníes, moneda de los certificados). */
export function workAccount(s: EnterpriseState, workId: string) {
  const live = (s.supplierPayments ?? []).filter((p) => !p.reversal);
  const sumKind = (k: SupplierPayment["kind"]) => r2(live.filter((p) => p.kind === k).reduce((a, p) => a + p.lines.filter((l) => l.workId === workId).reduce((x, l) => x + l.amount, 0), 0));
  const certs = allCurrencies(() => requestList(s)).filter((r) => r.type === "Certificado de obra" && workIdOf(s, r) === workId);
  const amortized = r2(certs.reduce((a, r) => a + (s.certDeductions?.[r.id]?.amort ?? 0), 0));
  const retained = r2(certs.reduce((a, r) => a + (s.certDeductions?.[r.id]?.retention ?? 0), 0));
  const advances = sumKind("Anticipo");
  const released = sumKind("Devolución de fondo de reparo");
  return { advances, amortized, advanceBalance: r2(advances - amortized), retained, released, retentionHeld: r2(retained - released), certified: r2(certs.filter((r) => ["Aprobado", "Pagada", "Compensado"].includes(requestStatus(s, r))).reduce((a, r) => a + r.amount, 0)) };
}
/** Parte del fondo de reparo de un certificado ya devuelta (las devoluciones del contrato se aplican del más antiguo al más nuevo). */
export function retentionReleasedFor(s: EnterpriseState, r: RequestRecord) {
  if (!s.certDeductions?.[r.id]?.retention) return 0;
  const wid = workIdOf(s, r);
  if (!wid) return 0;
  let left = workAccount(s, wid).released;
  const certs = allCurrencies(() => requestList(s)).filter((x) => x.type === "Certificado de obra" && (s.certDeductions?.[x.id]?.retention ?? 0) > 0 && workIdOf(s, x) === wid).sort((a, b) => a.id.localeCompare(b.id));
  for (const c of certs) {
    const take = Math.min(left, s.certDeductions![c.id].retention);
    if (c.id === r.id) return r2(take);
    left -= take;
  }
  return 0;
}
/** Cuenta corriente de un proveedor, por moneda (nunca se suman USD y PYG). */
export function supplierAccount(s: EnterpriseState, supplierId: string) {
  return allCurrencies(() => {
    const sp = supplierById(s, supplierId);
    if (!sp) return [];
    const key = supplierKey(sp.name);
    const reqs = requestList(s).filter((r) => supplierKey(r.company) === key);
    const pays = (s.supplierPayments ?? []).filter((p) => p.supplierId === supplierId && !p.reversal);
    const works = workContracts(s).filter((w) => supplierKey(w.company) === key);
    return (["USD", "PYG"] as Currency[]).map((cur) => {
      const rs = reqs.filter((r) => curOf(r, "PYG") === cur);
      const approved = rs.filter((r) => ["Aprobado", "Pagada", "Compensado"].includes(requestStatus(s, r)));
      const open = approved.filter((r) => requestRemaining(s, r) > 0);
      const legacyPaid = rs.filter((r) => s.paidOrders.includes(r.id)).reduce((a, r) => a + netPayable(s, r), 0);
      const paid = r2(legacyPaid + pays.filter((p) => p.currency === cur).reduce((a, p) => a + p.lines.reduce((x, l) => x + l.amount, 0), 0));
      const owed = r2(open.reduce((a, r) => a + requestRemaining(s, r), 0));
      const overdueRs = open.filter((r) => r.due < SNAPSHOT);
      const next = open.filter((r) => r.due >= SNAPSHOT).sort((a, b) => a.due.localeCompare(b.due))[0];
      const wa = cur === "PYG" ? works.map((w) => workAccount(s, w.id)) : [];
      return {
        currency: cur,
        approved: r2(approved.reduce((a, r) => a + r.amount, 0)),
        pending: r2(rs.filter((r) => requestStatus(s, r) === "Pendiente de aprobación").reduce((a, r) => a + r.amount, 0)),
        paid,
        owed,
        overdue: r2(overdueRs.reduce((a, r) => a + requestRemaining(s, r), 0)),
        overdueCount: overdueRs.length,
        next: next ? { id: next.id, due: next.due, amount: requestRemaining(s, next) } : null,
        retentionHeld: r2(wa.reduce((a, w) => a + w.retentionHeld, 0)),
        advanceBalance: r2(wa.reduce((a, w) => a + w.advanceBalance, 0)),
        count: rs.length,
      };
    }).filter((x) => x.count > 0 || x.paid > 0);
  });
}

/** Cartera de un cliente: todos sus contratos (firmados, en curso, anulados y rescindidos) y totales por moneda. */
export function clientPortfolio(s: EnterpriseState, clientId: string) {
  return allCurrencies(() => {
    const map = contractClientOf(s);
    const ids = Object.keys(map).filter((k) => map[k] === clientId);
    const all = installmentList(s);
    const signed = new Map(signedAllRaw(s).map((c) => [c.id, c]));
    const active = new Map(allCustomersRaw(s).map((c) => [c.id, c]));
    const contracts: PortfolioContract[] = [];
    for (const id of ids) {
      const c = signed.get(id) ?? (s.drafts ?? []).find((d) => d.id === id) ?? (s.cancelled ?? []).find((d) => d.id === id);
      if (!c) continue;
      const act = active.get(id);
      contracts.push({
        id,
        number: contractNumber(id),
        project: c.project,
        unit: c.unit,
        status: contractStatusOf(s, id),
        currency: curOf(c),
        price: c.price,
        buyer: c.name,
        parkings: contractParkingCodes(s, id),
        account: act ? accountOf(s, act, all) : undefined,
        overdue: act ? r2(accountOf(s, act, all).overdue + depositSchedule(act, contractSignedAt(s, act)).filter((p) => p.due < SNAPSHOT).reduce((x, p) => x + p.remaining, 0)) : 0,
        rescission: rescissionsOf(s).find((r) => r.contractId === id && r.status !== "Rechazada"),
        adendas: adendasOf(s, id),
      });
    }
    const totals = CURRENCIES.map((cur) => {
      const xs = contracts.filter((c) => c.currency === cur && c.account);
      return {
        currency: cur,
        contracts: xs.length,
        price: r2(xs.reduce((a, c) => a + c.price, 0)),
        collected: r2(xs.reduce((a, c) => a + c.account!.collected, 0)),
        balance: r2(xs.reduce((a, c) => a + c.account!.balance, 0)),
        overdue: r2(xs.reduce((a, c) => a + c.overdue, 0)),
        next: xs
          .map((c) => c.account!.next)
          .filter((n): n is NonNullable<typeof n> => !!n)
          .sort((a, b) => a.due.localeCompare(b.due))[0],
      };
    }).filter((t) => t.contracts > 0);
    const receipts = activeReceipts(s)
      .filter((r) => ids.some((id) => r.installmentId.startsWith(id + "-")))
      .sort((a, b) => b.date.localeCompare(a.date));
    return { contracts, totals, receipts };
  });
}

/** Cobrado y saldo de un contrato firmado (en su moneda), aunque la vista muestre otra moneda. */
export function contractMoney(s: EnterpriseState, id: string) {
  return allCurrencies(() => {
    const c = allCustomersRaw(s).find((x) => x.id === id);
    return c ? accountOf(s, c) : undefined;
  });
}

/** Partidas abiertas de un contrato firmado (anticipo por partes, cuotas y pagos intermedios), en su moneda. */
export function openItems(s: EnterpriseState, contractId: string): OpenItem[] {
  return allCurrencies(() => {
    const c = allCustomersRaw(s).find((x) => x.id === contractId);
    if (!c) return [];
    const dep = depositSchedule(c, contractSignedAt(s, c))
      .filter((p) => p.remaining > 0)
      .map((p, i, all) => ({ target: "deposit", label: all.length > 1 ? `Anticipo (parte ${i + 1})` : "Anticipo", due: p.due, remaining: p.remaining }));
    const rows = installmentList(s)
      .filter((i) => i.customerId === contractId)
      .map((i) => ({ target: i.id, label: i.label ?? "Cuota", due: i.due, remaining: outstanding(s, i) }))
      .filter((i) => i.remaining > 0);
    return [...dep, ...rows].sort((a, b) => a.due.localeCompare(b.due));
  });
}
export const paymentsOf = (s: EnterpriseState) => s.payments ?? [];

export type CashMovement = { id: string; date: string; type: string; description: string; project: string; currency: Currency; amount: number; reference: string; paymentId?: string; account: string; transfer?: boolean; opId?: string; /** Origen: contrato del comprador o solicitud de pago (para abrir el registro relacionado). */ contractId?: string; requestId?: string };

/* ---------------------------- Caja y bancos ---------------------------- */
export const accountsOf = (s: EnterpriseState): CashAccount[] => s.accounts ?? SEED_ACCOUNTS;
export const resolveAccount = (s: EnterpriseState, ref?: string) => (ref ? accountsOf(s).find((a) => a.id === ref || a.name === ref) : undefined);
export const defaultAccount = (s: EnterpriseState, cur: Currency) =>
  accountsOf(s).find((a) => a.currency === cur && a.isDefault && !a.archived) ?? accountsOf(s).find((a) => a.currency === cur && !a.archived) ?? accountsOf(s).find((a) => a.currency === cur);
const accId = (s: EnterpriseState, ref: string | undefined, cur: Currency) => resolveAccount(s, ref)?.id ?? defaultAccount(s, cur)?.id ?? `SIN-${cur}`;
export const treasuryPolicyOf = (s: EnterpriseState): TreasuryPolicy => ({ ...DEFAULT_TREASURY_POLICY, ...(s.treasuryPolicy ?? {}) });
export const periodClosed = (s: EnterpriseState, iso: string) => (s.closedPeriods ?? []).some((p) => p.month === monthOf(iso) && !p.reopened);

/** Movimientos propios de tesorería (transferencias en dos patas; anulaciones como contrapartida). */
function opMovements(s: EnterpriseState): CashMovement[] {
  const out: CashMovement[] = [];
  const reqById = new Map(allCurrencies(() => requestList(s)).map((r) => [r.id, r]));
  const sup = new Map(suppliersOf(s).map((x) => [x.id, x.name]));
  for (const p of s.supplierPayments ?? []) {
    const a = resolveAccount(s, p.account);
    if (!a) continue;
    p.lines.forEach((l, i) => {
      const rq = l.requestId ? reqById.get(l.requestId) : undefined;
      const proj = rq?.project ?? (l.workId ? workContracts(s).find((w) => w.id === l.workId)?.project : undefined) ?? "all";
      const type = p.kind === "Pago" ? "Pago a proveedor" : p.kind === "Anticipo" ? "Anticipo a contratista" : "Devolución de fondo de reparo";
      const base = { project: proj, currency: a.currency, account: a.id, opId: p.id, ...(l.requestId ? { requestId: l.requestId } : {}) };
      const desc = `${sup.get(p.supplierId) ?? p.supplierId}${rq ? ` · ${rq.id}` : l.workId ? ` · ${l.workId}` : ""}`;
      out.push({ id: `${p.id}-${i + 1}`, date: p.date, type, description: desc, amount: -l.amount, reference: `${p.method} · ${p.reference}`, ...base });
      if (p.reversal) out.push({ id: `${p.id}-${i + 1}-ANU`, date: p.reversal.date, type: `Anulación · ${type}`, description: desc, amount: l.amount, reference: p.reversal.reason, ...base });
    });
  }
  for (const p of s.companyPayments ?? []) {
    const a = resolveAccount(s, p.account);
    if (!a) continue;
    out.push({ id: p.id, date: p.date, type: p.source === "Impuesto" ? "Pago de impuesto" : "Gasto de vehículo", description: p.label, project: p.project ?? "all", currency: a.currency, amount: -p.amount, reference: p.ref, account: a.id });
  }
  for (const o of s.cashOps ?? []) {
    const from = resolveAccount(s, o.account);
    if (!from) continue;
    const sign = o.type === "Otro ingreso" || (o.type === "Ajuste de arqueo" && o.direction === "in") ? 1 : -1;
    const legs: CashMovement[] = [{ id: o.id, date: o.date, type: o.type, description: o.description, project: o.project ?? "all", currency: from.currency, amount: sign * o.amount, reference: o.document ?? "", account: from.id, transfer: o.type === "Transferencia", opId: o.id }];
    if (o.type === "Transferencia" && o.fee)
      legs.push({ id: `${o.id}-COM`, date: o.date, type: "Gasto bancario", description: `Comisión de la transferencia ${o.id}`, project: o.project ?? "all", currency: from.currency, amount: -o.fee, reference: o.document ?? "", account: from.id, opId: o.id });
    if (o.type === "Transferencia" && o.toAccount) {
      const to = resolveAccount(s, o.toAccount)!;
      legs[0].description = `${o.description} → ${to.name}`;
      legs.push({ id: `${o.id}-IN`, date: o.date, type: o.type, description: `${o.description} ← ${from.name}`, project: o.project ?? "all", currency: to.currency, amount: o.toAmount ?? o.amount, reference: o.document ?? "", account: to.id, transfer: true, opId: o.id });
    }
    out.push(...legs);
    if (o.reversal) for (const l of legs) out.push({ ...l, id: `${l.id}-ANU`, date: o.reversal.date, amount: -l.amount, type: `Anulación · ${o.type}`, reference: o.reversal.reason });
  }
  return out;
}
/**
 * Movimientos de caja y bancos: un movimiento por cobro (aunque cubra varias cuotas), su anulación como contrapartida,
 * anticipos de la firma, pagos a proveedores y devoluciones por rescisión. Nada se suma entre monedas.
 */
export function cashMovements(s: EnterpriseState, project = "all"): CashMovement[] {
  const inScope = (p: string) => project === "all" || p === project;
  const contractOf = (cid: string) => signedContractById(s, cid);
  const cidOfInst = (iid: string) => iid.replace(/-(?:\d+|A\d+|R\d+-\d+)$/, "");
  const out: CashMovement[] = [];
  const grouped = new Set<string>();
  for (const p of paymentsOf(s)) {
    grouped.add(p.id);
    if (!inScope(p.project) || !inView(p.currency)) continue;
    const name = contractOf(p.contractId)?.name ?? "";
    const acc = accId(s, p.account, p.currency);
    out.push({ id: p.id, date: p.date, type: "Cobro", description: name, project: p.project, currency: p.currency, amount: p.amount, reference: `${p.method} · ${p.reference} · ${p.lines.length} partida(s)`, paymentId: p.id, account: acc, contractId: p.contractId });
    if (p.reversal) out.push({ id: `${p.id}-ANU`, date: p.reversal.date, type: "Anulación de cobro", description: name, project: p.project, currency: p.currency, amount: -p.amount, reference: p.reversal.reason, paymentId: p.id, account: acc, contractId: p.contractId });
  }
  for (const r of s.receipts) {
    if (r.paymentId && grouped.has(r.paymentId)) continue;
    const cid = cidOfInst(r.installmentId);
    const c = contractOf(cid);
    const cur = contractCurrency(s, cid);
    if (!c || !inScope(c.project) || !inView(cur)) continue;
    const acc = accId(s, undefined, cur);
    out.push({ id: r.id, date: r.date, type: "Cobro", description: c.name, project: c.project, currency: cur, amount: r.amount, reference: r.reference, account: acc, contractId: cid });
    if (r.reversal) out.push({ id: `${r.id}-ANU`, date: r.reversal.date, type: "Anulación de cobro", description: c.name, project: c.project, currency: cur, amount: -r.amount, reference: r.reversal.reason, account: acc, contractId: cid });
  }
  for (const d of s.depositPayments) {
    if (d.paymentId && grouped.has(d.paymentId)) continue;
    const c = contractOf(d.customerId);
    const cur = contractCurrency(s, d.customerId);
    if (!c || !inScope(c.project) || !inView(cur)) continue;
    const acc = accId(s, undefined, cur);
    out.push({ id: d.id, date: d.date, type: "Anticipo", description: c.name, project: c.project, currency: cur, amount: d.amount, reference: "Cobro de anticipo", account: acc, contractId: d.customerId });
    if (d.reversal) out.push({ id: `${d.id}-ANU`, date: d.reversal.date, type: "Anulación de anticipo", description: c.name, project: c.project, currency: cur, amount: -d.amount, reference: d.reversal.reason, account: acc, contractId: d.customerId });
  }
  for (const c of s.contracts) {
    const cur = curOf(c);
    if (!inScope(c.project) || !inView(cur)) continue;
    const later = s.depositPayments.filter((p) => p.customerId === c.id && !p.reversal).reduce((a, p) => a + p.amount, 0);
    const atSign = r2(c.deposit - later);
    if (atSign) out.push({ id: `PES-${c.id}`, date: c.depositDate ?? SCENARIO_DAY, type: "Anticipo", description: c.name, project: c.project, currency: cur, amount: atSign, reference: "Anticipo cobrado en la firma", account: accId(s, undefined, cur), contractId: c.id });
  }
  for (const r of rescissionsOf(s)) {
    if (!r.refund || !inScope(r.project) || !inView(r.snapshot.currency) || !r.refund.amount) continue;
    out.push({ id: `${r.id}-DEV`, date: r.refund.date, type: "Devolución", description: r.snapshot.buyer, project: r.project, currency: r.snapshot.currency, amount: -r.refund.amount, reference: `${r.id} · ${r.refund.reference}`, account: accId(s, r.refund.account, r.snapshot.currency) });
  }
  for (const r of requestList(s)) {
    if (!inScope(r.project) || !s.paidOrders.includes(r.id)) continue;
    const cur = (r.currency ?? "PYG") as Currency;
    if (!inView(cur)) continue;
    out.push({ id: r.id, date: paidDate(s, r.id) ?? "", type: "Pago", description: r.company, project: r.project, currency: cur, amount: -netPayable(s, r), reference: r.name, account: accId(s, s.paidAccounts?.[r.id], cur), requestId: r.id });
  }
  for (const m of opMovements(s)) if ((project === "all" || m.project === project) && inView(m.currency)) out.push(m);
  return out.sort((a, b) => (b.date || "0").localeCompare(a.date || "0"));
}

/** Movimientos de una cuenta (todas las monedas, toda la empresa). */
export function accountMovements(s: EnterpriseState, accountId: string) {
  return allCurrencies(() => cashMovements(s, "all")).filter((m) => m.account === accountId);
}
/** Saldo de una cuenta a una fecha: apertura + movimientos desde la fecha de apertura (los anteriores ya están en ella). */
export function accountBalance(s: EnterpriseState, accountId: string, asOf = SNAPSHOT) {
  const a = resolveAccount(s, accountId);
  if (!a) return 0;
  return r2(a.opening + accountMovements(s, a.id).filter((m) => (m.date || SNAPSHOT) >= a.openingDate && (m.date || SNAPSHOT) <= asOf).reduce((x, m) => x + m.amount, 0));
}
export function accountBalances(s: EnterpriseState, asOf = SNAPSHOT) {
  const all = allCurrencies(() => cashMovements(s, "all"));
  return accountsOf(s).map((a) => ({
    account: a,
    balance: r2(a.opening + all.filter((m) => m.account === a.id && (m.date || SNAPSHOT) >= a.openingDate && (m.date || SNAPSHOT) <= asOf).reduce((x, m) => x + m.amount, 0)),
  }));
}

/* ------------------------------ Presupuesto ------------------------------ */
export const budgetLinesRaw = (s: EnterpriseState): BudgetLine[] => s.budgetLines ?? SEED_BUDGET;
export const lineOfRequest = (s: EnterpriseState, r: RequestRecord) =>
  s.requestLines?.[r.id] ?? suggestLine(budgetLinesRaw(s), { project: r.project, name: r.name, company: r.company, description: r.description, type: r.type });
export type BudgetRow = BudgetLine & {
  /** Compromisos aprobados aún no ejecutados (compras aprobadas sin recibir ni pagar). */
  openCommitments: number;
  /** Total comprometido (ejecutado + abierto), como en el informe anterior. */
  committed: number;
  /** Costo real ejecutado: anterior + certificados y gastos aprobados + compras recibidas o pagadas. */
  actual: number;
  paid: number;
  /** Obligaciones ejecutadas no pagadas (deuda con proveedores del rubro). */
  unpaid: number;
  pending: number;
  /** Disponible = vigente − ejecutado − compromisos abiertos. */
  remaining: number;
  /** Estimación de lo que falta (cargada por un responsable) o null si no hay. */
  etc: number | null;
  /** Estimado final = ejecutado + compromisos abiertos + estimación de lo que falta (si no hay, es un mínimo). */
  forecast: number;
  forecastIsMinimum: boolean;
  over: boolean;
  risk: "Excedido" | "Riesgo" | "";
  requests: string[];
};
/**
 * Rubros con sus montos (guaraníes). Cada costo cuenta una sola vez: comprometido (aprobado) → real; pagado = anterior +
 * pagos + compensaciones por canje. Coincide con el informe de presupuesto (gastado + comprometido).
 */
export function budgetRows(s: EnterpriseState, project = "all"): BudgetRow[] {
  return allCurrencies(() => {
    const reqs = requestList(s).filter((r) => curOf(r, "PYG") === "PYG");
    return budgetLinesRaw(s)
      .filter((l) => !l.archived && (project === "all" || l.project === project))
      .map((l) => {
        const rs = reqs.filter((r) => r.project === l.project && lineOfRequest(s, r) === l.id);
        const st = (r: RequestRecord) => requestStatus(s, r);
        const approved = rs.filter((r) => ["Aprobado", "Pagada", "Compensado"].includes(st(r)));
        // Una compra aprobada es compromiso hasta que se recibe o se paga; certificados y gastos aprobados ya son costo ejecutado.
        // Ejecutado: certificados y gastos aprobados completos; compras, lo recibido (o todo si se pagó por el método anterior).
        const exec = (r: RequestRecord) => (r.type === "Compra" && !s.delivered.includes(r.id) && !s.paidOrders.includes(r.id) ? Math.min(r.amount, receivedAmount(s, r)) : r.amount);
        const openCommitments = r2(approved.reduce((a, r) => a + (r.amount - exec(r)), 0));
        const actual = r2(l.prior + approved.reduce((a, r) => a + exec(r), 0));
        // Pendiente de pago: lo ejecutado que aún no se canceló (efectivo, canje o anticipo descontado) + fondo de reparo retenido.
        const settled = (r: RequestRecord) => (s.paidOrders.includes(r.id) ? r.amount : r.amount - netPayable(s, r) - (s.certDeductions?.[r.id]?.retention ?? 0) + retentionReleasedFor(s, r) + requestPaidCash(s, r.id));
        const unpaid = r2(approved.reduce((a, r) => a + Math.max(0, exec(r) - settled(r)), 0));
        const paid = r2(actual - unpaid);
        const pending = r2(rs.filter((r) => st(r) === "Pendiente de aprobación").reduce((a, r) => a + r.amount, 0));
        const etcRec = s.budgetEtc?.[l.id];
        const etc = etcRec ? etcRec.amount : null;
        const forecast = r2(actual + openCommitments + (etc ?? 0));
        const committed = r2(actual - l.prior + openCommitments);
        const over = actual + openCommitments > l.current;
        const risk = over ? "Excedido" : forecast > l.current || (etc === null && actual + openCommitments + pending > l.current) ? "Riesgo" : "";
        return { ...l, openCommitments, committed, actual, paid, unpaid, pending, remaining: r2(l.current - actual - openCommitments), etc, forecast, forecastIsMinimum: etc === null, over: risk !== "", risk, requests: rs.map((r) => r.id) };
      });
  });
}

const id = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now()) + Math.random().toString(16).slice(2);
export function applyAction(
  s: EnterpriseState,
  action: Action,
): EnterpriseState {
  let next: EnterpriseState = { ...s },
    message = "",
    entity = "",
    project = "all";
  // Detalle del historial: unidad, valores anterior/nuevo y motivo
  let auditUnit: string | undefined, before: string | undefined, after: string | undefined, reason: string | undefined, auditModule: ModuleId | undefined;
  const actor = (action as { actor?: Actor }).actor;
  /** Reglas de propiedad de reservas: el vendedor que la creó o un responsable (administrador / aprobador). */
  const mayManage = (r: Reservation) => !actor || actor.manager || actor.id === r.seller.id;
  const putReservation = (r: Reservation) => { next.reservations = reservationsOf(s).map((x) => (x.id === r.id ? r : x)); };
  const findRes = (rid: string) => {
    const r = reservationsOf(s).find((x) => x.id === rid);
    if (!r) throw Error("Reserva no encontrada.");
    return r;
  };
  syncCatalog(s);
  const req =
    "id" in action ? requestList(s).find((r) => r.id === action.id) : undefined;
  if (action.type === "reset") {
    const fresh = structuredClone(seedState);
    syncCatalog(fresh);
    return fresh;
  }
  // Ficha maestra de clientes: los datos anteriores se migran (una ficha por contrato) antes de la primera operación.
  if (!s.clients || !s.contractClient) {
    const d = derived(s);
    s = { ...s, clients: s.clients ?? d.clients, contractClient: s.contractClient ?? d.contractClient };
    next = { ...s };
  }
  const who = actor?.name ?? "Sistema";
  const isMgr = !actor || actor.manager;
  const scopeCheck = (proj: string) => {
    if (actor?.projects?.length && !actor.projects.includes(proj)) throw Error("Su usuario no tiene acceso a este proyecto.");
  };
  const needMgr = (what: string) => {
    if (!isMgr) throw Error(`${what} requiere un responsable (dirección o permiso de aprobación).`);
  };
  const clientsNow = () => next.clients ?? clientsOf(s);
  const mapNow = () => next.contractClient ?? contractClientOf(s);
  const opt = (v?: string) => (v && v.trim() ? v.trim() : undefined);
  const newClient = (c: Partial<Client>, o: { confirm?: boolean; reuseByDoc?: boolean } = {}): Client => {
    const name = (c.name ?? "").trim();
    if (name.length < 2) throw Error("Indique el nombre y apellido o la razón social del cliente.");
    if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) throw Error("Correo electrónico no válido.");
    const list = clientsNow();
    const dups = findDuplicates(list, c);
    const byDoc = dups.find((d) => d.reasons.includes("mismo documento"));
    if (byDoc) {
      if (o.reuseByDoc) return byDoc.client;
      throw Error(`Ya existe la ficha ${byDoc.client.id} · ${byDoc.client.name} con el mismo documento: use esa ficha.`);
    }
    const strong = dups.find((d) => d.strong);
    if (strong && !o.confirm)
      throw Error(`Posible cliente duplicado: ${strong.client.name} (${strong.reasons.join(", ")}). Revise la ficha existente o confirme que es otra persona.`);
    const cl: Client = {
      id: nextId("CLI", list.map((x) => x.id)),
      kind: c.kind === "Empresa" ? "Empresa" : "Persona",
      name,
      ...(opt(c.doc) ? { doc: opt(c.doc) } : {}),
      ...(opt(c.phone) ? { phone: opt(c.phone) } : {}),
      ...(opt(c.whatsapp) ? { whatsapp: opt(c.whatsapp) } : {}),
      ...(opt(c.email) ? { email: opt(c.email) } : {}),
      ...(opt(c.address) ? { address: opt(c.address) } : {}),
      seller: opt(c.seller) ?? who,
      ...(c.sellerId ?? actor?.id ? { sellerId: c.sellerId ?? actor?.id } : {}),
      ...(opt(c.notes) ? { notes: opt(c.notes) } : {}),
      interactions: [],
      created: SNAPSHOT,
      updated: SNAPSHOT,
    };
    next.clients = [...list, cl];
    return cl;
  };
  const linkClient = (contractId: string, clientId: string) => {
    next.contractClient = { ...mapNow(), [contractId]: clientId };
  };
  const workflow = (cid: string, patch: Partial<ContractWorkflow>) => {
    const w = next.contractWorkflow ?? s.contractWorkflow ?? {};
    next.contractWorkflow = { ...w, [cid]: { ...(w[cid] ?? {}), ...patch } };
  };
  const pushMeta = (cid: string, status: ContractStatus, note: string, extra: Partial<ContractMeta> = {}) => {
    const m = (next.contractMeta ?? s.contractMeta)[cid];
    if (!m) throw Error("Contrato no encontrado.");
    next.contractMeta = { ...(next.contractMeta ?? s.contractMeta), [cid]: { ...m, ...extra, status, history: [...m.history, { date: SNAPSHOT, status, note }] } };
  };
  const snapshotFor = (c: Customer, rows: { label: string; due: string; amount: number }[], deposit: number): ContractSnapshot => ({
    at: SNAPSHOT,
    buyer: c.name,
    ...(clientOfContract(s, c.id)?.doc ? { doc: clientOfContract(s, c.id)!.doc } : {}),
    unit: c.unit,
    project: c.project,
    currency: curOf(c),
    price: c.price,
    ...(c.listPrice !== undefined ? { listPrice: c.listPrice } : {}),
    parkings: contractParkingCodes(next, c.id),
    rows,
    deposit,
    ...((next.contractWorkflow ?? s.contractWorkflow)?.[c.id]?.terms ? { terms: (next.contractWorkflow ?? s.contractWorkflow)![c.id].terms } : {}),
  });
  /** Antes de la primera adenda de un contrato sin instantánea (ventas anteriores), se guarda su contenido vigente. */
  const ensureSnapshot = (cid: string) => {
    if ((next.contractSnapshots ?? s.contractSnapshots)?.[cid]) return;
    const c = signedContractById(s, cid);
    if (!c) return;
    const rows = allCurrencies(() => installmentList(s).filter((i) => i.customerId === cid)).map((i) => ({ label: i.label ?? "Cuota", due: i.due, amount: i.amount }));
    next.contractSnapshots = { ...(next.contractSnapshots ?? s.contractSnapshots ?? {}), [cid]: snapshotFor(c, rows, c.depositExpected ?? c.deposit) };
  };
  const activeContract = (cid: string) => {
    const c = allCustomersRaw(s).find((x) => x.id === cid);
    if (!c) throw Error("Solo se modifica un contrato firmado y vigente.");
    scopeCheck(c.project);
    return c;
  };
  const isoDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z"));
  const plusDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const moneyOf = (cur: Currency, v: number) => `${cur === "PYG" ? "₲" : "US$"} ${v.toLocaleString("es-PY", { maximumFractionDigits: cur === "PYG" ? 0 : 2 })}`;
  /** Cuenta válida (activa) de la moneda indicada; si no se indica, la cuenta por defecto de esa moneda. */
  const useAccount = (ref: string | undefined, cur: Currency) => {
    const a = ref ? resolveAccount(s, ref) : defaultAccount(s, cur);
    if (!a) throw Error("Cuenta no encontrada.");
    if (a.archived) throw Error(`La cuenta ${a.name} está archivada.`);
    if (a.currency !== cur) throw Error(`La cuenta debe ser de la moneda del contrato o de la operación (${cur}); no se convierten monedas.`);
    return a;
  };
  /** Saldo suficiente en ESA cuenta (nunca se suman otras cuentas ni otras monedas). */
  const needFunds = (a: CashAccount, amount: number, date = SNAPSHOT) => {
    const bal = accountBalance(s, a.id, date);
    if (toKurus(amount) > toKurus(bal)) {
      // Quien no ve la caja (p. ej. Arquitecto) no recibe el saldo de la cuenta en el mensaje.
      const seesCash = !actor || actor.manager || actor.role === "finance";
      throw Error(seesCash ? `Saldo insuficiente en ${a.name}: disponible ${moneyOf(a.currency, bal)}, requerido ${moneyOf(a.currency, amount)}.` : `Saldo insuficiente en la cuenta elegida para ${moneyOf(a.currency, amount)}. Consulte a Administración y Finanzas.`);
    }
  };
  // Períodos cerrados: ninguna operación de dinero puede fecharse en un mes cerrado.
  const finDate: string | undefined =
    action.type === "payment" ? action.date
    : action.type === "expense" ? action.record.date
    : action.type === "rescission-refund" ? action.date
    : action.type === "cash-op" ? action.op.date
    : action.type === "cash-count" ? action.date
    : ["receipt", "deposit-receipt", "receipt-reverse", "deposit-reverse", "payment-reverse", "pay-order", "cash-op-reverse", "contract-sign"].includes(action.type) ? SNAPSHOT
    : action.type === "contract" && !action.status && action.record.deposit > 0 ? SNAPSHOT
    : undefined;
  if (finDate && periodClosed(s, finDate))
    throw Error(`El período ${monthOf(finDate)} está cerrado: no se registran ni corrigen operaciones en él. Un administrador puede reabrirlo con un motivo.`);
  // Canje por terreno: una unidad del propietario del terreno no puede venderse, reservarse ni canjearse.
  const targetUnit =
    action.type === "contract" ? action.record.id
    : action.type === "reserve" ? action.id
    : action.type === "reservation-create" ? action.unitId
    : action.type === "barter" ? action.record.unitId
    : null;
  if (targetUnit && isLandownerUnit(s, targetUnit))
    throw Error("Esta unidad pertenece al propietario del terreno; no se puede vender, reservar ni canjear.");
  if (["handover-step", "ticket-create", "ticket-update", "ticket-work", "handover-plan", "handover-check", "handover-record", "checklist-set", "warranty-set", "handover-saldo", "handover-tech"].includes(action.type)) {
    const contractOfUnit = (id: string) => { const cl = clientById(s, contractClientOf(s)[id] ?? ""); return cl ? clientPortfolio(s, cl.id).contracts.find((k) => k.id === id) : undefined; };
    const r = applyAftersales(s.aftersales ?? seedAftersales, action as AftersalesAction, {
      sold: (id) => allCustomersRaw(s).some((c) => c.id === id), who, today: SNAPSHOT, strict: !!actor, parkings: (id) => contractParkingCodes(s, id),
      overdue: (id) => contractOfUnit(id)?.overdue ?? 0,
      snapshot: (id) => { const k = contractOfUnit(id); const u = unitById(id); return { project: pname(u?.project ?? id.split("-")[0]), unit: u ? `Depto. ${u.label} · ${u.floorLabel} · ${u.type} · ${u.gross} m²` : id, buyer: k?.buyer ?? allCustomersRaw(s).find((c) => c.id === id)?.name ?? "", contract: k?.number ?? id, currency: k?.currency ?? "USD" }; },
    });
    next.aftersales = r.next;
    entity = r.entity;
    project = r.entity.startsWith("PV-") ? (r.next.tickets.find((t) => t.id === r.entity)?.project ?? "all") : r.entity.includes("-") ? r.entity.split("-")[0] : "all";
    message = r.message;
    if ("unit" in action && typeof (action as { unit?: unknown }).unit === "string") auditUnit = (action as { unit: string }).unit;
    auditModule = ["handover-check", "handover-record", "ticket-work", "handover-tech"].includes(action.type) ? "santiye" : action.type === "handover-saldo" ? "tahsilat" : "satis";
  } else if (action.type.startsWith("bld-")) {
    const r = applyBuilding(s.buildings ?? seedBuildings, action as BuildingAction, (id) => !!(s.aftersales ?? seedAftersales).handover[id]?.llaves);
    next.buildings = r.next;
    if (action.type === "bld-transfer")
      next.aftersales = markAdministration(s.aftersales ?? seedAftersales, action.unitId, action.date);
    entity = r.entity;
    project = "luzzo";
    message = r.message;
  } else if (action.type === "tax-create" || action.type === "tax-final" || action.type === "tax-update" || action.type === "tax-done" || action.type === "due-meta") {
    const r = applyTax(s.taxes ?? seedTaxes, action as TaxAction);
    next.taxes = r.next;
    entity = r.entity;
    message = r.message;
    if (action.type === "tax-done") {
      // El pago del impuesto sale de una cuenta, una sola vez (la obligación ya no puede marcarse de nuevo).
      const t = (s.taxes ?? seedTaxes).items.find((x) => x.id === action.id)!;
      const amount = action.amount ?? t.final ?? t.amount ?? 0;
      if ((t.currency ?? "PYG") !== "PYG") throw Error("Este pago no se puede registrar en una cuenta PYG; se requiere un flujo para otra moneda.");
      if (t.final !== undefined && amount !== t.final) throw Error("El monto pagado debe coincidir con la deuda tributaria confirmada.");
      const pd = action.date ?? SNAPSHOT;
      if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(amount)) throw Error("Monto pagado en guaraníes, entero y no negativo.");
      if (!isoDay(pd) || pd > SNAPSHOT) throw Error("La fecha del pago no puede ser futura.");
      if (periodClosed(s, pd)) throw Error(`El período ${monthOf(pd)} está cerrado.`);
      if (amount > 0) {
        const acc = useAccount(action.account, "PYG");
        needFunds(acc, amount, pd);
        const list = s.companyPayments ?? [];
        next.companyPayments = [...list, { id: `PGO-${String(list.length + 1).padStart(4, "0")}`, source: "Impuesto", ref: t.id, label: t.name, ...(t.project ? { project: t.project } : {}), date: pd, amount, account: acc.id, by: who }];
        message = `${t.name}: pagado ${moneyOf("PYG", amount)} desde ${acc.name}`;
      }
      auditModule = "impuesto";
    }
  } else if (action.type === "fx-set") {
    if (!Number.isFinite(action.PYG) || action.PYG < 1000 || action.PYG > 100000) throw Error("Tipo de cambio no válido (₲ por 1 USD).");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(action.date)) throw Error("Fecha del tipo de cambio no válida.");
    next.fx = { PYG: action.PYG, date: action.date, by: (action as { actor?: Actor }).actor?.name ?? "Empresa" };
    entity = "TC";
    message = `Tipo de cambio de referencia actualizado: 1 USD = ₲ ${action.PYG.toLocaleString("es-PY")}`;
  } else if (action.type.startsWith("vehicle-")) {
    const r = applyFleetAction(s.fleet ?? seedFleet, action as FleetAction);
    next.fleet = r.fleet;
    // Gastos de vehículos pagados por la empresa: un movimiento de caja desde la cuenta elegida.
    const va = action as FleetAction & { account?: string };
    const pay =
      va.type === "vehicle-obligation-complete" ? { amount: va.paid, date: va.date, source: "Vehículo · obligación" as const, ref: va.id }
      : va.type === "vehicle-fuel" ? { amount: va.record.amount, date: va.record.date, source: "Vehículo · combustible" as const, ref: va.record.vehicleId }
      : va.type === "vehicle-service-close" ? { amount: va.cost, date: va.date, source: "Vehículo · taller" as const, ref: va.id }
      : null;
    if (pay && pay.amount > 0) {
      if (!isoDay(pay.date) || pay.date > SNAPSHOT) throw Error("La fecha del pago no puede ser futura.");
      if (periodClosed(s, pay.date)) throw Error(`El período ${monthOf(pay.date)} está cerrado.`);
      const acc = useAccount(va.account, "PYG");
      needFunds(acc, pay.amount, pay.date);
      const list = s.companyPayments ?? [];
      next.companyPayments = [...list, { id: `PGO-${String(list.length + 1).padStart(4, "0")}`, source: pay.source, ref: pay.ref, label: r.message, date: pay.date, amount: r2(pay.amount), account: acc.id, by: who }];
    }
    entity = r.entity;
    project = "all";
    message = r.message;
  } else if (action.type === "share-assign") {
    const u = unitById(action.unit);
    const ls = s.landshare ?? seedLandShare;
    const ag = u && ls.agreements.find((a) => a.project === u.project);
    if (!u || !ag) throw Error("Este proyecto no tiene acuerdo de canje por terreno.");
    const from = unitOwner(s, u.id);
    const to = action.owner;
    if (to !== CONTRACTOR && !ag.owners.some((o) => o.id === to)) throw Error("Propietario inválido.");
    if (from === to) throw Error("La unidad ya pertenece a este titular.");
    // Yüklenicide satılmış, imza sürecindeki, barterli veya rezerve bölüm arsa sahibine aktarılamaz
    if (
      from === CONTRACTOR &&
      (customerList(s).some((c) => c.id === u.id) ||
        (s.drafts ?? []).some((d) => d.id === u.id) ||
        s.barters.some((b) => b.unitId === u.id) ||
        reservedUnits(s, u.project).includes(u.id))
    )
      throw Error("Una unidad vendida, en firma, canjeada o reservada no puede transferirse.");
    const name = (id: string) => (id === CONTRACTOR ? "Contratista" : ag.owners.find((o) => o.id === id)?.name ?? id);
    const owners = { ...ls.owners };
    if (to === CONTRACTOR) delete owners[u.id];
    else owners[u.id] = to;
    const text = `${u.label} (${u.type}): ${name(from)} → ${name(to)}${action.note?.trim() ? " · " + action.note.trim() : ""}`;
    next.landshare = { ...ls, owners, history: [{ id: id(), date: SNAPSHOT, project: u.project, text }, ...ls.history].slice(0, 60) };
    entity = u.id;
    project = u.project;
    message = `Distribución de unidades actualizada: ${text}`;
  } else if (action.type === "share-step") {
    const ls = s.landshare ?? seedLandShare;
    const ag = ls.agreements.find((a) => a.project === action.project);
    const st = ag?.steps.find((x) => x.key === action.key);
    if (!ag || !st) throw Error("Etapa del acuerdo no encontrada.");
    next.landshare = {
      ...ls,
      agreements: ls.agreements.map((a) =>
        a !== ag ? a : { ...a, steps: a.steps.map((x) => (x.key !== st.key ? x : { ...x, status: action.status, date: action.status === "Finalizado" ? x.date || SNAPSHOT : x.date })) },
      ),
      history: [{ id: id(), date: SNAPSHOT, project: ag.project, text: `Etapa del acuerdo: ${st.title} → ${action.status}` }, ...ls.history].slice(0, 60),
    };
    entity = st.key;
    project = ag.project;
    message = `Etapa actualizada: ${st.title} · ${action.status}`;
  } else if (action.type === "obligation-toggle") {
    const ls = s.landshare ?? seedLandShare;
    const ag = ls.agreements.find((a) => a.project === action.project);
    const ob = ag?.obligations.find((o) => o.id === action.id);
    if (!ag || !ob) throw Error("Obligación no encontrada.");
    next.landshare = {
      ...ls,
      agreements: ls.agreements.map((a) => (a !== ag ? a : { ...a, obligations: a.obligations.map((o) => (o.id === ob.id ? { ...o, done: !o.done } : o)) })),
      history: [{ id: id(), date: SNAPSHOT, project: ag.project, text: `Obligación ${ob.done ? "reabierta" : "cumplida"}: ${ob.title}` }, ...ls.history].slice(0, 60),
    };
    entity = ob.id;
    project = ag.project;
    message = `Obligación de entrega ${ob.done ? "reabierta" : "cumplida"}`;
  } else if (action.type === "process-step") {
    const pr = s.process ?? seedProcess;
    const cur = pr[action.project];
    const st = cur?.steps.find((x) => x.key === action.key);
    if (!cur || !st) throw Error("Etapa del proceso no encontrada.");
    next.process = {
      ...pr,
      [action.project]: {
        ...cur,
        steps: cur.steps.map((x) => (x.key !== st.key ? x : { ...x, status: action.status, note: action.note ?? x.note, date: action.status === "Finalizado" ? x.date || SNAPSHOT : x.date })),
      },
    };
    entity = st.key;
    project = action.project;
    message = `Proceso del proyecto actualizado: ${st.title} · ${action.status}`;
  } else if (action.type === "expense") {
    const r = action.record;
    const pj = projects.find((x) => x.id === r.project);
    if (!pj) throw Error("Proyecto no encontrado.");
    if (pj.status !== "Activo") throw Error("Solo se pueden registrar gastos de obra en proyectos activos.");
    if (!r.name.trim() || !r.company.trim()) throw Error("La descripción del gasto y el proveedor son obligatorios.");
    if (!Number.isFinite(r.amount) || r.amount <= 0) throw Error("El monto del gasto debe ser positivo.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || r.date > SNAPSHOT) throw Error("La fecha del gasto debe ser válida y no puede ser futura.");
    // Registrar un gasto no significa pagarlo: queda pendiente de aprobación. Solo un responsable puede registrarlo ya pagado.
    const payNow = action.payNow ?? !actor;
    if (payNow && actor && !actor.manager) throw Error("Solo un responsable puede registrar un gasto ya pagado; regístrelo para aprobación.");
    if (actor) scopeCheck(r.project);
    const all = requestList(s);
    let n = all.filter((x) => x.id.startsWith("GTO-")).length + 1;
    while (all.some((x) => x.id === `GTO-${String(n).padStart(3, "0")}`)) n++;
    const gid = `GTO-${String(n).padStart(3, "0")}`;
    next.requests = [
      ...s.requests,
      { id: gid, project: r.project, company: r.company.trim(), name: r.name.trim(), type: "Gasto de obra", amount: r2(r.amount), due: r.date, status: payNow ? "Pagada" : "Pendiente de aprobación", description: r.category },
    ];
    if (payNow) {
      next.approved = [...s.approved, gid];
      next.paidOrders = [...s.paidOrders, gid];
      next.paidDates = { ...(s.paidDates ?? {}), [gid]: r.date };
      const expAcc = useAccount(action.account, "PYG");
      needFunds(expAcc, r.amount, r.date);
      next.paidAccounts = { ...(s.paidAccounts ?? {}), [gid]: expAcc.id };
    }
    if (action.budgetLine) {
      if (!budgetLinesRaw(s).some((l) => l.id === action.budgetLine && l.project === r.project)) throw Error("Rubro del presupuesto no válido para el proyecto.");
      next.requestLines = { ...(s.requestLines ?? {}), [gid]: action.budgetLine };
    }
    entity = gid;
    project = r.project;
    message = payNow ? `Gasto de obra ${gid} registrado y pagado (${r.category}); caja y presupuesto actualizados` : `Gasto de obra ${gid} registrado: pendiente de aprobación y pago (no afecta la caja todavía)`;
  } else if (action.type === "barter") {
    const b = action.record,
      p = projects.find((p) => p.id === b.project),
      bu = unitById(b.unitId);
    if (
      !p ||
      !bu ||
      bu.project !== p.id ||
      unitTaken(s, b.unitId) ||
      reservedUnits(s, p.id).includes(b.unitId) ||
      s.barters.some((v) => v.id === b.id)
    )
      throw Error("La unidad está vendida, reservada, canjeada o no es válida.");
    if (p.status !== "Activo")
      throw Error("Solo se pueden registrar canjes en proyectos activos.");
    if (
      !b.company.trim() ||
      !b.work.trim() ||
      !Number.isFinite(b.amount) ||
      b.amount <= 0 ||
      !isIsoDate(b.start) ||
      !isIsoDate(b.end) ||
      b.end < b.start ||
      b.progress < 0 ||
      b.progress > 100
    )
      throw Error("Verifique proveedor, trabajo, monto y fechas.");
    next.barters = [b, ...s.barters]; // en yeni anlaşma başta
    entity = b.id;
    project = b.project;
    message = "Canje registrado; unidad asignada sin movimiento de caja";
  } else if (action.type === "barter-progress") {
    const b = s.barters.find((b) => b.id === action.id);
    if (
      !b ||
      !Number.isFinite(action.progress) ||
      action.progress < 0 ||
      action.progress > 100 ||
      !["Pendiente", "En transferencia", "Devredildi"].includes(action.transfer)
    )
      throw Error("Se requiere un avance y un estado de transferencia válidos.");
    next.barters = s.barters.map((b) =>
      b.id === action.id
        ? { ...b, progress: action.progress, transfer: action.transfer }
        : b,
    );
    entity = b.id;
    project = b.project;
    message = "Estado del canje actualizado";
  } else if (action.type === "barter-offset") {
    const b = s.barters.find((b) => b.id === action.barterId),
      r = requestList(s).find((r) => r.id === action.requestId);
    if (!b || !r) throw Error("Canje o certificado no encontrado.");
    if (r.type !== "Certificado de obra" || r.project !== b.project)
      throw Error("La compensación solo se aplica a certificados del mismo proyecto.");
    if (
      r.company.trim().toLocaleLowerCase("es") !==
      b.company.trim().toLocaleLowerCase("es")
    )
      throw Error("El proveedor del certificado debe ser el mismo del canje.");
    if (requestStatus(s, r) !== "Aprobado")
      throw Error("Para compensar, el certificado debe estar aprobado y sin pagar.");
    const amount = r2(action.amount);
    if (!Number.isFinite(amount) || amount <= 0)
      throw Error("Se requiere un monto de compensación positivo.");
    if (amount > r2(b.amount - barterOffset(s, b.id)))
      throw Error("El monto no puede superar el saldo del canje.");
    if (amount > netPayable(s, r))
      throw Error("El monto no puede superar el saldo del certificado.");
    next.offsets = [
      ...(s.offsets ?? []),
      { id: id(), barterId: b.id, requestId: r.id, amount, date: SNAPSHOT },
    ];
    entity = r.id;
    project = r.project;
    message = `US$ ${amount.toLocaleString("es-PY")} compensados con canje; la caja no cambió`;
  } else if (action.type === "reminder") {
    const r = action.record;
    if (
      !r.title.trim() ||
      !isIsoDate(r.due) ||
      s.reminders.some((v) => v.id === r.id)
    )
      throw Error("Se requieren el título y la fecha del recordatorio.");
    if (r.time !== undefined && !isReminderTime(r.time)) throw Error("Hora no válida.");
    if (r.repeat !== undefined && !REMINDER_REPEATS.includes(r.repeat)) throw Error("Frecuencia no válida.");
    if (r.lead !== undefined && !REMINDER_LEADS.some((lead) => lead === r.lead)) throw Error("Anticipación no válida.");
    next.reminders = [{ ...r, title: r.title.trim(), owner: r.owner?.trim() || undefined }, ...s.reminders];
    entity = r.id;
    project = r.project;
    message = "Recordatorio creado";
  } else if (action.type === "reminder-update") {
    const r = s.reminders.find((v) => v.id === action.id);
    if (!r || r.done || (s.taxes ?? seedTaxes).meta[`REM:${r.id}`]?.done) throw Error("El recordatorio no se puede editar.");
    const p = action.patch;
    if (!p.title.trim() || !isIsoDate(p.due) || (p.time !== undefined && !isReminderTime(p.time)) ||
      (p.repeat !== undefined && !REMINDER_REPEATS.includes(p.repeat)) ||
      (p.lead !== undefined && !REMINDER_LEADS.some((lead) => lead === p.lead))) throw Error("Datos del recordatorio no válidos.");
    next.reminders = s.reminders.map((v) => v.id === r.id ? { ...v, ...p, title: p.title.trim(), owner: p.owner?.trim() || undefined, anchorDay: Number(p.due.slice(8)) } : v);
    next.taxes = { ...(s.taxes ?? seedTaxes), meta: { ...(s.taxes ?? seedTaxes).meta, [`REM:${r.id}`]: {} } };
    entity = r.id;
    project = r.project;
    message = "Recordatorio actualizado";
  } else if (action.type === "reminder-done") {
    const r = s.reminders.find((r) => r.id === action.id);
    if (!r) throw Error("Recordatorio no encontrado.");
    const meta = (s.taxes ?? seedTaxes).meta[`REM:${r.id}`];
    if (action.complete && (r.done || meta?.done)) throw Error("El recordatorio ya está completado.");
    next.reminders = s.reminders.map((item) => item.id === r.id ? { ...item, done: action.complete || !item.done } : item);
    if (action.complete && r.repeat && r.repeat !== "none") {
      const due = meta?.due ?? r.due;
      const anchorDay = meta?.due ? Number(due.slice(8)) : r.anchorDay ?? Number(due.slice(8));
      const nextDue = nextReminderDate(due, r.repeat, anchorDay, SNAPSHOT);
      next.reminders = [{
        ...r, id: id(), due: nextDue, done: false, anchorDay,
        owner: meta?.owner ?? r.owner, lead: meta?.lead ?? r.lead,
      }, ...next.reminders];
    }
    entity = r.id;
    project = r.project;
    message = "Estado del recordatorio actualizado";
  } else if (action.type === "deposit-receipt") {
    const c = s.contracts.find((c) => c.id === action.id);
    if (
      !c ||
      !Number.isFinite(action.amount) ||
      action.amount <= 0 ||
      toKurus(action.amount) >
        toKurus((c.depositExpected ?? c.deposit) - c.deposit)
    )
      throw Error("El monto no puede superar el anticipo pendiente.");
    const amount = r2(action.amount);
    next.contracts = s.contracts.map((v) =>
      v.id === c.id ? { ...v, deposit: r2(v.deposit + amount) } : v,
    );
    next.depositPayments = [
      ...s.depositPayments,
      { id: id(), customerId: c.id, amount, date: SNAPSHOT },
    ];
    entity = c.id;
    project = c.project;
    message = "Anticipo cobrado; caja y saldo del cliente actualizados";
  } else if (action.type === "contract-status") {
    const d = (s.drafts ?? []).find((d) => d.id === action.id);
    const meta = s.contractMeta[action.id];
    if (!d || !meta || !["Borrador", "Pendiente de aprobación", "Aprobado"].includes(meta.status))
      throw Error("Solo un contrato aprobado (o un borrador, por un responsable) puede enviarse a firma.");
    scopeCheck(d.project);
    if (meta.status !== "Aprobado" && !isMgr)
      throw Error("El contrato debe ser aprobado por un responsable antes de enviarse a firma.");
    if (meta.status !== "Aprobado") workflow(d.id, { approvedBy: who, approvedAt: DEMO_NOW });
    pushMeta(d.id, "Pendiente de firma", meta.status === "Aprobado" ? "Contrato enviado a firma" : `Contrato enviado a firma · aprobado por ${who}`);
    entity = d.id;
    project = d.project;
    auditUnit = d.id;
    message = "Contrato enviado a firma";
  } else if (action.type === "contract-submit") {
    const d = (s.drafts ?? []).find((d) => d.id === action.id);
    const meta = s.contractMeta[action.id];
    if (!d || !meta || meta.status !== "Borrador") throw Error("Solo un borrador puede enviarse a aprobación.");
    scopeCheck(d.project);
    pushMeta(d.id, "Pendiente de aprobación", `Enviado a aprobación por ${who}${action.note?.trim() ? ` · ${action.note.trim()}` : ""}`);
    entity = d.id;
    project = d.project;
    auditUnit = d.id;
    message = `Contrato ${contractNumber(d.id)} enviado a aprobación`;
  } else if (action.type === "contract-approve") {
    const d = (s.drafts ?? []).find((d) => d.id === action.id);
    const meta = s.contractMeta[action.id];
    if (!d || !meta || !["Borrador", "Pendiente de aprobación"].includes(meta.status)) throw Error("Este contrato no está pendiente de aprobación.");
    scopeCheck(d.project);
    needMgr("Aprobar un contrato");
    if (actor && !action.confirmed) throw Error("Confirme la aprobación: precio, plan de pagos y cliente fueron revisados.");
    workflow(d.id, { approvedBy: who, approvedAt: DEMO_NOW });
    pushMeta(d.id, "Aprobado", `Aprobado por ${who}${action.note?.trim() ? ` · ${action.note.trim()}` : ""}`);
    entity = d.id;
    project = d.project;
    auditUnit = d.id;
    reason = action.note?.trim() || undefined;
    message = `Contrato ${contractNumber(d.id)} aprobado`;
  } else if (action.type === "contract-reject") {
    const d = (s.drafts ?? []).find((d) => d.id === action.id);
    const meta = s.contractMeta[action.id];
    if (!d || !meta || !["Pendiente de aprobación", "Aprobado"].includes(meta.status)) throw Error("Solo se devuelve un contrato pendiente de aprobación.");
    scopeCheck(d.project);
    needMgr("Devolver un contrato");
    if (!action.reason.trim()) throw Error("Indique qué debe corregirse.");
    pushMeta(d.id, "Borrador", `Devuelto a borrador por ${who} · ${action.reason.trim()}`);
    entity = d.id;
    project = d.project;
    auditUnit = d.id;
    reason = action.reason.trim();
    message = `Contrato ${contractNumber(d.id)} devuelto para corregir`;
  } else if (action.type === "contract-sign") {
    const d = (s.drafts ?? []).find((d) => d.id === action.id);
    const meta = s.contractMeta[action.id];
    if (!d || !meta) throw Error("No se encontró el borrador a firmar.");
    scopeCheck(d.project);
    if (meta.status !== "Pendiente de firma") {
      if (!["Borrador", "Pendiente de aprobación", "Aprobado"].includes(meta.status)) throw Error("Este contrato no puede firmarse.");
      needMgr("Registrar la firma sin el circuito de aprobación");
    }
    if (actor && !action.confirmed)
      throw Error("Confirme que el contrato fue firmado por ambas partes (registrar la firma no es una firma electrónica).");
    const expected = d.depositExpected ?? 0;
    if (
      !Number.isFinite(action.depositPaid) ||
      action.depositPaid < 0 ||
      toKurus(action.depositPaid) > toKurus(expected)
    )
      throw Error("El anticipo cobrado en la firma no puede superar el anticipo pactado.");
    const paid = r2(action.depositPaid);
    const signed: Customer = {
      ...d,
      deposit: paid,
      depositDate: paid > 0 ? SNAPSHOT : undefined,
    };
    next.drafts = s.drafts.filter((v) => v.id !== d.id);
    next.contracts = [...s.contracts, signed];
    next.contractMeta = {
      ...s.contractMeta,
      [d.id]: {
        ...meta,
        status: "Activo",
        signedAt: SNAPSHOT,
        history: [
          ...meta.history,
          {
            date: SNAPSHOT,
            status: "Activo",
            note: `Firma registrada por ${who}${meta.status !== "Pendiente de firma" ? " (vía directa de un responsable)" : ""} · anticipo cobrado en la firma ${moneyOf(curOf(d), paid)}`,
          },
        ],
      },
    };
    if (meta.status !== "Pendiente de firma" && !(s.contractWorkflow?.[d.id]?.approvedBy)) workflow(d.id, { approvedBy: who, approvedAt: DEMO_NOW });
    next.contractSnapshots = {
      ...(s.contractSnapshots ?? {}),
      [d.id]: snapshotFor(signed, signed.plan ? buildSchedule(signed.price, signed.plan).rows.map((r) => ({ label: r.label, due: r.due, amount: r.amount })) : [], d.depositExpected ?? 0),
    };
    auditUnit = d.id;
    entity = d.id;
    project = d.project;
    message = "Contrato firmado; plan de pagos y cuentas por cobrar generados";
  } else if (action.type === "contract-cancel") {
    const meta = s.contractMeta[action.id];
    const d = (s.drafts ?? []).find((d) => d.id === action.id);
    if (!d || !meta)
      throw Error(
        "La rescisión de un contrato activo requiere un proceso de devolución; en la demo solo se anulan borradores.",
      );
    if (!action.reason.trim()) throw Error("Indique el motivo de la anulación.");
    scopeCheck(d.project);
    next.drafts = s.drafts.filter((v) => v.id !== d.id);
    next.cancelled = [...(s.cancelled ?? []), d];
    next.contractMeta = {
      ...s.contractMeta,
      [d.id]: {
        ...meta,
        status: "Anulado",
        history: [
          ...meta.history,
          { date: SNAPSHOT, status: "Anulado", note: action.reason.trim() },
        ],
      },
    };
    entity = d.id;
    project = d.project;
    message = "Borrador anulado; la unidad volvió a estar disponible";
  } else if (action.type === "contract-transfer") {
    const c = customerList(s).find((c) => c.id === action.id);
    if (!c) throw Error("Contrato activo no encontrado.");
    const name = action.name.trim();
    if (!name || name === c.name) throw Error("Se requiere el nombre del cesionario.");
    scopeCheck(c.project);
    const adId = nextId("ADD", (s.adendas ?? []).map((a) => a.id));
    if (!isMgr) {
      next.adendas = [...(s.adendas ?? []), { id: adId, contractId: c.id, type: "Comprador", reason: action.note.trim() || "Cesión del contrato", before: c.name, after: name, change: { name }, requestedBy: who, requestedAt: DEMO_NOW, status: "Pendiente de aprobación" }];
      entity = c.id;
      project = c.project;
      auditUnit = c.id;
      message = `Adenda ${adId} (cesión a ${name}) enviada a aprobación`;
    } else {
    ensureSnapshot(c.id);
    next.adendas = [...(s.adendas ?? []), { id: adId, contractId: c.id, type: "Comprador", reason: action.note.trim() || "Cesión del contrato", before: c.name, after: name, change: { name }, requestedBy: who, requestedAt: DEMO_NOW, status: "Aprobada", decidedBy: who, decidedAt: DEMO_NOW }];
    linkClient(c.id, newClient({ name }, { confirm: true }).id);
    const prev = s.customerEdits[c.id] ?? {
      name: c.name,
      phone: "",
      email: "",
      owner: "",
      note: "",
    };
    next.customerEdits = { ...s.customerEdits, [c.id]: { ...prev, name } };
    const meta = s.contractMeta[c.id] ?? {
      status: "Activo" as const,
      created: contractSignedAt(s, c),
      signedAt: contractSignedAt(s, c),
      history: [],
    };
    next.contractMeta = {
      ...s.contractMeta,
      [c.id]: {
        ...meta,
        history: [
          ...meta.history,
          {
            date: SNAPSHOT,
            status: "Cesión",
            note: `${c.name} → ${name}${action.note.trim() ? ` · ${action.note.trim()}` : ""}`,
          },
        ],
      },
    };
    entity = c.id;
    project = c.project;
    message = "Cesión registrada; saldo y plan pasan al cesionario";
    }
  } else if (action.type === "receipt") {
    const i = installmentList(s).find((i) => i.id === action.installmentId);
    if (!i) throw Error("Cuota no encontrada.");
    if (
      !Number.isFinite(action.amount) ||
      toKurus(action.amount) <= 0 ||
      toKurus(action.amount) > toKurus(outstanding(s, i))
    )
      throw Error("El monto no puede superar el saldo de la cuota.");
    const ref = action.reference.trim();
    if (!ref) throw Error("Se requiere el comprobante o la referencia del pago.");
    // Aynı dekont aynı taksite ikinci kez işlenemez (çift tıklama ve tekrar kayıt koruması).
    if (
      activeReceipts(s).some(
        (r) =>
          r.installmentId === i.id &&
          r.reference.toLocaleLowerCase("es") === ref.toLocaleLowerCase("es"),
      )
    )
      throw Error("Este comprobante ya fue registrado para esta cuota.");
    next.receipts = [
      ...s.receipts,
      {
        id: nextReceiptId(s),
        installmentId: i.id,
        amount: r2(action.amount),
        date: SNAPSHOT,
        method: action.method,
        reference: ref,
      },
    ];
    entity = i.id;
    project = i.project;
    message = `Cobro de ${moneyOf(contractCurrency(s, i.customerId), action.amount)} registrado`;
  } else if (
    ["approve", "reject", "pay-order", "deliver"].includes(action.type)
  ) {
    if (!req) throw Error("Operación no encontrada.");
    const status = requestStatus(s, req);
    entity = req.id;
    project = req.project;
    if (action.type === "approve") {
      if (status !== "Pendiente de aprobación")
        throw Error("Esta operación ya fue evaluada.");
      // Límite de aprobación (lo define la empresa): por encima, solo un administrador.
      const pol = procurementPolicyOf(s);
      const lim = curOf(req, "PYG") === "USD" ? pol.approvalLimitUSD : pol.approvalLimitPYG;
      if (actor && lim !== null && req.amount > lim && actor.role !== "admin")
        throw Error(`Supera su límite de aprobación (${moneyOf(curOf(req, "PYG"), lim)}): debe aprobarlo un administrador.`);
      // Certificado de obra: descuento de anticipo y fondo de reparo según las condiciones del contrato (fijados hoy).
      if (req.type === "Certificado de obra") {
        const wid = workIdOf(s, req);
        if (wid) {
          const terms = workTermsOf(s, wid);
          const wa = workAccount(s, wid);
          const amort = Math.min(Math.max(0, wa.advanceBalance), roundIn((req.amount * terms.advanceAmortPct) / 100, "PYG"));
          const retention = roundIn((req.amount * terms.retentionPct) / 100, "PYG");
          if (amort + retention + offsetFor(s, req.id) > req.amount) throw Error("Los descuentos superan el monto del certificado.");
          if (amort || retention) next.certDeductions = { ...(s.certDeductions ?? {}), [req.id]: { amort, retention } };
        }
      }
      next.approved = [...s.approved, req.id];
      message = "Aprobado; agregado a pagos programados";
    }
    if (action.type === "reject") {
      if (status !== "Pendiente de aprobación")
        throw Error("Solo se puede devolver una operación pendiente.");
      next.rejected = [...s.rejected, req.id];
      message = "Devuelto para revisión";
    }
    if (action.type === "pay-order") {
      if (status !== "Aprobado")
        throw Error("El pago requiere aprobación previa.");
      if (requestPaidCash(s, req.id) > 0) throw Error("Esta solicitud ya tiene pagos parciales: registre el saldo desde Pagos a proveedores.");
      const acc = useAccount(action.account, curOf(req, "PYG"));
      needFunds(acc, netPayable(s, req));
      next.paidAccounts = { ...(s.paidAccounts ?? {}), [req.id]: acc.id };
      next.paidOrders = [...s.paidOrders, req.id];
      next.paidDates = { ...(s.paidDates ?? {}), [req.id]: SNAPSHOT };
      message = "Pago registrado; caja y pagos programados actualizados";
    }
    if (action.type === "deliver") {
      if (
        req.type !== "Compra" ||
        !["Aprobado", "Pagada"].includes(status)
      )
        throw Error("La recepción requiere una compra aprobada.");
      if (s.delivered.includes(req.id))
        throw Error("La recepción ya fue registrada.");
      next.delivered = [...s.delivered, req.id];
      message = "Material recibido en obra";
    }
  } else if (action.type === "supplier-create" || action.type === "supplier-update") {
    const list = s.suppliers ?? suppliersOf(s);
    const cur = action.type === "supplier-update" ? list.find((x) => x.id === action.id) : undefined;
    if (action.type === "supplier-update" && !cur) throw Error("Proveedor no encontrado.");
    const raw = action.type === "supplier-create" ? action.record : action.patch;
    const clean: Partial<Supplier> = {};
    for (const [k, v] of Object.entries(raw)) (clean as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() : v;
    const merged = { ...(cur ?? {}), ...clean } as Supplier;
    if (!merged.name || merged.name.length < 2) throw Error("La razón social es obligatoria.");
    if (merged.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(merged.email)) throw Error("Correo electrónico no válido.");
    const dupName = list.find((x) => x.id !== cur?.id && supplierKey(x.name) === supplierKey(merged.name));
    if (dupName) throw Error(`Ya existe la ficha ${dupName.id} · ${dupName.name}. Use esa ficha para no duplicar el proveedor.`);
    const dupRuc = merged.ruc ? list.find((x) => x.id !== cur?.id && x.ruc && rucKey(x.ruc) === rucKey(merged.ruc!)) : undefined;
    if (dupRuc) throw Error(`El RUC ya figura en ${dupRuc.id} · ${dupRuc.name}.`);
    if (cur && supplierKey(cur.name) !== supplierKey(merged.name) && allCurrencies(() => requestList(s)).some((r) => supplierKey(r.company) === supplierKey(cur.name)))
      throw Error("La razón social tiene solicitudes registradas: no se puede cambiar (corrija el nombre comercial en notas).");
    if (cur) {
      next.suppliers = list.map((x) => (x.id === cur.id ? { ...merged, migrated: false, updated: SNAPSHOT } : x));
      entity = cur.id;
      message = `Ficha de ${merged.name} actualizada`;
    } else {
      const nid = `PRV-${String(list.reduce((m, x) => Math.max(m, Number(x.id.slice(4)) || 0), 0) + 1).padStart(3, "0")}`;
      next.suppliers = [...list, { ...merged, id: nid, kind: merged.kind ?? "Proveedor", created: SNAPSHOT, updated: SNAPSHOT }];
      entity = nid;
      message = `Proveedor ${merged.name} creado`;
    }
    auditModule = "hakedis";
  } else if (action.type === "supplier-pay" || action.type === "work-advance" || action.type === "retention-release") {
    if (!isoDay(action.date) || action.date > SNAPSHOT) throw Error("La fecha del pago no puede ser futura.");
    if (periodClosed(s, action.date)) throw Error(`El período ${monthOf(action.date)} está cerrado.`);
    if (!action.reference.trim() && action.method !== "Efectivo") throw Error("Indique el número de transferencia o cheque.");
    const list = s.supplierPayments ?? [];
    const nid = `PAP-${String(list.length + 1).padStart(4, "0")}`;
    let supplierId = "", cur: Currency = "PYG", lines: SupplierPayment["lines"] = [], kind: SupplierPayment["kind"] = "Pago";
    if (action.type === "supplier-pay") {
      const sp = supplierById(s, action.supplierId);
      if (!sp) throw Error("Proveedor no encontrado.");
      if (!action.lines.length) throw Error("Elija al menos una solicitud a pagar.");
      const reqs = allCurrencies(() => requestList(s));
      const seenReq = new Set<string>();
      for (const l of action.lines) {
        const r = reqs.find((x) => x.id === l.requestId);
        if (!r) throw Error("Solicitud no encontrada.");
        if (seenReq.has(r.id)) throw Error(`${r.id} figura dos veces en el pago.`);
        seenReq.add(r.id);
        if (supplierKey(r.company) !== supplierKey(sp.name)) throw Error(`${r.id} es de otro proveedor.`);
        if (requestStatus(s, r) !== "Aprobado") throw Error(`${r.id}: solo se pagan solicitudes aprobadas con saldo.`);
        const c = curOf(r, "PYG");
        if (lines.length && c !== cur) throw Error("Un pago agrupado no puede mezclar USD y PYG.");
        cur = c;
        const amt = roundIn(l.amount, c);
        if (!(amt > 0)) throw Error("Los montos deben ser positivos.");
        if (c === "PYG" && !Number.isInteger(l.amount)) throw Error("En guaraníes los montos no llevan decimales.");
        if (amt > requestRemaining(s, r) + 0.005) throw Error(`${r.id}: el monto supera el saldo (${moneyOf(c, requestRemaining(s, r))}).`);
        lines.push({ requestId: r.id, amount: amt });
      }
      supplierId = sp.id;
    } else {
      const w = workContracts(s).find((x) => x.id === action.workId);
      if (!w) throw Error("Contrato de obra no encontrado.");
      const sp = supplierOfName(s, w.company);
      if (!sp) throw Error("La firma del contrato no tiene ficha de proveedor.");
      const amt = roundIn(action.amount, "PYG");
      if (!(amt > 0) || !Number.isInteger(action.amount)) throw Error("Monto en guaraníes, entero y positivo.");
      if (action.type === "retention-release" && amt > workAccount(s, w.id).retentionHeld + 0.005) throw Error("El monto supera el fondo de reparo retenido.");
      if (action.type === "work-advance" && amt > w.value - workAccount(s, w.id).advanceBalance) throw Error("El anticipo supera el valor del contrato.");
      supplierId = sp.id;
      kind = action.type === "work-advance" ? "Anticipo" : "Devolución de fondo de reparo";
      lines = [{ workId: w.id, amount: amt }];
    }
    const total = r2(lines.reduce((a, l) => a + l.amount, 0));
    // Doble registro: misma referencia, mismo proveedor y mismo total ya registrados.
    if (action.reference.trim() && list.some((p) => !p.reversal && p.supplierId === supplierId && p.reference.trim().toLowerCase() === action.reference.trim().toLowerCase() && r2(p.lines.reduce((a, l) => a + l.amount, 0)) === total))
      throw Error("Ya existe un pago a este proveedor con la misma referencia y el mismo monto.");
    const acc = useAccount(action.account, cur);
    needFunds(acc, total, action.date);
    next.supplierPayments = [...list, { id: nid, kind, supplierId, lines, currency: cur, account: acc.id, date: action.date, method: action.method, reference: action.reference.trim(), by: who, at: DEMO_NOW }];
    entity = nid;
    message = `${kind} ${nid}: ${moneyOf(cur, total)} desde ${acc.name}`;
    auditModule = "hakedis";
  } else if (action.type === "supplier-payment-reverse") {
    const list = s.supplierPayments ?? [];
    const p = list.find((x) => x.id === action.id);
    if (!p) throw Error("Pago no encontrado.");
    if (p.reversal) throw Error("El pago ya fue anulado.");
    if (!action.reason.trim()) throw Error("Indique el motivo de la anulación.");
    if (periodClosed(s, SNAPSHOT)) throw Error("El período actual está cerrado.");
    if (p.kind === "Anticipo") {
      const wid = p.lines[0]?.workId;
      if (wid && workAccount(s, wid).advanceBalance - p.lines[0].amount < -0.005) throw Error("Ese anticipo ya se descontó en certificados aprobados: no se puede anular.");
    }
    next.supplierPayments = list.map((x) => (x.id === p.id ? { ...x, reversal: { date: SNAPSHOT, reason: action.reason.trim(), by: who } } : x));
    entity = p.id;
    reason = action.reason.trim();
    message = `Pago ${p.id} anulado: el saldo vuelve a la cuenta y al proveedor`;
    auditModule = "hakedis";
  } else if (action.type === "work-terms") {
    if (!workContracts(s).some((w) => w.id === action.workId)) throw Error("Contrato de obra no encontrado.");
    for (const v of [action.advanceAmortPct, action.retentionPct]) if (!Number.isFinite(v) || v < 0 || v > 100) throw Error("Porcentajes entre 0 y 100.");
    if (!action.note.trim()) throw Error("Indique el respaldo (cláusula del contrato o indicación del contador).");
    next.workTerms = { ...(s.workTerms ?? {}), [action.workId]: { advanceAmortPct: action.advanceAmortPct, retentionPct: action.retentionPct, note: action.note.trim(), by: who, date: SNAPSHOT } };
    entity = action.workId;
    message = `Condiciones de ${action.workId}: descuento de anticipo ${action.advanceAmortPct} % · fondo de reparo ${action.retentionPct} % (para certificados que se aprueben desde hoy)`;
    auditModule = "hakedis";
  } else if (action.type === "invoice-create") {
    const f = action.record;
    const r = allCurrencies(() => requestList(s)).find((x) => x.id === f.requestId);
    if (!r) throw Error("Solicitud no encontrada.");
    if (!["Aprobado", "Pagada", "Compensado"].includes(requestStatus(s, r))) throw Error("La factura se registra sobre una solicitud aprobada.");
    const sp = supplierOfName(s, r.company);
    if (!sp) throw Error("Proveedor sin ficha.");
    const c = curOf(r, "PYG");
    if (!f.number.trim()) throw Error("Indique el número de la factura.");
    if (!isoDay(f.date) || f.date > SNAPSHOT) throw Error("Fecha de factura no válida.");
    if ((s.invoices ?? []).some((x) => !x.voided && x.supplierId === sp.id && x.number.replace(/\s/g, "") === f.number.replace(/\s/g, ""))) throw Error(`La factura ${f.number} de ${sp.name} ya está registrada.`);
    for (const v of [f.net, f.tax, f.total]) if (!Number.isFinite(v) || v < 0) throw Error("Importes no válidos.");
    if (Math.abs(f.net + f.tax - f.total) > (c === "PYG" ? 1 : 0.01)) throw Error("Neto + impuesto debe ser igual al total de la factura.");
    if (invoicedAmount(s, r.id) + f.total > r.amount + 0.005) throw Error(`Lo facturado superaría el monto aprobado (${moneyOf(c, r.amount)}).`);
    const list = s.invoices ?? [];
    const nid = `FAC-${String(list.length + 1).padStart(4, "0")}`;
    next.invoices = [...list, { id: nid, supplierId: sp.id, requestId: r.id, number: f.number.trim(), date: f.date, currency: c, net: roundIn(f.net, c), tax: roundIn(f.tax, c), total: roundIn(f.total, c), by: who }];
    entity = nid;
    project = r.project;
    message = `Factura ${f.number.trim()} registrada para ${r.id} (no agrega costo: el costo es la solicitud aprobada)`;
    auditModule = "hakedis";
  } else if (action.type === "invoice-void") {
    const list = s.invoices ?? [];
    const x = list.find((i) => i.id === action.id);
    if (!x || x.voided) throw Error("Factura no encontrada o ya anulada.");
    if (!action.reason.trim()) throw Error("Indique el motivo.");
    next.invoices = list.map((i) => (i.id === x.id ? { ...i, voided: { reason: action.reason.trim(), by: who, date: SNAPSHOT } } : i));
    entity = x.id;
    message = `Factura ${x.number} anulada`;
    auditModule = "hakedis";
  } else if (action.type === "reception-create") {
    const r = allCurrencies(() => requestList(s)).find((x) => x.id === action.requestId);
    if (!r || r.type !== "Compra") throw Error("La recepción es para compras.");
    if (!["Aprobado", "Pagada"].includes(requestStatus(s, r))) throw Error("La recepción requiere una compra aprobada.");
    if (s.delivered.includes(r.id)) throw Error("La compra ya figura recibida completa.");
    if (!isoDay(action.date) || action.date > SNAPSHOT) throw Error("Fecha no válida.");
    const c = curOf(r, "PYG");
    const amt = roundIn(action.amount, c);
    if (!(amt > 0)) throw Error("Monto recibido positivo.");
    const got = receivedAmount(s, r);
    if (got + amt > r.amount + 0.005) throw Error(`Se recibiría más de lo pedido (pendiente ${moneyOf(c, r.amount - got)}).`);
    const list = s.receptions ?? [];
    next.receptions = [...list, { id: `REC-${String(list.length + 1).padStart(4, "0")}`, requestId: r.id, date: action.date, amount: amt, note: action.note.trim(), by: who }];
    if (got + amt >= r.amount - 0.005) next.delivered = [...s.delivered, r.id];
    entity = r.id;
    project = r.project;
    message = got + amt >= r.amount - 0.005 ? `${r.id} recibida completa` : `Recepción parcial de ${r.id}: ${moneyOf(c, got + amt)} de ${moneyOf(c, r.amount)}`;
    auditModule = "hakedis";
  } else if (action.type === "quote-add" || action.type === "quote-pick") {
    const r = allCurrencies(() => requestList(s)).find((x) => x.id === action.requestId);
    if (!r) throw Error("Solicitud no encontrada.");
    if (requestStatus(s, r) !== "Pendiente de aprobación") throw Error("Las cotizaciones se comparan antes de aprobar.");
    const qs = s.supplierQuotes?.[r.id] ?? [];
    if (action.type === "quote-add") {
      if (!action.supplier.trim() || !(action.amount > 0)) throw Error("Proveedor y monto positivo.");
      if (qs.some((q) => supplierKey(q.supplier) === supplierKey(action.supplier))) throw Error("Ese proveedor ya cotizó: edite su cotización.");
      next.supplierQuotes = { ...(s.supplierQuotes ?? {}), [r.id]: [...qs, { supplier: action.supplier.trim(), amount: roundIn(action.amount, curOf(r, "PYG")), note: action.note.trim(), by: who }] };
      message = `Cotización de ${action.supplier.trim()} agregada a ${r.id}`;
    } else {
      const q = qs[action.index];
      if (!q) throw Error("Cotización no encontrada.");
      next.supplierQuotes = { ...(s.supplierQuotes ?? {}), [r.id]: qs.map((x, i) => ({ ...x, picked: i === action.index })) };
      next.requestEdits = { ...s.requestEdits, [r.id]: { ...(s.requestEdits[r.id] ?? {}), company: q.supplier, amount: q.amount } };
      message = `${r.id}: elegida la cotización de ${q.supplier} (${moneyOf(curOf(r, "PYG"), q.amount)})`;
    }
    entity = r.id;
    project = r.project;
    auditModule = "hakedis";
  } else if (action.type === "procurement-policy") {
    for (const v of [action.policy.approvalLimitPYG, action.policy.approvalLimitUSD]) if (v !== null && (!Number.isFinite(v) || v <= 0)) throw Error("Límite positivo o vacío (sin límite).");
    next.procurementPolicy = action.policy;
    message = "Límites de aprobación de compras actualizados";
    auditModule = "hakedis";
  } else if (action.type === "work-progress") {
    const w = workList(s).find((x) => x.id === action.id);
    if (!w) throw Error("Paquete de obra no encontrado.");
    const p = action.progress;
    if (!Number.isFinite(p) || p < 0 || p > 100) throw Error("El avance debe estar entre 0 y 100.");
    if (!isoDate(action.date) || action.date > SNAPSHOT) throw Error("La fecha del avance no puede ser futura.");
    if (p < w.progress && !action.note.trim()) throw Error("Para bajar el avance indique el motivo (corrección de medición).");
    if (p === w.progress) throw Error("El avance no cambió.");
    const sc = scheduleOf(s)[w.id];
    // Inicio y fin reales se completan solos con el primer avance y con el 100 %.
    if (sc) {
      const patch: WorkSchedule = { ...sc };
      if (p > 0 && !sc.actualStart) patch.actualStart = action.date;
      if (p === 100) patch.actualEnd = action.date;
      if (p < 100 && sc.actualEnd) delete patch.actualEnd;
      next.schedule = { ...(s.schedule ?? {}), [w.id]: patch };
    }
    next.workEdits = { ...s.workEdits, [w.id]: { ...(s.workEdits[w.id] ?? {}), progress: p, note: action.note.trim() || s.workEdits[w.id]?.note } as (typeof s.workEdits)[string] };
    next.progressLog = [...(s.progressLog ?? []), { workId: w.id, date: action.date, from: w.progress, to: p, note: action.note.trim(), by: who }];
    entity = w.id;
    project = w.project;
    before = `${w.progress} %`;
    after = `${p} %`;
    message = `Avance de ${w.name}: ${w.progress} % → ${p} % (físico; no cambia costos ni certificados)`;
    auditModule = "santiye";
  } else if (action.type === "work-schedule") {
    const w = workList(s).find((x) => x.id === action.id);
    if (!w) throw Error("Paquete de obra no encontrado.");
    const cur = scheduleOf(s)[w.id] ?? { plannedStart: SNAPSHOT, plannedEnd: SNAPSHOT };
    const patch: WorkSchedule = { ...cur };
    for (const [k, v] of Object.entries(action.patch)) (patch as Record<string, unknown>)[k] = typeof v === "string" ? v.trim() || undefined : v;
    for (const k of ["plannedStart", "plannedEnd", "actualStart", "actualEnd"] as const) if (patch[k] && !isoDate(patch[k]!)) throw Error("Fecha no válida.");
    if (!patch.plannedStart || !patch.plannedEnd || patch.plannedEnd < patch.plannedStart) throw Error("El fin planificado debe ser posterior al inicio.");
    if (patch.actualEnd && patch.actualStart && patch.actualEnd < patch.actualStart) throw Error("El fin real debe ser posterior al inicio real.");
    if ((patch.actualStart && patch.actualStart > SNAPSHOT) || (patch.actualEnd && patch.actualEnd > SNAPSHOT)) throw Error("Las fechas reales no pueden ser futuras.");
    patch.example = false;
    next.schedule = { ...(s.schedule ?? {}), [w.id]: patch };
    entity = w.id;
    project = w.project;
    message = `Programa de ${w.name} actualizado`;
    auditModule = "santiye";
  } else if (action.type === "task-create" || action.type === "task-done") {
    const list = siteTasksOf(s);
    if (action.type === "task-create") {
      const r = action.record;
      const w = workList(s).find((x) => x.id === r.workId);
      if (!w) throw Error("Paquete de obra no encontrado.");
      if (!r.name.trim() || !r.responsible.trim()) throw Error("Indique la tarea y el responsable.");
      if (!isoDate(r.due)) throw Error("Fecha no válida.");
      const nid = `TA-${String(list.reduce((m, x) => Math.max(m, Number(x.id.slice(3)) || 0), 0) + 1).padStart(3, "0")}`;
      next.siteTasks = [...list, { id: nid, workId: w.id, name: r.name.trim(), due: r.due, responsible: r.responsible.trim() }];
      entity = nid;
      project = w.project;
      message = `Tarea agregada: ${r.name.trim()}`;
    } else {
      const x = list.find((k) => k.id === action.id);
      if (!x) throw Error("Tarea no encontrada.");
      next.siteTasks = list.map((k) => (k.id === x.id ? (action.done ? { ...k, done: { date: SNAPSHOT, by: who } } : (({ done: _d, ...rest }) => rest)(k)) : k));
      entity = x.id;
      project = workList(s).find((w) => w.id === x.workId)?.project ?? "all";
      message = action.done ? `Tarea completada: ${x.name}` : `Tarea reabierta: ${x.name}`;
    }
    auditModule = "santiye";
  } else if (action.type === "site-log") {
    const r = action.record;
    if (!r.text.trim()) throw Error("Escriba lo ocurrido en la obra.");
    if (!isoDate(r.date) || r.date > SNAPSHOT) throw Error("La fecha de la bitácora no puede ser futura.");
    if (r.workId && !workList(s).some((w) => w.id === r.workId && w.project === r.project)) throw Error("El paquete no pertenece al proyecto.");
    if (r.crew !== undefined && (!Number.isInteger(r.crew) || r.crew < 0)) throw Error("Personal en obra: número entero.");
    const list = siteLogsOf(s);
    const nid = `BIT-${String(list.reduce((m, x) => Math.max(m, Number(x.id.slice(4)) || 0), 0) + 1).padStart(3, "0")}`;
    next.siteLogs = [{ id: nid, project: r.project, date: r.date, ...(r.workId ? { workId: r.workId } : {}), text: r.text.trim(), ...(r.weather ? { weather: r.weather } : {}), ...(r.crew !== undefined ? { crew: r.crew } : {}), by: who, at: DEMO_NOW }, ...list];
    entity = nid;
    project = r.project;
    message = "Bitácora de obra registrada";
    auditModule = "santiye";
  } else if (action.type === "request") {
    const r = action.record;
    if (
      !r.name.trim() ||
      !r.company.trim() ||
      !Number.isFinite(r.amount) ||
      r.amount <= 0
    )
      throw Error("Se requieren proveedor, descripción y monto positivo.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.due))
      throw Error("Se requiere una fecha válida.");
    if (requestList(s).some((v) => v.id === r.id))
      throw Error("El registro ya existe.");
    next.requests = [...s.requests, r];
    entity = r.id;
    project = r.project;
    message = "Solicitud creada";
  } else if (action.type === "edit-request") {
    if (
      !req ||
      !["Pendiente de aprobación", "Devuelto"].includes(requestStatus(s, req))
    )
      throw Error("Una operación aprobada no puede editarse.");
    const r = { ...req, ...action.patch };
    if (
      !r.name.trim() ||
      !r.company.trim() ||
      !Number.isFinite(r.amount) ||
      r.amount <= 0
    )
      throw Error("Se requieren proveedor, descripción y monto válidos.");
    next.requestEdits = { ...s.requestEdits, [req.id]: r };
    next.rejected = s.rejected.filter((i) => i !== req.id);
    entity = req.id;
    project = req.project;
    message = "Solicitud actualizada y enviada a aprobación";
  } else if (action.type === "customer") {
    const c = customerList(s).find((c) => c.id === action.id);
    if (!c || !action.patch.name.trim())
      throw Error("Se requiere un nombre de cliente válido.");
    scopeCheck(c.project);
    if (action.patch.name.trim() !== c.name.trim())
      throw Error("El comprador de un contrato firmado solo cambia mediante una adenda (cesión). Los datos de contacto se editan en la ficha del cliente.");
    next.customerEdits = { ...s.customerEdits, [c.id]: action.patch };
    entity = c.id;
    project = c.project;
    message = "Datos del cliente actualizados";
  } else if (action.type === "reschedule") {
    const i = installmentList(s).find((i) => i.id === action.id);
    if (!i || !outstanding(s, i))
      throw Error("Una cuota pagada no puede reprogramarse.");
    if (action.date < SNAPSHOT)
      throw Error("El nuevo vencimiento no puede ser anterior a la fecha de corte.");
    scopeCheck(i.project);
    if (actor && !action.reason?.trim()) throw Error("Indique el motivo del cambio de vencimiento (queda registrado como adenda del contrato).");
    const adId = nextId("ADD", (s.adendas ?? []).map((a) => a.id));
    const ad: Adenda = {
      id: adId, contractId: i.customerId, type: "Vencimientos", reason: action.reason?.trim() || "Cambio de vencimiento",
      before: `${i.label ?? "Cuota"} · ${s.dueEdits[i.id] ?? i.due}`, after: `${i.label ?? "Cuota"} · ${action.date}`,
      change: { dues: { [i.id]: action.date } }, requestedBy: who, requestedAt: DEMO_NOW,
      status: isMgr ? "Aprobada" : "Pendiente de aprobación", ...(isMgr ? { decidedBy: who, decidedAt: DEMO_NOW } : {}),
    };
    if (isMgr) ensureSnapshot(i.customerId);
    next.adendas = [...(s.adendas ?? []), ad];
    if (isMgr) next.dueEdits = { ...s.dueEdits, [i.id]: action.date };
    entity = i.id;
    project = i.project;
    auditUnit = i.customerId;
    before = ad.before;
    after = ad.after;
    reason = ad.reason;
    message = isMgr ? `Vencimiento de la cuota cambiado a ${action.date}` : `Adenda ${adId} enviada a aprobación (cambio de vencimiento)`;
  } else if (action.type === "work") {
    const w = workList(s).find((w) => w.id === action.id);
    if (
      !w ||
      !Number.isFinite(action.patch.progress) ||
      action.patch.progress < 0 ||
      action.patch.progress > 100
    )
      throw Error("El avance debe estar entre 0 y 100.");
    next.workEdits = { ...s.workEdits, [w.id]: action.patch };
    entity = w.id;
    project = w.project;
    message = `Avance de obra actualizado a ${action.patch.progress} %`;
  } else if (action.type === "document") {
    const d = documents.find((d) => d.id === action.id);
    if (!d || !action.patch.owner.trim()) throw Error("Se requiere un responsable.");
    next.documentEdits = { ...s.documentEdits, [d.id]: action.patch };
    entity = d.id;
    project = d.project;
    message = `Estado del documento: ${action.patch.status}`;
  } else if (action.type === "note") {
    if (!action.text.trim()) throw Error("La nota no puede estar vacía.");
    entity = id();
    project = action.project;
    next.notes = [
      ...s.notes,
      { id: entity, text: action.text.trim(), project },
    ];
    message = "Nota de gerencia agregada";
  } else if (action.type === "delete-note") {
    next.notes = s.notes.filter((n) => n.id !== action.id);
    entity = action.id;
    message = "Nota de gerencia eliminada";
  } else if (action.type === "reservation-create" || action.type === "reserve") {
    type ResInput = { customer: Reservation["customer"]; expiresAt?: string; price?: number; currency: Currency; notes?: string; parkings?: string[]; priceConfirmed?: boolean };
    const create = action.type === "reservation-create" ? (action as Extract<Action, { type: "reservation-create" }>) : null;
    const unitId = create ? create.unitId : (action as { id: string }).id;
    const u = unitById(unitId);
    const p = u && projects.find((x) => x.id === u.project);
    if (!u || !p) throw Error("No se puede operar sobre una unidad vendida o inválida.");
    if (p.status === "Archivado") throw Error("No se puede reservar en un proyecto archivado; reactívelo primero.");
    if (p.status !== "Activo") throw Error("Solo se reserva en proyectos activos.");
    if (unitTaken(s, u.id)) throw Error("No se puede operar sobre una unidad vendida o inválida.");
    const cur = activeReservation(s, u.id);
    if (cur) throw Error(`Esta unidad ya está reservada (${cur.id} · ${reservationStatus(cur).toLowerCase()}).`);
    const settings = inventorySettingsOf(s);
    const input: ResInput = create ?? { customer: { name: "Cliente sin registrar" }, currency: (u.currency ?? "USD") as Currency };
    const expiresAt = input.expiresAt ?? addHours(DEMO_NOW, settings.reservationHours);
    const customer = { name: input.customer.name.trim(), ...(input.customer.doc?.trim() ? { doc: input.customer.doc.trim() } : {}), ...(input.customer.phone?.trim() ? { phone: input.customer.phone.trim() } : {}), ...(input.customer.email?.trim() ? { email: input.customer.email.trim() } : {}) };
    validateReservationInput({ customer, expiresAt, price: input.price });
    if (!CURRENCIES.includes(input.currency)) throw Error("Moneda no válida (USD o PYG).");
    // Precio conversado muy distinto de la lista: evita errores de tipeo; un precio especial se confirma y, si el desvío
    // es grande, solo lo registra un responsable.
    const dev = input.price ? priceDeviation(u.listPrice, (u.currency ?? "USD") as Currency, input.price, input.currency, (s.fx ?? DEFAULT_FX).PYG) : 0;
    const pol = salesPolicyOf(s);
    if (Math.abs(dev) * 100 > pol.warnPct && !input.priceConfirmed)
      throw Error(`El precio conversado difiere ${pct(dev)} del precio de lista. Revise el monto o confirme que es un precio especial acordado.`);
    if (Math.abs(dev) * 100 > pol.managerPct && actor && !actor.manager)
      throw Error(`Un precio con un desvío de ${pct(dev)} frente a la lista solo lo puede registrar un responsable (dirección o permiso de aprobación).`);
    const linked = unitParkings(s, u.id).map((x) => x.id);
    const extras = (input.parkings ?? []).filter((x) => !linked.includes(x));
    if (extras.length && !settings.parkingIndependentSale)
      throw Error("Las cocheras adicionales no se pueden reservar: la venta independiente de cocheras está deshabilitada (política a confirmar por la empresa).");
    for (const pid of extras) {
      const pk = parkingsOf(s).find((x) => x.id === pid);
      if (!pk || pk.archived || pk.project !== u.project) throw Error("Cochera no válida para este proyecto.");
      if (pk.unitId) throw Error(`La cochera ${pk.code} está vinculada a otra unidad.`);
      if (parkingHeld(s, pid)) throw Error(`La cochera ${pk.code} ya está reservada o vendida.`);
    }
    const all = reservationsOf(s);
    const n = Math.max(0, ...all.map((r) => Number(r.id.slice(4)) || 0)) + 1;
    const by = actor ?? { id: "sistema", name: "Sistema (demo)", manager: true };
    const r: Reservation = {
      id: `RES-${String(n).padStart(4, "0")}`, project: u.project, unitId: u.id, parkings: [...linked, ...extras], customer,
      seller: { id: by.id, name: by.name }, createdAt: DEMO_NOW, expiresAt, ...(input.price ? { price: input.price } : {}), currency: input.currency,
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}), status: "Activa",
      history: [{ at: DEMO_NOW, by: by.name, action: "Creada", detail: `vence ${fmtDateTime(expiresAt)}${Math.abs(dev) > PRICE_WARN ? ` · precio especial confirmado (${pct(dev)} vs. lista)` : ""}` }],
    };
    next.reservations = [...all, r];
    entity = r.id;
    project = u.project;
    auditUnit = u.id;
    after = `Reserva ${r.id} · vence ${fmtDateTime(expiresAt)}`;
    message = `Reserva ${r.id} creada · Depto. ${u.label} · ${customer.name}`;
  } else if (action.type === "reservation-extend") {
    const r = findRes(action.id);
    if (!reservationHolds(r)) throw Error("Solo se extiende una reserva activa o vencida sin liberar.");
    if (!mayManage(r)) throw Error("Solo el vendedor que creó la reserva o un responsable puede extenderla.");
    if (action.reason.trim().length < 3) throw Error("Indique el motivo de la extensión.");
    validateReservationInput({ customer: r.customer, expiresAt: action.expiresAt });
    if (action.expiresAt <= r.expiresAt) throw Error("La nueva fecha debe ser posterior al vencimiento actual.");
    putReservation({ ...r, expiresAt: action.expiresAt, history: [...r.history, { at: DEMO_NOW, by: actor?.name ?? "Sistema", action: "Extendida", detail: `${fmtDateTime(r.expiresAt)} → ${fmtDateTime(action.expiresAt)} · ${action.reason.trim()}` }] });
    entity = r.id; project = r.project; auditUnit = r.unitId;
    before = fmtDateTime(r.expiresAt); after = fmtDateTime(action.expiresAt); reason = action.reason.trim();
    message = `Reserva ${r.id} extendida`;
  } else if (action.type === "reservation-cancel" || action.type === "release") {
    const r = action.type === "release" ? activeReservation(s, action.id) : findRes(action.id);
    if (!r) throw Error("La unidad no tiene una reserva activa.");
    if (!reservationHolds(r)) throw Error("La reserva ya está cerrada.");
    if (!mayManage(r)) throw Error("Solo el vendedor que creó la reserva o un responsable puede cancelarla.");
    const why = action.type === "release" ? "Liberada" : ((action as { reason?: string }).reason ?? "").trim();
    if (why.length < 3) throw Error("Indique el motivo de la cancelación.");
    putReservation({ ...r, status: "Cancelada", closedAt: DEMO_NOW, closedBy: actor?.name ?? "Sistema", reason: why, history: [...r.history, { at: DEMO_NOW, by: actor?.name ?? "Sistema", action: "Cancelada", detail: why }] });
    entity = r.id; project = r.project; auditUnit = r.unitId; reason = why;
    before = "Reservada"; after = "Disponible";
    message = action.type === "release" ? "Reserva liberada" : `Reserva ${r.id} cancelada`;
  } else if (action.type === "reservation-release") {
    const r = findRes(action.id);
    if (reservationStatus(r) !== "Vencida") throw Error("Solo se libera una reserva vencida; una activa se cancela con motivo.");
    if (!mayManage(r)) throw Error("Solo el vendedor que creó la reserva o un responsable puede liberarla.");
    putReservation({ ...r, status: "Liberada", closedAt: DEMO_NOW, closedBy: actor?.name ?? "Sistema", history: [...r.history, { at: DEMO_NOW, by: actor?.name ?? "Sistema", action: "Liberada por vencimiento" }] });
    entity = r.id; project = r.project; auditUnit = r.unitId;
    before = "Reserva vencida"; after = "Disponible";
    message = `Reserva ${r.id} vencida: unidad liberada (el historial se conserva)`;
  } else if (action.type === "parking-assign") {
    const pk = parkingsOf(s).find((x) => x.id === action.parkingId);
    if (!pk || pk.archived) throw Error("Cochera no encontrada.");
    if (action.reason.trim().length < 3) throw Error("Indique el motivo del cambio.");
    const busy = (unitId?: string) => !!unitId && (unitTaken(s, unitId) || !!activeReservation(s, unitId));
    if (busy(pk.unitId) || parkingHeld(s, pk.id))
      throw Error(`La cochera ${pk.code} está incluida en una reserva o contrato: cambiarla requiere una adenda del contrato (no disponible en la demo).`);
    if (action.unitId !== null) {
      const t = unitById(action.unitId);
      if (!t || t.project !== pk.project) throw Error("La unidad no pertenece al proyecto de la cochera.");
      if (busy(t.id)) throw Error(`La unidad ${t.label} está reservada, en firma o vendida: asignarle cocheras requiere modificar la reserva o una adenda.`);
      if (pk.unitId === t.id) throw Error("La cochera ya está vinculada a esa unidad.");
    }
    next.parkingEdits = { ...(s.parkingEdits ?? {}), [pk.id]: { ...(s.parkingEdits?.[pk.id] ?? {}), unitId: action.unitId } };
    entity = pk.id; project = pk.project; auditUnit = action.unitId ?? pk.unitId;
    before = pk.unitId ? `Depto. ${unitById(pk.unitId)?.label ?? pk.unitId}` : "Sin vincular";
    after = action.unitId ? `Depto. ${unitById(action.unitId)?.label}` : "Sin vincular";
    reason = action.reason.trim();
    message = `Cochera ${pk.code}: ${before} → ${after}`;
  } else if (action.type === "units-create") {
    const p = projects.find((x) => x.id === action.project);
    if (!p) throw Error("Proyecto no encontrado.");
    if (p.status === "Archivado") throw Error("No se pueden agregar unidades a un proyecto archivado.");
    const block = action.block.trim().toLocaleUpperCase("es");
    const existing = {
      unitLabels: units.filter((u) => u.project === p.id).map((u) => u.label),
      parkingCodes: parkingsOf(s).filter((x) => x.project === p.id).map((x) => x.code),
      blocks: [...new Set(units.filter((u) => u.project === p.id).map((u) => u.block))],
    };
    const rows = [...new Set(action.units.map((u) => u.floor))].map((f) => ({ floor: f, units: [] }));
    const problems = planProblems({ block, rows, numbering: "", currency: action.currency, facade: action.facade, parkingPerUnit: 0, parkingExtra: 0, parkingTemplate: "", parkingLevel: "" }, { units: action.units, parkings: action.parkings }, existing);
    if (problems.length) throw Error(problems[0]);
    let no = Math.max(0, ...units.filter((u) => u.project === p.id).map((u) => u.no));
    const created: Unit[] = action.units.map((u, i) => {
      no++;
      return { id: `${p.id}-${no}`, project: p.id, no, label: u.label.trim(), block, floor: u.floor, floorLabel: floorLabel(u.floor), type: u.type.trim(), gross: Math.round(u.gross * 10) / 10, net: Math.round(u.gross * 0.82), facade: action.facade.trim() || "—", corner: false, listPrice: r2(u.listPrice), currency: action.currency };
    });
    const byLabel = new Map(created.map((u) => [u.label, u.id]));
    const pks: Parking[] = action.parkings.map((x) => ({ id: `${p.id}:${block}:${x.code}`, project: p.id, block, code: x.code, level: x.level.trim() || "A definir", ...(x.unitLabel ? { unitId: byLabel.get(x.unitLabel) } : {}) }));
    next.unitsCustom = [...(s.unitsCustom ?? []), ...created];
    next.parkingsCustom = [...(s.parkingsCustom ?? []), ...pks];
    entity = p.id; project = p.id;
    after = `${created.length} unidades · ${pks.length} cocheras`;
    message = `Torre ${block} creada: ${created.length} unidades y ${pks.length} cocheras`;
  } else if (action.type === "unit-archive") {
    const u = unitById(action.id);
    if (!u) throw Error("Unidad no encontrada.");
    if (unitTaken(s, u.id) || activeReservation(s, u.id) || reservationsOf(s).some((r) => r.unitId === u.id && r.status === "Convertida en venta"))
      throw Error("Una unidad reservada, en firma, vendida o con ventas anteriores no se archiva.");
    if (action.reason.trim().length < 3) throw Error("Indique el motivo del archivo.");
    next.unitEdits = { ...(s.unitEdits ?? {}), [u.id]: { ...(s.unitEdits?.[u.id] ?? {}), archived: true } };
    const edits = { ...(s.parkingEdits ?? {}) };
    for (const pk of unitParkings(s, u.id)) edits[pk.id] = { ...(edits[pk.id] ?? {}), unitId: null };
    next.parkingEdits = edits;
    entity = u.id; project = u.project; auditUnit = u.id; reason = action.reason.trim();
    before = "Activa"; after = "Archivada";
    message = `Unidad ${u.label} archivada (conserva su historial)`;
  } else if (action.type === "inventory-settings") {
    const h = action.settings.reservationHours;
    if (!Number.isInteger(h) || h < 1 || h > 24 * 60) throw Error("La duración de la reserva va de 1 hora a 60 días.");
    if (action.settings.parkingIndependentSale && !PARKING_SALE_FLOW_READY)
      throw Error("La venta independiente de cocheras sigue deshabilitada: falta confirmar la política de la empresa y completar su flujo de venta.");
    const prev = inventorySettingsOf(s);
    next.inventorySettings = { reservationHours: h, parkingIndependentSale: !!action.settings.parkingIndependentSale };
    before = `${prev.reservationHours} h · cocheras independientes ${prev.parkingIndependentSale ? "sí" : "no"}`;
    after = `${h} h · cocheras independientes ${action.settings.parkingIndependentSale ? "sí" : "no"}`;
    message = "Políticas de inventario actualizadas";
  } else if (action.type === "contract") {
    const c = action.record,
      p = projects.find((p) => p.id === c.project);
    const u = unitById(c.id);
    if (!p || !u || u.project !== p.id || unitTaken(s, c.id))
      throw Error("La unidad está vendida o no es válida.");
    if (p.status !== "Activo")
      throw Error("Solo se pueden registrar ventas en proyectos activos.");
    scopeCheck(p.id);
    // Venta firmada directa: solo un responsable y con confirmación expresa. El circuito normal es borrador → aprobación → firma.
    const signedNow = !action.status;
    if (signedNow && actor && !actor.manager)
      throw Error("Solo un responsable puede registrar una venta ya firmada. Guárdela como borrador y envíela a aprobación.");
    if (signedNow && actor && !action.confirmSigned)
      throw Error("Confirme expresamente que el contrato ya fue firmado por ambas partes.");
    if (action.status === "Pendiente de firma" && actor && !actor.manager)
      throw Error("Un contrato pasa a firma después de ser aprobado por un responsable.");
    const saleCur = curOf(c);
    const dev = dealDeviation(s, c.id, c.price, saleCur);
    const pol = salesPolicyOf(s);
    if (actor && dev !== null && Math.abs(dev) * 100 > pol.warnPct && !action.priceConfirmed)
      throw Error(`El precio difiere ${pct(dev)} del precio de lista. Revise el monto o confirme que es un precio especial acordado.`);
    // Unidad reservada: solo se vende desde su reserva (mismo cliente y condiciones); todo en una sola operación
    const resv = activeReservation(s, c.id);
    if (resv && action.reservationId !== resv.id)
      throw Error(`La unidad tiene la reserva ${resv.id} de ${resv.customer.name}; conviértala en venta desde la reserva o cancélela primero.`);
    if (action.reservationId && !resv) throw Error("La reserva indicada ya no está activa para esta unidad.");
    // Reserva vencida: la unidad sigue bloqueada (no se vende dos veces ni por error); primero se extiende o se libera.
    if (resv && reservationStatus(resv) === "Vencida")
      throw Error(`La reserva ${resv.id} venció el ${fmtDateTime(resv.expiresAt)}: extiéndala para vender a ese cliente o libérela antes de vender a otro.`);
    if (actor && resv && resv.price !== undefined && (resv.currency !== saleCur || toKurus(resv.price) !== toKurus(c.price)) && !action.priceReason?.trim())
      throw Error(`El precio acordado en la reserva ${resv.id} era ${moneyOf(resv.currency, resv.price)}: indique el motivo del cambio (lo revisa el responsable que aprueba).`);
    if (resv) {
      putReservation({ ...resv, status: "Convertida en venta", closedAt: DEMO_NOW, closedBy: actor?.name ?? "Sistema", history: [...resv.history, { at: DEMO_NOW, by: actor?.name ?? "Sistema", action: "Convertida en venta", detail: action.status ? `contrato en ${action.status.toLowerCase()}` : "contrato activo" }] });
    }
    next.contractParkings = { ...(s.contractParkings ?? {}), [c.id]: resv ? resv.parkings : unitParkings(s, c.id).map((x) => x.id) };
    auditUnit = c.id;
    if (c.currency !== undefined && !CURRENCIES.includes(c.currency))
      throw Error("Moneda del contrato no válida (USD o PYG).");
    const expected = c.depositExpected ?? c.deposit;
    const cashSale = !!c.plan && c.plan.count === 0;
    if (
      ![c.price, c.deposit, c.installment, expected].every(Number.isFinite) ||
      c.id.split("-")[0] !== c.project ||
      c.paidMonths !== 0 ||
      !c.name.trim() ||
      c.price <= 0 ||
      c.deposit < 0 ||
      toKurus(c.deposit) > toKurus(expected) ||
      (cashSale ? toKurus(expected) > toKurus(c.price) : toKurus(expected) >= toKurus(c.price))
    )
      throw Error("El precio del contrato y las cuotas no coinciden.");
    let record: Customer = c;
    if (c.plan) {
      // Esnek plan: peşinat parçaları + ara ödemeler + taksitler kuruşu kuruşuna bedele eşit olmalı.
      const sch = buildSchedule(c.price, c.plan, saleCur);
      if (toKurus(sch.depositTotal) !== toKurus(expected))
        throw Error(
          "La suma de las partes del anticipo debe ser igual al anticipo pactado.",
        );
      record = {
        ...c,
        depositExpected: sch.depositTotal,
        installment: sch.installment,
        depositDue: c.plan.deposits[0]?.due,
      };
    } else if (Math.abs(expected + 36 * c.installment - c.price) > 0.01)
      throw Error("El precio del contrato y las cuotas no coinciden.");
    const draft = !signedNow;
    const status: ContractStatus = draft ? action.status! : "Activo";
    // Cliente: ficha existente, o ficha nueva con los datos de la reserva / del formulario (mismo documento = misma ficha).
    let clientId = action.clientId;
    if (clientId) {
      if (!clientsNow().some((x) => x.id === clientId)) throw Error("Cliente no encontrado.");
    } else {
      clientId = newClient(
        { name: c.name, ...(resv ? { doc: resv.customer.doc, phone: resv.customer.phone, email: resv.customer.email } : {}), ...(action.client ?? {}) },
        { confirm: true, reuseByDoc: true },
      ).id;
    }
    linkClient(c.id, clientId);
    if (action.quoteId) {
      const qt = quotesOf(s).find((x) => x.id === action.quoteId);
      if (!qt || qt.unitId !== c.id) throw Error("La cotización no corresponde a esta unidad.");
      next.quotes = quotesOf(s).map((x) => (x.id === qt.id ? { ...x, status: "Convertida" as const, closed: { at: DEMO_NOW, by: who, reason: `Contrato ${contractNumber(c.id)}` } } : x));
    }
    workflow(c.id, {
      seller: resv?.seller.name ?? who,
      ...(resv?.seller.id ?? actor?.id ? { sellerId: resv?.seller.id ?? actor?.id } : {}),
      deviation: dev,
      ...(action.priceReason?.trim() ? { priceReason: action.priceReason.trim() } : {}),
      ...(action.terms?.trim() ? { terms: action.terms.trim() } : {}),
      ...(action.notes?.trim() ? { notes: action.notes.trim() } : {}),
      ...(action.quoteId ? { quoteId: action.quoteId } : {}),
      ...(resv ? { reservationId: resv.id } : {}),
      ...(status === "Pendiente de firma" || signedNow ? { approvedBy: who, approvedAt: DEMO_NOW } : {}),
    });
    if (draft) record = { ...record, deposit: 0, depositDate: undefined };
    if (draft) next.drafts = [...(s.drafts ?? []), record];
    else next.contracts = [...s.contracts, record];
    next.reserved = s.reserved.filter((k) => k !== c.id);
    next.contractMeta = {
      ...s.contractMeta,
      [c.id]: {
        status,
        created: SNAPSHOT,
        signedAt: draft ? undefined : SNAPSHOT,
        history: [
          {
            date: SNAPSHOT,
            status,
            note: draft
              ? status === "Pendiente de aprobación"
                ? `Borrador creado y enviado a aprobación por ${who}`
                : `Borrador de contrato creado por ${who}`
              : `Contrato firmado y activado (registrado por ${who})`,
          },
        ],
      },
    };
    if (!draft)
      next.contractSnapshots = {
        ...(s.contractSnapshots ?? {}),
        [c.id]: snapshotFor(record, record.plan ? buildSchedule(record.price, record.plan).rows.map((r) => ({ label: r.label, due: r.due, amount: r.amount })) : [], record.depositExpected ?? record.deposit),
      };
    entity = c.id;
    project = c.project;
    const n2 = c.plan ? c.plan.count + c.plan.interim.length : 36;
    message = draft
      ? status === "Pendiente de aprobación"
        ? "Borrador enviado a aprobación; unidad bloqueada"
        : "Borrador guardado; unidad bloqueada"
      : `Venta registrada; ${n2} vencimientos generados`;
  } else if (action.type === "client-create") {
    const cl = newClient(action.client, { confirm: action.confirmDuplicate });
    entity = cl.id;
    message = `Cliente ${cl.id} · ${cl.name} creado`;
  } else if (action.type === "client-update") {
    const list = clientsNow();
    const cl = list.find((x) => x.id === action.id);
    if (!cl) throw Error("Cliente no encontrado.");
    const allowed = ["kind", "name", "doc", "phone", "whatsapp", "email", "address", "seller", "sellerId", "notes"] as const;
    const patch: Partial<Client> = {};
    for (const k of allowed) if (k in action.patch) (patch as Record<string, unknown>)[k] = typeof action.patch[k] === "string" ? (action.patch[k] as string).trim() : action.patch[k];
    if (patch.name !== undefined && patch.name.length < 2) throw Error("El nombre es obligatorio.");
    if (patch.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email)) throw Error("Correo electrónico no válido.");
    if (patch.doc && list.some((x) => x.id !== cl.id && x.doc && docKey(x.doc) === docKey(patch.doc!)))
      throw Error("Otra ficha ya tiene ese documento. Revise si es la misma persona.");
    const upd: Client = { ...cl, ...patch, updated: SNAPSHOT, migrated: false };
    next.clients = list.map((x) => (x.id === cl.id ? upd : x));
    entity = cl.id;
    before = cl.name;
    after = upd.name;
    message = `Ficha de ${upd.name} actualizada (los contratos firmados conservan su comprador)`;
  } else if (action.type === "client-note") {
    const list = clientsNow();
    const cl = list.find((x) => x.id === action.id);
    if (!cl) throw Error("Cliente no encontrado.");
    if (!action.text.trim()) throw Error("Escriba la nota.");
    next.clients = list.map((x) => (x.id === cl.id ? { ...x, updated: SNAPSHOT, interactions: [{ at: DEMO_NOW, by: who, text: action.text.trim(), kind: action.kind ?? "Nota" }, ...x.interactions] } : x));
    entity = cl.id;
    message = "Nota agregada a la ficha del cliente";
  } else if (action.type === "lead-create") {
    const l = action.lead;
    if (!l.name?.trim() || l.name.trim().length < 2) throw Error("Indique el nombre del interesado.");
    if (!projects.some((x) => x.id === l.project)) throw Error("Proyecto no válido.");
    scopeCheck(l.project);
    if (!CURRENCIES.includes(l.currency)) throw Error("Moneda no válida.");
    if (l.budget !== undefined && (!Number.isFinite(l.budget) || l.budget < 0)) throw Error("Presupuesto no válido.");
    if (l.nextContact && !isoDay(l.nextContact)) throw Error("Fecha del próximo contacto no válida.");
    const leads = leadsOf(s);
    const rec: Lead = {
      ...l,
      id: nextId("INT", leads.map((x) => x.id), 3),
      name: l.name.trim(),
      notes: l.notes?.trim() ?? "",
      lastContact: l.lastContact && isoDay(l.lastContact) ? l.lastContact : SNAPSHOT,
      seller: opt(l.seller) ?? who,
      ...(actor?.id ? { sellerId: actor.id } : {}),
      status: "Abierta",
      created: SNAPSHOT,
      history: l.notes?.trim() ? [{ at: DEMO_NOW, by: who, text: l.notes.trim(), kind: "Nota" }] : [],
    };
    next.leads = [...leads, rec];
    entity = rec.id;
    project = rec.project;
    message = `Interesado ${rec.id} · ${rec.name} registrado`;
  } else if (action.type === "lead-note" || action.type === "lead-close" || action.type === "lead-convert") {
    const leads = leadsOf(s);
    const l = leads.find((x) => x.id === action.id);
    if (!l) throw Error("Interesado no encontrado.");
    scopeCheck(l.project);
    if (l.status !== "Abierta" && action.type !== "lead-note") throw Error("Esta consulta ya está cerrada.");
    let upd: Lead = l;
    if (action.type === "lead-note") {
      if (!action.text.trim()) throw Error("Escriba la nota del contacto.");
      if (action.nextContact && !isoDay(action.nextContact)) throw Error("Fecha del próximo contacto no válida.");
      upd = { ...l, lastContact: SNAPSHOT, ...(action.nextContact !== undefined ? { nextContact: action.nextContact || undefined } : {}), history: [{ at: DEMO_NOW, by: who, text: action.text.trim(), kind: action.kind ?? "Nota" }, ...l.history] };
      message = "Contacto registrado";
    } else if (action.type === "lead-close") {
      if (!action.reason.trim()) throw Error("Indique el motivo del cierre.");
      upd = { ...l, status: "Perdida", lostReason: action.reason.trim(), nextContact: undefined, history: [{ at: DEMO_NOW, by: who, text: `Cerrada sin venta · ${action.reason.trim()}`, kind: "Nota" }, ...l.history] };
      reason = action.reason.trim();
      message = `Consulta ${l.id} cerrada sin venta`;
    } else {
      const cl = action.clientId
        ? clientsNow().find((x) => x.id === action.clientId)
        : newClient({ name: l.name, phone: l.phone, email: l.email, seller: l.seller, sellerId: l.sellerId, notes: l.notes, ...(action.client ?? {}) }, { confirm: action.confirmDuplicate });
      if (!cl) throw Error("Cliente no encontrado.");
      upd = { ...l, status: "Convertida", clientId: cl.id, history: [{ at: DEMO_NOW, by: who, text: `Convertido en cliente ${cl.id}`, kind: "Nota" }, ...l.history] };
      const list = next.clients ?? clientsOf(s);
      next.clients = list.map((x) => (x.id === cl.id ? { ...x, interactions: [...l.history, ...x.interactions] } : x));
      entity = cl.id;
      message = `${l.name} ahora es cliente (${cl.id})`;
    }
    next.leads = leads.map((x) => (x.id === l.id ? upd : x));
    entity ||= l.id;
    project = l.project;
  } else if (action.type === "quote-create") {
    const q = action.quote;
    const u = unitById(q.unitId);
    const pr = u ? projects.find((x) => x.id === u.project) : undefined;
    if (!u || !pr) throw Error("Unidad no válida.");
    scopeCheck(pr.id);
    if (unitTaken(s, u.id)) throw Error("La unidad ya está vendida o tiene un contrato en curso.");
    if (q.clientId ? !clientsNow().some((x) => x.id === q.clientId) : !action.client) throw Error("Elija el cliente de la cotización.");
    if (!CURRENCIES.includes(q.currency)) throw Error("Moneda no válida.");
    buildSchedule(q.price, q.plan, q.currency);
    const dev = dealDeviation(s, u.id, q.price, q.currency);
    const pol = salesPolicyOf(s);
    if (actor && dev !== null && Math.abs(dev) * 100 > pol.warnPct && !action.priceConfirmed)
      throw Error(`El precio difiere ${pct(dev)} del precio de lista. Revise el monto o confirme que es un precio especial acordado.`);
    const needsApproval = dev === null || Math.abs(dev) * 100 > pol.managerPct;
    const validUntil = q.validUntil && isoDay(q.validUntil) ? q.validUntil : plusDays(SNAPSHOT, pol.quoteDays);
    if (validUntil < SNAPSHOT) throw Error("La validez de la cotización no puede ser anterior a hoy.");
    const quotes = quotesOf(s);
    const clientId = q.clientId ?? newClient(action.client!, { confirm: action.confirmDuplicate }).id;
    const rec: Quote = {
      id: nextId("COT", quotes.map((x) => x.id)),
      clientId,
      ...(q.leadId ? { leadId: q.leadId } : {}),
      project: u.project,
      unitId: u.id,
      parkings: q.parkings ?? unitParkings(s, u.id).map((x) => x.id),
      currency: q.currency,
      listPrice: u.listPrice,
      listCurrency: (u.currency ?? "USD") as Currency,
      price: r2(q.price),
      plan: q.plan,
      validUntil,
      notes: q.notes?.trim() ?? "",
      seller: who,
      ...(actor?.id ? { sellerId: actor.id } : {}),
      created: SNAPSHOT,
      status: needsApproval && !isMgr ? "Pendiente de aprobación" : "Vigente",
      deviation: dev ?? 0,
      ...(needsApproval && isMgr ? { approval: { by: who, at: DEMO_NOW } } : {}),
    };
    next.quotes = [...quotes, rec];
    entity = rec.id;
    project = rec.project;
    auditUnit = u.id;
    message = rec.status === "Vigente" ? `Cotización ${rec.id} creada (no reserva la unidad)` : `Cotización ${rec.id} enviada a aprobación por el precio`;
  } else if (action.type === "quote-approve" || action.type === "quote-cancel") {
    const quotes = quotesOf(s);
    const q = quotes.find((x) => x.id === action.id);
    if (!q) throw Error("Cotización no encontrada.");
    scopeCheck(q.project);
    if (action.type === "quote-approve") {
      needMgr("Aprobar el precio de una cotización");
      if (q.status !== "Pendiente de aprobación") throw Error("La cotización no está pendiente de aprobación.");
      next.quotes = quotes.map((x) => (x.id === q.id ? { ...x, status: "Vigente" as const, approval: { by: who, at: DEMO_NOW } } : x));
      message = `Cotización ${q.id} aprobada`;
    } else {
      if (!action.reason.trim()) throw Error("Indique el motivo.");
      if (q.status === "Convertida" || q.status === "Anulada") throw Error("La cotización ya está cerrada.");
      next.quotes = quotes.map((x) => (x.id === q.id ? { ...x, status: "Anulada" as const, closed: { at: DEMO_NOW, by: who, reason: action.reason.trim() } } : x));
      reason = action.reason.trim();
      message = `Cotización ${q.id} anulada`;
    }
    entity = q.id;
    project = q.project;
    auditUnit = q.unitId;
  } else if (action.type === "adenda-create") {
    const c = activeContract(action.contractId);
    if (!action.reason.trim()) throw Error("Indique el motivo de la adenda.");
    if ((s.adendas ?? []).some((a) => a.contractId === c.id && a.status === "Pendiente de aprobación" && a.type === action.adendaType))
      throw Error("Ya hay una adenda del mismo tipo pendiente de aprobación para este contrato.");
    const cur = curOf(c);
    const ch = action.change;
    const rows = allCurrencies(() => installmentList(s).filter((i) => i.customerId === c.id));
    const paidOn = (iid: string) => activeReceipts(s).some((r) => r.installmentId === iid);
    let bText = "", aText = "";
    const change: Adenda["change"] = {};
    if (action.adendaType === "Comprador") {
      const name = ch.name?.trim();
      if (!name || name === c.name) throw Error("Indique el nuevo comprador.");
      change.name = name;
      bText = c.name;
      aText = name;
    } else if (action.adendaType === "Vencimientos") {
      const dues = Object.entries(ch.dues ?? {});
      if (!dues.length) throw Error("Elija al menos una cuota.");
      for (const [iid, d] of dues) {
        const r = rows.find((x) => x.id === iid);
        if (!r || !outstanding(s, r)) throw Error("Solo se reprograman cuotas del contrato con saldo pendiente.");
        if (!isoDay(d) || d < SNAPSHOT) throw Error("El nuevo vencimiento no puede ser anterior a la fecha de corte.");
      }
      change.dues = ch.dues;
      bText = dues.map(([iid]) => `${rows.find((x) => x.id === iid)!.label ?? "Cuota"} ${rows.find((x) => x.id === iid)!.due}`).join(" · ");
      aText = dues.map(([iid, d]) => `${rows.find((x) => x.id === iid)!.label ?? "Cuota"} ${d}`).join(" · ");
    } else if (action.adendaType === "Cocheras") {
      const ids = ch.parkings ?? [];
      const current = (s.contractParkings ?? {})[c.id] ?? [];
      for (const pid of ids) {
        const pk = parkingsOf(s).find((x) => x.id === pid);
        if (!pk || pk.archived || pk.project !== c.project) throw Error("Cochera no válida para este proyecto.");
        if (!current.includes(pid) && parkingHeld(s, pid)) throw Error(`La cochera ${pk.code} está comprometida con otra operación.`);
      }
      change.parkings = ids;
      const code = (x: string) => parkingsOf(s).find((p) => p.id === x)?.code ?? x;
      bText = current.map(code).join(", ") || "sin cochera";
      aText = ids.map(code).join(", ") || "sin cochera";
    } else if (action.adendaType === "Condiciones") {
      if (!ch.terms?.trim()) throw Error("Escriba las condiciones nuevas.");
      change.terms = ch.terms.trim();
      bText = (s.contractWorkflow?.[c.id]?.terms ?? "Condiciones del contrato firmado").slice(0, 200);
      aText = change.terms.slice(0, 200);
    } else {
      // Plan de pagos / Precio y plan: se reemplazan cuotas sin cobros; lo cobrado y las cuotas con cobros no cambian.
      const replace = ch.replace ?? [];
      if (!replace.length) throw Error("Elija las cuotas sin cobros que se reemplazan.");
      for (const iid of replace) {
        const r = rows.find((x) => x.id === iid);
        if (!r) throw Error("La cuota no pertenece al contrato.");
        if (paidOn(iid)) throw Error(`${r.label ?? "La cuota"} tiene cobros registrados: no se puede reemplazar.`);
      }
      const newRows = (ch.rows ?? []).map((r, k) => ({ ...r, amount: r2(r.amount), label: r.label?.trim() || `Cuota reprogramada ${k + 1}` }));
      if (!newRows.length) throw Error("El plan nuevo necesita al menos una cuota.");
      if (newRows.some((r) => !(r.amount > 0) || !isoDay(r.due) || r.due < SNAPSHOT)) throw Error("Cada cuota nueva necesita monto positivo y fecha desde hoy.");
      if (cur === "PYG" && newRows.some((r) => !Number.isInteger(r.amount))) throw Error("En guaraníes los montos no llevan decimales.");
      const newPrice = action.adendaType === "Precio y plan" ? r2(ch.price ?? NaN) : c.price;
      if (!(newPrice > 0)) throw Error("Indique el nuevo precio del contrato.");
      if (action.adendaType === "Precio y plan" && toKurus(newPrice) === toKurus(c.price)) throw Error("El precio nuevo es igual al actual; use una adenda de plan de pagos.");
      const R = rows.reduce((a, r) => a + toKurus(r.amount), 0);
      const nonRow = toKurus(c.price) - R;
      const kept = R - rows.filter((r) => replace.includes(r.id)).reduce((a, r) => a + toKurus(r.amount), 0);
      const need = toKurus(newPrice) - nonRow - kept;
      const got = newRows.reduce((a, r) => a + toKurus(r.amount), 0);
      if (got !== need)
        throw Error(got < need ? `El plan nuevo no cubre el saldo: faltan ${moneyOf(cur, (need - got) / 100)}.` : `El plan nuevo supera el saldo en ${moneyOf(cur, (got - need) / 100)}.`);
      const n = Object.keys(s.restructures ?? {}).length + (s.adendas ?? []).length + 1;
      change.replace = replace;
      change.rows = newRows.map((r, k) => ({ id: `${c.id}-R${n}-${k + 1}`, due: r.due, amount: r.amount, label: r.label }));
      if (action.adendaType === "Precio y plan") change.price = newPrice;
      bText = `${action.adendaType === "Precio y plan" ? `Precio ${moneyOf(cur, c.price)} · ` : ""}${replace.length} cuota(s) sin cobros por ${moneyOf(cur, (R - kept) / 100)}`;
      aText = `${action.adendaType === "Precio y plan" ? `Precio ${moneyOf(cur, newPrice)} · ` : ""}${newRows.length} cuota(s) por ${moneyOf(cur, got / 100)}`;
    }
    const ad: Adenda = {
      id: nextId("ADD", (s.adendas ?? []).map((a) => a.id)),
      contractId: c.id,
      type: action.adendaType,
      reason: action.reason.trim(),
      before: bText,
      after: aText,
      change,
      requestedBy: who,
      requestedAt: DEMO_NOW,
      status: "Pendiente de aprobación",
    };
    next.adendas = [...(s.adendas ?? []), ad];
    entity = c.id;
    project = c.project;
    auditUnit = c.id;
    before = bText;
    after = aText;
    reason = ad.reason;
    message = `Adenda ${ad.id} (${ad.type.toLowerCase()}) enviada a aprobación`;
  } else if (action.type === "adenda-decide") {
    const ad = (s.adendas ?? []).find((a) => a.id === action.id);
    if (!ad || ad.status !== "Pendiente de aprobación") throw Error("La adenda no está pendiente de aprobación.");
    const c = activeContract(ad.contractId);
    needMgr("Aprobar una adenda");
    if (!action.approve && !action.note?.trim()) throw Error("Indique el motivo del rechazo.");
    const decided: Adenda = { ...ad, status: action.approve ? "Aprobada" : "Rechazada", decidedBy: who, decidedAt: DEMO_NOW, ...(action.note?.trim() ? { decisionNote: action.note.trim() } : {}), ...(action.document?.trim() ? { document: action.document.trim() } : {}) };
    if (action.approve) {
      ensureSnapshot(c.id);
      const ch = ad.change;
      if (ad.type === "Comprador" && ch.name) {
        const prev = s.customerEdits[c.id] ?? { name: c.name, phone: "", email: "", owner: "", note: "" };
        next.customerEdits = { ...s.customerEdits, [c.id]: { ...prev, name: ch.name } };
        linkClient(c.id, newClient({ name: ch.name }, { confirm: true }).id);
      }
      if (ad.type === "Vencimientos" && ch.dues) {
        const rows = allCurrencies(() => installmentList(s).filter((i) => i.customerId === c.id));
        for (const iid of Object.keys(ch.dues)) {
          const r = rows.find((x) => x.id === iid);
          if (!r || !outstanding(s, r)) throw Error("Una de las cuotas ya fue cobrada: la adenda debe rehacerse.");
        }
        next.dueEdits = { ...s.dueEdits, ...ch.dues };
      }
      if (ad.type === "Cocheras" && ch.parkings) next.contractParkings = { ...(s.contractParkings ?? {}), [c.id]: ch.parkings };
      if (ad.type === "Condiciones" && ch.terms) workflow(c.id, { terms: ch.terms });
      if ((ad.type === "Plan de pagos" || ad.type === "Precio y plan") && ch.replace && ch.rows) {
        if (ch.replace.some((iid) => activeReceipts(s).some((r) => r.installmentId === iid)))
          throw Error("Una de las cuotas reemplazadas ya tiene cobros: la adenda debe rehacerse.");
        const old = s.restructures?.[c.id] ?? { replace: [], rows: [] };
        next.restructures = {
          ...(s.restructures ?? {}),
          [c.id]: { replace: [...old.replace, ...ch.replace.filter((x) => !old.rows.some((r) => r.id === x))], rows: [...old.rows.filter((r) => !ch.replace!.includes(r.id)), ...ch.rows] },
        };
        if (ch.price !== undefined) next.contractEdits = { ...(s.contractEdits ?? {}), [c.id]: { ...(s.contractEdits?.[c.id] ?? {}), price: ch.price } };
      }
      const m = s.contractMeta[c.id] ?? { status: "Activo" as const, created: contractSignedAt(s, c), signedAt: contractSignedAt(s, c), history: [] };
      next.contractMeta = { ...(next.contractMeta ?? s.contractMeta), [c.id]: { ...m, history: [...m.history, { date: SNAPSHOT, status: "Adenda", note: `${ad.id} · ${ad.type}: ${ad.before} → ${ad.after}` }] } };
    }
    next.adendas = (s.adendas ?? []).map((a) => (a.id === ad.id ? decided : a));
    entity = c.id;
    project = c.project;
    auditUnit = c.id;
    before = ad.before;
    after = ad.after;
    reason = action.note?.trim() || ad.reason;
    message = action.approve ? `Adenda ${ad.id} aprobada y aplicada` : `Adenda ${ad.id} rechazada`;
  } else if (action.type === "rescission-create") {
    const c = activeContract(action.contractId);
    if (!action.reason.trim()) throw Error("Indique el motivo de la rescisión.");
    if (rescissionsOf(s).some((r) => r.contractId === c.id && r.status !== "Rechazada" && r.status !== "Cerrada"))
      throw Error("Este contrato ya tiene una rescisión en curso.");
    const acc = contractMoney(s, c.id)!;
    const list = rescissionsOf(s);
    const rec: Rescission = {
      id: nextId("RSC", list.map((x) => x.id)),
      contractId: c.id,
      project: c.project,
      reason: action.reason.trim(),
      requestedBy: who,
      requestedAt: DEMO_NOW,
      status: "Pendiente de aprobación",
      snapshot: {
        buyer: c.name,
        unit: c.unit,
        currency: curOf(c),
        price: c.price,
        collected: acc.collected,
        balance: acc.balance,
        parkings: contractParkingCodes(s, c.id),
        delivered: isDelivered(s.aftersales ?? seedAftersales, c.id),
      },
    };
    next.rescissions = [...list, rec];
    entity = c.id;
    project = c.project;
    auditUnit = c.id;
    reason = rec.reason;
    message = `Rescisión ${rec.id} solicitada; el contrato sigue vigente hasta la aprobación`;
  } else if (action.type === "rescission-decide") {
    const list = rescissionsOf(s);
    const r = list.find((x) => x.id === action.id);
    if (!r || r.status !== "Pendiente de aprobación") throw Error("La rescisión no está pendiente de aprobación.");
    scopeCheck(r.project);
    needMgr("Aprobar una rescisión");
    if (!action.note.trim()) throw Error("Indique la decisión y sus condiciones.");
    const status = !action.approve ? "Rechazada" : r.snapshot.collected > 0 ? "Aprobada · devolución pendiente" : "Cerrada";
    next.rescissions = list.map((x) => (x.id === r.id ? { ...x, status, decidedBy: who, decidedAt: DEMO_NOW, decisionNote: action.note.trim(), ...(status === "Cerrada" ? { closedAt: DEMO_NOW } : {}) } : x));
    if (action.approve) {
      const m = s.contractMeta[r.contractId] ?? { status: "Activo" as const, created: SNAPSHOT, signedAt: SNAPSHOT, history: [] };
      next.contractMeta = { ...s.contractMeta, [r.contractId]: { ...m, history: [...m.history, { date: SNAPSHOT, status: "Rescindido", note: `${r.id} · ${action.note.trim()}` }] } };
      ensureSnapshot(r.contractId);
    }
    entity = r.contractId;
    project = r.project;
    auditUnit = r.contractId;
    reason = action.note.trim();
    message = !action.approve
      ? `Rescisión ${r.id} rechazada; el contrato sigue vigente`
      : status === "Cerrada"
        ? `Contrato rescindido sin cobros; la unidad vuelve a estar disponible`
        : `Contrato rescindido; la unidad queda bloqueada hasta registrar la devolución`;
  } else if (action.type === "rescission-refund") {
    const list = rescissionsOf(s);
    const r = list.find((x) => x.id === action.id);
    if (!r || r.status !== "Aprobada · devolución pendiente") throw Error("No hay una devolución pendiente para esta rescisión.");
    scopeCheck(r.project);
    if (!Number.isFinite(action.amount) || action.amount < 0 || toKurus(action.amount) > toKurus(r.snapshot.collected))
      throw Error(`La devolución debe estar entre 0 y lo cobrado (${moneyOf(r.snapshot.currency, r.snapshot.collected)}).`);
    if (r.snapshot.currency === "PYG" && !Number.isInteger(action.amount)) throw Error("En guaraníes los montos no llevan decimales.");
    if (!isoDay(action.date) || action.date > SNAPSHOT) throw Error("La fecha de la devolución no puede ser futura.");
    if (!action.reference.trim()) throw Error("Indique el comprobante o el acta de la devolución.");
    const refAcc = useAccount(action.account, r.snapshot.currency);
    if (action.amount > 0) needFunds(refAcc, action.amount, action.date);
    next.rescissions = list.map((x) => (x.id === r.id ? { ...x, status: "Cerrada" as const, closedAt: DEMO_NOW, refund: { amount: r2(action.amount), date: action.date, reference: action.reference.trim(), by: who, account: refAcc.id } } : x));
    entity = r.contractId;
    project = r.project;
    auditUnit = r.contractId;
    message = `Devolución registrada (${moneyOf(r.snapshot.currency, action.amount)}); la unidad vuelve a estar disponible`;
  } else if (action.type === "payment") {
    const c = activeContract(action.contractId);
    const cur = curOf(c);
    const amount = r2(action.amount);
    if (!Number.isFinite(action.amount) || amount <= 0) throw Error("Indique el monto cobrado.");
    if (cur === "PYG" && !Number.isInteger(action.amount)) throw Error("En guaraníes los montos no llevan decimales.");
    if (!isoDay(action.date) || action.date > SNAPSHOT) throw Error("La fecha del cobro no puede ser futura.");
    if (!(PAY_METHODS as readonly string[]).includes(action.method)) throw Error("Medio de pago no válido.");
    const payAcc = useAccount(action.account, cur);
    const ref = action.reference.trim();
    if (!ref && action.method !== "Efectivo") throw Error("Indique el número de comprobante o referencia del pago.");
    const pays = paymentsOf(s);
    const dup = pays.find((p) => !p.reversal && p.contractId === c.id && ref && p.reference.toLocaleLowerCase("es") === ref.toLocaleLowerCase("es"));
    if (dup) throw Error(`Este comprobante ya fue registrado en el cobro ${dup.id}.`);
    if (ref && activeReceipts(s).some((r) => r.installmentId.startsWith(c.id + "-") && r.reference.toLocaleLowerCase("es") === ref.toLocaleLowerCase("es")))
      throw Error("Este comprobante ya fue registrado para este contrato.");
    const items = openItems(s, c.id);
    const debt = r2(items.reduce((a, i) => a + i.remaining, 0));
    if (toKurus(amount) > toKurus(debt))
      throw Error(`El cobro supera la deuda total del contrato (${moneyOf(cur, debt)}). El excedente no se registra hasta que la empresa defina su política de anticipos de clientes.`);
    const lines = allocate(items, amount, action.lines).map((l) => ({
      ...l,
      remainingAfter: r2(items.filter((i) => i.target === l.target).reduce((a, i) => a + i.remaining, 0) - l.amount),
    }));
    const balanceAfter = r2((contractMoney(s, c.id)?.balance ?? debt) - amount);
    const pid = nextPaymentId(pays);
    const finalRef = ref || `${pid}-EF`;
    let rs = [...s.receipts];
    for (const l of lines.filter((x) => x.target !== "deposit"))
      rs = [...rs, { id: nextReceiptId({ receipts: rs }), installmentId: l.target, amount: l.amount, date: action.date, method: action.method, reference: finalRef, paymentId: pid }];
    next.receipts = rs;
    const dep = lines.find((x) => x.target === "deposit");
    if (dep) {
      if (!s.contracts.some((x) => x.id === c.id)) throw Error("El anticipo de este contrato ya figura cobrado en la venta original.");
      next.contracts = s.contracts.map((v) => (v.id === c.id ? { ...v, deposit: r2(v.deposit + dep.amount) } : v));
      next.depositPayments = [...s.depositPayments, { id: `${pid}-ANT`, customerId: c.id, amount: dep.amount, date: action.date, paymentId: pid }];
    }
    next.payments = [...pays, { id: pid, contractId: c.id, project: c.project, currency: cur, amount, date: action.date, method: action.method, account: payAcc.id, reference: finalRef, ...(action.note?.trim() ? { note: action.note.trim() } : {}), mode: action.lines ? "manual" : "auto", lines, balanceAfter, by: who, at: DEMO_NOW }];
    entity = c.id;
    project = c.project;
    auditUnit = c.id;
    auditModule = "tahsilat";
    message = `Cobro ${pid} registrado: ${moneyOf(cur, amount)} en ${lines.length} partida(s)`;
  } else if (action.type === "payment-reverse") {
    const pays = paymentsOf(s);
    const p = pays.find((x) => x.id === action.id);
    if (!p) throw Error("Cobro no encontrado.");
    if (p.reversal) throw Error("Este cobro ya fue anulado.");
    scopeCheck(p.project);
    if (!action.reason.trim()) throw Error("Indique el motivo de la anulación.");
    const rev = { date: SNAPSHOT, reason: action.reason.trim() };
    next.receipts = s.receipts.map((r) => (r.paymentId === p.id && !r.reversal ? { ...r, reversal: rev } : r));
    const dep = s.depositPayments.find((d) => d.paymentId === p.id && !d.reversal);
    if (dep) {
      next.depositPayments = s.depositPayments.map((d) => (d.id === dep.id ? { ...d, reversal: rev } : d));
      next.contracts = s.contracts.map((v) => (v.id === p.contractId ? { ...v, deposit: r2(v.deposit - dep.amount) } : v));
    }
    next.payments = pays.map((x) => (x.id === p.id ? { ...x, reversal: { ...rev, by: who } } : x));
    entity = p.contractId;
    project = p.project;
    auditUnit = p.contractId;
    auditModule = "tahsilat";
    reason = rev.reason;
    message = `Cobro ${p.id} anulado (${moneyOf(p.currency, p.amount)}); los saldos se restablecieron y la caja registra la contrapartida`;
  } else if (action.type === "account-create") {
    const a = action.account;
    const list = accountsOf(s);
    if (!a.name?.trim()) throw Error("Indique el nombre de la cuenta.");
    if (list.some((x) => x.name.toLocaleLowerCase("es") === a.name.trim().toLocaleLowerCase("es"))) throw Error("Ya existe una cuenta con ese nombre.");
    if (!CURRENCIES.includes(a.currency)) throw Error("Moneda no válida.");
    if (!Number.isFinite(a.opening) || a.opening < 0) throw Error("El saldo de apertura no puede ser negativo.");
    if (a.currency === "PYG" && !Number.isInteger(a.opening)) throw Error("En guaraníes los montos no llevan decimales.");
    if (!isoDay(a.openingDate) || a.openingDate > SNAPSHOT) throw Error("Fecha de apertura no válida.");
    if (periodClosed(s, a.openingDate)) throw Error("La fecha de apertura cae en un período cerrado.");
    const n = Math.max(0, ...list.map((x) => Number(/^CTA-(\d+)$/.exec(x.id)?.[1] ?? 0))) + 1;
    const acc: CashAccount = { id: `CTA-${String(n).padStart(2, "0")}`, name: a.name.trim(), kind: a.kind === "Caja" ? "Caja" : "Banco", currency: a.currency, ...(a.bank?.trim() ? { bank: a.bank.trim() } : {}), ...(a.number?.trim() ? { number: a.number.trim() } : {}), opening: r2(a.opening), openingDate: a.openingDate, created: SNAPSHOT, by: who };
    next.accounts = [...list, acc];
    entity = acc.id;
    auditModule = "finans";
    message = `Cuenta ${acc.name} creada (${acc.currency})`;
  } else if (action.type === "account-update" || action.type === "account-archive" || action.type === "account-delete") {
    const list = accountsOf(s);
    const a = list.find((x) => x.id === action.id);
    if (!a) throw Error("Cuenta no encontrada.");
    const used = accountMovements(s, a.id).length > 0;
    if (action.type === "account-delete") {
      if (used) throw Error("La cuenta tiene movimientos: no se puede eliminar. Puede archivarla con saldo cero.");
      if (a.opening) throw Error("La cuenta tiene saldo de apertura: no se puede eliminar.");
      next.accounts = list.filter((x) => x.id !== a.id);
      message = `Cuenta ${a.name} eliminada`;
    } else if (action.type === "account-archive") {
      if (action.archived && accountBalance(s, a.id) !== 0) throw Error("Solo se archiva una cuenta con saldo cero (transfiera el saldo antes).");
      if (action.archived && a.isDefault) throw Error("Elija otra cuenta por defecto antes de archivar esta.");
      next.accounts = list.map((x) => (x.id === a.id ? { ...x, archived: action.archived } : x));
      message = action.archived ? `Cuenta ${a.name} archivada` : `Cuenta ${a.name} reactivada`;
    } else {
      const pt = action.patch;
      if (pt.name !== undefined && !pt.name.trim()) throw Error("Indique el nombre de la cuenta.");
      if ((pt.opening !== undefined && pt.opening !== a.opening) || (pt.openingDate !== undefined && pt.openingDate !== a.openingDate)) {
        if (used) throw Error("El saldo y la fecha de apertura no se modifican en una cuenta con movimientos: registre un ajuste o una transferencia.");
        if (pt.opening !== undefined && (!Number.isFinite(pt.opening) || pt.opening < 0)) throw Error("El saldo de apertura no puede ser negativo.");
      }
      before = `${a.name} · apertura ${moneyOf(a.currency, a.opening)}`;
      next.accounts = list.map((x) => (x.id === a.id ? { ...x, ...pt, ...(pt.name ? { name: pt.name.trim() } : {}) } : pt.isDefault && x.currency === a.currency ? { ...x, isDefault: false } : x));
      const na = next.accounts.find((x) => x.id === a.id)!;
      after = `${na.name} · apertura ${moneyOf(na.currency, na.opening)}`;
      message = `Cuenta ${na.name} actualizada`;
    }
    entity = a.id;
    auditModule = "finans";
  } else if (action.type === "cash-op") {
    const o = action.op;
    const from = useAccount(o.account, resolveAccount(s, o.account)?.currency ?? "USD");
    if (!["Transferencia", "Gasto bancario", "Otro ingreso", "Otro egreso", "Ajuste de arqueo"].includes(o.type)) throw Error("Tipo de operación no válido.");
    if (!Number.isFinite(o.amount) || o.amount <= 0) throw Error("Indique un monto positivo.");
    if (from.currency === "PYG" && !Number.isInteger(o.amount)) throw Error("En guaraníes los montos no llevan decimales.");
    if (!isoDay(o.date) || o.date > SNAPSHOT) throw Error("La fecha no puede ser futura.");
    if (o.date < from.openingDate) throw Error("La fecha es anterior a la apertura de la cuenta.");
    if (!o.description?.trim()) throw Error("Indique una descripción.");
    if (o.project && o.project !== "all") scopeCheck(o.project);
    let toAmount: number | undefined;
    if (o.type === "Transferencia") {
      const to = resolveAccount(s, o.toAccount);
      if (!to || to.archived) throw Error("Elija la cuenta de destino.");
      if (to.id === from.id) throw Error("La cuenta de destino debe ser distinta.");
      if (to.currency === from.currency) toAmount = r2(o.amount);
      else {
        if (!Number.isFinite(o.toAmount) || !(o.toAmount! > 0)) throw Error(`Transferencia entre monedas: indique el monto acreditado en ${to.currency} (el tipo de cambio aplicado queda registrado).`);
        if (to.currency === "PYG" && !Number.isInteger(o.toAmount)) throw Error("En guaraníes los montos no llevan decimales.");
        toAmount = r2(o.toAmount!);
      }
    }
    const fee = o.type === "Transferencia" && o.fee ? r2(o.fee) : 0;
    if (fee < 0 || !Number.isFinite(fee)) throw Error("Comisión no válida.");
    if (from.currency === "PYG" && !Number.isInteger(fee)) throw Error("En guaraníes los montos no llevan decimales.");
    const outgoing = o.type === "Transferencia" || o.type === "Gasto bancario" || o.type === "Otro egreso" || (o.type === "Ajuste de arqueo" && o.direction !== "in");
    if (outgoing) needFunds(from, o.amount + fee, o.date);
    const ops = s.cashOps ?? [];
    const nid = `MOV-${String(Math.max(0, ...ops.map((x) => Number(/^MOV-(\d+)$/.exec(x.id)?.[1] ?? 0))) + 1).padStart(4, "0")}`;
    const rec: CashOp = { ...o, id: nid, account: from.id, amount: r2(o.amount), ...(o.type === "Transferencia" ? { toAccount: resolveAccount(s, o.toAccount)!.id, toAmount, ...(fee ? { fee } : {}) } : { fee: undefined }), description: o.description.trim(), by: who, at: DEMO_NOW };
    next.cashOps = [...ops, rec];
    entity = nid;
    project = o.project ?? "all";
    auditModule = "finans";
    message = o.type === "Transferencia" ? `Transferencia ${nid} registrada (no es ingreso ni gasto)` : `${o.type} ${nid} registrado`;
  } else if (action.type === "cash-op-reverse") {
    const ops = s.cashOps ?? [];
    const o = ops.find((x) => x.id === action.id);
    if (!o) throw Error("Operación no encontrada.");
    if (o.reversal) throw Error("Esta operación ya fue anulada.");
    if (!action.reason.trim()) throw Error("Indique el motivo de la anulación.");
    if (o.type === "Transferencia" || o.type === "Otro ingreso" || (o.type === "Ajuste de arqueo" && o.direction === "in")) {
      const back = o.type === "Transferencia" ? resolveAccount(s, o.toAccount)! : resolveAccount(s, o.account)!;
      needFunds(back, o.type === "Transferencia" ? (o.toAmount ?? o.amount) : o.amount);
    }
    next.cashOps = ops.map((x) => (x.id === o.id ? { ...x, reversal: { date: SNAPSHOT, reason: action.reason.trim(), by: who } } : x));
    entity = o.id;
    reason = action.reason.trim();
    auditModule = "finans";
    message = `Operación ${o.id} anulada con contrapartida`;
  } else if (action.type === "cash-count") {
    const a = useAccount(action.account, resolveAccount(s, action.account)?.currency ?? "USD");
    if (!isoDay(action.date) || action.date > SNAPSHOT) throw Error("Fecha no válida.");
    if (!Number.isFinite(action.counted) || action.counted < 0) throw Error("Indique el monto contado.");
    const system = accountBalance(s, a.id, action.date);
    const difference = r2(action.counted - system);
    const counts = s.cashCounts ?? [];
    const cid = `ARQ-${String(counts.length + 1).padStart(3, "0")}`;
    let adjustment: string | undefined;
    if (action.adjust && difference !== 0) {
      if (!action.note.trim()) throw Error("Explique la diferencia para registrar el ajuste.");
      if (!isMgr) throw Error("El ajuste de arqueo requiere un responsable.");
      const ops = s.cashOps ?? [];
      adjustment = `MOV-${String(Math.max(0, ...ops.map((x) => Number(/^MOV-(\d+)$/.exec(x.id)?.[1] ?? 0))) + 1).padStart(4, "0")}`;
      next.cashOps = [...ops, { id: adjustment, type: "Ajuste de arqueo", date: action.date, account: a.id, amount: Math.abs(difference), direction: difference > 0 ? "in" : "out", description: `Arqueo ${cid}: ${action.note.trim()}`, by: who, at: DEMO_NOW }];
    }
    next.cashCounts = [...counts, { id: cid, account: a.id, date: action.date, system, counted: r2(action.counted), difference, note: action.note.trim(), by: who, ...(adjustment ? { adjustment } : {}) }];
    entity = cid;
    auditModule = "finans";
    message = difference === 0 ? `Arqueo ${cid}: sin diferencias` : `Arqueo ${cid}: diferencia de ${moneyOf(a.currency, difference)}${adjustment ? ` (ajuste ${adjustment})` : " (sin ajuste)"}`;
  } else if (action.type === "reconcile") {
    const a = resolveAccount(s, action.account);
    if (!a) throw Error("Cuenta no encontrada.");
    if (!/^\d{4}-\d{2}$/.test(action.month) || action.month > monthOf(SNAPSHOT)) throw Error("Mes no válido.");
    if (!Number.isFinite(action.statement)) throw Error("Indique el saldo del extracto bancario.");
    const end = action.month === monthOf(SNAPSHOT) ? SNAPSHOT : new Date(Date.UTC(Number(action.month.slice(0, 4)), Number(action.month.slice(5)), 0)).toISOString().slice(0, 10);
    const system = accountBalance(s, a.id, end);
    const ids = new Set(accountMovements(s, a.id).map((m) => m.id));
    if (action.matched.some((m) => !ids.has(m))) throw Error("Hay movimientos marcados que no pertenecen a la cuenta.");
    const list = s.reconciliations ?? [];
    const inMonth = accountMovements(s, a.id).filter((m) => (m.date || SNAPSHOT).startsWith(action.month)).map((m) => m.id);
    const rec: Reconciliation = { id: `CON-${String(list.length + 1).padStart(3, "0")}`, account: a.id, month: action.month, statement: r2(action.statement), system, difference: r2(action.statement - system), matched: action.matched, unmatched: inMonth.filter((x) => !action.matched.includes(x)), note: action.note.trim(), by: who, at: DEMO_NOW };
    // Historial: cada conciliación se guarda; la diferencia no genera movimientos de caja.
    next.reconciliations = [...list, rec];
    entity = rec.id;
    auditModule = "finans";
    message = rec.difference === 0 ? `Conciliación ${a.name} ${action.month}: sin diferencias` : `Conciliación ${a.name} ${action.month}: diferencia ${moneyOf(a.currency, rec.difference)} a revisar`;
  } else if (action.type === "period-close" || action.type === "period-reopen") {
    if (!/^\d{4}-\d{2}$/.test(action.month) || action.month > monthOf(SNAPSHOT)) throw Error("Solo se cierran meses ya iniciados.");
    const list = s.closedPeriods ?? [];
    const log = s.periodLog ?? [];
    if (action.type === "period-close") {
      if (list.some((x) => x.month === action.month && !x.reopened)) throw Error("El período ya está cerrado.");
      const end = action.month === monthOf(SNAPSHOT) ? SNAPSHOT : new Date(Date.UTC(Number(action.month.slice(0, 4)), Number(action.month.slice(5)), 0)).toISOString().slice(0, 10);
      // Saldos de cierre por cuenta: quedan guardados y no cambian con operaciones posteriores.
      const balances = Object.fromEntries(accountsOf(s).map((a) => [a.id, accountBalance(s, a.id, end)]));
      next.closedPeriods = [...list.filter((x) => x.month !== action.month), { month: action.month, by: who, at: DEMO_NOW, balances }];
      next.periodLog = [...log, { month: action.month, action: "Cierre", by: who, at: DEMO_NOW, balances }];
      message = `Período ${action.month} cerrado: sus operaciones ya no se modifican`;
    } else {
      if (!action.reason.trim()) throw Error("Indique el motivo de la reapertura.");
      if (!list.some((x) => x.month === action.month && !x.reopened)) throw Error("El período no está cerrado.");
      next.closedPeriods = list.map((x) => (x.month === action.month && !x.reopened ? { ...x, reopened: { by: who, at: DEMO_NOW, reason: action.reason.trim() } } : x));
      next.periodLog = [...log, { month: action.month, action: "Reapertura", by: who, at: DEMO_NOW, reason: action.reason.trim() }];
      reason = action.reason.trim();
      message = `Período ${action.month} reabierto`;
    }
    entity = action.month;
    auditModule = "finans";
  } else if (action.type === "treasury-policy") {
    const pol = action.policy;
    if (![pol.minBalanceUSD, pol.minBalancePYG].every((v) => Number.isFinite(v) && v >= 0)) throw Error("Montos no válidos.");
    before = JSON.stringify(treasuryPolicyOf(s));
    next.treasuryPolicy = { minBalanceUSD: r2(pol.minBalanceUSD), minBalancePYG: Math.round(pol.minBalancePYG) };
    after = JSON.stringify(next.treasuryPolicy);
    entity = "POL-CAJA";
    message = "Saldos mínimos de alerta actualizados (regla de la demo)";
  } else if (action.type === "budget-line-create" || action.type === "budget-revise" || action.type === "budget-assign" || action.type === "budget-etc") {
    const lines = budgetLinesRaw(s);
    if (action.type === "budget-line-create") {
      if (!projects.some((x) => x.id === action.project)) throw Error("Proyecto no válido.");
      scopeCheck(action.project);
      if (!action.name.trim()) throw Error("Indique el nombre del rubro.");
      if (lines.some((l) => l.project === action.project && !l.archived && l.name.toLocaleLowerCase("es") === action.name.trim().toLocaleLowerCase("es"))) throw Error("Ya existe un rubro con ese nombre en el proyecto.");
      if (!Number.isFinite(action.amount) || action.amount < 0 || !Number.isInteger(action.amount)) throw Error("Monto en guaraníes, entero y no negativo.");
      const n = Math.max(0, ...lines.map((l) => Number(/^RB-(\d+)$/.exec(l.id)?.[1] ?? 0))) + 1;
      const line: BudgetLine = { id: `RB-${String(n).padStart(2, "0")}`, project: action.project, name: action.name.trim(), initial: action.amount, current: action.amount, prior: 0, revisions: [] };
      next.budgetLines = [...lines, line];
      entity = line.id;
      project = line.project;
      message = `Rubro ${line.name} agregado al presupuesto`;
    } else if (action.type === "budget-revise") {
      const l = lines.find((x) => x.id === action.id);
      if (!l) throw Error("Rubro no encontrado.");
      scopeCheck(l.project);
      needMgr("Aprobar una revisión del presupuesto");
      if (!action.reason.trim()) throw Error("Indique el motivo de la revisión.");
      if (!Number.isFinite(action.amount) || action.amount < 0 || !Number.isInteger(action.amount)) throw Error("Monto en guaraníes, entero y no negativo.");
      if (action.amount === l.current) throw Error("El monto nuevo es igual al vigente.");
      const rev = { date: SNAPSHOT, before: l.current, after: action.amount, reason: action.reason.trim(), by: who };
      next.budgetLines = lines.map((x) => (x.id === l.id ? { ...x, current: action.amount, revisions: [...x.revisions, rev] } : x));
      entity = l.id;
      project = l.project;
      before = moneyOf("PYG", l.current);
      after = moneyOf("PYG", action.amount);
      reason = rev.reason;
      message = `Presupuesto de ${l.name} revisado`;
    } else if (action.type === "budget-etc") {
      const l = lines.find((x) => x.id === action.id);
      if (!l) throw Error("Rubro no encontrado.");
      scopeCheck(l.project);
      needMgr("Cargar la estimación de lo que falta");
      const map = { ...(s.budgetEtc ?? {}) };
      if (action.amount === null) delete map[l.id];
      else {
        if (!Number.isFinite(action.amount) || action.amount < 0 || !Number.isInteger(action.amount)) throw Error("Monto en guaraníes, entero y no negativo.");
        if (!action.note.trim()) throw Error("Indique en qué se basa la estimación.");
        map[l.id] = { amount: action.amount, note: action.note.trim(), by: who, date: SNAPSHOT };
      }
      next.budgetEtc = map;
      entity = l.id;
      project = l.project;
      message = action.amount === null ? `Estimación de ${l.name} eliminada` : `Estimación de lo que falta en ${l.name}: ${moneyOf("PYG", action.amount)}`;
    } else {
      const r = requestList(s).find((x) => x.id === action.requestId) ?? allCurrencies(() => requestList(s)).find((x) => x.id === action.requestId);
      const l = lines.find((x) => x.id === action.lineId);
      if (!r || !l || l.project !== r.project) throw Error("El rubro debe pertenecer al proyecto del costo.");
      scopeCheck(r.project);
      next.requestLines = { ...(s.requestLines ?? {}), [r.id]: l.id };
      entity = r.id;
      project = r.project;
      message = `${r.id} imputado a ${l.name}`;
    }
    auditModule = "presupuesto";
  } else if (action.type === "sales-policy") {
    const pol = action.policy;
    if (![pol.warnPct, pol.managerPct, pol.quoteDays].every(Number.isFinite) || pol.warnPct < 1 || pol.managerPct <= pol.warnPct || pol.managerPct > 100 || pol.quoteDays < 1 || pol.quoteDays > 90)
      throw Error("Reglas no válidas: aviso entre 1 y el umbral del responsable; responsable hasta 100 %; validez de 1 a 90 días.");
    before = JSON.stringify(salesPolicyOf(s));
    next.salesPolicy = { warnPct: Math.round(pol.warnPct), managerPct: Math.round(pol.managerPct), quoteDays: Math.round(pol.quoteDays) };
    after = JSON.stringify(next.salesPolicy);
    entity = "POL";
    message = "Reglas comerciales de la demo actualizadas";
  } else if (action.type === "work-create") {
    const r = action.record;
    const p = projects.find((x) => x.id === r.project);
    if (!p) throw Error("Proyecto no encontrado.");
    if (p.status === "Archivado") throw Error("No se pueden agregar paquetes de obra a un proyecto archivado.");
    const name = r.name.trim(),
      company = r.company.trim();
    if (name.length < 3 || company.length < 2)
      throw Error("Se requieren el nombre del paquete y el contratista.");
    if (!(r.value > 0)) throw Error("El precio del contrato debe ser positivo.");
    if (!Number.isInteger(r.weight) || r.weight < 1 || r.weight > 100)
      throw Error("El peso debe ser un entero entre 1 y 100.");
    const used = workList(s)
      .filter((w) => w.project === p.id)
      .reduce((a, w) => a + w.weight, 0);
    if (used + r.weight > 100)
      throw Error(`La suma de pesos de los paquetes no puede superar 100 % (restante ${100 - used} %).`);
    if (workList(s).some((w) => w.project === p.id && w.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es")))
      throw Error("Ya existe un paquete con ese nombre en el proyecto.");
    let n = workList(s).length + 1;
    while (workList(s).some((w) => w.id === `w${n}`)) n++;
    const rec: WorkItem = {
      id: `w${n}`,
      project: p.id,
      name,
      company,
      progress: 0,
      weight: r.weight,
      value: r2(r.value),
      status: "Planificado",
      material: "—",
    };
    next.workCustom = [...(s.workCustom ?? []), rec];
    entity = rec.id;
    project = p.id;
    message = `Paquete de obra agregado: ${name} · ${company}`;
  } else if (action.type === "deposit-reverse") {
    const d = s.depositPayments.find((x) => x.id === action.id);
    if (!d) throw Error("Cobro de anticipo no encontrado.");
    if (d.reversal) throw Error("Este cobro de anticipo ya fue anulado.");
    if (!action.reason.trim()) throw Error("Indique el motivo de la anulación.");
    const c = s.contracts.find((x) => x.id === d.customerId);
    if (!c) throw Error("Contrato no encontrado.");
    if (toKurus(c.deposit) < toKurus(d.amount))
      throw Error("El anticipo cobrado es insuficiente para esta anulación.");
    next.depositPayments = s.depositPayments.map((x) =>
      x.id === d.id
        ? { ...x, reversal: { date: SNAPSHOT, reason: action.reason.trim() } }
        : x,
    );
    next.contracts = s.contracts.map((x) =>
      x.id === c.id ? { ...x, deposit: r2(x.deposit - d.amount) } : x,
    );
    entity = c.id;
    project = c.project;
    message = `Cobro de anticipo anulado (${moneyOf(contractCurrency(s, d.customerId), d.amount)}); se sumó al anticipo pendiente`;
  } else if (action.type === "receipt-reverse") {
    const r = s.receipts.find((x) => x.id === action.id);
    if (!r) throw Error("Cobro no encontrado.");
    if (r.reversal) throw Error("Este cobro ya fue anulado.");
    if (!action.reason.trim()) throw Error("Indique el motivo de la anulación.");
    const i = installmentList(s).find((x) => x.id === r.installmentId);
    next.receipts = s.receipts.map((x) =>
      x.id === r.id
        ? { ...x, reversal: { date: SNAPSHOT, reason: action.reason.trim() } }
        : x,
    );
    entity = r.installmentId;
    project = i?.project ?? "all";
    message = `Cobro ${r.id} anulado (${moneyOf(contractCurrency(s, r.installmentId.replace(/-(?:\d+|A\d+|R\d+-\d+)$/, "")), r.amount)}); el saldo se restableció`;
  } else if (action.type === "project-create") {
    const r = action.record;
    const name = r.name.trim(),
      code = r.code.trim().toLocaleUpperCase("es");
    if (name.length < 2) throw Error("Se requiere el nombre del proyecto.");
    if (!/^[A-ZÑ]{2,4}$/.test(code))
      throw Error("El código del proyecto debe tener 2–4 letras (ej.: ALN).");
    if (projects.some((p) => p.code === code))
      throw Error("Ese código ya lo usa otro proyecto.");
    if (projects.some((p) => p.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es")))
      throw Error("Ya existe un proyecto con ese nombre.");
    let n = (s.projectsCustom ?? []).length + 3;
    while (projects.some((p) => p.id === `p${n}`)) n++;
    const record: Project = {
      id: `p${n}`,
      name,
      location: r.location.trim(),
      image: "",
      total: 0,
      reserved: 0,
      budget: 0,
      cost: 0,
      delivery: r.delivery.trim(),
      progress: 0,
      description: r.description.trim(),
      terms: "",
      mix: "",
      commercial: "",
      code,
      status: "Activo",
      created: SNAPSHOT,
    };
    next.projectsCustom = [...(s.projectsCustom ?? []), record];
    entity = record.id;
    project = record.id;
    message = `Proyecto ${name} creado; agregue torres y unidades para comenzar`;
  } else if (action.type === "project-update") {
    const p = projects.find((x) => x.id === action.id);
    if (!p) throw Error("Proyecto no encontrado.");
    const name = action.patch.name.trim();
    if (name.length < 2) throw Error("Se requiere el nombre del proyecto.");
    if (projects.some((x) => x.id !== p.id && x.name.toLocaleLowerCase("es") === name.toLocaleLowerCase("es")))
      throw Error("Ya existe un proyecto con ese nombre.");
    next.projectEdits = {
      ...(s.projectEdits ?? {}),
      [p.id]: {
        ...(s.projectEdits?.[p.id] ?? {}),
        name,
        location: action.patch.location.trim(),
        delivery: action.patch.delivery.trim(),
        description: action.patch.description.trim(),
      },
    };
    entity = p.id;
    project = p.id;
    message = "Datos del proyecto actualizados";
  } else if (action.type === "project-status") {
    const p = projects.find((x) => x.id === action.id);
    if (!p) throw Error("Proyecto no encontrado.");
    if (p.status === action.status) throw Error("El proyecto ya está en ese estado.");
    next.projectEdits = {
      ...(s.projectEdits ?? {}),
      [p.id]: { ...(s.projectEdits?.[p.id] ?? {}), status: action.status },
    };
    entity = p.id;
    project = p.id;
    message =
      action.status === "Archivado"
        ? "Proyecto archivado; sus registros financieros se conservan"
        : action.status === "Activo"
          ? "Proyecto reactivado"
          : "Proyecto marcado como finalizado";
  } else if (action.type === "project-delete") {
    const p = projects.find((x) => x.id === action.id);
    if (!p) throw Error("Proyecto no encontrado.");
    if (BUILTIN_PROJECT_IDS.includes(p.id) || p.builtIn)
      throw Error("Un proyecto con registros no puede eliminarse; archívelo.");
    const hasRecords =
      customerList(s).some((c) => c.project === p.id) ||
      (s.drafts ?? []).some((d) => d.project === p.id) ||
      (s.cancelled ?? []).some((d) => d.project === p.id) ||
      s.barters.some((b) => b.project === p.id) ||
      requestList(s).some((r) => r.project === p.id) ||
      s.reminders.some((r) => r.project === p.id) ||
      s.reserved.some((k) => k.startsWith(p.id + "-"));
    if (hasRecords)
      throw Error("El proyecto tiene ventas, contratos o pagos registrados; no puede eliminarse, archívelo.");
    next.projectsCustom = (s.projectsCustom ?? []).filter((x) => x.id !== p.id);
    next.unitsCustom = (s.unitsCustom ?? []).filter((u) => u.project !== p.id);
    const edits = { ...(s.projectEdits ?? {}) };
    delete edits[p.id];
    next.projectEdits = edits;
    if (s.profiles?.[p.id]) {
      const pr = { ...s.profiles };
      delete pr[p.id];
      next.profiles = pr;
    }
    entity = p.id;
    project = "all";
    message = `Proyecto ${p.name} eliminado (no tenía registros)`;
  } else if (action.type === "profile-set") {
    const p = projects.find((x) => x.id === action.project);
    if (!p) throw Error("Proyecto no encontrado.");
    if (action.profile.project !== p.id) throw Error("El perfil no corresponde a este proyecto.");
    validateProfile(action.profile);
    next.profiles = { ...(s.profiles ?? {}), [p.id]: { ...action.profile, updated: SNAPSHOT } };
    entity = p.id;
    project = p.id;
    message = `Perfil de ${p.name} actualizado`;
  } else if (action.type === "block-create") {
    const p = projects.find((x) => x.id === action.project);
    if (!p) throw Error("Proyecto no encontrado.");
    if (p.status === "Archivado") throw Error("No se pueden agregar torres a un proyecto archivado.");
    const block = action.block.trim().toLocaleUpperCase("es");
    if (!/^[A-ZÑ0-9]{1,3}$/.test(block)) throw Error("El nombre de la torre debe tener 1–3 letras o números (ej.: T3).");
    if (units.some((u) => u.project === p.id && u.block === block))
      throw Error(`La torre ${block} ya existe en este proyecto.`);
    const ints = [action.floors, action.perFloor, action.startFloor];
    if (!ints.every(Number.isInteger) || action.floors < 1 || action.floors > 40 || action.perFloor < 1 || action.perFloor > 20 || action.startFloor < -3 || action.startFloor > 40)
      throw Error("Pisos: 1–40; unidades por piso: 1–20.");
    if (!action.unitType.trim() || !(action.gross > 0) || !(action.listPrice > 0))
      throw Error("Se requieren tipología, superficie y precio de lista.");
    const created = makeBlockUnits(p.id, units, {
      block,
      floors: action.floors,
      perFloor: action.perFloor,
      startFloor: action.startFloor,
      type: action.unitType.trim(),
      gross: Math.round(action.gross),
      listPrice: r2(action.listPrice),
      facade: action.facade.trim() || "—",
    }).map((u, i) => (action.parking ? { ...u, parking: `${block}-C${String(i + 1).padStart(2, "0")}` } : u));
    next.unitsCustom = [...(s.unitsCustom ?? []), ...created];
    entity = p.id;
    project = p.id;
    message = `Torre ${block} agregada: ${created.length} unidades`;
  } else if (action.type === "unit-update") {
    const u = unitById(action.id);
    if (!u) throw Error("Unidad no encontrada.");
    if (unitTaken(s, u.id))
      throw Error("Una unidad vendida, en firma o canjeada no puede editarse.");
    const pt = action.patch;
    if (!pt.type.trim() || !(pt.gross > 0) || !(pt.listPrice > 0))
      throw Error("Se requieren tipología, superficie y precio de lista.");
    next.unitEdits = {
      ...(s.unitEdits ?? {}),
      [u.id]: {
        type: pt.type.trim(),
        gross: Math.round(pt.gross),
        net: Math.round(pt.gross * 0.82),
        listPrice: r2(pt.listPrice),
        facade: pt.facade.trim() || u.facade,
      },
    };
    entity = u.id;
    project = u.project;
    auditUnit = u.id;
    const cur = u.currency ?? "USD";
    before = `${u.type} · ${Math.round(u.gross)} m² · ${u.facade} · lista ${cur} ${u.listPrice}`;
    after = `${pt.type.trim()} · ${Math.round(pt.gross)} m² · ${pt.facade.trim() || u.facade} · lista ${cur} ${r2(pt.listPrice)}`;
    if (action.reason?.trim()) reason = action.reason.trim();
    message = `Unidad ${u.label} actualizada (el precio de lista solo afecta ventas nuevas)`;
  }
  const result: EnterpriseState = {
    ...next,
    audit: [
      {
        id: id(),
        entity,
        message,
        project,
        time: new Date().toLocaleTimeString("es-PY", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        date: SNAPSHOT,
        module: auditModule ?? actionRequirement(action.type).module,
        ...(auditUnit ? { unit: auditUnit } : {}),
        ...(before !== undefined ? { before } : {}),
        ...(after !== undefined ? { after } : {}),
        ...(reason ? { reason } : {}),
      },
      ...s.audit,
    ].slice(0, 200),
  };
  // Sonraki saf hesaplar (ve testler) yeni durumun kataloğunu görsün
  syncCatalog(result);
  return result;
}

/* ------------------------------------------------------------------ */
/* Sözleşme kayıtları ve birleşik müşteri cari hesabı                  */
/* ------------------------------------------------------------------ */
const seedFirstDue = new Map<string, string>();
for (const i of installments)
  if (!seedFirstDue.has(i.customerId)) seedFirstDue.set(i.customerId, i.due);
const PROJECT_CODE: Record<string, string> = { luzzo: "LZ" };

export const contractNumber = (id: string) => {
  const [p, n] = id.split("-");
  return `CTR-${PROJECT_CODE[p] ?? projectCode(p)}-${String(n).padStart(3, "0")}`;
};

/** Sözleşme imza tarihi: yeni kayıtlarda kayıtlı tarih, örnek kayıtlarda ilk taksitten bir ay öncesi. */
export function contractSignedAt(s: EnterpriseState, c: Customer) {
  const meta = s.contractMeta?.[c.id];
  if (meta?.signedAt) return meta.signedAt;
  const first = seedFirstDue.get(c.id);
  if (first) return addMonths(first, -(c.paidMonths + 1));
  return c.depositDate ?? SNAPSHOT;
}

export type Account = {
  customer: Customer;
  rows: Installment[];
  collected: number;
  balance: number;
  overdue: number;
  overdueCount: number;
  oldestOverdue?: string;
  next?: Installment & { remaining: number };
  depositExpected: number;
  depositPaid: number;
  depositRemaining: number;
};

/** Tek müşteri için tahsilat, bakiye, gecikme ve sıradaki vade. Summary ile aynı kuralları kullanır. */
export function accountOf(
  s: EnterpriseState,
  c: Customer,
  all = installmentList(s),
): Account {
  const rows = all
    .filter((i) => i.customerId === c.id)
    .sort((a, b) => a.due.localeCompare(b.due));
  const ids = new Set(rows.map((r) => r.id));
  const receipts = activeReceipts(s)
    .filter((r) => ids.has(r.installmentId))
    .reduce((a, r) => a + r.amount, 0);
  const collected = r2(c.deposit + c.installment * c.paidMonths + receipts);
  let overdue = 0,
    overdueCount = 0,
    oldestOverdue: string | undefined,
    next: Account["next"];
  for (const i of rows) {
    const left = outstanding(s, i);
    if (!left) continue;
    if (i.due < SNAPSHOT) {
      overdue += left;
      overdueCount++;
      oldestOverdue ??= i.due;
    } else if (!next) next = { ...i, remaining: left };
  }
  const depositExpected = c.depositExpected ?? c.deposit;
  return {
    customer: c,
    rows,
    collected,
    balance: r2(c.price - collected),
    overdue: r2(overdue),
    overdueCount,
    oldestOverdue,
    next,
    depositExpected,
    depositPaid: c.deposit,
    depositRemaining: r2(Math.max(0, depositExpected - c.deposit)),
  };
}

export type ContractView = {
  id: string;
  number: string;
  name: string;
  project: string;
  unitId: string;
  unitLabel: string;
  type?: string;
  gross?: number;
  floor?: string;
  facade?: string;
  listPrice?: number;
  price: number;
  discount: number;
  status: ContractStatus;
  signedAt?: string;
  planLabel: string;
  history: ContractEvent[];
  account?: Account;
};

const planLabelOf = (c: Customer) =>
  c.plan
    ? `${c.plan.deposits.length > 1 ? `Anticipo en ${c.plan.deposits.length} partes` : "Anticipo"} + ${c.plan.count} cuotas${c.plan.interim.length ? ` + ${c.plan.interim.length} pagos intermedios` : ""}`
    : `Anticipo + 36 cuotas`;

/** Tüm sözleşmeler: aktif, tamamlanan, taslak, imza bekleyen ve iptal edilenler. */
export function contractList(s: EnterpriseState): ContractView[] {
  const all = installmentList(s);
  const view = (
    c: Customer,
    status: ContractStatus,
    account?: Account,
  ): ContractView => {
    const u = unitById(c.id);
    const meta = s.contractMeta?.[c.id];
    // Liste fiyatı yalnızca satış anında kaydedildiyse gösterilir (örnek kayıtlarda fiyat sabit demo varsayımıdır).
    const listPrice = c.listPrice;
    return {
      id: c.id,
      number: contractNumber(c.id),
      name: c.name,
      project: c.project,
      unitId: c.id,
      unitLabel: c.unit,
      type: u?.type,
      gross: u?.gross,
      floor: u?.floorLabel,
      facade: u?.facade,
      listPrice,
      price: c.price,
      discount: listPrice ? r2(listPrice - c.price) : 0,
      status,
      signedAt:
        status === "Activo" || status === "Finalizado"
          ? contractSignedAt(s, c)
          : undefined,
      planLabel: planLabelOf(c),
      history: meta?.history ?? [
        {
          date: contractSignedAt(s, c),
          status: "Activo",
          note: "Contrato de ejemplo (datos iniciales de la demo)",
        },
      ],
      account,
    };
  };
  const active = customerList(s).map((c) => {
    const acc = accountOf(s, c, all);
    return view(c, acc.balance <= 0 ? "Finalizado" : "Activo", acc);
  });
  const drafts = draftsInView(s).map((d) =>
    view(d, s.contractMeta[d.id]?.status ?? "Borrador"),
  );
  const cancelled = (s.cancelled ?? [])
    .filter(
      (d) =>
        !customerList(s).some((c) => c.id === d.id) &&
        !(s.drafts ?? []).some((x) => x.id === d.id),
    )
    .map((d) => view(d, "Anulado"));
  return [...drafts, ...active, ...cancelled];
}

export type LedgerEntry = {
  /** Düzeltilebilir kaynak kayıt (makbuz veya peşinat tahsilatı) ve iptal durumu. */
  sourceId?: string;
  reversed?: boolean;
  date: string;
  kind: "Contrato" | "Anticipo" | "Cuota" | "Pago intermedio" | "Cobro" | "Anulado";
  label: string;
  ref: string;
  debit: number;
  credit: number;
  balance: number;
};

/** Birleşik cari hesap ekstresi: sözleşme borcu, peşinat ve taksit tahsilatları tek defterde. */
export function customerLedger(
  s: EnterpriseState,
  customerId: string,
): LedgerEntry[] {
  const c = customerList(s).find((c) => c.id === customerId);
  if (!c) return [];
  const signed = contractSignedAt(s, c);
  const all = installmentList(s).filter((i) => i.customerId === c.id);
  const byId = new Map(all.map((i) => [i.id, i]));
  const raw: Omit<LedgerEntry, "balance">[] = [
    {
      date: signed,
      kind: "Contrato",
      label: `Precio del contrato ${contractNumber(c.id)}`,
      ref: contractNumber(c.id),
      debit: c.price,
      credit: 0,
    },
  ];
  const depositLater = s.depositPayments.filter((d) => d.customerId === c.id);
  const atSigning = r2(
    c.deposit -
      depositLater.filter((d) => !d.reversal).reduce((a, d) => a + d.amount, 0),
  );
  if (atSigning > 0)
    raw.push({
      date: c.depositDate ?? signed,
      kind: "Anticipo",
      label: "Cobro de anticipo (en la firma)",
      ref: "ANT-0",
      debit: 0,
      credit: atSigning,
    });
  depositLater.forEach((d, n) => {
    raw.push({
      date: d.date,
      kind: "Anticipo",
      label: "Cobro de anticipo",
      ref: `ANT-${n + 1}`,
      debit: 0,
      credit: d.amount,
      sourceId: d.id,
      reversed: !!d.reversal,
    });
    if (d.reversal)
      raw.push({
        date: d.reversal.date,
        kind: "Anulado",
        label: `ANT-${n + 1} anulación de anticipo · ${d.reversal.reason}`,
        ref: `ANT-${n + 1}-ANU`,
        debit: 0,
        credit: -d.amount,
      });
  });
  for (let k = 1; k <= c.paidMonths; k++)
    raw.push({
      date: addMonths(signed, k),
      kind: "Cuota",
      label: `Cobro de cuota ${k}`,
      ref: `PREV-${k}`,
      debit: 0,
      credit: c.installment,
    });
  for (const r of s.receipts) {
    const i = byId.get(r.installmentId);
    if (!i) continue;
    raw.push({
      date: r.date,
      kind: i.kind === "Pago intermedio" ? "Pago intermedio" : "Cobro",
      label: `${i.label ?? `Cuota ${i.id.split("-").pop()}`} · ${r.method}`,
      ref: r.id,
      debit: 0,
      credit: r.amount,
      sourceId: r.id,
      reversed: !!r.reversal,
    });
    // İptal edilen tahsilat silinmez: iptal tarihinde ters kayıt olarak görünür.
    if (r.reversal)
      raw.push({
        date: r.reversal.date,
        kind: "Anulado",
        label: `Anulación del cobro ${r.id} · ${r.reversal.reason}`,
        ref: `${r.id}-ANU`,
        debit: 0,
        credit: -r.amount,
      });
  }
  raw.sort((a, b) => a.date.localeCompare(b.date) || b.debit - a.debit);
  let bal = 0;
  return raw.map((e) => {
    bal = r2(bal + e.debit - e.credit);
    return { ...e, balance: bal };
  });
}

/** Kademeli peşinat dağılımı (plan varsa parçalar, yoksa tek satır). */
export function depositSchedule(c: Customer, fallbackDate?: string) {
  const parts = c.plan?.deposits ?? [
    {
      amount: c.depositExpected ?? c.deposit,
      due: c.depositDue ?? c.depositDate ?? fallbackDate ?? SNAPSHOT,
    },
  ];
  return depositStatus(parts, c.deposit);
}
export type { PlanSpec };

/* ------------------------------------------------------------------ */
/* Ödeme takibi: peşinat + taksit + ara ödeme satırları tek listede   */
/* ------------------------------------------------------------------ */
export const PAYMENT_STATUSES = [
  "Vencida",
  "Próxima",
  "Pago parcial",
  "Futura",
  "Pagada",
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];
/** "Próxima" penceresi: senaryo tarihinden itibaren 30 gün. */
export const UPCOMING_DAYS = 30;
const dayDiff = (iso: string) =>
  Math.round(
    (Date.parse(iso + "T12:00:00Z") - Date.parse(SNAPSHOT + "T12:00:00Z")) /
      86400000,
  );

/**
 * Durum kuralı (öncelik sırasıyla):
 * kalan 0 → Ödendi · vadesi geçmiş ve kalan > 0 → Gecikti (kısmi ödeme olsa da) ·
 * kısmen ödenmiş → Kısmen ödendi · 30 gün içinde → Yaklaşıyor · diğerleri → Gelecek dönem.
 */
export function paymentStatus(
  amount: number,
  remaining: number,
  due: string,
): PaymentStatus {
  if (remaining <= 0) return "Pagada";
  if (due < SNAPSHOT) return "Vencida";
  if (remaining < amount) return "Pago parcial";
  if (dayDiff(due) <= UPCOMING_DAYS) return "Próxima";
  return "Futura";
}

export type PaymentRow = {
  id: string;
  /** Taksit satırı için installment id; peşinat için `deposit:<müşteri>:<sıra>` */
  installmentId?: string;
  customerId: string;
  project: string;
  kind: "Anticipo" | "Cuota" | "Pago intermedio";
  label: string;
  due: string;
  amount: number;
  paid: number;
  remaining: number;
  status: PaymentStatus;
  days: number;
};

/** Aktif sözleşmelerin tüm açık ve kapalı ödeme satırları (örnek müşterilerin geçmiş peşinatları hariç). */
export function paymentRows(s: EnterpriseState): PaymentRow[] {
  const rows: PaymentRow[] = installmentList(s).map((i) => {
    const remaining = outstanding(s, i);
    return {
      id: i.id,
      installmentId: i.id,
      customerId: i.customerId,
      project: i.project,
      kind: i.kind === "Pago intermedio" ? "Pago intermedio" : "Cuota",
      label: i.label ?? `Cuota ${i.id.split("-").pop()}`,
      due: i.due,
      amount: i.amount,
      paid: r2(i.amount - remaining),
      remaining,
      status: paymentStatus(i.amount, remaining, i.due),
      days: dayDiff(i.due),
    };
  });
  for (const c of contractsInView(s)) {
    const parts = depositSchedule(c, contractSignedAt(s, c));
    parts.forEach((p, n) =>
      rows.push({
        id: `deposit:${c.id}:${n}`,
        customerId: c.id,
        project: c.project,
        kind: "Anticipo",
        label: parts.length > 1 ? `Anticipo ${n + 1}` : "Anticipo",
        due: p.due,
        amount: p.amount,
        paid: p.paid,
        remaining: p.remaining,
        status: paymentStatus(p.amount, p.remaining, p.due),
        days: dayDiff(p.due),
      }),
    );
  }
  return rows.sort(
    (a, b) =>
      a.due.localeCompare(b.due) || a.customerId.localeCompare(b.customerId),
  );
}

export type AgendaItem = {
  id: string;
  project: string;
  date: string;
  days: number;
  kind: "Anticipo" | "Cuota" | "Contrato" | "Certificado de obra" | "Canje" | "Recordatorio";
  title: string;
  detail: string;
  amount?: number;
  /** Ayrıntı ekranı: müşteri, taslak sözleşme, hakediş veya barter kaydı */
  ref: {
    type: "customer" | "draft" | "request" | "barter" | "reminder";
    id: string;
    focus?: string;
  };
};

/** Önümüzdeki günlerin önemli tarihleri: ödemeler (günlük toplam), imza, hakediş, barter bitişi, hatırlatma. */
export function agenda(
  s: EnterpriseState,
  project = "all",
  horizon = 30,
): AgendaItem[] {
  const inScope = (p: string) => project === "all" || p === project;
  const names = new Map(customerList(s).map((c) => [c.id, c]));
  const items: AgendaItem[] = [];
  for (const r of paymentRows(s)) {
    if (
      !inScope(r.project) ||
      r.remaining <= 0 ||
      r.days < 0 ||
      r.days > horizon
    )
      continue;
    const c = names.get(r.customerId);
    items.push({
      id: `pay-${r.id}`,
      project: r.project,
      date: r.due,
      days: r.days,
      kind: r.kind === "Anticipo" ? "Anticipo" : "Cuota",
      title: `${c?.name ?? ""} · ${unitShort(r.customerId)}`,
      detail: r.label,
      amount: r.remaining,
      ref: {
        type: "customer",
        id: r.customerId,
        focus: r.installmentId ?? "deposit",
      },
    });
  }
  for (const d of draftsInView(s)) {
    if (!inScope(d.project)) continue;
    const due = d.plan?.deposits[0]?.due ?? d.depositDue ?? SNAPSHOT;
    items.push({
      id: `draft-${d.id}`,
      project: d.project,
      date: due < SNAPSHOT ? SNAPSHOT : due,
      days: Math.max(0, dayDiff(due)),
      kind: "Contrato",
      title: `${contractNumber(d.id)} · ${d.name}`,
      detail: `${s.contractMeta[d.id]?.status ?? "Borrador"} · firma y primer anticipo`,
      amount: d.depositExpected,
      ref: { type: "draft", id: d.id },
    });
  }
  for (const r of requestList(s)) {
    const st = requestStatus(s, r);
    if (!inScope(r.project) || !["Pendiente de aprobación", "Aprobado"].includes(st))
      continue;
    const days = dayDiff(r.due);
    if (days > horizon) continue;
    items.push({
      id: `req-${r.id}`,
      project: r.project,
      date: r.due,
      days,
      kind: "Certificado de obra",
      title: `${r.id} · ${r.company}`,
      detail: `${r.name} · ${st}`,
      amount: netPayable(s, r),
      ref: { type: "request", id: r.id },
    });
  }
  for (const b of s.barters) {
    const days = dayDiff(b.end);
    if (
      !inScope(b.project) ||
      b.progress >= 100 ||
      days < 0 ||
      days > Math.max(horizon, 90)
    )
      continue;
    items.push({
      id: `brt-${b.id}`,
      project: b.project,
      date: b.end,
      days,
      kind: "Canje",
      title: `${b.company} · ${unitById(b.unitId)?.label ?? b.unitId}`,
      detail: `Fin del trabajo · ${b.progress} % completado`,
      ref: { type: "barter", id: b.id },
    });
  }
  for (const r of s.reminders) {
    const days = dayDiff(r.due);
    if (!inScope(r.project) || r.done || days > horizon) continue;
    items.push({
      id: `rem-${r.id}`,
      project: r.project,
      date: r.due,
      days,
      kind: "Recordatorio",
      title: r.title,
      detail: "Recordatorio",
      ref: { type: "reminder", id: r.id },
    });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/* ------------------------------------------------------------------ */
/* Tahsilat kapsamı ve sistem belgeleri                               */
/* ------------------------------------------------------------------ */
/**
 * Toplam tahsilatın iki kaynağı:
 * - prior: sisteme geçişten önce tahsil edilmiş peşinat ve ilk taksitler (örnek müşteriler; plan satırı yoktur)
 * - inPlan: ödeme planı satırları üzerinden tahsil edilenler (peşinat parçaları + taksit/ara ödeme tahsilatları)
 * total = prior + inPlan = summary().collected
 */
export function collectionBreakdown(s: EnterpriseState, project = "all") {
  const inScope = (p: string) => project === "all" || p === project;
  const contractIds = new Set(s.contracts.map((c) => c.id));
  const prior = r2(
    customerList(s)
      .filter((c) => inScope(c.project) && !contractIds.has(c.id))
      .reduce((a, c) => a + c.deposit + c.installment * c.paidMonths, 0),
  );
  const inPlan = r2(
    paymentRows(s)
      .filter((r) => inScope(r.project))
      .reduce((a, r) => a + r.paid, 0),
  );
  return { prior, inPlan, total: r2(prior + inPlan) };
}

export type SystemDocument = {
  id: string;
  name: string;
  kind: string;
  date: string;
  href: string;
  detail: string;
};

/** Kayıttan otomatik üretilen, görüntülenebilir/yazdırılabilir belgeler (sunucuya kaydedilmez). */
export function systemDocuments(
  s: EnterpriseState,
  recordId: string,
): SystemDocument[] {
  const c = customerList(s).find((c) => c.id === recordId);
  if (c) {
    const no = contractNumber(c.id);
    const signed = contractSignedAt(s, c);
    const ids = new Set(
      installmentList(s)
        .filter((i) => i.customerId === c.id)
        .map((i) => i.id),
    );
    return [
      {
        id: `${no}-szl`,
        name: `${no} · Resumen del contrato de compraventa`,
        kind: "Contrato de compraventa",
        date: signed,
        href: `/documento/?tipo=contrato&id=${c.id}`,
        detail: `${c.name} · ${c.unit}`,
      },
      {
        id: `${no}-plan`,
        name: `${no} · Plan de pagos`,
        kind: "Plan de pagos",
        date: signed,
        href: `/documento/?tipo=plan&id=${c.id}`,
        detail: "Anticipo, cuotas y pagos intermedios",
      },
      {
        id: `${no}-ekstre`,
        name: `${no} · Estado de cuenta`,
        kind: "Estado de cuenta",
        date: SNAPSHOT,
        href: `/documento/?tipo=estado&id=${c.id}`,
        detail: "Cargos, cobros y saldo",
      },
      ...s.receipts
        .filter((r) => ids.has(r.installmentId))
        .map((r) => ({
          id: r.id,
          name: `${r.id} · Recibo de cobro`,
          kind: "Recibo",
          date: r.date,
          href: `/documento/?tipo=recibo&id=${r.id}`,
          detail: `${contractCurrency(s, r.installmentId.replace(/-(?:\d+|A\d+|R\d+-\d+)$/, "")) === "PYG" ? "₲" : "US$"} ${r.amount.toLocaleString("es-PY")} · ${r.method}${r.reversal ? " · ANULADO" : ""}`,
        })),
    ];
  }
  const d = (s.drafts ?? []).find((d) => d.id === recordId);
  if (d)
    return [
      {
        id: `${contractNumber(d.id)}-szl`,
        name: `${contractNumber(d.id)} · Borrador de contrato`,
        kind: "Contrato de compraventa",
        date: s.contractMeta[d.id]?.created ?? SNAPSHOT,
        href: `/documento/?tipo=contrato&id=${d.id}`,
        detail: `${d.name} · ${s.contractMeta[d.id]?.status ?? "Borrador"}`,
      },
    ];
  const b = s.barters.find((b) => b.id === recordId);
  if (b)
    return [
      {
        id: `${b.id}-szl`,
        name: `${b.id} · Resumen del canje`,
        kind: "Contrato de canje",
        date: b.start,
        href: `/documento/?tipo=canje&id=${b.id}`,
        detail: `${b.company} · ${unitById(b.unitId)?.label ?? b.unitId}`,
      },
    ];
  return [];
}

export type HistoryEvent = {
  date: string;
  kind: "Contrato" | "Cobro" | "Anticipo" | "Cambio";
  title: string;
  detail: string;
  amount?: number;
};

/**
 * Müşteri / daire dosyasının işlem geçmişi: sözleşme olayları (taslak, imza, devir),
 * peşinat ve taksit tahsilatları (cari ekstreden) ve vade / bilgi değişiklikleri. En yeni üstte.
 */
export function fileHistory(
  s: EnterpriseState,
  customerId: string,
): HistoryEvent[] {
  const c =
    customerList(s).find((c) => c.id === customerId) ??
    (s.drafts ?? []).find((d) => d.id === customerId);
  if (!c) return [];
  const meta = s.contractMeta?.[c.id];
  const events: HistoryEvent[] = [];
  const contractEvents = meta?.history ?? [
    {
      date: contractSignedAt(s, c),
      status: "Activo",
      note: "Contrato firmado (registro de ejemplo)",
    },
  ];
  for (const h of contractEvents)
    events.push({
      date: h.date,
      kind: "Contrato",
      title:
        h.status === "Activo"
          ? "Contrato firmado"
          : h.status === "Cesión"
            ? "Contrato cedido"
            : `Contrato · ${h.status}`,
      detail: h.note,
    });
  for (const e of customerLedger(s, c.id)) {
    if (!e.credit) continue;
    events.push({
      date: e.date,
      kind: e.kind === "Anticipo" ? "Anticipo" : "Cobro",
      title: e.kind === "Anticipo" ? "Anticipo cobrado" : "Cobro",
      detail: `${e.label} · ${e.ref}`,
      amount: e.credit,
    });
  }
  const ids = new Set(
    installmentList(s)
      .filter((i) => i.customerId === c.id)
      .map((i) => i.id),
  );
  for (const [id, due] of Object.entries(s.dueEdits))
    if (ids.has(id))
      events.push({
        date: SNAPSHOT,
        kind: "Cambio",
        title: "Vencimiento modificado",
        detail: `Cuota ${id.split("-").pop()}: nuevo vencimiento ${due}`,
      });
  if (
    s.customerEdits[c.id] &&
    !events.some((e) => e.title === "Contrato cedido")
  )
    events.push({
      date: SNAPSHOT,
      kind: "Cambio",
      title: "Datos del cliente actualizados",
      detail: s.customerEdits[c.id].name,
    });
  return events.sort((a, b) => b.date.localeCompare(a.date));
}

/* ------------------------------------------------------------------ */
/* İş (taşeron) sözleşmeleri: mevcut iş paketleri ve hakedişlerden türetilir */
/* ------------------------------------------------------------------ */
export type WorkContract = {
  id: string;
  project: string;
  company: string;
  packages: ReturnType<typeof workList>;
  /** Sözleşme bedeli: iş paketlerinin kurgusal bedelleri toplamı. */
  value: number;
  requests: RequestRecord[];
  hakedisTotal: number;
  paid: number;
  offset: number;
  barterId?: string;
};
const firmKey = (s: string) => s.trim().toLocaleLowerCase("es");
export function workContracts(
  s: EnterpriseState,
  project = "all",
): WorkContract[] {
  const groups = new Map<string, WorkContract>();
  // Numara: proje içinde iş paketlerinin sırasına göre IS-GN-01, IS-GN-02 … (proje filtresinden bağımsız, kalıcı)
  const order = new Map<string, number>();
  for (const w of workList(s)) {
    const key = w.project + "|" + firmKey(w.company);
    if (!order.has(key)) order.set(key, [...order.keys()].filter((k) => k.startsWith(w.project + "|")).length + 1);
  }
  for (const w of workList(s)) {
    if (project !== "all" && w.project !== project) continue;
    const n = order.get(w.project + "|" + firmKey(w.company))!;
    const id = `IS-${projectCode(w.project)}-${String(n).padStart(2, "0")}`;
    if (!groups.has(id)) groups.set(id, { id, project: w.project, company: w.company, packages: [], value: 0, requests: [], hakedisTotal: 0, paid: 0, offset: 0 });
    groups.get(id)!.packages.push(w);
    groups.get(id)!.value += w.value;
  }
  for (const g of groups.values()) {
    g.requests = requestList(s).filter(
      (r) =>
        r.type === "Certificado de obra" &&
        r.project === g.project &&
        firmKey(r.company) === firmKey(g.company),
    );
    g.hakedisTotal = r2(g.requests.reduce((a, r) => a + r.amount, 0));
    g.paid = r2(
      g.requests
        .filter((r) => requestStatus(s, r) === "Pagada")
        .reduce((a, r) => a + netPayable(s, r), 0),
    );
    g.offset = r2(g.requests.reduce((a, r) => a + offsetFor(s, r.id), 0));
    g.barterId = s.barters.find(
      (b) =>
        b.project === g.project && firmKey(b.company) === firmKey(g.company),
    )?.id;
  }
  return [...groups.values()];
}

/** İş sözleşmesi belgesi (systemDocuments ile aynı biçim). */
export function workContractDocument(
  s: EnterpriseState,
  wc: WorkContract,
): SystemDocument {
  return {
    id: wc.id,
    name: `${wc.id} · Resumen del contrato de obra`,
    kind: "Contrato de obra",
    date: wc.requests.map((r) => r.due).sort()[0] ?? SNAPSHOT,
    href: `/documento/?tipo=obra&id=${encodeURIComponent(wc.id)}`,
    detail: `${wc.company} · ${wc.packages.map((p) => p.name).join(", ")}`,
  };
}

// Escenario inicial con la ficha maestra ya generada (una ficha por venta existente).
{
  const d = deriveClients(seedState);
  seedState.clients = d.clients;
  seedState.contractClient = d.contractClient;
}
