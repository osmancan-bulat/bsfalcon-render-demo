"use client";
import ProgressCenter from "../progress/progress-center";
import { useState } from "react";
import {
  HardHat,
  TriangleAlert,
  PackageCheck,
  UsersRound,
  PenLine,
  ArrowUpRight,
  Download,
} from "lucide-react";
import { useApp } from "../enterprise/context";
import {
  SectionTitle,
  Kpi,
  Panel,
  SearchBox,
  Progress,
  Badge,
  Status,
  Drawer,
  AuditTrail,
  Empty,
} from "../enterprise/shared";
import {
  workList,
  projects,
  projectProgress,
  summary,
  pname,
  requestList,
  progressInfo,
} from "@/lib/enterprise";
import { csvDownload } from "@/lib/export";
import Link from "next/link";
export default function SiteProgress() {
  // Etapa 10: el centro de avance reemplaza la vista anterior (que tenía prioridades fijas de ejemplo).
  return <ProgressCenter />;
}

export function SiteProgressLegacy() {
  const { state, project, act, setProject } = useApp();
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("all"),
    [selected, setSelected] = useState<string | null>(null);
  const all = workList(state).filter(
    (w) => project === "all" || w.project === project,
  );
  const work = all.filter(
    (w) =>
      (w.name + w.company)
        .toLocaleLowerCase("es")
        .includes(q.toLocaleLowerCase("es")) &&
      (filter === "all" ||
        (filter === "active"
          ? w.progress > 0 && w.progress < 100
          : filter === "complete"
            ? w.progress === 100
            : w.progress === 0)),
  );
  const s = summary(state, project),
    w = all.find((w) => w.id === selected);
  const critical = all.filter((w) => w.id === "w2" && w.progress < 100).length;
  return (
    <>
      <SectionTitle
        title="Avance de obra"
        description="Avance real por paquete de obra, materiales y decisiones de obra en un solo programa (datos de ejemplo)."
        actions={
          <button
            className="btn"
            onClick={() =>
              csvDownload(
                [
                  [
                    "Paquete de obra",
                    "Proyecto",
                    "Contratista",
                    "Peso",
                    "Avance",
                    "Materiales",
                  ],
                  ...work.map((w) => [
                    w.name,
                    pname(w.project),
                    w.company,
                    w.weight,
                    w.progress,
                    w.material,
                  ]),
                ],
                "capitel-avance-de-obra.csv",
              )
            }
          >
            <Download size={16} /> Informe de obra
          </button>
        }
      />
      <div className="e-kpis">
        <Kpi
          label="Avance de la cartera"
          value={`${s.progress} %`}
          sub="Ponderado por presupuesto de cada proyecto"
          progress={s.progress}
          icon={<HardHat size={19} />}
        />
        <Kpi
          label="Paquetes en curso"
          value={String(
            all.filter((w) => w.progress > 0 && w.progress < 100).length,
          )}
          sub={`de ${all.length} paquetes`}
          icon={<UsersRound size={19} />}
        />
        <Kpi
          label="Desvíos críticos"
          value={String(critical)}
          sub={
            critical
              ? "LUZZO · estructura · 3 días"
              : "Sin desvíos críticos"
          }
          icon={<TriangleAlert size={19} />}
          tone={critical ? "red" : "green"}
        />
        <Kpi
          label="Compras recibidas"
          value={String(
            requestList(state).filter(
              (r) =>
                (project === "all" || r.project === project) &&
                state.delivered.includes(r.id),
            ).length,
          )}
          sub="Recepción de material completa"
          icon={<PackageCheck size={19} />}
        />
      </div>
      <div className="e-grid site-grid">
        <Panel
          title="Programa de seguimiento de obra"
          subtitle="Al actualizar el avance, los resúmenes del proyecto se recalculan solos."
        >
          <div className="e-toolbar">
            <SearchBox
              value={q}
              onChange={setQ}
              placeholder="Buscar paquete o contratista…"
            />
            <select
              aria-label="Estado de la obra"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">Todos los paquetes</option>
              <option value="active">En curso</option>
              <option value="complete">Completados</option>
              <option value="planned">Sin iniciar</option>
            </select>
          </div>
          {projects
            .filter((p) => project === "all" || p.id === project)
            .map((p) => (
              <div className="site-project" key={p.id}>
                <div className="site-project-head">
                  <h3>{p.name}</h3>
                  {progressInfo(state, p.id).value === null ? (
                    <Badge tone="neutral">
                      No se puede calcular el avance · peso {progressInfo(state, p.id).weight} %
                    </Badge>
                  ) : (
                    <Badge>{progressInfo(state, p.id).value} % completado</Badge>
                  )}
                </div>
                {work
                  .filter((w) => w.project === p.id)
                  .map((w) => (
                    <button
                      className="e-work-row"
                      key={w.id}
                      onClick={() => setSelected(w.id)}
                    >
                      <span
                        className={`work-number ${w.progress === 100 ? "complete" : ""}`}
                      >
                        {w.progress === 100 ? "✓" : w.id.slice(1)}
                      </span>
                      <div>
                        <div className="flex-between">
                          <b>{w.name}</b>
                          <strong>{w.progress} %</strong>
                        </div>
                        <p>
                          {w.company} · peso {w.weight} %
                        </p>
                        <Progress value={w.progress} />
                      </div>
                      <PenLine size={16} />
                    </button>
                  ))}
              </div>
            ))}
          {!work.length && (
            <Empty title="No hay paquetes que coincidan con el filtro" />
          )}
        </Panel>
        <div className="e-stack">
          <Panel
            title="Prioridades de obra"
            subtitle="Temas críticos que afectan el programa"
          >
            <div className="site-priorities">
              {(project === "all" || project === "luzzo") ? (
                <>
                  {critical > 0 && (
                    <div>
                      <Badge tone="red">3 días de desvío</Badge>
                      <h3>LUZZO · acero para losas</h3>
                      <p>
                        {state.delivered.includes("OC-021")
                          ? "Acero recibido. Actualice el programa y el avance de estructura."
                          : state.approved.includes("OC-021")
                            ? "Compra aprobada. Falta la recepción del material en obra."
                            : "Pedido de 32 t de acero pendiente de aprobación. Entrega prevista el 18 de noviembre."}
                      </p>
                      <Link href="/compras" className="e-text-link" onClick={() => setProject("luzzo")}>
                        Ver la compra <ArrowUpRight size={14} />
                      </Link>
                    </div>
                  )}
                  <div>
                    <Badge>LUZZO</Badge>
                    <h3>Control de estructura · piso 5</h3>
                    <p>
                      Avance de estructura {all.find((w) => w.id === "w2")?.progress ?? 46} %. Medición del certificado CER-014{" "}
                      {state.approved.includes("CER-014") ? "aprobada." : "en revisión de la dirección técnica."}
                    </p>
                    <Link href="/certificaciones" className="e-text-link" onClick={() => setProject("luzzo")}>
                      Revisar certificado <ArrowUpRight size={14} />
                    </Link>
                  </div>
                  <div>
                    <Badge>LUZZO</Badge>
                    <h3>Terraza y amenities</h3>
                    <p>Proyecto ejecutivo de piscina, quinchos, gimnasio y sauna en revisión; pedidos de cotización en curso.</p>
                    <Link href="/expedientes" className="e-text-link" onClick={() => setProject("luzzo")}>
                      Ver expedientes <ArrowUpRight size={14} />
                    </Link>
                  </div>
                </>
              ) : (
                <p className="muted">No hay prioridades de obra registradas para este alcance. Paquetes y certificados se siguen en Gastos y proveedores.</p>
              )}
            </div>
          </Panel>
          <Panel title="Materiales y recepciones">
            <div className="material-tracker">
              {all
                .filter((w) => w.progress < 100)
                .map((w) => (
                  <button key={w.id} onClick={() => setSelected(w.id)}>
                    <span className="material-dot" />
                    <span>
                      <b>
                        {w.id === "w2" && state.delivered.includes("OC-021")
                          ? "Acero para losas · recibido"
                          : w.material}
                      </b>
                      <small>{pname(w.project)}</small>
                    </span>
                    <PenLine size={14} />
                  </button>
                ))}
            </div>
          </Panel>
        </div>
      </div>
      <Drawer
        open={!!w}
        title={w?.name ?? "Registro de obra"}
        eyebrow={w ? `${pname(w.project)} · ${w.company}` : undefined}
        onClose={() => setSelected(null)}
      >
        {w && (
          <form
            key={w.id}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                act({
                  type: "work",
                  id: w.id,
                  patch: {
                    progress: Number(f.get("progress")),
                    material: String(f.get("material")),
                    note: String(f.get("note")),
                  },
                })
              )
                setSelected(null);
            }}
          >
            <div className="callout">
              Este paquete pesa {w.weight} % en el avance del proyecto.
              El porcentaje guardado se refleja en el panel, la cartera y el centro del proyecto.
            </div>
            <div className="form-grid">
              <label>
                Porcentaje ejecutado
                <input
                  name="progress"
                  type="number"
                  min="0"
                  max="100"
                  defaultValue={w.progress}
                  required
                />
              </label>
              <label>
                Contratista
                <input value={w.company} readOnly />
              </label>
              <label className="full">
                Estado de materiales
                <input
                  name="material"
                  defaultValue={w.material}
                  required
                  maxLength={150}
                />
              </label>
              <label className="full">
                Saha notu
                <textarea
                  name="note"
                  defaultValue={w.note ?? ""}
                  placeholder="Resultado del control, acción y responsable…"
                  maxLength={1000}
                />
              </label>
            </div>
            <button className="btn primary" type="submit">
              Actualizar registro de obra
            </button>
            <h3 className="subheading">Historial de actualizaciones</h3>
            <AuditTrail items={state.audit.filter((a) => a.entity === w.id)} />
          </form>
        )}
      </Drawer>
    </>
  );
}
