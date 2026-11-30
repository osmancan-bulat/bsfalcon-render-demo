"use client";
// Registrar un cobro en pocos pasos: contrato → monto → (automático o cuotas elegidas) → vista previa → guardar.
// Un cobro = una operación y un movimiento de caja. Sin excedentes, sin conversión de monedas.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ReceiptText, Share2 } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useAuthOptional } from "../security/auth";
import { openItems, customerList, contractClientOf, clientById, paymentsOf, accountsOf, SNAPSHOT } from "@/lib/enterprise";
import { setCurrencyView, currencyView, type Currency } from "@/lib/currency";
import { allocate, PAY_METHODS, nextPaymentId } from "@/lib/collections";
import { unitShort } from "@/lib/units";
import { date } from "@/lib/data";
import { fmt, useSalesAccess } from "../sales/common";

const num = (v: string) => Number(v.replace(/\./g, "").replace(",", ".")) || 0;
export default function PaymentForm({ contractId: initial, initialTarget, clientId, onDone }: { contractId?: string; initialTarget?: string; clientId?: string; onDone: () => void }) {
  const { state, act } = useApp();
  const acc = useSalesAccess();
  const contracts = useMemo(() => {
    const prev = currencyView();
    setCurrencyView(null);
    try {
      const map = contractClientOf(state);
      return customerList(state).filter((c) => !clientId || map[c.id] === clientId).filter((c) => !acc.projects.length || acc.projects.includes(c.project));
    } finally {
      setCurrencyView(prev);
    }
  }, [state, clientId, acc.projects]);
  const [cid, setCid] = useState(initial ?? (contracts.length === 1 ? contracts[0].id : ""));
  const [q, setQ] = useState("");
  const c = contracts.find((x) => x.id === cid);
  const cur = (c?.currency ?? "USD") as Currency;
  const items = useMemo(() => (cid ? openItems(state, cid) : []), [state, cid]);
  const debt = items.reduce((a, i) => a + i.remaining, 0);
  const overdue = items.filter((i) => i.due < SNAPSHOT).reduce((a, i) => a + i.remaining, 0);
  const preselected = initialTarget ? items.find((item) => item.target === initialTarget) : undefined;
  const [amount, setAmount] = useState(() => preselected ? String(preselected.remaining).replace(".", ",") : "");
  const [d, setD] = useState(SNAPSHOT);
  const [method, setMethod] = useState<string>(PAY_METHODS[0]);
  const [account, setAccount] = useState("");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");
  const [manual, setManual] = useState(!!preselected);
  const [man, setMan] = useState<Record<string, string>>(() => preselected ? { [preselected.target]: String(preselected.remaining).replace(".", ",") } : {});
  const [showAllTargets, setShowAllTargets] = useState(!preselected);
  const updateAmount = (value: string) => {
    setAmount(value);
    if (manual && preselected && !showAllTargets) setMan({ [preselected.target]: value });
  };
  const useAutoAmount = (value: number) => {
    setManual(false);
    setAmount(value > 0 ? String(value).replace(".", ",") : "");
  };
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const A = num(amount);
  const accs = accountsOf(state).filter((a) => !a.archived && a.currency === cur);
  const acct = account || (accs.find((a) => (method === "Efectivo" ? a.kind === "Caja" : a.isDefault)) ?? accs[0])?.id || "";
  const targets = [...new Map(items.map((i) => [i.target, { ...i, remaining: items.filter((x) => x.target === i.target).reduce((a, x) => a + x.remaining, 0) }])).values()];
  const preview = useMemo(() => {
    if (!A) return null;
    try {
      return { lines: allocate(items, A, manual ? Object.entries(man).map(([target, v]) => ({ target, amount: num(v) })) : undefined) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : "No se puede repartir." };
    }
  }, [A, items, manual, man]);
  const auth = useAuthOptional();
  const seesCash = !auth || auth.can("finans", "view");
  const name = c ? clientById(state, contractClientOf(state)[c.id] ?? "")?.name ?? c.name : "";
  const list = contracts.filter((x) => !q || `${x.name} ${unitShort(x.id)}`.toLowerCase().includes(q.toLowerCase())).slice(0, 8);

  if (saved)
    return (
      <div className="sl-stack cb-done">
        <p className="callout info"><Check size={16} /> Cobro {saved} registrado. La caja registra un solo movimiento.</p>
        <div className="sl-inline">
          {acc.docs && <Link className="btn primary" href={`/documento/?tipo=cobro&id=${saved}`} target="_blank"><ReceiptText size={15} /> Recibo (imprimir / PDF)</Link>}
          {acc.docs && typeof navigator !== "undefined" && typeof navigator.share === "function" && <button className="btn ghost" onClick={() => navigator.share({ title: `Recibo ${saved}`, url: `${location.origin}/documento/?tipo=cobro&id=${encodeURIComponent(saved)}` }).catch(() => {})}><Share2 size={15} /> Compartir recibo</button>}
          {seesCash && <Link className="btn ghost" href="/caja/">Ver en caja</Link>}
          {c && <Link className="btn ghost" href={`/clientes/?abrir=customer:${encodeURIComponent(c.id)}`}>Ficha del cliente</Link>}
          <button className="btn" onClick={onDone}>Listo</button>
        </div>
      </div>
    );

  return (
    <form
      className="sl-stack cb-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!c || !preview || "error" in preview || busy) return;
        setBusy(true);
        const pid = nextPaymentId(paymentsOf(state));
        if (act({ type: "payment", contractId: c.id, amount: A, date: d, method, account: acct, reference: ref, note, ...(manual ? { lines: Object.entries(man).map(([target, v]) => ({ target, amount: num(v) })).filter((l) => l.amount) } : {}) })) setSaved(pid);
        else setBusy(false);
      }}
    >
      {!initial && (
        <label className="sl-field">Contrato
          {contracts.length > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar cliente o departamento…" aria-label="Buscar contrato" />}
          <select value={cid} onChange={(e) => { setCid(e.target.value); setMan({}); setAccount(""); }} required>
            <option value="">Elegir…</option>
            {(q ? list : contracts).map((x) => <option key={x.id} value={x.id}>{x.name} · {unitShort(x.id)} · {x.currency ?? "USD"}</option>)}
          </select>
        </label>
      )}
      {c && (
        <>
          <dl className="inv-money cb-head">
            <div><dt>{name} · {unitShort(c.id)}</dt><dd>{fmt(debt, cur)}</dd><small>saldo total</small></div>
            <div className={overdue > 0 ? "pending" : ""}><dt>Vencido</dt><dd>{fmt(overdue, cur)}</dd></div>
            <div><dt>Próximo vencimiento</dt><dd>{items.find((i) => i.due >= SNAPSHOT) ? date(items.find((i) => i.due >= SNAPSHOT)!.due) : "—"}</dd></div>
          </dl>
          <div className="sl-grid">
            <label>{`Monto cobrado (${cur})`}
              <input inputMode="decimal" value={amount} onChange={(e) => updateAmount(e.target.value)} required autoFocus />
            </label>
            <label>Fecha del pago<input type="date" max={SNAPSHOT} value={d} onChange={(e) => setD(e.target.value)} required /></label>
            <label>Medio<select value={method} onChange={(e) => setMethod(e.target.value)}>{PAY_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}</select></label>
            <label>{`Cuenta de ingreso (${cur})`}<select value={acct} onChange={(e) => setAccount(e.target.value)} required><option value="" disabled>Elegir cuenta…</option>{accs.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select></label>
            <label>Comprobante / referencia<input value={ref} onChange={(e) => setRef(e.target.value)} required={method !== "Efectivo"} placeholder={method === "Efectivo" ? "Opcional en efectivo" : "N.º de transferencia…"} /></label>
            <label>Nota<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          </div>
          <div className="sl-inline">
            <button type="button" className="btn small ghost" onClick={() => useAutoAmount(overdue || items[0]?.remaining || 0)} disabled={!items.length}>{overdue ? "Monto vencido" : "Próxima cuota"}</button>
            <button type="button" className="btn small ghost" onClick={() => useAutoAmount(debt)} disabled={!debt}>Saldo total</button>
          </div>
          <div className="inv-seg" role="group" aria-label="Reparto">
            <button type="button" className={!manual ? "on" : ""} onClick={() => setManual(false)}>Automático (más antiguo primero)</button>
            <button type="button" className={manual ? "on" : ""} onClick={() => setManual(true)}>Elegir cuotas</button>
          </div>
          {manual && (
            <div className="sl-table-wrap">
              <table className="sl-table sl-plain">
                <thead><tr><th>Partida</th><th>Vence</th><th className="r">Saldo</th><th className="r">Aplicar</th></tr></thead>
                <tbody>
                  {targets.filter((i) => showAllTargets || i.target === preselected?.target).map((i) => (
                    <tr key={i.target} className={i.due < SNAPSHOT ? "cb-late" : ""}>
                      <td>{i.target === "deposit" ? "Anticipo" : i.label}</td><td>{date(i.due)}</td><td className="r">{fmt(i.remaining, cur)}</td>
                      <td className="r"><input inputMode="decimal" aria-label={`Aplicar a ${i.label}`} value={man[i.target] ?? ""} onChange={(e) => {
                        const value = e.target.value;
                        setMan({ ...man, [i.target]: value });
                        if (!showAllTargets) setAmount(value);
                      }} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!showAllTargets && targets.length > 1 && <button type="button" className="btn small ghost" onClick={() => setShowAllTargets(true)}>Ver otras cuotas</button>}
            </div>
          )}
          {preview && "error" in preview && <p className="sl-error" role="alert">{preview.error}{A > debt ? " El excedente no se registra hasta que la empresa defina su política de anticipos de clientes." : ""}</p>}
          {preview && "lines" in preview && (
            <div className="cb-preview" aria-live="polite">
              <b>Vista previa</b>
              <ul>
                {(preview.lines ?? []).map((l) => {
                  const before = targets.find((t) => t.target === l.target)!.remaining;
                  return <li key={l.target}><span>{l.target === "deposit" ? "Anticipo" : l.label} · vence {date(l.due)}</span><span>{fmt(l.amount, cur)} → saldo {fmt(before - l.amount, cur)}</span></li>;
                })}
              </ul>
              <p>Saldo del contrato después del cobro: <b>{fmt(debt - A, cur)}</b></p>
            </div>
          )}
          <div className="sl-wizard-foot">
            <button type="button" className="btn ghost" onClick={onDone}>Cancelar</button>
            <button className="btn primary" disabled={busy || !acct || !preview || "error" in preview || (!ref.trim() && method !== "Efectivo")}><Check size={16} /> Registrar cobro</button>
          </div>
        </>
      )}
    </form>
  );
}
