// Kurgusal veri seti kalitesi, kimlik tutarlılığı ve tarayıcı verisi geçişi testleri.
import assert from "node:assert/strict";
import {
  seedState,
  applyAction,
  migrateSaved,
  customerList,
  contractList,
  paymentRows,
  systemDocuments,
  requestList,
  workContracts,
  agenda,
  summary,
  DATASET,
} from "../lib/enterprise.ts";
import { personName, FIRM, renameLegacy } from "../lib/names.ts";
import { units, unitById, unitPlace, unitShort } from "../lib/units.ts";
import { installments } from "../lib/data.ts";
import { customers, workItems, SNAPSHOT, SEED_RATE } from "../lib/data.ts";

let checks = 0;
const test = (name, fn) => {
  fn();
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);

test("Seed contains no generic placeholder names or test wording", () => {
  const text = JSON.stringify(seedState) + JSON.stringify(workItems);
  for (const bad of ["Cliente demo", "Constructora demo", "Instalaciones demo", "Fachadas demo", "Aceros demo", "Aberturas demo", "Asesor demo", "DEMO-"])
    assert(!text.includes(bad), `seed still contains "${bad}"`);
  // Sin datos de contacto ni de identidad (celulares paraguayos 09xx, correos, cédula / RUC)
  assert(!/\b09\d{2}[ -]?\d{3}[ -]?\d{3}\b/.test(text), "phone-like value");
  assert(!/@[a-z0-9-]+\.[a-z]/i.test(text), "e-mail-like value");
  assert(!/\b(C\.?I\.?|RUC)[ :n°º.]*\d{5,}/i.test(text), "national-ID-like value");
});

test("Every person is unique and keeps one identity across files, contracts, payments and documents", () => {
  const s = seed();
  const people = [...customerList(s), ...s.drafts];
  assert.equal(new Set(people.map((c) => c.name)).size, people.length);
  assert.equal(new Set(people.map((c) => c.id)).size, people.length);
  const byId = new Map(people.map((c) => [c.id, c.name]));
  for (const c of contractList(s)) assert.equal(c.name, byId.get(c.id));
  for (const r of paymentRows(s)) assert(byId.has(r.customerId), r.id);
  // Sistem belgeleri (sözleşme, plan, ekstre, makbuz) aynı kayda bağlanır
  for (const id of ["luzzo-19", "luzzo-4", "luzzo-12", "luzzo-3"]) {
    const docs = systemDocuments(s, id);
    assert(docs.length >= 3);
    for (const d of docs) assert(d.href.includes(`id=${id}`) || d.href.includes("REC-"), d.href);
  }
  // Ad, aynı kayıt numarasından her yerde aynı üretilir
  assert.equal(s.contracts.find((c) => c.id === "luzzo-4").name, personName(81));
  assert.equal(customers.find((c) => c.id === "luzzo-1").name, personName(1));
  // Hatırlatma, ilgili taslağın müşteri adını taşır
  const noter = s.reminders.find((r) => r.id === "REM-R01");
  assert(noter.title.includes(s.drafts.find((d) => d.id === "luzzo-20").name));
});

test("Firms are consistent across work packages, barters, progress payments and work contracts", () => {
  const s = seed();
  const firms = new Set(Object.values(FIRM));
  for (const w of workItems) assert(firms.has(w.company), w.company);
  for (const b of s.barters) assert(firms.has(b.company), b.company);
  for (const r of requestList(s)) if (r.type !== "Gasto de obra") assert(firms.has(r.company), r.company);
  const corner = workContracts(s, "luzzo");
  assert.deepEqual(
    corner.map((w) => w.id),
    corner.map((_, i) => `IS-LZ-${String(i + 1).padStart(2, "0")}`),
  );
  // Her barter firması aynı projede bir iş sözleşmesine bağlıdır
  for (const b of s.barters)
    assert(workContracts(s, b.project).some((w) => w.company === b.company && w.barterId === b.id), b.id);
});

test("Base sale prices follow the unit catalogue and keep deposit + 36 installments = price", () => {
  for (const c of customers) {
    const u = unitById(c.id);
    assert(u, c.id);
    assert.equal(c.unit, u.label);
    const balloon = installments.find((i) => i.customerId === c.id && i.kind === "Pago intermedio")?.amount ?? 0;
    assert.equal(Math.round((c.deposit + 36 * c.installment + balloon) * 100), Math.round(c.price * 100));
    // Lista en USD; las ventas en PYG usan un factor fijo de ejemplo (no es una cotización)
    assert(["USD", "PYG"].includes(c.currency), c.id);
    const disc = 1 - c.price / (u.listPrice * SEED_RATE[c.currency]);
    assert(disc > 0.01 && disc < 0.05, `${c.id} discount ${disc}`);
  }
  // En la misma moneda, el departamento de 2 dormitorios (81 m²) es más caro que el de 1 dormitorio (47 m²)
  const usd = customers.filter((c) => c.currency === "USD" && c.project === "luzzo");
  const big = usd.filter((c) => unitById(c.id).type === "2 dormitorios").map((c) => c.price);
  const small = usd.filter((c) => unitById(c.id).type === "1 dormitorio").map((c) => c.price);
  assert(big.length && small.length && Math.min(...big) > Math.max(...small));
});

test("Sold, barter and draft units never overlap; a taken unit cannot be sold again", () => {
  const s = seed();
  const taken = [
    ...customerList(s).map((c) => c.id),
    ...s.drafts.map((d) => d.id),
    ...s.barters.map((b) => b.unitId),
  ];
  assert.equal(new Set(taken).size, taken.length);
  for (const id of taken) assert(units.some((u) => u.id === id), id);
  const b = s.barters[0];
  assert.throws(() =>
    applyAction(s, {
      type: "contract",
      record: { ...customers[0], id: b.unitId, unit: unitById(b.unitId).label, name: "Deneme" },
    }),
  );
});

test("Readable unit place keeps technical code mapping", () => {
  assert.equal(unitPlace("luzzo-6"), "LUZZO · Piso 2 · Depto. 201");
  assert.equal(unitShort("luzzo-12"), "Depto. 302");
  assert.equal(unitPlace("luzzo-1"), "LUZZO · Piso 1 · Depto. 101");
  assert.equal(unitPlace("luzzo-42"), "LUZZO · Piso 9 · Depto. 902");
  assert.equal(unitById("luzzo-60").label, "1205");
  assert.equal(unitById("luzzo-60").parking, "C-60");
});

test("Scenario dates are fixed to 15 Nov 2026 and statuses follow them", () => {
  assert.equal(SNAPSHOT, "2026-11-15");
  const rows = paymentRows(seed());
  for (const r of rows) {
    if (r.remaining === 0) assert.equal(r.status, "Pagada");
    else if (r.due < SNAPSHOT) assert.equal(r.status, "Vencida", r.id);
    else assert.notEqual(r.status, "Vencida", r.id);
    if (r.remaining > 0 && r.paid > 0 && r.due >= SNAPSHOT) assert.equal(r.status, "Pago parcial");
  }
  // Ajanda geçmiş tarihli ödeme satırı göstermez; gecikenler ayrı izlenir
  for (const a of agenda(seed(), "all", 30))
    if (a.kind === "Cuota" || a.kind === "Anticipo") assert(a.date >= SNAPSHOT, a.id);
});

test("Legacy browser data migrates names safely without losing user actions", () => {
  // Önceki sürüm: jenerik adlar, dataset alanı yok, v3.1 bedelleri, kullanıcı bir tahsilat girmiş
  let s = seed();
  s.basePricing = "v3.1";
  const inst = paymentRows(s).find((r) => r.status === "Vencida" && r.installmentId);
  s = applyAction(s, { type: "receipt", installmentId: inst.installmentId, amount: 1000, method: "Banka havalesi", reference: "HVL-1" });
  const legacyText = JSON.stringify({ ...s, dataset: undefined, basePricing: undefined })
    .split(personName(81)).join("Cliente demo 081")
    .split(FIRM.yapi).join("Constructora demo")
    .split(FIRM.cephe).join("Fachadas demo");
  assert(legacyText.includes("Cliente demo 081") && legacyText.includes("Constructora demo"));
  const out = migrateSaved(legacyText);
  assert(out && out.migrated);
  assert.equal(out.state.dataset, DATASET);
  assert.deepEqual(out.state.receipts, s.receipts);
  assert.deepEqual(out.state.contracts.map((c) => c.id), s.contracts.map((c) => c.id));
  assert.equal(out.state.contracts.find((c) => c.id === "luzzo-4").name, personName(81));
  assert.deepEqual(summary(out.state), summary(s));
  assert(!JSON.stringify(out.state).includes("Constructora demo"));
  // Taşınan firma adıyla hakediş kaydı hâlâ eşleşir
  assert(requestList(out.state).some((x) => x.company === FIRM.yapi));
  // İkinci yükleme veriyi tekrar değiştirmez
  const again = migrateSaved(JSON.stringify(out.state));
  assert.equal(again.migrated, false);
  assert.deepEqual(again.state, out.state);
  // Bozuk veya başka sürüm veri reddedilir (örnek veriyle başlanır)
  assert.equal(migrateSaved(JSON.stringify({ version: 1 })), null);
  assert.equal(renameLegacy("Cliente demo 005"), personName(5));
});

test("Work contracts carry an agreement value and progress consistent with their progress payments", () => {
  const s = seed();
  for (const w of workContracts(s)) {
    assert(w.value > 0, w.id);
    assert(w.hakedisTotal < w.value, w.id);
    // Hakedişi olan firmanın iş paketlerinden en az biri başlamış olmalı
    if (w.hakedisTotal > 0) assert(w.packages.some((p) => p.progress > 0), w.id);
  }
  for (const b of s.barters) {
    const w = workContracts(s, b.project).find((x) => x.barterId === b.id);
    assert(w.packages.some((p) => p.progress > 0), b.id + ' barter work not started');
  }
});

console.log(`${checks} dataset suites passed.`);
