"use client";
// Configuración: empresa y proyectos, tipo de cambio de referencia, datos de este navegador y alcance de la demo.
// La gestión de usuarios y roles no existe en esta versión y no se simula.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Download, RotateCcw, ShieldAlert } from "lucide-react";
import { useApp } from "./context";
import Backups from "./backups";
import { hubHref, visibleProjects } from "@/lib/catalog";
import { Panel } from "./shared";
import { projects, customerList, SNAPSHOT } from "@/lib/enterprise";
import { salesReport } from "@/lib/reports";
import { date } from "@/lib/data";
import FxPanel from "../capitel/fx-panel";



export default function AdminView({ onReset }: { onReset: () => void }) {
  const { state, setProject, currency } = useApp();
  const router = useRouter();
  const [storage, setStorage] = useState<{ size: number; backup: boolean } | null>(null);
  useEffect(() => {
    try {
      setStorage({
        size: (localStorage.getItem("capitel-enterprise-v1") ?? "").length,
        backup: !!localStorage.getItem("capitel-enterprise-v1-yedek-v1"),
      });
    } catch {
      setStorage(null);
    }
  }, [state]);
  function exportJson() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `capitel-demo-registros-${SNAPSHOT}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const counts: [string, number][] = [
    [`Contratos de compraventa (${currency})`, customerList(state).length],
    ["Contratos en proceso de firma", state.drafts.length],
    ["Recibos de cobro", state.receipts.length],
    ["Anticipos cobrados después de la firma", state.depositPayments.length],
    ["Reclamos de postventa", state.aftersales?.tickets.length ?? 0],
    ["Recordatorios", state.reminders.length],
    ["Registros del historial", state.audit.length],
  ];
  return (
    <div className="admin">
      <header className="page-head">
        <div>
          <h1>Configuración</h1>
          <p>Empresa y proyectos, tipo de cambio, registros de este navegador y alcance de la demo.</p>
        </div>
      </header>

      <FxPanel />

      <Panel title="Empresa y proyectos" subtitle="Grupo Capitel Urbano S.A. es la empresa; los proyectos dependen de ella. Los datos publicados de LUZZO son oficiales; ventas, cobros y finanzas son datos de demostración.">
        <div className="e-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Proyecto</th>
                <th>Ubicación</th>
                <th className="numeric">Unidades</th>
                <th className="numeric">Vendidas</th>
                <th>Entrega</th>
                <th aria-label="Acción" />
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => {
                const s = salesReport(state, { project: p.id }).total;
                return (
                  <tr key={p.id}>
                    <td>
                      <b>{p.name}</b>
                      <small>{p.mix}</small>
                    </td>
                    <td>{p.location}</td>
                    <td className="numeric num">{s.total}</td>
                    <td className="numeric num">{s.sold}</td>
                    <td>{p.delivery || "No publicada"}</td>
                    <td className="row-actions">
                      <button
                        className="btn compact"
                        onClick={() => {
                          setProject(p.id);
                          router.push(hubHref(p.id));
                        }}
                      >
                        Ir al proyecto <ArrowRight size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Backups />
      <div className="admin-grid">
        <Panel title="Datos y almacenamiento" subtitle="Los registros se guardan solo en este navegador.">
          <dl className="admin-list">
            {counts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className="num">{v}</dd>
              </div>
            ))}
            <div>
              <dt>Esquema de precios de las ventas de ejemplo</dt>
              <dd>{state.basePricing === "v3.1" ? "Precios conservados de la versión anterior" : "Inicio limpio (catálogo)"}</dd>
            </div>
            <div>
              <dt>Respaldo de versión anterior</dt>
              <dd>{storage ? (storage.backup ? "Sí (en este navegador)" : "No") : "—"}</dd>
            </div>
            <div>
              <dt>Tamaño de los registros</dt>
              <dd className="num">{storage ? `${Math.max(1, Math.round(storage.size / 1024))} KB` : "—"}</dd>
            </div>
            <div>
              <dt>Fecha de corte</dt>
              <dd>{date(SNAPSHOT)} (sabit)</dd>
            </div>
          </dl>
          <div className="form-actions">
            <button className="btn" onClick={exportJson}>
              <Download size={15} /> Descargar registros en JSON
            </button>
            <button className="btn" onClick={onReset}>
              <RotateCcw size={15} /> Restablecer demo
            </button>
          </div>
        </Panel>

        <Panel title="Usuarios y permisos">
          <div className="admin-honest">
            <ShieldAlert size={20} />
            <div>
              <b>Esta versión de demostración no tiene cuentas de usuario, roles ni permisos.</b>
              <p>
                El ingreso, los roles y los permisos de esta demo funcionan en el navegador y cada navegador ve sus propios registros de demostración. Para uso real se implementan Firebase Authentication, reglas de Firestore y Storage, base de datos bajo control de la empresa y auditoría en el servidor (ver Centro de seguridad › Arquitectura de producción).
              </p>
            </div>
          </div>
          <ul className="confirm-list">
            <li>Los nombres de personas y empresas son ficticios; no son clientes, empleados ni proveedores reales.</li>
            <li>Los precios de lista, la distribución por piso y las ventas de LUZZO son de ejemplo; los datos publicados del proyecto (niveles, unidades, tipologías, cocheras) provienen de las fuentes oficiales de Grupo Capitel Urbano.</li>
            <li>No hay integración con SMS, correo, bancos, contabilidad, CRM ni facturación electrónica (SIFEN).</li>
            <li>Los documentos se generan desde los registros y no tienen validez legal ni fiscal.</li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
