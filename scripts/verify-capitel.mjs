// Pruebas específicas de Grupo Capitel Urbano: datos verificados de LUZZO, venta → contrato, plan de pagos,
// cobros parciales y totales, saldo del cliente, separación USD/PYG, recibos, permisos y documentos sensibles,
// impuestos y vehículos en el Centro de Vencimientos, expensas del edificio, transferencia post-entrega,
// navegación móvil, PWA, textos sin restos de otras empresas y restablecimiento de la demo.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  seedState,
  applyAction,
  summary,
  customerList,
  allCustomers,
  installmentList,
  paymentRows,
  accountOf,
  customerLedger,
  systemDocuments,
  contractCurrency,
  contractList,
  unitTaken,
  activeReceipts,
} from "../lib/enterprise.ts";
import { financialReport } from "../lib/reports.ts";
import { currencySummary, collectionSeries, dueBoard, projectStatus, inWindow, dueKind, DEMO_DATE, spaceDues, spaceCounts, amountParts } from "../lib/panel.ts";
import { SECTION_MODULE, actionRequirement, MODULES } from "../lib/security.ts";
import { PORTFOLIO, LUZZO_FACTS, COMPANY } from "../lib/portfolio.ts";
import { units, unitById, LUZZO_TYPES } from "../lib/units.ts";
import { setCurrencyView, toPyg, toUsd, DEFAULT_FX } from "../lib/currency.ts";
import { moneyIn } from "../lib/data.ts";
import { isDelivered } from "../lib/aftersales.ts";
import { buildingCash, buildingSummary, feeBalance, unitFeeAccount, feeFor } from "../lib/buildings.ts";
import { dueItems, dueSummary, bucketOfDue, isDueAlert } from "../lib/vencimientos.ts";
import { ROLE_DEFAULTS, checkAction, effectivePermissions } from "../lib/security.ts";
import { toKurus, buildSchedule } from "../lib/plan.ts";

let checks = 0;
const test = (name, fn) => {
  try {
    fn();
  } finally {
    setCurrencyView(null);
  }
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);
const inView = (c, fn) => {
  setCurrencyView(c);
  try {
    return fn();
  } finally {
    setCurrencyView(null);
  }
};
const r2 = (n) => Math.round(n * 100) / 100;
const FREE = "luzzo-33"; // 2 dormitorios, libre en el escenario inicial
const sale = (id, over = {}) => {
  const u = unitById(id);
  const price = 140000;
  return {
    id,
    project: "luzzo",
    name: "Comprador de prueba",
    unit: u.label,
    price,
    listPrice: u.listPrice,
    deposit: 0,
    depositExpected: 28000,
    installment: 0,
    paidMonths: 0,
    currency: "USD",
    plan: { deposits: [{ amount: 28000, due: "2026-11-15" }], count: 30, firstDue: "2026-12-15", interim: [{ amount: 28000, due: "2028-11-15", label: "Saldo contra entrega" }] },
    ...over,
  };
};

test("Verified LUZZO data: 13 levels, 60 units (20 × 47 m² + 40 × 81 m²), 60 parking spaces; planned buildings without invented data", () => {
  const lz = units.filter((u) => u.project === "luzzo");
  assert.equal(lz.length, 60);
  assert.equal(lz.filter((u) => u.gross === 47).length, 20);
  assert.equal(lz.filter((u) => u.gross === 81).length, 40);
  assert.equal(new Set(lz.map((u) => u.parking)).size, 60);
  assert.equal(LUZZO_TYPES["1D"].gross, 47);
  assert.equal(LUZZO_TYPES["2D"].baths, 2);
  const facts = Object.fromEntries(LUZZO_FACTS.map(([k, v]) => [k, v]));
  assert.equal(facts.Niveles, "13");
  assert.equal(facts.Cocheras, "60");
  assert.match(facts.Entrega, /A confirmar/);
  assert.equal(COMPANY.legal, "Grupo Capitel Urbano S.A.");
  const planned = PORTFOLIO.filter((p) => p.status === "En planificación");
  assert.equal(planned.length, 2);
  for (const p of planned) assert(!p.image && p.location === "A definir" && /Sin datos publicados/.test(p.facts));
  // Las imágenes oficiales usadas existen en el proyecto
  for (const f of ["logo.png", "logo-light.png", "luzzo-logo.png", "planta-1hab.webp", "planta-2hab.webp", "fachada-hum-1.webp"])
    assert(fs.existsSync(path.join("public/images/capitel", f)), f);
});

test("Sale → draft → signature → contract: unit blocked, plan equals price, receivables created", () => {
  let s = seed();
  const before = inView("USD", () => summary(s));
  s = applyAction(s, { type: "contract", record: sale(FREE), status: "Borrador" });
  assert(unitTaken(s, FREE));
  assert.equal(inView("USD", () => summary(s)).revenue, before.revenue, "un borrador no tiene impacto financiero");
  s = applyAction(s, { type: "contract-status", id: FREE, status: "Pendiente de firma" });
  s = applyAction(s, { type: "contract-sign", id: FREE, depositPaid: 28000 });
  const v = contractList(s).find((c) => c.id === FREE);
  assert.equal(v.status, "Activo");
  const after = inView("USD", () => summary(s));
  assert.equal(after.revenue, before.revenue + 140000);
  assert.equal(after.cash, before.cash + 28000);
  const rows = installmentList(s).filter((i) => i.customerId === FREE);
  assert.equal(rows.length, 31); // 30 cuotas + saldo contra entrega
  assert.equal(toKurus(28000 + rows.reduce((a, r) => a + r.amount, 0)), toKurus(140000));
  assert(systemDocuments(s, FREE).some((d) => d.href.startsWith("/documento/?tipo=contrato")));
});

test("Payment plan accuracy for every contract and draft, in USD and PYG", () => {
  const s = seed();
  for (const c of [...s.contracts, ...s.drafts]) {
    const sch = buildSchedule(c.price, c.plan);
    const total = sch.depositTotal + sch.rows.reduce((a, r) => a + r.amount, 0);
    assert.equal(toKurus(total), toKurus(c.price), c.id);
  }
  const pyg = s.contracts.find((c) => c.currency === "PYG");
  assert(pyg && pyg.price === 590000000);
  // Guaraníes: cuotas enteras (sin decimales)
  assert(buildSchedule(pyg.price, pyg.plan).rows.every((r) => Number.isInteger(r.amount)));
});

test("Partial and full receipts update the right installment, the customer balance and cash exactly once", () => {
  let s = seed();
  const c = customerList(s).find((x) => x.id === "luzzo-19");
  const a0 = inView("USD", () => accountOf(s, c));
  const row = paymentRows(s).find((r) => r.customerId === "luzzo-19" && r.installmentId && r.remaining > 0);
  s = applyAction(s, { type: "receipt", installmentId: row.installmentId, amount: 1000, method: "Transferencia bancaria", reference: "TRF-PARCIAL" });
  const a1 = inView("USD", () => accountOf(s, customerList(s).find((x) => x.id === "luzzo-19")));
  assert.equal(a1.collected, r2(a0.collected + 1000));
  assert.equal(a1.balance, r2(a0.balance - 1000));
  const r1 = paymentRows(s).find((r) => r.id === row.id);
  assert.equal(r1.paid, 1000);
  assert.equal(r1.remaining, r2(row.remaining - 1000));
  s = applyAction(s, { type: "receipt", installmentId: row.installmentId, amount: r1.remaining, method: "Transferencia bancaria", reference: "TRF-SALDO" });
  assert.equal(paymentRows(s).find((r) => r.id === row.id).status, "Pagada");
  assert.throws(() => applyAction(s, { type: "receipt", installmentId: row.installmentId, amount: 1, method: "Efectivo", reference: "X" }), /no puede superar/);
  // Ningún otro contrato cambia
  const other = inView("USD", () => accountOf(s, customerList(s).find((x) => x.id === "luzzo-4")));
  assert.equal(other.balance, inView("USD", () => accountOf(seed(), customerList(seed()).find((x) => x.id === "luzzo-4"))).balance);
});

test("Remaining customer debt equals price minus everything collected, ledger agrees", () => {
  const s = seed();
  for (const c of allCustomers(s)) {
    const cur = contractCurrency(s, c.id);
    const a = inView(cur, () => accountOf(s, customerList(s).find((x) => x.id === c.id)));
    assert.equal(r2(a.balance), r2(c.price - a.collected), c.id);
    const ledger = inView(cur, () => customerLedger(s, c.id));
    assert.equal(r2(ledger.at(-1).balance), r2(a.balance), c.id);
  }
});

test("USD and PYG are never summed: each view only contains its own contracts; FX only affects informative lines", () => {
  const s = seed();
  const usd = inView("USD", () => summary(s));
  const pyg = inView("PYG", () => summary(s));
  const all = customerList(s);
  const usdIds = all.filter((c) => (c.currency ?? "USD") === "USD").map((c) => c.id);
  const pygIds = all.filter((c) => c.currency === "PYG").map((c) => c.id);
  assert(usdIds.length > 20 && pygIds.length >= 4);
  assert.equal(inView("USD", () => customerList(s)).length, usdIds.length);
  assert.equal(inView("PYG", () => customerList(s)).length, pygIds.length);
  assert.equal(r2(usd.revenue), r2(all.filter((c) => usdIds.includes(c.id)).reduce((a, c) => a + c.price, 0)));
  assert.equal(r2(pyg.revenue), r2(all.filter((c) => pygIds.includes(c.id)).reduce((a, c) => a + c.price, 0)));
  // Un monto en guaraníes nunca aparece como dólares
  assert(pyg.revenue > 1e9 && usd.revenue < 1e8);
  // Cambiar el tipo de cambio no modifica ningún monto registrado
  const s2 = applyAction(s, { type: "fx-set", PYG: 8000, date: "2026-11-15" });
  assert.deepEqual(inView("USD", () => summary(s2)), usd);
  assert.deepEqual(inView("PYG", () => summary(s2)), pyg);
  assert.equal(toPyg(100, "USD", { PYG: 8000, date: "" }), 800000);
  assert.equal(toUsd(800000, "PYG", { PYG: 8000, date: "" }), 100);
  assert.throws(() => applyAction(s, { type: "fx-set", PYG: 0, date: "2026-11-15" }));
  assert.equal(DEFAULT_FX.PYG, 7300);
  // Formato
  assert.equal(moneyIn(82000, "USD"), "US$ 82.000");
  assert.equal(moneyIn(1565.19, "USD"), "US$ 1.565,19");
  assert.equal(moneyIn(598000000, "PYG"), "₲ 598.000.000");
});

test("Receipts: numbered, linked to the contract and issued in the contract currency", () => {
  let s = seed();
  const pygRow = paymentRows(s).find((r) => r.customerId === "luzzo-15" && r.installmentId && r.remaining > 0);
  s = applyAction(s, { type: "receipt", installmentId: pygRow.installmentId, amount: 5000000, method: "Depósito bancario", reference: "DEP-1" });
  const rec = activeReceipts(s).at(-1);
  assert.match(rec.id, /^REC-\d{4}$/);
  assert.equal(rec.installmentId, pygRow.installmentId);
  // El recibo hereda la moneda del contrato (lo usa la vista de impresión)
  const contractOfReceipt = rec.installmentId.replace(/-[^-]+$/, "");
  assert.equal(contractCurrency(s, contractOfReceipt), "PYG");
  assert(systemDocuments(s, "luzzo-15").some((d) => d.href === `/documento/?tipo=recibo&id=${rec.id}`));
  // La vista de impresión calcula la moneda del recibo con la misma regla
  const print = fs.readFileSync("components/enterprise/print-document.tsx", "utf8");
  assert(print.includes('p.tur === "recibo"') && print.includes('.replace(/-[^-]+$/, "")'));
});

test("Permissions and sensitive documents: roles, flags and the document gate agree", () => {
  for (const r of ["viewer", "architect", "buildings"]) assert(!effectivePermissions({ role: r }).flags.sensitiveDocs, r);
  for (const r of ["admin", "finance", "sales"]) assert(effectivePermissions({ role: r }).flags.sensitiveDocs, r);
  assert(!effectivePermissions({ role: "sales" }).flags.download);
  assert.equal(checkAction({ role: "buildings" }, "bld-transfer"), null);
  assert(checkAction({ role: "sales" }, "bld-transfer"));
  assert(checkAction({ role: "architect" }, "receipt"));
  // Cada tipo de documento sensible del control de acceso existe en la vista de impresión
  const gate = fs.readFileSync("components/security/document-gate.tsx", "utf8");
  const print = fs.readFileSync("components/enterprise/print-document.tsx", "utf8");
  const kinds = [...gate.matchAll(/^\s+([a-z]+): \{ label:/gm)].map((m) => m[1]);
  assert(kinds.length >= 8);
  for (const k of kinds) assert(print.includes(`"${k}"`), k);
  assert(gate.includes("requireReauth") && gate.includes("sensitiveDocs"));
  for (const k of Object.keys(ROLE_DEFAULTS)) assert(ROLE_DEFAULTS[k].modules.guvenlik !== undefined);
});

test("Tax and vehicle reminders appear in the due center with buckets; date, owner and lead time are editable", () => {
  let s = seed();
  const items = dueItems(s, 200);
  const cats = new Set(items.map((i) => i.cat));
  for (const c of ["Cuotas de clientes", "Impuestos", "Vehículos · patente", "Vehículos · seguro", "Vehículos · mantenimiento", "Proveedores", "Contratos", "Gastos del edificio", "Expensas", "Mantenimiento y servicios", "Recordatorios"])
    assert(cats.has(c), c);
  const sum = dueSummary(items);
  assert(sum.overdue.length > 0 && sum.week.length > 0 && sum.month.length > 0);
  for (const x of sum.overdue) assert.equal(bucketOfDue(x), "Vencidos");
  // Impuestos: fechas de ejemplo, nunca presentadas como oficiales
  for (const t of items.filter((i) => i.cat === "Impuestos")) assert.match(t.detail, /fecha de ejemplo/);
  const tax = items.find((i) => i.id === "IMP:IMP-001");
  s = applyAction(s, { type: "due-meta", id: tax.id, meta: { due: "2026-11-25", owner: "Dirección", lead: 10 } });
  const t2 = dueItems(s).find((i) => i.id === tax.id);
  assert.equal(t2.due, "2026-11-25");
  assert.equal(t2.owner, "Dirección");
  assert.equal(t2.lead, 10);
  assert(t2.edited);
  assert.throws(() => applyAction(s, { type: "due-meta", id: tax.id, meta: { lead: 200 } }));
  s = applyAction(s, { type: "tax-done", id: "IMP-001" });
  assert(dueItems(s).find((i) => i.id === tax.id).done);
  assert.throws(() => applyAction(s, { type: "tax-done", id: "IMP-001" }));
  // Completar un seguro de vehículo genera el próximo vencimiento en el centro
  s = applyAction(s, { type: "vehicle-obligation-complete", id: "OBL-003", date: "2026-11-15", paid: 6800000, nextDue: "2027-11-20" });
  assert(!dueItems(s).some((i) => i.id === "VEH:OBL-003"));
  assert.equal(dueItems(s, 400).filter((i) => i.cat === "Vehículos · seguro" && i.due === "2027-11-20").length, 1);
});

test("Building fees: generate a period once, partial and full collection, overpayment rejected, arrears computed", () => {
  let s = seed();
  const b0 = s.buildings;
  const bld = b0.buildings[0].id;
  s = applyAction(s, { type: "bld-fee-generate", building: bld, period: "2026-12", due: "2026-12-10" });
  const dec = s.buildings.fees.filter((f) => f.period === "2026-12");
  assert.equal(dec.length, b0.bunits.length);
  for (const f of dec) assert.equal(f.amount, feeFor(s.buildings.bunits.find((u) => u.unitId === f.unitId).m2, b0.buildings[0].feePerM2));
  assert.throws(() => applyAction(s, { type: "bld-fee-generate", building: bld, period: "2026-12", due: "2026-12-10" }), /ya fueron generadas/);
  const fee = dec[0];
  s = applyAction(s, { type: "bld-fee-pay", feeId: fee.id, amount: 100000, date: "2026-11-15", method: "Efectivo" });
  assert.equal(feeBalance(s.buildings, fee), fee.amount - 100000);
  assert.throws(() => applyAction(s, { type: "bld-fee-pay", feeId: fee.id, amount: fee.amount, date: "2026-11-15", method: "Efectivo" }), /supera el saldo/);
  s = applyAction(s, { type: "bld-fee-pay", feeId: fee.id, amount: fee.amount - 100000, date: "2026-11-15", method: "Efectivo" });
  assert.equal(feeBalance(s.buildings, fee), 0);
  assert.throws(() => applyAction(s, { type: "bld-fee-pay", feeId: fee.id, amount: 1, date: "2026-11-15", method: "Efectivo" }), /ya está pagada/);
  const sum = buildingSummary(s.buildings, bld);
  assert.equal(sum.balance, r2(sum.charged - sum.collected));
  assert(sum.morosos > 0 && sum.overdue > 0);
  const contactUnit = s.buildings.bunits[0];
  s = applyAction(s, { type: "bld-unit-contact", unitId: contactUnit.unitId, phone: "+595 981 123456" });
  assert.equal(s.buildings.bunits.find((u) => u.unitId === contactUnit.unitId).phone, "+595 981 123456");
  assert.throws(() => applyAction(s, { type: "bld-unit-contact", unitId: contactUnit.unitId, phone: "incorrecto" }), /teléfono no válido/);
  const openingCashBefore = buildingCash(s.buildings, bld);
  const companyCashBeforeOpening = inView("PYG", () => summary(s)).cash;
  s = applyAction(s, { type: "bld-opening", building: bld, amount: 2000000 });
  assert.equal(buildingCash(s.buildings, bld), openingCashBefore + 2000000);
  assert.equal(inView("PYG", () => summary(s)).cash, companyCashBeforeOpening);
  assert.throws(() => applyAction(s, { type: "bld-opening", building: bld, amount: 1 }), /ya fue registrado/);
  assert.throws(() => applyAction(seed(), { type: "bld-opening", building: bld, amount: -1 }), /importe válido/);
  // Gastos del edificio: pago registrado solo en la cuenta del consorcio.
  const cashBeforeExpense = inView("PYG", () => summary(s)).cash;
  const expenseBefore = sum.expenses;
  s = applyAction(s, { type: "bld-expense", record: { building: bld, date: "2026-11-15", concept: "Reparación de prueba", category: "Mantenimiento", provider: "Proveedor de prueba", amount: 250000, paid: true } });
  assert.equal(buildingSummary(s.buildings, bld).expenses, expenseBefore + 250000);
  assert.equal(inView("PYG", () => summary(s)).cash, cashBeforeExpense);
  // Reservas de amenities: sin doble reserva
  const u = s.buildings.bunits[0].unitId;
  s = applyAction(s, { type: "bld-booking", record: { building: bld, amenity: "Quincho 2", unitId: u, date: "2026-11-28", slot: "19:00–23:59" } });
  assert.throws(() => applyAction(s, { type: "bld-booking", record: { building: bld, amenity: "Quincho 2", unitId: u, date: "2026-11-28", slot: "19:00–23:59" } }), /ya está reservado/);
  // Mantenimiento
  s = applyAction(s, { type: "bld-order", record: { building: bld, title: "Cambio de filtros", area: "Piscina", kind: "Preventivo", provider: "Proveedor", due: "2026-11-30", cost: 300000 } });
  const ot = s.buildings.orders[0];
  assert.equal(ot.status, "Pendiente");
  s = applyAction(s, { type: "bld-order-status", id: ot.id, status: "Resuelto" });
  assert.equal(s.buildings.orders[0].status, "Resuelto");
});

test("Post-delivery transfer: only units with keys delivered; sales debt and building fees stay separate", () => {
  let s = seed();
  const id = "luzzo-4"; // contrato con saldo y cuotas vencidas
  const debt0 = inView("USD", () => accountOf(s, customerList(s).find((c) => c.id === id))).balance;
  assert(!isDelivered(s.aftersales, id), "LUZZO no está entregado en el escenario");
  const tr = { type: "bld-transfer", unitId: id, label: "104", m2: 81, owner: "Propietaria", resident: "", residentType: "Propietario", date: "2026-11-15" };
  assert.throws(() => applyAction(s, tr), /entrega de llaves/);
  for (const key of ["saldo", "inspeccion", "llaves"]) s = applyAction(s, { type: "handover-step", unit: id, key, date: "2026-11-15" });
  assert(isDelivered(s.aftersales, id));
  assert.throws(() => applyAction(s, { type: "handover-step", unit: id, key: "administracion", date: "2026-11-15" }), /Administración de edificios/);
  const usdBefore = inView("USD", () => summary(s));
  s = applyAction(s, tr);
  assert(s.buildings.bunits.some((u) => u.unitId === id && !u.sim));
  assert.equal(s.aftersales.handover[id].administracion, "2026-11-15");
  assert.throws(() => applyAction(s, tr), /ya está en administración/);
  // La deuda de compraventa no cambia ni pasa a expensas
  assert.equal(inView("USD", () => accountOf(s, customerList(s).find((c) => c.id === id))).balance, debt0);
  assert.deepEqual(inView("USD", () => summary(s)), usdBefore);
  assert.equal(unitFeeAccount(s.buildings, id).charged, 0);
  // Las expensas del período siguiente incluyen la unidad transferida, sin tocar la cuenta de compraventa
  s = applyAction(s, { type: "bld-fee-generate", building: s.buildings.buildings[0].id, period: "2027-01", due: "2027-01-10" });
  assert.equal(unitFeeAccount(s.buildings, id).charged, feeFor(81));
  assert.equal(inView("USD", () => accountOf(s, customerList(s).find((c) => c.id === id))).balance, debt0);
  // Un cobro de expensas no cambia la caja de la desarrolladora
  const fee = s.buildings.fees.find((f) => f.unitId === id);
  const cash0 = inView("PYG", () => summary(s)).cash;
  s = applyAction(s, { type: "bld-fee-pay", feeId: fee.id, amount: fee.amount, date: "2026-11-15", method: "Transferencia bancaria" });
  assert.equal(inView("PYG", () => summary(s)).cash, cash0);
});

test("Mobile navigation and PWA: bottom bar links to real routes, manifest and service worker exist", () => {
  const routes = fs.readFileSync("app/[section]/page.tsx", "utf8").match(/"([a-z-]+)",/g).map((x) => x.slice(1, -2));
  const cfg = fs.readFileSync("components/capitel/nav-config.ts", "utf8");
  const hrefs = [...cfg.matchAll(/href: "\/([a-z-]+)\/"/g), ...cfg.matchAll(/href: `\/([a-z-]+)\//g)].map((m) => m[1]);
  assert(hrefs.length >= 4, hrefs.join(","));
  for (const h of hrefs) assert(routes.includes(h), h);
  // Todos los enlaces internos de la app apuntan a rutas existentes
  const dirs = ["components", "lib"];
  const files = dirs.flatMap((d) => fs.readdirSync(d, { recursive: true }).filter((f) => /\.(tsx|ts)$/.test(f)).map((f) => path.join(d, f)));
  const known = new Set([...routes, "documento", "images", "icons", "manifest.webmanifest", "sw.js", ""]);
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:href=|href:\s*|push\(|replace\(|location\.href\s*=\s*)["`]\/([a-z-]*)/g)) assert(known.has(m[1]), `${f}: /${m[1]}`);
  }
  const man = JSON.parse(fs.readFileSync("public/manifest.webmanifest", "utf8"));
  assert.equal(man.display, "standalone");
  assert(routes.includes(man.start_url.replaceAll("/", "")));
  for (const i of man.icons) assert(fs.existsSync(path.join("public", i.src)), i.src);
  const sw = fs.readFileSync("public/sw.js", "utf8");
  assert(sw.includes("notificationclick") && sw.includes("openWindow"));
  assert(!/pushManager|subscribe\(/.test(sw), "la demo no simula push real");
});

test("No leftover text from other companies or Turkish in the interface sources", () => {
  for (const f of fs.readdirSync("app").filter((x) => x.endsWith(".css")))
    assert(!/(Falcon|CEYCON|Güzel|EDIFICA|yetkiniz|yazdırma)/.test(fs.readFileSync(path.join("app", f), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")), `app/${f} has leftover visible text`);
  const files = ["app", "components", "lib"].flatMap((d) => fs.readdirSync(d, { recursive: true }).filter((f) => /\.(tsx|ts)$/.test(f)).map((f) => path.join(d, f)));
  const bad = /(By Güzel|Guzel|Güzel|EDIFICA|Edifica|Falcon Yapı|CEYCON|Alanya|Antalya|lofty|alion|vtower|v tower|business one|nergis|cengilli|agva)/i;
  // Letras turcas y palabras turcas frecuentes que no llevan letras especiales (Tahsil, Konut, Vade, Gecikmeli…)
  // Palabras turcas sin letras especiales encontradas en revisiones anteriores (etiquetas, títulos, opciones)
  const trWords = /\b(planlanan|Planlanan|Bekleniyor|raporu|Raporlama|Tamamla|Tamamlanan|Yedekler|Sorumlu|Teslim|Taraf|Doluluk|Stok|Belge|Belirtilmedi|Devam eden|Finansal|Malzeme|Kontrol|gerekli|Ad Soyad|Ad soyad|Takip|Devralan|Taraflar|olur)\b/;
  const tr = /[ğışİŞĞ]|["'>`]\s*(Tahsil|Konut|Taksit|Vade |Gecik|Kalan alacak|Tutar|Proje |Durum|Daire)\b|\b(dahil|zemin|bodrum)\b|"2\+1"/;
  // Única excepción: el diccionario de revisión interna (turco) y su selector, que solo existen con las opciones de
  // desarrollador habilitadas en la compilación (lib/dev-config). La demo publicada no los incluye.
  const REVIEW_ONLY = new Set([path.join("lib", "i18n", "tr.ts"), path.join("lib", "i18n", "tr-modules.ts"), path.join("lib", "i18n", "tr-sales.ts"), path.join("components", "dev", "dev-options.tsx")]);
  for (const f of files) {
    if (REVIEW_ONLY.has(f)) continue;
    const lines = fs.readFileSync(f, "utf8").split(/\r?\n/);
    lines.forEach((l, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(l)) return; // comentarios de código
      l = l.replace(/\s\/\/ .*$/, "");
      assert(!bad.test(l), `${f}:${i + 1} ${l.trim().slice(0, 80)}`);
      assert(!tr.test(l), `${f}:${i + 1} ${l.trim().slice(0, 80)}`);
      assert(!trWords.test(l.replace(/"[a-z0-9-]+"/g, "\"\"")), `${f}:${i + 1} ${l.trim().slice(0, 80)}`); // las claves internas de almacenamiento no se muestran
    });
  }
});

test("Demo reset restores buildings, taxes, vehicles and sales to the initial scenario", () => {
  let s = seed();
  s = applyAction(s, { type: "bld-fee-generate", building: s.buildings.buildings[0].id, period: "2026-12", due: "2026-12-10" });
  s = applyAction(s, { type: "tax-done", id: "IMP-001" });
  s = applyAction(s, { type: "contract", record: sale(FREE) });
  s = applyAction(s, { type: "reset" });
  assert.deepEqual(s.buildings, seedState.buildings);
  assert.deepEqual(s.taxes, seedState.taxes);
  assert.deepEqual(s.fleet, seedState.fleet);
  assert(!unitTaken(s, FREE));
  assert.equal(s.audit.length, seedState.audit.length);
  assert.equal(financialReport(s, { project: "all" }).contracted, financialReport(seed(), { project: "all" }).contracted);
});

test("Login: one-tap owner entry, roles apart, confirmed demo reset limited to this demo's local records", () => {
  const src = fs.readFileSync("components/login.tsx", "utf8");
  assert(src.includes('start("admin")'), "owner one-tap entry");
  assert(/view === "roles"/.test(src), "other roles in a separate panel");
  assert(src.includes('const DEMO_PREFIX = "capitel-"'), "reset limited to capitel- records");
  assert(/startsWith\(DEMO_PREFIX\)/.test(src) && !/localStorage\.clear\(\)/.test(src), "no global storage wipe");
  assert(src.includes("Sí, restablecer") && src.includes("Cancelar"), "reset asks for confirmation");
  assert(/!auth\.tourAllowed && !auth\.user && <DemoReset/.test(src), "reset offered only when accounts closed the presentation mode");
  for (const k of ["capitel-seguridad-v1", "capitel-sesion-v1", "capitel-enterprise-v1"]) assert(k.startsWith("capitel-"));
});

// ---------------- Panel general ----------------
const openOverdueUsd = (s) => inView("USD", () => paymentRows(s).find((r) => r.installmentId && r.remaining > 0 && r.due < DEMO_DATE));

test("Panel: USD and PYG summaries come from their own contracts and are never added together", () => {
  const s = seed();
  const usd = currencySummary(s, "USD"), pyg = currencySummary(s, "PYG");
  assert.equal(usd.contracted, inView("USD", () => financialReport(s, { project: "all" }).contracted));
  assert.equal(pyg.contracted, inView("PYG", () => financialReport(s, { project: "all" }).contracted));
  assert.equal(usd.contracts + pyg.contracts, allCustomers(s).length);
  assert.equal(usd.balance, r2(usd.contracted - usd.collected));
  assert.equal(pyg.balance, r2(pyg.contracted - pyg.collected));
  assert(usd.contracted < 1e8 && pyg.contracted > 1e8, "each row stays in its currency scale");
  assert.equal(usd.overdue, inView("USD", () => financialReport(s, { project: "all" }).overdue));
});

test("Panel: cash and bank balance is the cash engine figure, not the accumulated collections", () => {
  const s = seed();
  for (const c of ["USD", "PYG"]) {
    const x = currencySummary(s, c);
    assert.equal(x.cash, inView(c, () => summary(s, "all").cash));
    assert.notEqual(x.cash, x.collected);
  }
});

test("Panel: a collection and its reversal move collected, month figures and chart, and net to zero", () => {
  let s = seed();
  const row = openOverdueUsd(s);
  const before = currencySummary(s, "USD");
  const chartBefore = collectionSeries(s, "USD").points.find((p) => p.current).actual;
  s = applyAction(s, { type: "receipt", installmentId: row.installmentId, amount: row.remaining, method: "Transferencia bancaria", reference: "T-1" });
  const after = currencySummary(s, "USD");
  assert.equal(after.collected, r2(before.collected + row.remaining));
  assert.equal(after.monthInflow, r2(before.monthInflow + row.remaining));
  assert.equal(after.monthPaid, before.monthPaid, "paying an October debt does not count as paying November installments");
  assert.equal(after.overdue, r2(before.overdue - row.remaining));
  assert.equal(collectionSeries(s, "USD").points.find((p) => p.current).actual, r2(chartBefore + row.remaining));
  assert.equal(currencySummary(s, "PYG").collected, currencySummary(seed(), "PYG").collected, "PYG untouched");
  const rec = s.receipts[s.receipts.length - 1];
  s = applyAction(s, { type: "receipt-reverse", id: rec.id, reason: "prueba" });
  const rev = currencySummary(s, "USD");
  assert.equal(rev.collected, before.collected);
  assert.equal(rev.overdue, before.overdue);
  assert.equal(rev.monthInflow, before.monthInflow);
  assert.equal(collectionSeries(s, "USD").points.find((p) => p.current).actual, chartBefore);
});

test("Panel: chart shows collected for 6 past months and pending for the next 6, from payment plans", () => {
  const s = seed();
  const { points, overdue } = collectionSeries(s, "USD");
  assert.equal(points.length, 12);
  assert(points.slice(0, 6).every((p) => p.actual !== null) && points.slice(6).every((p) => p.actual === null));
  assert(points.slice(5).every((p) => p.expected !== null) && points.slice(0, 5).every((p) => p.expected === null));
  const dec = points.find((p) => p.month === "2026-12");
  assert.equal(dec.expected, inView("USD", () => r2(paymentRows(s).filter((r) => r.due.startsWith("2026-12")).reduce((a, r) => a + r.remaining, 0))));
  assert.equal(overdue, currencySummary(s, "USD").overdue);
});

test("Panel: due windows are exact and do not overlap (1–7 and 8–30), building simulation is kept apart", () => {
  const s = seed();
  const b = dueBoard(s);
  assert(b.windows.vencidos.items.every((d) => d.due < DEMO_DATE));
  assert(b.windows.hoy.items.every((d) => d.due === DEMO_DATE));
  const ids = Object.values(b.windows).flatMap((w) => w.items.map((d) => d.id));
  assert.equal(new Set(ids).size, ids.length, "windows do not overlap");
  assert(inWindow({ due: "2026-11-22" }, "7") && !inWindow({ due: "2026-11-23" }, "7") && inWindow({ due: "2026-11-23" }, "30") && inWindow({ due: "2026-12-15" }, "30") && !inWindow({ due: "2026-12-16" }, "30"));
  const all = Object.values(b.windows).flatMap((w) => w.items);
  assert(all.every((d) => dueKind(d) !== "edificio"), "no building items in company board");
  assert(b.windows.vencidos.cobros.every((d) => d.cat === "Cuotas de clientes" || d.cat === "Contratos"));
  assert(b.windows["30"].pagos.some((d) => d.cat === "Impuestos") && b.windows["30"].pagos.some((d) => d.cat.startsWith("Vehículos")));
  assert(b.windows["30"].cobros.some((d) => d.currency === "PYG") && b.windows["30"].cobros.some((d) => d.currency === "USD"), "both currencies listed");
});

test("Panel: LUZZO status updates with sales, expenses and construction progress", () => {
  let s = seed();
  const p0 = projectStatus(s);
  assert.equal(p0.progress.value, 35);
  assert.equal(p0.stock.sold + p0.stock.reserved + p0.stock.available + p0.stock.delivered, 60);
  assert.equal(p0.pending.length, p0.pendingTotals.certificados + p0.pendingTotals.compras);
  s = applyAction(s, { type: "contract", record: sale(FREE) });
  const p1 = projectStatus(s);
  assert.equal(p1.stock.sold, p0.stock.sold + 1);
  assert.equal(p1.stock.available, p0.stock.available - 1);
  assert.equal(currencySummary(s, "USD").contracted, r2(currencySummary(seed(), "USD").contracted + 140000));
  const cash0 = currencySummary(s, "PYG").cash;
  s = applyAction(s, { type: "expense", record: { project: "luzzo", category: "Gasto menor de obra", company: "Ferretería", name: "Arena", amount: 5000000, date: DEMO_DATE } });
  assert.equal(projectStatus(s).budget.spent, r2(p1.budget.spent + 5000000));
  assert.equal(currencySummary(s, "PYG").cash, r2(cash0 - 5000000));
  assert.equal(currencySummary(s, "USD").cash, currencySummary(applyAction(seed(), { type: "contract", record: sale(FREE) }), "USD").cash, "PYG expense does not touch USD cash");
  s = applyAction(s, { type: "work", id: "w2", patch: { progress: 100 } });
  assert.equal(projectStatus(s).progress.value, Math.round(15 + 35 + 20 * 0.12 + 20 * 0.04));
});

test("Panel: company financial blocks are gated by role; roles without finance do not see them", () => {
  for (const r of ["sales", "buildings", "viewer", "architect"]) assert.equal(ROLE_DEFAULTS[r].modules.finans, "none", r);
  assert.equal(ROLE_DEFAULTS.admin.modules.finans, "edit");
  const home = fs.readFileSync("components/capitel/home.tsx", "utf8");
  const workspace = fs.readFileSync("components/workspace.tsx", "utf8");
  assert(/section === "resumen" && <CapitelHome/.test(workspace), "desktop and mobile share the same dashboard");
  assert(/showCash = access\.fin && !permittedProjects\.length/.test(home), "company cash gated by module and scope");
  assert(/showCash \? \[\{ label: "Caja y bancos"/.test(home), "cash displayed only with company cash access");
  assert(/\{showCash && \(\s*<section className="pg-panel pg-chart"/.test(home), "company chart gated");
  assert(/access\.collect \? \[\{ label: "Cartera por cobrar"/.test(home), "receivables gated by collections access");
  assert(/can\("hakedis"\) \? \[\{ label: "Deuda aprobada a proveedores"/.test(home), "approved supplier debts gated");
  assert(/access\.pay && access\.dueCat\(d\.cat\)/.test(home), "company payments gated per category");
  assert(/cat === "Impuestos" \? can\("impuesto"\)/.test(home), "taxes follow the Impuestos permission");
  assert(!/(\d{3}\.\d{3}|US\$ \d)/.test(home), "no hard-coded amounts in panel sources");
});

test("Notifications: menu badge, bell, notification center, due center and panel share one source per workspace", () => {
  const s = seed();
  const obra = spaceDues(s, "obra").filter((d) => !d.done), edif = spaceDues(s, "edificios").filter((d) => !d.done);
  assert(obra.every((d) => dueKind(d) !== "edificio") && edif.every((d) => dueKind(d) === "edificio"));
  const b = dueBoard(s);
  assert.equal(spaceCounts(s, "obra").overdue, b.windows.vencidos.items.length, "badge = panel vencidos");
  assert.equal(spaceCounts(s, "obra").today, b.windows.hoy.items.length);
  assert.equal(spaceCounts(s, "edificios").overdue, b.building.overdue, "building notifications counted apart");
  assert(spaceCounts(s, "edificios").overdue > 0 && spaceCounts(s, "obra").overdue === 8);
  // Same counts whatever currency the screen shows
  assert.equal(inView("USD", () => spaceCounts(s, "obra").overdue), inView("PYG", () => spaceCounts(s, "obra").overdue));
  for (const f of ["components/workspace.tsx", "components/capitel/notification-center.tsx", "components/capitel/due-center.tsx"]) {
    const src = fs.readFileSync(f, "utf8");
    assert(!/dueItems\(state\)/.test(src), `${f} must use spaceDues/spaceCounts`);
    assert(/space(Dues|Counts)\(state, (?:space|"all"), \{ viewer, project: scope \}/.test(src), `${f} scoped by viewer and project`);
  }
  assert.equal(spaceCounts(s, "all").alerts, spaceDues(s, "all").filter((d) => isDueAlert(d)).length, "menu badge counts active reminders once");
  const all = spaceDues(s, "all", {}, Infinity, true);
  assert(all.some((d) => dueKind(d) === "edificio") && all.some((d) => dueKind(d) !== "edificio"), "reminders include both workspaces");
  for (const category of ["Impuestos", "Vehículos · seguro", "Vehículos · mantenimiento", "Cuotas de clientes", "Proveedores"])
    assert(all.some((d) => d.cat === category && d.href && !d.done), `${category} opens its record`);
  let edited = applyAction(s, { type: "reminder", record: { id: "REM-TEST", project: "all", title: "Revisar vehículo", due: "2026-12-03", time: "09:00", repeat: "none", lead: 3, done: false } });
  edited = applyAction(edited, { type: "reminder-update", id: "REM-TEST", patch: { title: "Revisar seguro", due: "2026-12-05", time: "10:30", repeat: "weekly", lead: 7, owner: "Administración" } });
  assert.equal(spaceDues(edited, "all").find((d) => d.id === "REM:REM-TEST")?.time, "10:30");
  edited = applyAction(edited, { type: "reminder-done", id: "REM-TEST", complete: true });
  assert(!spaceDues(edited, "all").some((d) => d.id === "REM:REM-TEST" && !d.done));
  assert(spaceDues(edited, "all", {}, Infinity, true).some((d) => d.id === "REM:REM-TEST" && d.done));
});

test("Monthly figures: paid/pending of this month's installments are not distorted by old debts or early payments", () => {
  let s = seed();
  const base = currencySummary(s, "USD");
  assert.equal(r2(base.monthPaid + base.monthPending), base.monthExpected);
  // Early payment of a December installment
  const dec = inView("USD", () => paymentRows(s).find((r) => r.installmentId && r.remaining > 0 && r.due.startsWith("2026-12")));
  s = applyAction(s, { type: "receipt", installmentId: dec.installmentId, amount: dec.remaining, method: "Transferencia bancaria", reference: "ADEL" });
  const early = currencySummary(s, "USD");
  assert.equal(early.monthPaid, base.monthPaid, "advance does not inflate this month's paid");
  assert.equal(early.monthPending, base.monthPending);
  assert.equal(early.monthInflow, r2(base.monthInflow + dec.remaining), "but it is cash received this month");
  // Paying a November installment moves paid and pending
  const nov = inView("USD", () => paymentRows(s).find((r) => r.installmentId && r.remaining > 0 && r.due.startsWith("2026-11") && r.due >= DEMO_DATE));
  s = applyAction(s, { type: "receipt", installmentId: nov.installmentId, amount: 100, method: "Transferencia bancaria", reference: "NOV" });
  const after = currencySummary(s, "USD");
  assert.equal(after.monthPaid, r2(base.monthPaid + 100));
  assert.equal(after.monthPending, r2(base.monthPending - 100));
  assert.equal(after.monthExpected, base.monthExpected);
});

test("Amounts: readable millions (no 'mil M') and the full value is always available", () => {
  assert.deepEqual(amountParts(3850000000, "PYG"), { short: "₲ 3.850 M", full: "₲ 3.850.000.000", abbreviated: true });
  assert.equal(amountParts(66140000, "PYG").short, "₲ 66,1 M");
  assert.equal(amountParts(2719000, "USD").short, "US$ 2,72 M");
  assert.deepEqual(amountParts(978563, "USD"), { short: "US$ 978.563", full: "US$ 978.563", abbreviated: false });
  assert.equal(amountParts(180000, "PYG").short, "₲ 180.000");
  const src = ["components/capitel/home.tsx", "components/capitel/mobile-home.tsx", "lib/panel.ts"].map((f) => fs.readFileSync(f, "utf8")).join("\n");
  assert(!/mil M`/.test(src), "no 'mil M' formatter left");
  assert(/className="pg-full"/.test(src) && /aria-label=\{a\.full\}/.test(src), "full value visible on desktop and on tap on the phone");
});

test("Roles: architect gets budget, works and certificates but not company cash or client finances; owner can grant per user", () => {
  const a = { role: "architect" };
  assert.equal(SECTION_MODULE.presupuestos, "presupuesto");
  assert.equal(SECTION_MODULE.caja, "finans");
  assert(MODULES.some((m) => m.id === "presupuesto"));
  const p = effectivePermissions(a).modules;
  assert.equal(p.presupuesto, "edit");
  assert.equal(p.hakedis, "edit");
  assert.equal(p.santiye, "edit");
  for (const m of ["finans", "tahsilat", "satis", "rapor"]) assert.equal(p[m], "none", m);
  assert.equal(actionRequirement("expense").module, "presupuesto");
  assert.equal(checkAction(a, "expense"), null, "architect can record construction expenses");
  assert(checkAction(a, "receipt"), "but not client collections");
  assert.equal(effectivePermissions({ role: "finance" }).modules.presupuesto, "edit");
  assert.equal(effectivePermissions({ role: "sales" }).modules.presupuesto, "none");
  // Per-user override from the Security Center
  assert.equal(effectivePermissions({ role: "architect", overrides: { finans: "view" } }).modules.finans, "view");
  const budget = fs.readFileSync("components/treasury/project-budget.tsx", "utf8");
  assert(!/financialReport|paymentRows|cashMovements|accountBalance/.test(budget), "the budget screen shows no sales income or bank balances");
});

console.log(`${checks} Capitel Urbano suites passed.`);
