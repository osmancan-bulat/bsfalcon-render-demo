"use client";
import { useDueActions } from "./due-actions";
import type { DueItem } from "@/lib/vencimientos";
// Búsqueda global: se enfoca sola, busca sin tildes en ambas monedas y muestra solo lo que el usuario puede ver
// (lib/search.ts + lib/access.ts). Flechas ↑↓ para moverse, Enter para abrir el registro.
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search as SearchIcon, CornerDownLeft } from "lucide-react";
import { useApp } from "../enterprise/context";
import { useViewer } from "../security/use-viewer";
import { moneyIn } from "@/lib/data";
import { search } from "@/lib/search";

export default function GlobalSearch({ onClose, scope }: { onClose: () => void; scope: string }) {
  const { state } = useApp();
  const viewer = useViewer();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => input.current?.focus(), 30);
    return () => clearTimeout(t);
  }, []);
  const da = useDueActions();
  const hits = useMemo(() => search(state, q, { viewer, project: scope }), [state, q, viewer, scope]);
  useEffect(() => setSel(0), [q]);
  const go = (href: string) => {
    onClose();
    router.push(href);
  };
  return (
    <div className="gs">
      <label className="gs-box">
        <SearchIcon size={18} aria-hidden />
        <input
          ref={input}
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSel((n) => Math.min(n + 1, hits.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSel((n) => Math.max(n - 1, 0)); }
            if (e.key === "Enter" && hits[sel]) { e.preventDefault(); go(hits[sel].href); }
          }}
          placeholder="Cliente, depto., contrato, proveedor, patente, impuesto…"
          aria-label="Buscar en el Centro de Gestión"
          aria-controls="gs-results"
          aria-activedescendant={hits[sel] ? `gs-${hits[sel].key}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
        />
      </label>
      {q.trim().length < 2 ? (
        <div className="gs-help">
          <p>Busque por nombre, número o código, con o sin tildes. Ejemplos:</p>
          <ul>
            {["Benítez", "104", "CTR-LZ-004", "CER-014", "C-04", "AACB 377", "IRE", "ascensores"].map((x) => (
              <li key={x}><button type="button" onClick={() => setQ(x)}>{x}</button></li>
            ))}
          </ul>
          <small>Solo aparecen los registros que su usuario puede ver{scope !== "all" ? " en el proyecto elegido" : ""}. Permisos evaluados en el navegador (demo).</small>
        </div>
      ) : hits.length === 0 ? (
        <p className="gs-empty">Sin resultados para «{q}» con sus permisos actuales.</p>
      ) : (
        <ul className="gs-results" id="gs-results" role="listbox" aria-label="Resultados">
          {hits.map((h, i) => (
            <li key={h.key} id={`gs-${h.key}`} role="option" aria-selected={i === sel} className={h.contractId ? "gs-has-act" : ""}>
              <button type="button" className={i === sel ? "on" : ""} onMouseEnter={() => setSel(i)} onClick={() => go(h.href)}>
                <span className="gs-cat">{h.category}</span>
                <span className="gs-main"><b>{h.title}</b><small>{h.detail}</small></span>
                <span className="gs-side">
                  {h.amount !== undefined && h.currency ? <em>{moneyIn(h.amount, h.currency)}</em> : null}
                  {h.currency && <i className={`gs-cur ${h.currency}`}>{h.currency}</i>}
                </span>
                {i === sel && <CornerDownLeft size={14} className="gs-enter" aria-hidden />}
              </button>
              {h.contractId && <span className="gs-act">{da.actions({ id: `CLI:${h.key}`, cat: "Cuotas de clientes", title: h.title, detail: h.detail, due: "", contractId: h.contractId, done: false, href: h.href } as DueItem)}</span>}
            </li>
          ))}
        </ul>
      )}
      {da.drawer}
    </div>
  );
}
