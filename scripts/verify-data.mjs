import assert from "node:assert/strict";
import {
  projects,
  customers,
  installments,
  workItems,
  stats,
} from "../lib/data.ts";
for (const p of projects) {
  const work = workItems.filter((w) => w.project === p.id);
  assert.equal(
    work.reduce((a, w) => a + w.weight, 0),
    100,
  );
  assert.equal(
    work.reduce((a, w) => a + (w.weight * w.progress) / 100, 0),
    p.progress,
  );
  const s = stats(p.id);
  assert(s.sold + p.reserved <= p.total);
  assert.equal(s.collected + s.balance, s.revenue);
}
// Plan de ejemplo 20/60/20: anticipo + 36 cuotas + saldo contra entrega = precio (exacto).
for (const c of customers) {
  const rows = installments.filter((i) => i.customerId === c.id);
  const balloon = rows.find((i) => i.kind === "Pago intermedio");
  assert(balloon, `saldo contra entrega ${c.id}`);
  assert.equal(Math.round((c.deposit + 36 * c.installment + balloon.amount) * 100), Math.round(c.price * 100));
  assert.equal(rows.length, 36 - c.paidMonths + 1);
  assert(Math.abs(c.deposit / c.price - 0.2) < 0.01, `anticipo ~20 % ${c.id}`);
  assert(Math.abs(balloon.amount / c.price - 0.2) < 0.01, `entrega ~20 % ${c.id}`);
}
assert.equal(new Set(customers.map((c) => c.name)).size, customers.length);
const base = stats(),
  changed = stats("all", [installments[0].id]);
assert.equal(changed.collected, base.collected + installments[0].amount);
assert.equal(changed.balance, base.balance - installments[0].amount);
assert.equal(changed.overdue, base.overdue - installments[0].amount);
console.log(
  "PASS: verify-data · contratos 20/60/20, inventario, avance ponderado y conciliación de cobros.",
);
