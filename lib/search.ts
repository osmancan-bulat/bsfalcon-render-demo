// Búsqueda global (DEMO): un índice de todos los registros de la empresa y del edificio simulado, en ambas monedas.
// Cada resultado pasa por las reglas centrales de acceso (lib/access.ts): un registro sin permiso no aparece ni por
// nombre, ni por monto, ni por descripción. Cada resultado abre directamente su registro (?abrir=tipo:id).
import { clientsOf, contractClientOf, suppliersOf } from "./enterprise.ts";
import { supplierKey } from "./suppliers.ts";
import {
  projects,
  customerList,
  contractNumber,
  contractCurrency,
  paymentRows,
  activeReceipts,
  installmentList,
  requestList,
  requestStatus,
  netPayable,
  workContracts,
  documents,
  reservedUnits,
  parkingsOf,
  pname,
  type EnterpriseState,
} from "./enterprise.ts";
import { units, unitById } from "./units.ts";
import { seedFleet } from "./fleet.ts";
import { seedTaxes } from "./taxes.ts";
import { seedBuildings, feeBalance } from "./buildings.ts";
import { curOf, type Currency } from "./currency.ts";
import { withView } from "./panel.ts";
import { canSeeRecord, RECORD_MODULE, type RecordKind, type Viewer } from "./access.ts";

export type SearchHit = {
  key: string;
  kind: RecordKind;
  /** Categoría visible ("Cliente", "Certificado de obra", "Vehículo"…). */
  category: string;
  title: string;
  detail: string;
  amount?: number;
  currency?: Currency;
  project?: string;
  /** Destino: pantalla del módulo + registro a abrir. */
  href: string;
  /** Contrato del comprador (cliente, contrato, cuota): habilita llamar, WhatsApp y cobrar desde el resultado. */
  contractId?: string;
};

/** Minúsculas y sin tildes: "Benítez" = "benitez"; "Ñ" se conserva como "n". */
export const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("es").replace(/\s+/g, " ").trim();

type Entry = SearchHit & { text: string; weight: number };
const open = (path: string, kind: string, id: string, extra = "") => `/${path}/?${extra ? extra + "&" : ""}abrir=${kind}:${encodeURIComponent(id)}`;
const depto = (id: string) => `Depto. ${unitById(id)?.label ?? id}`;

/** Índice completo (sin filtrar). Se construye en ambas monedas a la vez. */
export function buildIndex(s: EnterpriseState): Entry[] {
  return withView(null, () => {
    const out: Entry[] = [];
    const add = (e: Omit<Entry, "text">, ...words: (string | undefined)[]) =>
      out.push({ ...e, text: fold([e.title, e.detail, e.category, ...words].filter(Boolean).join(" · ")) });

    for (const p of projects)
      add({ key: `p-${p.id}`, kind: "project", category: "Proyecto", title: p.name, detail: `${p.status}`, project: p.id, href: p.id === "luzzo" ? "/luzzo/" : `/proyecto/?id=${p.id}`, weight: 9 });

    const sold = new Map(customerList(s).map((c) => [c.id, c]));
    const drafts = new Map((s.drafts ?? []).map((d) => [d.id, d]));
    const reserved = new Set(projects.flatMap((p) => reservedUnits(s, p.id)));
    for (const u of units) {
      // Sin nombre del comprador: los datos del cliente solo se ven con permiso de ventas
      const state = sold.has(u.id) ? "vendido" : drafts.has(u.id) ? "en firma" : reserved.has(u.id) ? "reservado" : "disponible";
      add({ key: `u-${u.id}`, kind: "unit", category: "Departamento", title: `${depto(u.id)} · ${pname(u.project)}`, detail: `${u.type} · ${state}`, project: u.project, href: open("unidades", "unit", u.id), weight: 6 }, u.label, `depto ${u.label}`, `departamento ${u.label}`);
    }
    // Cocheras: registros propios (0, 1 o varias por unidad); el resultado abre la ficha de la cochera.
    for (const pk of parkingsOf(s).filter((x) => !x.archived)) {
      const u = pk.unitId ? units.find((x) => x.id === pk.unitId) : undefined;
      add({ key: `pk-${pk.id}`, kind: "parking", category: "Cochera", title: `Cochera ${pk.code} · ${pname(pk.project)}`, detail: `${pk.level} · ${u ? `vinculada al ${depto(u.id)}` : "sin unidad"}`, project: pk.project, href: open("unidades", "parking", pk.id), weight: 4 }, pk.code, "cochera estacionamiento garaje");
    }

    const ccl = contractClientOf(s);
    const cls = new Map(clientsOf(s).map((x) => [x.id, x]));
    for (const c of sold.values()) {
      const cur = contractCurrency(s, c.id);
      const cl = cls.get(ccl[c.id] ?? "");
      // Teléfono y correo solo como términos de búsqueda: el resultado sigue sujeto al permiso de ventas.
      const contact = cl ? [cl.phone, cl.phone?.replace(/\D/g, ""), cl.whatsapp?.replace(/\D/g, ""), cl.email, cl.doc] : [];
      add({ key: `c-${c.id}`, kind: "customer", category: "Cliente", title: c.name, detail: `${depto(c.id)} · ${pname(c.project)}`, project: c.project, currency: cur, href: open("clientes", "customer", c.id), contractId: c.id, weight: 8 }, unitById(c.id)?.label, ...contact);
      add({ key: `k-${c.id}`, kind: "contract", category: "Contrato", title: `${contractNumber(c.id)} · ${c.name}`, detail: `${depto(c.id)} · firmado`, amount: c.price, currency: cur, project: c.project, href: open("contratos", "customer", c.id), contractId: c.id, weight: 7 }, "contrato boleto");
    }
    for (const d of drafts.values())
      add({ key: `d-${d.id}`, kind: "draft", category: "Contrato en firma", title: `${contractNumber(d.id)} · ${d.name}`, detail: `${depto(d.id)} · ${s.contractMeta[d.id]?.status ?? "Borrador"}`, amount: d.price, currency: curOf(d), project: d.project, href: open("contratos", "draft", d.id), weight: 7 }, "contrato firma");

    const people = new Map([...sold.values()].map((c) => [c.id, c.name]));
    for (const r of paymentRows(s).filter((r) => r.remaining > 0).slice(0, 400))
      add({ key: `i-${r.id}`, kind: "installment", category: "Cuota", title: `${r.label} · ${depto(r.customerId)}`, detail: `${people.get(r.customerId) ?? ""} · vence ${r.due.split("-").reverse().join("/")} · ${r.status}`, amount: r.remaining, currency: contractCurrency(s, r.customerId), project: r.project, href: open("cobros", "customer", r.customerId), contractId: r.customerId, weight: 3 }, people.get(r.customerId), "cuota anticipo pago");
    const ins = new Map(installmentList(s).map((i) => [i.id, i]));
    for (const rc of activeReceipts(s)) {
      const i = ins.get(rc.installmentId);
      if (!i) continue;
      add({ key: `r-${rc.id}`, kind: "receipt", category: "Cobro", title: `${rc.id} · ${people.get(i.customerId) ?? ""}`, detail: `${depto(i.customerId)} · ${rc.date.split("-").reverse().join("/")} · ${rc.method}`, amount: rc.amount, currency: contractCurrency(s, i.customerId), project: i.project, href: open("cuentas-corrientes", "customer", i.customerId), weight: 5 }, rc.reference, "recibo cobro pago");
    }

    const reqs = requestList(s);
    for (const r of reqs) {
      const kind: RecordKind = r.type === "Gasto de obra" ? "expense" : "request";
      const path = r.type === "Compra" ? "compras" : r.type === "Gasto de obra" ? "presupuestos" : "certificaciones";
      add({ key: `q-${r.id}`, kind, category: r.type === "Compra" ? "Orden de compra" : r.type, title: `${r.id} · ${r.company}`, detail: `${r.name} · ${requestStatus(s, r)}`, amount: netPayable(s, r), currency: curOf(r, "PYG"), project: r.project, href: open(path, "request", r.id), weight: 7 });
    }
    // Una entrada por ficha de proveedor (etapa 9): se encuentra por razón social, RUC, contacto o teléfono.
    for (const sp of suppliersOf(s)) {
      const n = reqs.filter((r) => supplierKey(r.company) === supplierKey(sp.name)).length;
      add({ key: `s-${sp.id}`, kind: "supplier", category: sp.kind, title: sp.name, detail: `${sp.ruc ? `RUC ${sp.ruc} · ` : ""}${n} certificados, compras o gastos`, href: open("proveedores", "supplier", sp.id), weight: 6 }, "proveedor contratista", sp.ruc, sp.ruc?.replace(/\D/g, ""), sp.contact, sp.phone, sp.phone?.replace(/\D/g, ""), sp.email);
    }
    for (const w of workContracts(s))
      add({ key: `w-${w.id}`, kind: "workcontract", category: "Contrato de obra", title: `${w.id} · ${w.company}`, detail: `${pname(w.project)} · ${w.packages.length} rubros`, amount: w.value, currency: "PYG", project: w.project, href: open("certificaciones", "workcontract", w.id), weight: 5 });

    const fleet = s.fleet ?? seedFleet;
    for (const v of fleet.vehicles)
      add({ key: `v-${v.id}`, kind: "vehicle", category: "Vehículo", title: `${v.plate} · ${v.brand} ${v.model}`, detail: `${v.type} · ${v.status}`, project: v.project, href: open("vehiculos", "vehicle", v.id), weight: 6 }, v.plate.replace(/\s/g, ""), "vehiculo patente chapa");
    const taxes = s.taxes ?? seedTaxes;
    for (const t of taxes.items)
      add({ key: `t-${t.id}`, kind: "tax", category: "Impuesto", title: t.name, detail: `${t.authority} · período ${t.period} · ${t.status} · fecha de ejemplo`, amount: t.amount, currency: "PYG", project: t.project, href: open("impuestos", "tax", t.id), weight: 6 }, t.id, "impuesto set");
    for (const d of documents)
      add({ key: `doc-${d.id}`, kind: "document", category: "Documento", title: d.name, detail: `${d.type} · ${d.status}`, project: d.project, href: open("expedientes", "document", d.id), weight: 5 }, d.id, "documento archivo");

    const b = s.buildings ?? seedBuildings;
    const bp = (tab: string, kind: string, id: string) => open("edificios", kind, id, `tab=${tab}`);
    for (const u of b.bunits) {
      add({ key: `bu-${u.unitId}`, kind: "bunit", category: "Unidad del edificio", title: `${u.label} · Consorcio LUZZO`, detail: `${u.residentType} · ${u.m2} m² · simulación`, project: "luzzo", href: bp("unidades", "bunit", u.unitId), weight: 4 }, "unidad consorcio");
      add({ key: `br-${u.unitId}`, kind: "resident", category: u.residentType === "Inquilino" ? "Residente" : "Propietario", title: u.residentType === "Inquilino" ? u.resident : u.owner, detail: `${u.label} · ${u.residentType === "Inquilino" ? `propietario ${u.owner}` : "propietario residente"} · simulación`, project: "luzzo", href: bp("propietarios", "resident", u.unitId), weight: 5 }, u.owner, u.resident, "propietario residente inquilino");
    }
    for (const f of b.fees) {
      const bal = feeBalance(b, f);
      add({ key: `f-${f.id}`, kind: "fee", category: "Expensa", title: `Expensa ${f.period.slice(5)}/${f.period.slice(0, 4)} · ${b.bunits.find((u) => u.unitId === f.unitId)?.label ?? f.unitId}`, detail: `${bal > 0 ? "saldo pendiente" : "pagada"} · simulación`, amount: bal > 0 ? bal : f.amount, currency: "PYG", project: "luzzo", href: bp("expensas", "fee", f.id), weight: 2 }, "expensa cuota consorcio");
    }
    for (const e of b.expenses)
      add({ key: `be-${e.id}`, kind: "bexpense", category: "Gasto común", title: e.concept, detail: `${e.provider} · ${e.paid ? "pagado" : "pendiente"} · simulación`, amount: e.amount, currency: "PYG", project: "luzzo", href: bp("gastos", "bexpense", e.id), weight: 3 });
    for (const o of b.orders)
      add({ key: `o-${o.id}`, kind: "order", category: "Mantenimiento", title: `${o.id} · ${o.title}`, detail: `${o.area} · ${o.provider} · ${o.status} · simulación`, amount: o.cost, currency: "PYG", project: "luzzo", href: bp("mantenimiento", "order", o.id), weight: 4 }, "mantenimiento orden");
    for (const x of b.incidents)
      add({ key: `in-${x.id}`, kind: "incident", category: "Incidencia", title: `${x.id} · ${x.title}`, detail: `${x.reportedBy} · ${x.status} · simulación`, project: "luzzo", href: bp("incidencias", "incident", x.id), weight: 3 }, "incidencia reclamo");
    for (const p of b.providers)
      add({ key: `bp-${p.id}`, kind: "bprovider", category: "Proveedor del edificio", title: p.name, detail: `${p.service} · simulación`, amount: p.monthly, currency: p.monthly ? "PYG" : undefined, project: "luzzo", href: bp("proveedores", "bprovider", p.id), weight: 3 });
    for (const v of b.services)
      add({ key: `sv-${v.id}`, kind: "service", category: "Servicio del edificio", title: v.name, detail: `${v.provider} · ${v.status} · simulación`, amount: v.amount, currency: "PYG", project: "luzzo", href: bp("servicios", "service", v.id), weight: 3 });
    for (const k of b.bookings)
      add({ key: `bk-${k.id}`, kind: "booking", category: "Reserva de amenity", title: `${k.amenity} · ${b.bunits.find((u) => u.unitId === k.unitId)?.label ?? k.unitId}`, detail: `${k.date.split("-").reverse().join("/")} · ${k.slot} · ${k.status}`, project: "luzzo", href: bp("reservas", "booking", k.id), weight: 2 }, "reserva amenity quincho");
    for (const d of b.docs)
      add({ key: `bd-${d.id}`, kind: "bdoc", category: "Documento del edificio", title: d.title, detail: `${d.kind} · ${d.status} · simulación`, project: "luzzo", href: bp("documentos", "bdoc", d.id), weight: 2 });
    return out;
  });
}

const PER_KIND = 4;
/**
 * Busca en el índice: todas las palabras deben aparecer (sin importar tildes ni mayúsculas). Aplica permisos y
 * proyecto elegido ANTES de devolver resultados; nunca se exponen registros sin permiso.
 */
export function search(s: EnterpriseState, query: string, o: { viewer?: Viewer; project?: string; limit?: number } = {}): SearchHit[] {
  const words = fold(query).split(" ").filter(Boolean);
  if (!words.length || words.join("").length < 2) return [];
  const allowed = buildIndex(s).filter(
    (e) => (o.viewer === undefined || canSeeRecord(o.viewer, e.kind, e.project)) && (!o.project || o.project === "all" || !e.project || e.project === o.project),
  );
  const hits = allowed.filter((e) => words.every((w) => e.text.includes(w)));
  const esc = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const starts = words.map((w) => new RegExp(`(^|[\\s·/(-])${esc(w)}`));
  // Prioridad: título que empieza igual > palabras que empiezan con lo buscado > peso del tipo de registro
  const score = (e: Entry) => (fold(e.title).startsWith(words.join(" ")) ? 4 : 0) + starts.filter((r) => r.test(e.text)).length * 3 + e.weight;
  hits.sort((a, b) => score(b) - score(a));
  const perKind = new Map<string, number>();
  const out: SearchHit[] = [];
  for (const h of hits) {
    const n = perKind.get(h.kind) ?? 0;
    if (n >= PER_KIND) continue;
    perKind.set(h.kind, n + 1);
    const { text: _t, weight: _w, ...hit } = h;
    out.push(hit);
    if (out.length >= (o.limit ?? 24)) break;
  }
  return out;
}

/** Módulo requerido por un resultado (para mostrar el motivo cuando se niega la apertura). */
export const moduleOf = (k: RecordKind) => RECORD_MODULE[k];
