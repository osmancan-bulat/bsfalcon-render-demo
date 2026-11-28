// By Güzel'e özel modüllerin veri modeli ve başlangıç senaryosu:
// - Kat karşılığı (arsa sahibi / yüklenici paylaşımı, aşamalar, yükümlülükler, belgeler, değişiklik geçmişi)
// - Proje süreci ve güvence takibi (resmî sitedeki 8 adımlı süreç; güvence yalnızca belge takibidir)
// Bütün kayıtlar TEMSİLİ DEMO VERİSİDİR. Arsa sahipleri, hisseler, tarihler ve belgeler örnektir;
// gerçek sözleşme, poliçe veya hukuki güvence bilgisi değildir.

export const CONTRACTOR = "yuklenici";
export type StepStatus = "Finalizado" | "En curso" | "Pendiente";
export const STEP_STATUSES: StepStatus[] = ["Pendiente", "En curso", "Finalizado"];

export type ShareOwner = {
  id: string;
  /** Örnek hissedar etiketi (gerçek kişi adı kullanılmaz). */
  name: string;
  /** Arsa sahibi payı içindeki hisse yüzdesi. */
  stake: number;
  note?: string;
};
export type Step = { key: string; title: string; status: StepStatus; date?: string; note?: string };
export type Obligation = { id: string; title: string; due: string; done: boolean; party: string };
export type AgreementDoc = { id: string; title: string; status: "Listo" | "En revisión" | "Eksik"; date?: string };
export type LandAgreement = {
  project: string;
  parcel: string;
  /** Sözleşmedeki arsa sahibi payı (% · brüt alan esaslı). */
  landRatio: number;
  owners: ShareOwner[];
  steps: Step[];
  obligations: Obligation[];
  documents: AgreementDoc[];
};
export type ShareHistory = { id: string; date: string; project: string; text: string };
export type LandShareState = {
  agreements: LandAgreement[];
  /** Bağımsız bölüm → arsa sahibi kimliği. Kayıt yoksa bölüm yüklenici payındadır. */
  owners: Record<string, string>;
  history: ShareHistory[];
};

export type ProcessState = Record<string, { steps: Step[]; guarantee: GuaranteeRecord }>;
export type GuaranteeRecord = {
  title: string;
  status: "Documento archivado" | "Documento pendiente" | "Fuera de alcance";
  note: string;
  checked?: string;
};

/** Etapas de trabajo publicadas por Grupo Capitel Urbano (grupocapitelurbano.com.py · "Cómo trabajamos"). */
export const PROCESS_STEPS: { key: string; title: string; detail: string }[] = [
  { key: "investigacion", title: "Investigación y análisis", detail: "Identificamos las oportunidades más rentables del mercado." },
  { key: "diseno", title: "Diseño y planificación", detail: "Proyectos con foco en la funcionalidad y la estética." },
  { key: "ejecucion", title: "Gestión y ejecución", detail: "Obra con altos estándares de calidad." },
  { key: "comercializacion", title: "Comercialización estratégica", detail: "Conexión con inversores y compradores." },
  { key: "entrega", title: "Entrega y postventa", detail: "Satisfacción y respaldo continuo." },
];

/** Etapas del acuerdo de canje por terreno (módulo no usado en esta demo). */
const AGREEMENT_STEPS = [
  ["reunion", "Reunión inicial"],
  ["evaluacion", "Evaluación del terreno y del proyecto"],
  ["acuerdo", "Contrato de canje (escribanía)"],
  ["reparto", "Aprobación del reparto de unidades"],
  ["permisos", "Proyecto y permisos municipales"],
  ["obra", "Inicio de obra"],
  ["entrega", "Control y entrega"],
  ["escritura", "Escrituración"],
] as const;
const steps = (done: number, active: number, dates: string[]): Step[] =>
  AGREEMENT_STEPS.map(([key, title], i) => ({
    key,
    title,
    status: i < done ? "Finalizado" : i < done + active ? "En curso" : "Pendiente",
    date: dates[i],
  }));
const processSteps = (done: number, dates: string[]): Step[] =>
  PROCESS_STEPS.map((p, i) => ({
    key: p.key,
    title: p.title,
    status: i < done ? "Finalizado" : i === done ? "En curso" : "Pendiente",
    date: dates[i],
  }));

// Capitel Urbano: los módulos de canje por terreno y de proceso de obra no se usan en esta demo.
void processSteps;
export const seedLandShare: LandShareState = { agreements: [], owners: {}, history: [] };
export const seedProcess: ProcessState = {};

/** Categorías de gastos de obra. */
export const EXPENSE_CATEGORIES = ["Materiales", "Mano de obra", "Alquiler de equipos", "Flete", "Gastos generales de obra"] as const;
