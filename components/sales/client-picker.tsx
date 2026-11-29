"use client";
// Elegir un cliente existente (nombre, documento, teléfono) o cargar uno nuevo con aviso de posibles duplicados.
// Nunca se fusionan fichas automáticamente: con el mismo documento se propone usar la ficha existente.
import { useMemo, useState } from "react";
import { Search, UserPlus, TriangleAlert, Building2, UserRound } from "lucide-react";
import { useApp } from "../enterprise/context";
import { clientsOf } from "@/lib/enterprise";
import { findDuplicates, matchClient, type Client } from "@/lib/sales-model";

export type ClientChoice = { id?: string; draft?: Partial<Client>; confirmDuplicate?: boolean };

export default function ClientPicker({ value, onChange }: { value: ClientChoice; onChange: (v: ClientChoice) => void }) {
  const { state } = useApp();
  const list = clientsOf(state);
  const [q, setQ] = useState("");
  const [mode, setMode] = useState<"buscar" | "nuevo">(value.draft && !value.id ? "nuevo" : "buscar");
  const found = useMemo(() => (q.trim() ? list.filter((c) => matchClient(c, q)).slice(0, 8) : []), [q, list]);
  const chosen = value.id ? list.find((c) => c.id === value.id) : undefined;
  const d = value.draft ?? {};
  const dups = mode === "nuevo" && (d.name || d.doc || d.phone || d.email) ? findDuplicates(list, d) : [];
  const setD = (p: Partial<Client>) => onChange({ draft: { ...d, ...p }, confirmDuplicate: false });
  return (
    <div className="sl-picker">
      <div className="inv-seg" role="group" aria-label="Cliente">
        <button type="button" className={mode === "buscar" ? "on" : ""} onClick={() => setMode("buscar")}><Search size={14} /> Cliente existente</button>
        <button type="button" className={mode === "nuevo" ? "on" : ""} onClick={() => { setMode("nuevo"); onChange({ draft: d }); }}><UserPlus size={14} /> Cliente nuevo</button>
      </div>
      {mode === "buscar" ? (
        <>
          {chosen && (
            <div className="sl-chosen">
              {chosen.kind === "Empresa" ? <Building2 size={18} /> : <UserRound size={18} />}
              <div>
                <b>{chosen.name}</b>
                <small>{[chosen.id, chosen.doc, chosen.phone, chosen.email].filter(Boolean).join(" · ")}</small>
              </div>
              <button type="button" className="btn small ghost" onClick={() => onChange({})}>Cambiar</button>
            </div>
          )}
          {!chosen && (
            <>
              <label className="sl-search">
                <Search size={15} aria-hidden />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, documento o teléfono…" aria-label="Buscar cliente" autoFocus />
              </label>
              <ul className="sl-results">
                {found.map((c) => (
                  <li key={c.id}>
                    <button type="button" onClick={() => onChange({ id: c.id })}>
                      <b>{c.name}</b>
                      <small>{[c.id, c.kind, c.doc, c.phone].filter(Boolean).join(" · ")}</small>
                    </button>
                  </li>
                ))}
                {q.trim() && !found.length && <li className="muted small">Sin coincidencias. Cree un cliente nuevo.</li>}
              </ul>
            </>
          )}
        </>
      ) : (
        <div className="sl-grid">
          <label>Tipo
            <select value={d.kind ?? "Persona"} onChange={(e) => setD({ kind: e.target.value as Client["kind"] })}>
              <option value="Persona">Persona</option>
              <option value="Empresa">Empresa</option>
            </select>
          </label>
          <label className="span2">{d.kind === "Empresa" ? "Razón social" : "Nombre y apellido"}<input value={d.name ?? ""} onChange={(e) => setD({ name: e.target.value })} required /></label>
          <label>{d.kind === "Empresa" ? "RUC" : "Cédula / RUC"}<input value={d.doc ?? ""} onChange={(e) => setD({ doc: e.target.value })} /></label>
          <label>Teléfono<input type="tel" inputMode="tel" value={d.phone ?? ""} onChange={(e) => setD({ phone: e.target.value })} /></label>
          <label>WhatsApp<input type="tel" inputMode="tel" value={d.whatsapp ?? ""} onChange={(e) => setD({ whatsapp: e.target.value })} /></label>
          <label>Correo<input type="email" inputMode="email" value={d.email ?? ""} onChange={(e) => setD({ email: e.target.value })} /></label>
          <label className="span2">Dirección<input value={d.address ?? ""} onChange={(e) => setD({ address: e.target.value })} /></label>
          <p className="muted small span2">Use solo datos ficticios en esta demo.</p>
          {dups.length > 0 && (
            <div className="sl-dups span2" role="alert">
              <p><TriangleAlert size={15} /> <b>Posibles fichas existentes</b> · revise antes de crear otra</p>
              <ul>
                {dups.slice(0, 4).map((h) => (
                  <li key={h.client.id}>
                    <span>{h.client.name} · {h.client.id} <small>({h.reasons.join(", ")})</small></span>
                    <button type="button" className="btn small" onClick={() => { setMode("buscar"); onChange({ id: h.client.id }); }}>Usar esta ficha</button>
                  </li>
                ))}
              </ul>
              {dups.some((h) => h.reasons.includes("mismo documento")) ? (
                <p className="small">Con el mismo documento se debe usar la ficha existente.</p>
              ) : (
                dups.some((h) => h.strong) && (
                  <label className="sl-check"><input type="checkbox" checked={!!value.confirmDuplicate} onChange={(e) => onChange({ draft: d, confirmDuplicate: e.target.checked })} /> Es otra persona: crear una ficha nueva</label>
                )
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
