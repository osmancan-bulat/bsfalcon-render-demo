// Sözleşme, esnek plan, kuruş hassasiyeti, cari hesap, barter mahsubu ve daire kataloğu testleri.
import assert from "node:assert/strict";
import {
  seedState,
  summary,
  applyAction,
  installmentList,
  outstanding,
  customerList,
  contractList,
  customerLedger,
  accountOf,
  requestList,
  requestStatus,
  depositSchedule,
  unitTaken,
  reservedUnits,
  paymentRows,
  paymentStatus,
  agenda,
  collectionBreakdown,
  systemDocuments,
  fileHistory,
  workContracts,
  workContractDocument,
  netPayable,
} from "../lib/enterprise.ts";
import { buildSchedule, toKurus, validatePlan } from "../lib/plan.ts";
import { units, unitById } from "../lib/units.ts";
import { documentValidity } from "../lib/archive.ts";
import { setCurrencyView } from "../lib/currency.ts";

let checks = 0;
const test = (name, fn) => {
  fn();
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);
const kurus = (rows) => rows.reduce((a, r) => a + toKurus(r.amount), 0);
const plan = (over = {}) => ({
  deposits: [
    { amount: 500000, due: "2026-11-15" },
    { amount: 350000.5, due: "2027-01-15" },
  ],
  count: 37,
  firstDue: "2026-12-10",
  interim: [{ amount: 250000, due: "2027-06-30", label: "Pago intermedio · verano" }],
  ...over,
});
const sale = (id, over = {}) => ({
  id,
  project: id.split("-")[0],
  name: "Cliente demo Plan",
  unit: "B-66",
  price: 3550000.75,
  deposit: 500000,
  depositExpected: 850000.5,
  installment: 0,
  paidMonths: 0,
  plan: plan(),
  ...over,
});

test("Flexible plan totals equal the contract price to the kuruş", () => {
  for (const [price, count] of [
    [3550000.75, 37],
    [2650000, 36],
    [1800000.01, 7],
    [2999999.99, 120],
  ]) {
    const spec = plan({ count });
    const sch = buildSchedule(price, spec);
    assert.equal(toKurus(sch.depositTotal) + kurus(sch.rows), toKurus(price));
    const taksit = sch.rows.filter((r) => r.kind === "Cuota");
    assert.equal(taksit.length, count);
    // Taksitler tam TL; kuruş farkı yalnızca son taksitte
    taksit
      .slice(0, -1)
      .forEach((r) => assert.equal(toKurus(r.amount) % 100, 0));
    assert.equal(sch.rows.filter((r) => r.kind === "Pago intermedio").length, 1);
  }
  assert.throws(() => validatePlan(1000, plan()));
  assert.throws(() => validatePlan(3550000, plan({ count: 0 })));
  assert.throws(() => validatePlan(3550000, plan({ firstDue: "2026-12-31" })));
});

test("Flexible-plan sale creates exact receivables, staged deposit and unified ledger", () => {
  const base = seed(),
    before = summary(base);
  const s = applyAction(base, { type: "contract", record: sale("luzzo-34") });
  const rows = installmentList(s).filter((i) => i.customerId === "luzzo-34");
  assert.equal(rows.length, 38);
  const after = summary(s);
  assert.equal(after.revenue, before.revenue + 3550000.75);
  assert.equal(after.cash, before.cash + 500000);
  assert.equal(
    after.balance,
    Math.round((before.balance + 3550000.75 - 500000) * 100) / 100,
  );
  assert.equal(after.depositPending, before.depositPending + 350000.5);
  const parts = depositSchedule(
    customerList(s).find((c) => c.id === "luzzo-34"),
  );
  assert.deepEqual(
    parts.map((p) => p.remaining),
    [0, 350000.5],
  );
  const ledger = customerLedger(s, "luzzo-34");
  const acc = accountOf(
    s,
    customerList(s).find((c) => c.id === "luzzo-34"),
  );
  assert.equal(ledger.at(-1).balance, acc.balance);
  assert.equal(acc.balance, 3050000.75);
  // Son taksite kuruşlu tahsilat ve kalan peşinat → bakiye kuruşu kuruşuna düşer
  const lastRow = rows.filter((r) => r.kind === "Cuota").at(-1);
  let t = applyAction(s, {
    type: "receipt",
    installmentId: lastRow.id,
    amount: lastRow.amount,
    method: "Banka havalesi",
    reference: "DEMO-PLAN",
  });
  t = applyAction(t, {
    type: "deposit-receipt",
    id: "luzzo-34",
    amount: 350000.5,
  });
  assert.equal(outstanding(t, lastRow), 0);
  const acc2 = accountOf(
    t,
    customerList(t).find((c) => c.id === "luzzo-34"),
  );
  assert.equal(
    acc2.balance,
    Math.round((3050000.75 - lastRow.amount - 350000.5) * 100) / 100,
  );
  assert.equal(customerLedger(t, "luzzo-34").at(-1).balance, acc2.balance);
  assert.throws(() =>
    applyAction(t, { type: "deposit-receipt", id: "luzzo-34", amount: 0.01 }),
  );
  assert.throws(() =>
    applyAction(base, {
      type: "contract",
      record: sale("luzzo-34", { depositExpected: 850000 }),
    }),
  );
});

test("Seed ledgers reconcile with account balances and portfolio totals", () => {
  const s = seed();
  const total = customerList(s).reduce((a, c) => {
    const led = customerLedger(s, c.id);
    const acc = accountOf(s, c);
    assert.equal(led.at(-1).balance, acc.balance);
    assert.equal(led[0].kind, "Contrato");
    return a + acc.balance;
  }, 0);
  assert.equal(Math.round(total * 100) / 100, summary(s).balance);
});

test("Draft contract blocks the unit without financial effect; sign and cancel lifecycle", () => {
  const base = seed(),
    before = summary(base);
  let s = applyAction(base, {
    type: "contract",
    record: sale("luzzo-33"),
    status: "Borrador",
  });
  assert(unitTaken(s, "luzzo-33"));
  for (const k of [
    "revenue",
    "cash",
    "balance",
    "collected",
    "sold",
    "overdue",
  ])
    assert.equal(summary(s)[k], before[k]);
  assert.equal(summary(s).drafts, before.drafts + 1);
  assert.equal(
    contractList(s).find((c) => c.id === "luzzo-33").status,
    "Borrador",
  );
  assert.throws(() => applyAction(s, { type: "reserve", id: "luzzo-33" }));
  assert.throws(() =>
    applyAction(s, { type: "contract", record: sale("luzzo-33") }),
  );
  s = applyAction(s, {
    type: "contract-status",
    id: "luzzo-33",
    status: "Pendiente de firma",
  });
  assert.equal(
    contractList(s).find((c) => c.id === "luzzo-33").status,
    "Pendiente de firma",
  );
  assert.throws(() =>
    applyAction(s, {
      type: "contract-sign",
      id: "luzzo-33",
      depositPaid: 900000,
    }),
  );
  const signed = applyAction(s, {
    type: "contract-sign",
    id: "luzzo-33",
    depositPaid: 500000,
  });
  assert.equal(summary(signed).cash, before.cash + 500000);
  assert.equal(summary(signed).revenue, before.revenue + 3550000.75);
  const view = contractList(signed).find((c) => c.id === "luzzo-33");
  assert.equal(view.status, "Activo");
  assert.equal(view.history.length, 3);
  // İptal: yalnızca taslak; konut stoka döner
  const cancelled = applyAction(s, {
    type: "contract-cancel",
    id: "luzzo-33",
    reason: "El cliente desistió",
  });
  assert(!unitTaken(cancelled, "luzzo-33"));
  assert.equal(
    contractList(cancelled).find((c) => c.id === "luzzo-33").status,
    "Anulado",
  );
  assert.equal(summary(cancelled).cash, before.cash);
  assert.throws(() =>
    applyAction(signed, {
      type: "contract-cancel",
      id: "luzzo-33",
      reason: "x",
    }),
  );
  assert.throws(() =>
    applyAction(s, { type: "contract-cancel", id: "luzzo-33", reason: " " }),
  );
});

test("Contract transfer changes the owner but keeps balance and plan", () => {
  const s = seed(),
    c = customerList(s)[0],
    before = accountOf(s, c);
  const t = applyAction(s, {
    type: "contract-transfer",
    id: c.id,
    name: "Demo Devralan",
    note: "Noter devri",
  });
  const c2 = customerList(t).find((x) => x.id === c.id);
  assert.equal(c2.name, "Demo Devralan");
  assert.equal(accountOf(t, c2).balance, before.balance);
  assert.equal(summary(t).balance, summary(s).balance);
  assert.equal(
    contractList(t)
      .find((x) => x.id === c.id)
      .history.at(-1).status,
    "Cesión",
  );
  assert.throws(() =>
    applyAction(t, {
      type: "contract-transfer",
      id: c.id,
      name: "Demo Devralan",
      note: "",
    }),
  );
});

test("Barter offset settles an approved progress payment without cash", () => {
  let s = seed();
  const barter = {
    id: "BRT-1",
    project: "luzzo",
    unitId: "luzzo-44",
    company: "Estructuras del Paraná S.R.L.",
    work: "Hormigón armado",
    amount: 1000000,
    start: "2026-11-01",
    end: "2027-03-01",
    progress: 40,
    transfer: "Pendiente",
  };
  s = applyAction(s, { type: "barter", record: barter });
  // Onaysız hakedişe mahsup yapılamaz
  assert.throws(() =>
    applyAction(s, {
      type: "barter-offset",
      barterId: "BRT-1",
      requestId: "CER-014",
      amount: 100000,
    }),
  );
  s = applyAction(s, { type: "approve", id: "CER-014" });
  const before = summary(s, "luzzo");
  s = applyAction(s, {
    type: "barter-offset",
    barterId: "BRT-1",
    requestId: "CER-014",
    amount: 400000,
  });
  const mid = summary(s, "luzzo");
  assert.equal(mid.cash, before.cash);
  assert.equal(mid.payable, before.payable - 400000);
  assert.equal(mid.offset, before.offset + 400000);
  // El saldo (612.000.000 − 400.000 ₲) se paga en efectivo; la caja baja solo por el neto
  const paid = applyAction(s, { type: "pay-order", id: "CER-014" });
  assert.equal(summary(paid, "luzzo").cash, before.cash - 611600000);
  assert.equal(summary(paid, "luzzo").paid, before.paid + 611600000);
  // Barter bakiyesi ve hakediş bakiyesi aşılamaz; farklı firma reddedilir
  assert.throws(() =>
    applyAction(s, {
      type: "barter-offset",
      barterId: "BRT-1",
      requestId: "CER-014",
      amount: 600001,
    }),
  );
  const full = applyAction(s, {
    type: "barter-offset",
    barterId: "BRT-1",
    requestId: "CER-014",
    amount: 600000,
  });
  assert.equal(
    requestStatus(
      full,
      requestList(full).find((r) => r.id === "CER-014"),
    ),
    "Aprobado",
  );
  assert.throws(() =>
    applyAction(full, {
      type: "barter-offset",
      barterId: "BRT-1",
      requestId: "CER-014",
      amount: 1,
    }),
  );
  let other = applyAction(seed(), {
    type: "barter",
    record: { ...barter, company: "Otra empresa" },
  });
  other = applyAction(other, { type: "approve", id: "CER-014" });
  assert.throws(() =>
    applyAction(other, {
      type: "barter-offset",
      barterId: "BRT-1",
      requestId: "CER-014",
      amount: 1000,
    }),
  );
});

test("Full barter offset closes a progress payment as settled", () => {
  let s = seed();
  s = applyAction(s, {
    type: "barter",
    record: {
      id: "BRT-2",
      project: "luzzo",
      unitId: "luzzo-45",
      company: "ESTRUCTURAS DEL PARANÁ S.R.L. ",
      work: "Estructura",
      amount: 700000000,
      start: "2026-11-01",
      end: "2027-03-01",
      progress: 0,
      transfer: "Pendiente",
    },
  });
  s = applyAction(s, { type: "approve", id: "CER-014" });
  const cash = summary(s).cash;
  s = applyAction(s, {
    type: "barter-offset",
    barterId: "BRT-2",
    requestId: "CER-014",
    amount: 612000000,
  });
  assert.equal(
    requestStatus(
      s,
      requestList(s).find((r) => r.id === "CER-014"),
    ),
    "Compensado",
  );
  assert.equal(summary(s).cash, cash);
  assert.throws(() => applyAction(s, { type: "pay-order", id: "CER-014" }));
});

test("Unit catalogue covers every unit with consistent attributes", () => {
  // LUZZO — verificado (sitio oficial y brochure): 60 departamentos, 20 de 1 dormitorio (47 m²) y 40 de 2 dormitorios (81 m²), 60 cocheras
  const lz = units.filter((u) => u.project === "luzzo");
  assert.equal(lz.length, 60);
  assert.equal(lz.filter((u) => u.type === "1 dormitorio" && u.gross === 47).length, 20);
  assert.equal(lz.filter((u) => u.type === "2 dormitorios" && u.gross === 81).length, 40);
  assert.equal(new Set(lz.map((u) => u.label)).size, 60);
  assert.equal(new Set(lz.map((u) => u.parking)).size, 60);
  assert(lz.every((u) => u.floor >= 1 && u.floor <= 12));
  assert.equal(Math.min(...lz.filter((u) => u.gross === 47).map((u) => u.listPrice)), 82000);
  assert.equal(Math.min(...lz.filter((u) => u.gross === 81).map((u) => u.listPrice)), 141750);
  for (const u of units) {
    assert(u.gross >= u.net && u.net > 0);
    assert(u.listPrice > 0 && u.listPrice % 50 === 0);
    assert(u.floor >= 0);
  }
  // Las etiquetas de venta coinciden con el catálogo
  for (const c of customerList(seed()))
    assert.equal(unitById(c.id).label, c.unit);
});

test("Demo seed is internally consistent and reconciles", () => {
  const s = seed();
  const all = installmentList(s);
  // Her daire en fazla bir kayıtta: satış, taslak, barter veya rezervasyon
  const owners = new Map();
  const claim = (id, who) => {
    assert(!owners.has(id), `${id} hem ${owners.get(id)} hem ${who}`);
    owners.set(id, who);
  };
  customerList(s).forEach((c) => claim(c.id, "venta"));
  s.drafts.forEach((d) => claim(d.id, "taslak"));
  s.barters.forEach((b) => claim(b.unitId, "barter"));
  for (const p of ["luzzo"])
    reservedUnits(s, p).forEach((id) => claim(id, "rezerve"));
  // Esnek planlar bedelle kuruşu kuruşuna eşit, kayıtlı taksit tutarı plan tabanıyla aynı
  for (const c of [...s.contracts, ...s.drafts]) {
    const sch = buildSchedule(c.price, c.plan);
    assert.equal(toKurus(sch.depositTotal), toKurus(c.depositExpected));
    assert.equal(c.installment, sch.installment);
    assert.equal(unitById(c.id).label, c.unit);
    assert(c.deposit <= c.depositExpected);
  }
  // Tahsilatlar mevcut plan satırlarına bağlı ve bakiyeyi aşmıyor
  for (const r of s.receipts) {
    const i = all.find((i) => i.id === r.installmentId);
    assert(i, r.id);
    assert(outstanding(s, i) >= 0 && r.amount <= i.amount);
  }
  // Mahsuplar barter ve hakediş tutarlarını aşmıyor; firma ve proje eşleşiyor
  for (const o of s.offsets) {
    const b = s.barters.find((b) => b.id === o.barterId);
    const r = requestList(s).find((r) => r.id === o.requestId);
    assert(
      b &&
        r &&
        b.project === r.project &&
        b.company === r.company &&
        r.type === "Certificado de obra",
    );
  }
  for (const b of s.barters)
    assert(
      s.offsets
        .filter((o) => o.barterId === b.id)
        .reduce((a, o) => a + o.amount, 0) <= b.amount,
    );
  // Senaryo (By Güzel): gecikme, bekleyen peşinat ve taslaklar mevcut; barter ve mahsup kullanılmıyor
  const vk = summary(s);
  assert(vk.overdue > 0 && vk.depositPending > 0 && vk.drafts === 2 && vk.offset === 0 && vk.barterCount === 0);
  assert.equal(requestStatus(s, requestList(s).find((r) => r.id === "CER-012")), "Pagada");
  // Caja por moneda: apertura + cobros de noviembre + anticipo cobrado en la firma en noviembre − pagos de noviembre
  // USD: apertura 640.000 + anticipo luzzo-19 28.200 (5 nov); PYG: apertura 1.850.000.000 − (CER-012 585.000.000 + GTO-001 48.500.000)
  const cashOf = (c) => {
    setCurrencyView(c);
    try {
      return summary(s);
    } finally {
      setCurrencyView(null);
    }
  };
  const usd = cashOf("USD"), gs = cashOf("PYG");
  assert.equal(usd.cash, 640000 + usd.received + 28200);
  assert.equal(gs.cash, 1850000000 + gs.received - 585000000 - 48500000);
  assert.equal(gs.paid, 633500000);
  // Toplamlar ve cari hesaplar tutarlı
  const tot = summary(s);
  assert.equal(
    tot.revenue,
    Math.round((tot.collected + tot.balance) * 100) / 100,
  );
  for (const c of customerList(s))
    assert.equal(
      customerLedger(s, c.id).at(-1).balance,
      accountOf(s, c).balance,
    );
});

test("Payment statuses classify every row and reconcile with portfolio totals", () => {
  assert.equal(paymentStatus(100, 0, "2026-10-01"), "Pagada");
  assert.equal(paymentStatus(100, 40, "2026-10-01"), "Vencida");
  assert.equal(paymentStatus(100, 40, "2026-12-01"), "Pago parcial");
  assert.equal(paymentStatus(100, 100, "2026-12-15"), "Próxima");
  assert.equal(paymentStatus(100, 100, "2026-12-16"), "Futura");
  const s = seed();
  const rows = paymentRows(s);
  const sum = (xs) =>
    Math.round(xs.reduce((a, r) => a + r.remaining, 0) * 100) / 100;
  const inst = rows.filter((r) => r.kind !== "Anticipo");
  assert.equal(inst.length, installmentList(s).length);
  assert.equal(
    sum(inst.filter((r) => r.status === "Vencida")),
    summary(s).overdue,
  );
  assert.equal(
    sum(rows.filter((r) => r.kind === "Anticipo")),
    summary(s).depositPending,
  );
  // Yönetici görünümündeki gecikme toplamı = taksit + ara ödeme + peşinat gecikmeleri
  assert.equal(
    sum(rows.filter((r) => r.status === "Vencida")),
    summary(s).overdueTotal,
  );
  for (const p of ["luzzo"])
    assert.equal(
      sum(rows.filter((r) => r.status === "Vencida" && r.project === p)),
      summary(s, p).overdueTotal,
    );
  // Kısmen ödenmiş ve vadesi geçmiş taksit gecikmiş sayılır; ödenen kısım korunur
  const b44 = rows.find((r) => r.id === "luzzo-4-4");
  assert.equal(b44.status, "Vencida");
  assert.equal(b44.paid, 1380);
  // Kademeli peşinatın vadesi geçmiş ikinci parçası gecikmiş peşinat olarak görünür
  assert.equal(
    rows.find((r) => r.id === "deposit:luzzo-9:1").status,
    "Vencida",
  );
  // Tahsilat satır durumunu günceller
  const t2 = applyAction(s, {
    type: "receipt",
    installmentId: "luzzo-4-4",
    amount: 1380,
    method: "Efectivo",
    reference: "T",
  });
  assert.equal(
    paymentRows(t2).find((r) => r.id === "luzzo-4-4").status,
    "Pagada",
  );
});

test("Agenda lists signature, progress payment, barter and payment dates in order", () => {
  const items = agenda(seed(), "luzzo");
  assert(items.some((i) => i.ref.type === "draft" && i.ref.id === "luzzo-24"));
  assert(agenda(seed(), "luzzo").some((i) => i.ref.type === "request" && i.ref.id === "CER-015"));
  assert(items.some((i) => i.kind === "Anticipo" && i.ref.focus === "deposit"));
  assert(items.every((i) => i.project === "luzzo"));
  for (let k = 1; k < items.length; k++)
    assert(items[k - 1].date <= items[k].date);
  assert(items.every((i) => i.days <= 90));
});

test("Collection scope: prior + in-plan equals the collected total everywhere", () => {
  let s = seed();
  for (const p of ["all", "luzzo"]) {
    const cb = collectionBreakdown(s, p);
    assert.equal(cb.total, summary(s, p).collected);
    assert(cb.prior > 0 && cb.inPlan > 0);
    // Ödemeler ekranındaki "Pagada" tutarı = tüm satırlardaki tahsil edilen kısım
    const rowsPaid =
      Math.round(
        paymentRows(s)
          .filter((r) => p === "all" || r.project === p)
          .reduce((a, r) => a + r.paid, 0) * 100,
      ) / 100;
    assert.equal(rowsPaid, cb.inPlan);
  }
  // Tahsilat, deposit tahsilatı ve yeni satış her iki toplamı da birlikte değiştirir
  s = applyAction(s, {
    type: "receipt",
    installmentId: "luzzo-4-4",
    amount: 1380,
    method: "Efectivo",
    reference: "T",
  });
  s = applyAction(s, {
    type: "deposit-receipt",
    id: "luzzo-9",
    amount: 14000,
  });
  s = applyAction(s, { type: "contract", record: sale("luzzo-34") });
  const cb = collectionBreakdown(s, "luzzo");
  assert.equal(cb.total, summary(s, "luzzo").collected);
  assert.equal(cb.prior, collectionBreakdown(seed(), "luzzo").prior);
});

test("System documents exist for every contract, draft and barter", () => {
  const s = seed();
  for (const c of customerList(s)) {
    const docs = systemDocuments(s, c.id);
    assert(
      docs.some(
        (d) => d.kind === "Contrato de compraventa" && d.href.includes("tipo=contrato"),
      ),
    );
    assert(docs.some((d) => d.kind === "Plan de pagos"));
  }
  assert(systemDocuments(s, "luzzo-5")[0].kind === "Contrato de compraventa");
  for (const b of s.barters)
    assert.equal(
      systemDocuments(s, b.id)[0].href,
      `/belge/?tipo=canje&id=${b.id}`,
    );
  // Tahsilat makbuzu müşterinin belgelerine eklenir
  const t2 = applyAction(s, {
    type: "receipt",
    installmentId: "luzzo-12-16",
    amount: 1000,
    method: "Efectivo",
    reference: "M",
  });
  assert(
    systemDocuments(t2, "luzzo-12").filter((d) => d.kind === "Recibo")
      .length ===
      systemDocuments(s, "luzzo-12").filter((d) => d.kind === "Recibo")
        .length +
        1,
  );
});

test("File history is derived from contract events, payments and changes", () => {
  let s = seed();
  const h = fileHistory(s, "luzzo-1");
  assert(
    h.some((e) => e.kind === "Contrato" && e.title === "Contrato firmado"),
  );
  // Peşinat + ilk 4 taksit + Kasım tahsilatı
  const credits = h.filter((e) => e.amount);
  assert.equal(
    Math.round(credits.reduce((a, e) => a + e.amount, 0)),
    Math.round(
      accountOf(
        s,
        customerList(s).find((c) => c.id === "luzzo-1"),
      ).collected,
    ),
  );
  for (let k = 1; k < h.length; k++) assert(h[k - 1].date >= h[k].date);
  // Taslaktan imzaya geçen sözleşmenin tüm adımları görünür
  s = applyAction(s, {
    type: "contract-sign",
    id: "luzzo-20",
    depositPaid: 16300,
  });
  const steps = fileHistory(s, "luzzo-20")
    .filter((e) => e.kind === "Contrato")
    .map((e) => e.title);
  assert(
    steps.includes("Contrato · Borrador") &&
      steps.includes("Contrato · Pendiente de firma") &&
      steps.includes("Contrato firmado"),
  );
  // Vade değişikliği ve devir geçmişe yazılır
  s = applyAction(s, {
    type: "reschedule",
    id: "luzzo-12-16",
    date: "2026-11-30",
  });
  s = applyAction(s, {
    type: "contract-transfer",
    id: "luzzo-12",
    name: "Demo Devralan",
    note: "",
  });
  const h44 = fileHistory(s, "luzzo-12");
  assert(h44.some((e) => e.title === "Vencimiento modificado"));
  assert(h44.some((e) => e.title === "Contrato cedido"));
  assert(!h44.some((e) => e.title === "Datos del cliente actualizados"));
});

test("Document structure: every contract and barter has exactly one contract document; validity states", () => {
  let s = seed();
  const docsFor = (st) =>
    [...customerList(st), ...st.drafts, ...st.barters].map((r) =>
      systemDocuments(st, r.id).filter((d) => d.kind.startsWith("Contrato")),
    );
  assert(docsFor(s).every((d) => d.length === 1));
  // İptal edilen taslağın belgesi listeden düşer; yeni barterın belgesi eklenir
  s = applyAction(s, {
    type: "contract-cancel",
    id: "luzzo-24",
    reason: "Desistió",
  });
  assert.equal(systemDocuments(s, "luzzo-24").length, 0);
  s = applyAction(s, {
    type: "barter",
    record: {
      id: "BRT-T",
      project: "luzzo",
      unitId: "luzzo-37",
      company: "Empresa de ejemplo",
      work: "Trabajo",
      amount: 1000000,
      start: "2026-11-15",
      end: "2027-01-01",
      progress: 0,
      transfer: "Pendiente",
    },
  });
  assert.equal(systemDocuments(s, "BRT-T")[0].kind, "Contrato de canje");
  assert.equal(documentValidity(""), "Sin vencimiento");
  assert.equal(documentValidity("2026-11-01"), "Vencido");
  assert.equal(documentValidity("2026-12-05"), "Por vencer");
  assert.equal(documentValidity("2027-06-01"), "Vigente");
});

test("Work (subcontractor) contracts are derived from work packages and progress payments", () => {
  const s = seed();
  const vk = workContracts(s, "luzzo");
  // Un contrato de obra por cada empresa de los paquetes de LUZZO
  assert.deepEqual(vk.map((w) => w.company).sort(), [
    "Estructuras del Paraná S.R.L.",
    "Fachadas y Aberturas del Este",
    "Instalaciones Itaipú S.A.",
    "Vidriería Monday",
  ]);
  // Estructura: certificados CER-013, CER-015, CER-012 (pagado) y CER-014 (pendiente) suman en ₲
  const yapi = vk.find((w) => w.company === "Estructuras del Paraná S.R.L.");
  assert.equal(yapi.hakedisTotal, 598000000 + 624000000 + 585000000 + 612000000);
  assert.equal(yapi.paid, netPayable(s, requestList(s).find((r) => r.id === "CER-012")));
  assert.equal(yapi.paid, 585000000);
  assert.equal(yapi.offset, 0);
  // Sin canjes ni compensaciones en el escenario de Capitel Urbano
  assert(workContracts(s).every((w) => !w.barterId && w.offset === 0));
  assert.equal(workContracts(s).length, vk.length);
  const doc = workContractDocument(s, yapi);
  assert.equal(doc.kind, "Contrato de obra");
  assert(doc.href.startsWith("/documento/?tipo=obra&id="));
});

console.log(`${checks} contract & plan suites passed.`);
