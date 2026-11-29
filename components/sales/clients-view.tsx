"use client";
// Clientes: ficha maestra (personas y empresas) con sus unidades en todos los proyectos. Búsqueda por nombre, documento,
// teléfono o correo. Saldos por moneda solo con permiso de cobranzas.
import { useMemo, useState } from "react";
import { Plus, Search, Building2, UserRound, Download } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer, Empty } from "../enterprise/shared";
import { clientsOf, clientPortfolio } from "@/lib/enterprise";
import { matchClient } from "@/lib/sales-model";
import { unitShort } from "@/lib/units";
import { csvDownload } from "@/lib/export";
import { fmt, useSalesAccess } from "./common";
import ClientFile from "./client-file";
import ClientPicker, { type ClientChoice } from "./client-picker";

export default function ClientsView() {
  const { state, act, project } = useApp();
  const acc = useSalesAccess();
  const [q, setQ] = useState("");
  const [seller, setSeller] = useState("");
  const [kind, setKind] = useState("");
  const [only, setOnly] = useState<"" | "vencido" | "sin-contrato" | "mios">("");
  const [open, setOpen] = useState<string | null>(() => (typeof location !== "undefined" ? new URLSearchParams(location.search).get("cliente") : null));
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<ClientChoice>({});
  const rows = useMemo(() => {
    const scope = project && project !== "all" ? project : null;
    return clientsOf(state)
      .map((c) => ({ c, pf: clientPortfolio(state, c.id) }))
      .filter(({ pf }) => {
        const ps = pf.contracts.map((k) => k.project);
        if (acc.projects.length && ps.length && !ps.some((p) => acc.projects.includes(p))) return false;
        return !scope || !ps.length || ps.includes(scope);
      });
  }, [state, project, acc.projects]);
  const sellers = [...new Set(rows.map((r) => r.c.seller).filter(Boolean))].sort() as string[];
  const list = rows
    .filter(({ c }) => matchClient(c, q) && (!seller || c.seller === seller) && (!kind || c.kind === kind))
    .filter(({ c, pf }) =>
      only === "vencido" ? pf.totals.some((t) => t.overdue > 0) : only === "sin-contrato" ? !pf.contracts.length : only === "mios" ? !!acc.me && (c.sellerId === acc.me.id || c.seller === acc.me.name) : true,
    )
    .sort((a, b) => a.c.name.localeCompare(b.c.name, "es"));
  const exportCsv = () =>
    csvDownload(
      [["Ficha", "Tipo", "Nombre", "Documento", "Teléfono", "Correo", "Responsable", "Unidades", ...(acc.money ? ["Saldo USD", "Saldo PYG"] : [])],
      ...list.map(({ c, pf }) => [
        c.id, c.kind, c.name, c.doc ?? "", c.phone ?? "", c.email ?? "", c.seller ?? "", pf.contracts.map((k) => unitShort(k.id)).join(" "),
        ...(acc.money ? ["USD", "PYG"].map((cur) => String(pf.totals.find((t) => t.currency === cur)?.balance ?? "")) : []),
      ])],
      "clientes.csv",
    );

  return (
    <section className="sl-page">
      <header className="sl-page-head">
        <div>
          <h1>Clientes</h1>
          <p>Una ficha por persona o empresa: contratos en todos los proyectos, pagos, documentos e historial.</p>
        </div>
        <div className="sl-inline">
          <button className="btn" onClick={exportCsv}><Download size={15} /> CSV</button>
          {acc.salesEdit && <button className="btn primary" onClick={() => setAdding(true)}><Plus size={15} /> Nuevo cliente</button>}
        </div>
      </header>
      <div className="inv-toolbar sl-filters">
        <label className="sl-search grow"><Search size={15} aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, documento, teléfono o correo…" aria-label="Buscar cliente" /></label>
        <select value={seller} onChange={(e) => setSeller(e.target.value)} aria-label="Responsable"><option value="">Todos los responsables</option>{sellers.map((s) => <option key={s}>{s}</option>)}</select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo"><option value="">Personas y empresas</option><option value="Persona">Personas</option><option value="Empresa">Empresas</option></select>
        <select value={only} onChange={(e) => setOnly(e.target.value as typeof only)} aria-label="Filtro">
          <option value="">Todos</option>
          {acc.me && <option value="mios">Mis clientes</option>}
          {acc.money && <option value="vencido">Con pagos vencidos</option>}
          <option value="sin-contrato">Sin contrato</option>
        </select>
        <span className="inv-count">{list.length} de {rows.length} clientes</span>
      </div>
      {list.length ? (
        <div className="sl-table-wrap">
          <table className="sl-table sl-clients">
            <thead><tr><th>Cliente</th><th>Contacto</th><th>Responsable</th><th>Unidades</th>{acc.money && <th className="r">Saldo</th>}</tr></thead>
            <tbody>
              {list.map(({ c, pf }) => (
                <tr key={c.id} tabIndex={0} onClick={() => setOpen(c.id)} onKeyDown={(e) => e.key === "Enter" && setOpen(c.id)}>
                  <td data-label="Cliente">
                    <span className="sl-who">{c.kind === "Empresa" ? <Building2 size={16} /> : <UserRound size={16} />}<span><b>{c.name}</b><small>{c.id}{c.doc ? ` · ${c.doc}` : ""}</small></span></span>
                  </td>
                  <td data-label="Contacto">{c.phone ?? c.email ?? <span className="muted">—</span>}</td>
                  <td data-label="Responsable">{c.seller ?? "—"}</td>
                  <td data-label="Unidades">
                    <span className="sl-chips">{pf.contracts.length ? pf.contracts.map((k) => <span key={k.id} className={`sl-chip ${k.status === "Activo" ? "ok" : k.status === "Anulado" || k.status === "Rescindido" ? "off" : "warn"}`}>{unitShort(k.id)}</span>) : <span className="muted small">Sin contrato</span>}</span>
                  </td>
                  {acc.money && (
                    <td className="r" data-label="Saldo">
                      {pf.totals.map((t) => <div key={t.currency} className={t.overdue > 0 ? "ovd" : ""}>{fmt(t.balance, t.currency)}</div>)}
                      {!pf.totals.length && <span className="muted">—</span>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="Ningún cliente coincide" detail="Pruebe con el documento o el teléfono, sin puntos ni espacios." />
      )}
      {open && <ClientFile id={open} onClose={() => setOpen(null)} />}
      {adding && (
        <Drawer open title="Nuevo cliente" eyebrow="CLIENTES" onClose={() => setAdding(false)}>
          <ClientPicker value={draft} onChange={setDraft} />
          <div className="sl-wizard-foot">
            <button className="btn ghost" onClick={() => setAdding(false)}>Cancelar</button>
            <button
              className="btn primary"
              disabled={!draft.draft?.name || draft.draft.name.trim().length < 2}
              onClick={() => {
                if (draft.id) { setAdding(false); setOpen(draft.id); return; }
                if (act({ type: "client-create", client: draft.draft!, confirmDuplicate: draft.confirmDuplicate })) { setAdding(false); setDraft({}); }
              }}
            >
              Crear ficha
            </button>
          </div>
        </Drawer>
      )}
    </section>
  );
}
