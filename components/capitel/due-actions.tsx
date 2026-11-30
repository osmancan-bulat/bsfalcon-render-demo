"use client";
// Acciones directas sobre un vencimiento, iguales en Genel Bakış y en el Centro de Vencimientos:
// cuota de cliente → llamar, WhatsApp y cobrar; deuda con proveedor → pagar; impuesto → pagar.
// Cada acción usa el motor existente (payment, pay-order, tax-done) y los mismos permisos; sin permiso no aparece.
import { useState } from "react";
import { Wallet, Check } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer } from "../enterprise/shared";
import { useAuthOptional } from "../security/auth";
import PaymentForm from "../collections/payment-form";
import { QuickContact } from "../sales/buyer-card";
import { accountsOf, accountBalance, SNAPSHOT } from "@/lib/enterprise";
import { moneyIn } from "@/lib/data";
import type { DueItem } from "@/lib/vencimientos";
import type { Currency } from "@/lib/currency";

type Pay = { kind: "cobro"; id: string } | { kind: "proveedor" | "impuesto"; item: DueItem };

export function useDueActions() {
  const auth = useAuthOptional();
  const [pay, setPay] = useState<Pay | null>(null);
  const can = (m: Parameters<NonNullable<typeof auth>["can"]>[0]) => !auth || auth.can(m, "edit");
  const approver = !auth || auth.user?.role === "admin" || !!auth.perms?.flags.approve;
  const companyPay = (d: DueItem) => {
    if (d.done) return null;
    if (d.id.startsWith("PRV:") && can("hakedis") && approver) return "proveedor" as const;
    if (d.id.startsWith("IMP:") && can("impuesto") && (d.currency ?? "PYG") === "PYG") return "impuesto" as const;
    return null;
  };
  const openCompanyPayment = (d: DueItem) => {
    const kind = companyPay(d);
    if (kind) setPay({ kind, item: d });
  };
  const actions = (d: DueItem) => {
    if (d.done) return null;
    if (d.contractId)
      return (
        <span className="da-row">
          <QuickContact contractId={d.contractId} />
          {can("tahsilat") && <button type="button" className="btn small primary" onClick={() => setPay({ kind: "cobro", id: d.contractId! })}><Wallet size={14} /> Cobrar</button>}
        </span>
      );
    if (companyPay(d))
      return <button type="button" className="btn small" onClick={() => openCompanyPayment(d)}><Check size={14} /> Pagar</button>;
    return null;
  };
  const drawer = pay && (
    <Drawer open title={pay.kind === "cobro" ? "Registrar cobro" : "Registrar pago"} eyebrow={pay.kind === "cobro" ? "COBRANZAS" : pay.item.cat.toUpperCase()} onClose={() => setPay(null)}>
      {pay.kind === "cobro" ? <PaymentForm contractId={pay.id} onDone={() => setPay(null)} /> : <CompanyPay item={pay.item} kind={pay.kind} onDone={() => setPay(null)} />}
    </Drawer>
  );
  return { actions, drawer, companyPay, openCompanyPayment };
}

function CompanyPay({ item, kind, onDone }: { item: DueItem; kind: "proveedor" | "impuesto"; onDone: () => void }) {
  const { state, act } = useApp();
  const cur = (item.currency ?? "PYG") as Currency;
  const accs = accountsOf(state).filter((a) => a.currency === cur && !a.archived);
  const [account, setAccount] = useState(accs.find((a) => a.isDefault)?.id ?? accs[0]?.id ?? "");
  const [amount, setAmount] = useState(String(item.amount ?? ""));
  const [day, setDay] = useState(SNAPSHOT);
  const [busy, setBusy] = useState(false);
  const ref = item.id.slice(4);
  const submit = () => {
    if (busy) return;
    setBusy(true);
    const ok = kind === "proveedor"
      ? act({ type: "pay-order", id: ref, account })
      : act({ type: "tax-done", id: ref, amount: Number(amount.replace(/\./g, "")) || 0, date: day, account });
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <form className="sl-stack" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <p className="inv-line"><span>{item.title}</span><b>{item.amount ? moneyIn(item.amount, cur) : "—"}</b></p>
      <p className="muted small">{item.detail}</p>
      <div className="sl-grid">
        <label className="span2">Cuenta de pago<select value={account} onChange={(e) => setAccount(e.target.value)}>{accs.map((a) => <option key={a.id} value={a.id}>{`${a.name} · ${moneyIn(accountBalance(state, a.id), cur)}`}</option>)}</select></label>
        {kind === "impuesto" && <label>Monto pagado (₲)<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} readOnly={item.finalized} required /></label>}
        {kind === "impuesto" && <label>Fecha de pago<input type="date" max={SNAPSHOT} value={day} onChange={(e) => setDay(e.target.value)} required /></label>}
      </div>
      <p className="muted small">{kind === "proveedor" ? "Se paga el saldo neto aprobado, una sola vez; sale de la cuenta elegida." : "El pago sale de la cuenta elegida una sola vez y la obligación queda presentada."}</p>
      <div className="sl-wizard-foot"><button type="button" className="btn ghost" onClick={onDone}>Cancelar</button><button className="btn primary" disabled={busy || !account}>Registrar pago</button></div>
    </form>
  );
}
