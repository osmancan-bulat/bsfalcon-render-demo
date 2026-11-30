"use client";
import { SupplierDirectory } from "../suppliers/supplier-file";
import { useState } from "react";
import {
  Plus,
  Download,
  ArrowUpRight,
  ReceiptText,
  Wallet,
  Clock,
  CheckCheck,
  HardHat,
  ShoppingCart,
  PackageCheck,
  UsersRound,
} from "lucide-react";
import { useApp } from "../enterprise/context";
import {
  SectionTitle,
  Kpi,
  Panel,
  SearchBox,
  Status,
  Drawer,
  Badge,
  Empty,
  Progress,
  AuditTrail,
} from "../enterprise/shared";
import RequestPanel, { RequestFields } from "../enterprise/request-panel";
import {
  requestList,
  requestStatus,
  netPayable,
  projects,
  workList,
  pname,
  type RequestRecord,
  paidDate,
} from "@/lib/enterprise";
import { money, compact, date } from "@/lib/data";
import { setCurrencyView } from "@/lib/currency";
import { csvDownload } from "@/lib/export";
export default function Operations({ mode = "certificaciones" }: { mode?: string }) {
  const { state, project, act } = useApp();
  // Los costos de obra se llevan en guaraníes: esta pantalla siempre calcula en PYG.
  setCurrencyView("PYG");
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("all"),
    [selected, setSelected] = useState<string | null>(null),
    [create, setCreate] = useState(false),
    [firm, setFirm] = useState<string | null>(null),
    [addWork, setAddWork] = useState(false);
  const purchase = mode === "compras",
    contractors = mode === "proveedores",
    type = purchase ? "Compra" : "Certificado de obra";
  const all = requestList(state).filter(
    (r) =>
      (project === "all" || r.project === project) &&
      (contractors || r.type === type),
  );
  const rows = all.filter(
    (r) =>
      (r.name + r.company + r.id)
        .toLocaleLowerCase("es")
        .includes(q.toLocaleLowerCase("es")) &&
      (filter === "all" || requestStatus(state, r) === filter),
  );
  const total = (status: string) =>
    all
      .filter((r) => requestStatus(state, r) === status)
      .reduce((a, r) => a + netPayable(state, r), 0);
  const firms = [
    ...new Set([
      ...workList(state)
        .filter((w) => project === "all" || w.project === project)
        .map((w) => w.company),
      ...all.map((r) => r.company),
    ]),
  ].filter((n) =>
    n.toLocaleLowerCase("es").includes(q.toLocaleLowerCase("es")),
  );
  // Proveedores y contratistas: ficha única por firma con cuenta corriente, pagos y contratos de obra (etapa 9).
  if (contractors)
    return (
      <>
        <SupplierDirectory onOpenRequest={(id) => setSelected(id)} />
        {selected && <RequestPanel key={selected} id={selected} onClose={() => setSelected(null)} />}
      </>
    );
  return (
    <>
      <SectionTitle
        title={contractors ? "Proveedores y contratistas" : purchase ? "Compras" : "Certificados de obra"}
        description={
          contractors
            ? "Paquetes de obra, compromisos financieros y desempeño de cada empresa en una ficha. Montos en guaraníes."
            : purchase
              ? "Del pedido a la recepción del material, con aprobación y pago. Montos en guaraníes."
              : "Del control en obra a la aprobación de la dirección y al registro del pago. Montos en guaraníes."
        }
        actions={
          <>
            <button
              className="btn"
              onClick={() =>
                csvDownload(
                  [
                    [
                      "Código",
                      "Empresa",
                      "Proyecto",
                      "Descripción",
                      "Monto (PYG)",
                      "Estado",
                      "Vencimiento",
                    ],
                    ...rows.map((r) => [
                      r.id,
                      r.company,
                      pname(r.project),
                      r.name,
                      r.amount,
                      requestStatus(state, r),
                      r.due,
                    ]),
                  ],
                  "capitel-gastos-y-proveedores.csv",
                )
              }
            >
              <Download size={16} /> Descargar lista
            </button>
            {!contractors && (
              <button className="btn primary" onClick={() => setCreate(true)}>
                <Plus size={17} />
                {purchase ? "Nueva compra" : "Nuevo certificado"}
              </button>
            )}
            {contractors && (
              <button className="btn primary" onClick={() => setAddWork(true)}>
                <Plus size={17} /> Agregar paquete de obra
              </button>
            )}
          </>
        }
      />
      <div className="e-kpis">
        <Kpi
          label={contractors ? "Empresas activas" : "Pendiente de aprobación"}
          value={
            contractors ? String(firms.length) : compact(total("Pendiente de aprobación"))
          }
          sub={
            contractors
              ? "Empresas del alcance elegido"
              : `${all.filter((r) => requestStatus(state, r) === "Pendiente de aprobación").length} esperan decisión de la dirección`
          }
          icon={
            contractors ? <UsersRound size={19} /> : <ReceiptText size={19} />
          }
          tone="amber"
        />
        <Kpi
          label="A pagar"
          value={compact(total("Aprobado"))}
          sub="Aprobado, todavía sin pagar"
          icon={<Clock size={19} />}
        />
        <Kpi
          label="Pagado"
          value={compact(total("Pagada"))}
          sub="Registrado en caja"
          icon={<Wallet size={19} />}
        />
        <Kpi
          label={purchase ? "Material recibido" : "Volumen total"}
          value={
            purchase
              ? String(all.filter((r) => state.delivered.includes(r.id)).length)
              : compact(all.reduce((a, r) => a + r.amount, 0))
          }
          sub={
            purchase
              ? `de ${all.length} compras`
              : "Total de ejemplo, incluye devoluciones"
          }
          icon={
            purchase ? <PackageCheck size={19} /> : <CheckCheck size={19} />
          }
        />
      </div>
      <Panel
        title={
          contractors
            ? "Empresas"
            : purchase
              ? "Pedidos de compra"
              : "Certificados de obra"
        }
        subtitle={
          contractors
            ? "Abra la ficha de la empresa para ver el detalle"
            : "Siga montos, fechas de pago y pasos de aprobación."
        }
        action={
          <Badge tone="neutral">
            {contractors ? firms.length : rows.length} registros
          </Badge>
        }
      >
        <div className="e-toolbar">
          <SearchBox
            value={q}
            onChange={setQ}
            placeholder="Empresa, descripción o código…"
          />
          {!contractors && (
            <select
              aria-label="Estado"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">Todos los estados</option>
              {[
                "Pendiente de aprobación",
                "Aprobado",
                "Pagada",
                "Compensado",
                "Devuelto",
              ].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          )}
        </div>
        {contractors ? (
          <div className="firm-grid">
            {firms.map((f, i) => {
              const ws = workList(state).filter(
                (w) =>
                  w.company === f &&
                  (project === "all" || w.project === project),
              );
              const rs = all.filter((r) => r.company === f);
              return (
                <button
                  className="firm-card"
                  key={f}
                  onClick={() => setFirm(f)}
                >
                  <div className="flex-between">
                    <span className="firm-avatar">
                      {f
                        .split(" ")
                        .map((v) => v[0])
                        .slice(0, 2)
                        .join("")}
                    </span>
                    <ArrowUpRight size={18} />
                  </div>
                  <h3>{f}</h3>
                  <p>
                    {ws.length
                      ? `${ws.length} paquetes de obra activos`
                      : "Proveedor de materiales"}
                  </p>
                  <div className="firm-stats">
                    <span>
                      <small>Volumen</small>
                      <b>{compact(rs.reduce((a, r) => a + r.amount, 0))}</b>
                    </span>
                    <span>
                      <small>A pagar</small>
                      <b>
                        {compact(
                          rs
                            .filter(
                              (r) => requestStatus(state, r) === "Aprobado",
                            )
                            .reduce((a, r) => a + r.amount, 0),
                        )}
                      </b>
                    </span>
                  </div>
                  <Badge tone="neutral">
                    {
                      [
                        ...new Set([
                          ...ws.map((w) => w.project),
                          ...rs.map((r) => r.project),
                        ]),
                      ].length
                    }{" "}
                    proyectos asignados
                  </Badge>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="e-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Operación / descripción</th>
                  <th>Empresa / proyecto</th>
                  <th className="numeric">Monto</th>
                  <th>Vencimiento · pago</th>
                  <th>Estado</th>
                  {purchase && <th>Entrega</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <button
                        className="table-link"
                        onClick={() => setSelected(r.id)}
                      >
                        <b>{r.name}</b>
                        <small>
                          {r.id} · {r.type}
                        </small>
                      </button>
                    </td>
                    <td>
                      <b>{r.company}</b>
                      <small>{pname(r.project)}</small>
                    </td>
                    <td className="numeric">
                      <b>{money(r.amount)}</b>
                      {netPayable(state, r) !== r.amount && (
                        <small>
                          Barter mahsubu{" "}
                          {money(r.amount - netPayable(state, r))} · nakit{" "}
                          {money(netPayable(state, r))}
                        </small>
                      )}
                    </td>
                    <td>
                      {date(r.due)}
                      <small>
                        {requestStatus(state, r) === "Pagada"
                          ? paidDate(state, r.id)
                            ? `Pagado ${date(paidDate(state, r.id)!)}`
                            : "Sin fecha de pago registrada"
                          : "Vencimiento previsto"}
                      </small>
                    </td>
                    <td>
                      <Status status={requestStatus(state, r)} />
                    </td>
                    {purchase && (
                      <td>
                        <Badge
                          tone={
                            state.delivered.includes(r.id) ? "green" : "neutral"
                          }
                        >
                          {state.delivered.includes(r.id)
                            ? "Recibido"
                            : "En espera"}
                        </Badge>
                      </td>
                    )}
                    <td>
                      <button
                        className="btn compact"
                        onClick={() => setSelected(r.id)}
                      >
                        Ver <ArrowUpRight size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && <Empty title="No hay operaciones con este filtro" />}
          </div>
        )}
      </Panel>
      {selected && (
        <RequestPanel
          key={selected}
          id={selected}
          onClose={() => setSelected(null)}
        />
      )}
      {addWork && (
        <Drawer open onClose={() => setAddWork(false)} title="Nuevo paquete de obra" eyebrow="CONTRATISTA · CONTRATO DE OBRA">
          <form
            className="e-form"
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              if (
                act({
                  type: "work-create",
                  record: {
                    project: String(d.get("project")),
                    name: String(d.get("name")),
                    company: String(d.get("company")),
                    value: Number(d.get("value")),
                    weight: Number(d.get("weight")),
                  },
                })
              )
                setAddWork(false);
            }}
          >
            <p className="drawer-intro">
              El paquete de obra es el alcance del contrato con la empresa contratista. Los paquetes de la misma
              empresa en el mismo proyecto se agrupan en un contrato de obra; los certificados de esa empresa
              se vinculan automáticamente.
            </p>
            <label>
              Proyecto
              <select name="project" defaultValue={project === "all" ? (projects.find((p) => p.status === "Activo")?.id ?? "") : project}>
                {projects
                  .filter((p) => p.status !== "Archivado")
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Paquete de obra
              <input name="name" required minLength={3} maxLength={60} placeholder="Ej.: estructura · pisos 7 a 13" />
            </label>
            <label>
              Empresa contratista
              <input name="company" required minLength={2} maxLength={60} list="work-firms" placeholder="Razón social" />
              <datalist id="work-firms">
                {[...new Set(workList(state).map((w) => w.company))].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
            <div className="form-row">
              <label>
                Monto del contrato (₲)
                <input name="value" type="number" min={1} step="0.01" required />
              </label>
              <label>
                Peso en el avance del proyecto (%)
                <input name="weight" type="number" min={1} max={100} step={1} required defaultValue={20} />
              </label>
            </div>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setAddWork(false)}>
                Cancelar
              </button>
              <button className="btn primary">Agregar paquete</button>
            </div>
          </form>
        </Drawer>
      )}
      <Drawer
        open={create}
        onClose={() => setCreate(false)}
        title={purchase ? "Nuevo pedido de compra" : "Nuevo certificado de obra"}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const id = `${purchase ? "OC" : "CER"}-${String(requestList(state).length + 101).padStart(3, "0")}`;
            if (
              act({
                type: "request",
                record: {
                  id,
                  project: String(f.get("project")),
                  type,
                  name: String(f.get("name")),
                  company: String(f.get("company")),
                  amount: Number(f.get("amount")),
                  due: String(f.get("due")),
                  description: String(f.get("description")),
                  status: "Pendiente de aprobación",
                },
              })
            ) {
              setCreate(false);
              setSelected(id);
            }
          }}
        >
          <label className="form-label">
            Proyecto
            <select
              name="project"
              defaultValue={project === "all" ? (projects.find((p) => p.status === "Activo")?.id ?? projects[0]?.id ?? "") : project}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <RequestFields />
          <div className="callout">
            Al guardarlo pasa a la aprobación de la dirección. Sin aprobación no se puede
            registrar el pago.
          </div>
          <button className="btn primary" type="submit">
            Guardar y enviar a aprobación
          </button>
        </form>
      </Drawer>
      <Drawer
        open={!!firm}
        onClose={() => setFirm(null)}
        title={firm ?? "Empresa"}
      >
        {firm && (
          <>
            <p className="drawer-intro">
              Paquetes de obra y pagos · empresa de ejemplo
            </p>
            <h3 className="subheading">Paquetes de obra</h3>
            {workList(state)
              .filter(
                (w) =>
                  w.company === firm &&
                  (project === "all" || w.project === project),
              )
              .map((w) => (
                <div className="firm-work" key={w.id}>
                  <div className="flex-between">
                    <b>{w.name}</b>
                    <strong>{w.progress} %</strong>
                  </div>
                  <p>{pname(w.project)}</p>
                  <Progress value={w.progress} />
                </div>
              ))}
            <h3 className="subheading">Registros financieros</h3>
            {all
              .filter((r) => r.company === firm)
              .map((r) => (
                <button
                  className="firm-request"
                  key={r.id}
                  onClick={() => {
                    setFirm(null);
                    setSelected(r.id);
                  }}
                >
                  <span>
                    <b>{r.name}</b>
                    <small>
                      {r.id} · {money(r.amount)}
                    </small>
                  </span>
                  <Status status={requestStatus(state, r)} />
                </button>
              ))}
            {!all.some((r) => r.company === firm) && (
              <Empty
                title="Todavía no hay operaciones financieras"
                detail="Esta empresa figura en paquetes de obra."
              />
            )}
          </>
        )}
      </Drawer>
    </>
  );
}
