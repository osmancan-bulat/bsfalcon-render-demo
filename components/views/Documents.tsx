"use client";
import { useState } from "react";
import {
  Files,
  CalendarDays,
  CheckCheck,
  Clock,
  Plus,
  Download,
  PenLine,
  ArrowUpRight,
  Trash2,
} from "lucide-react";
import { useApp } from "../enterprise/context";
import {
  SectionTitle,
  Kpi,
  Panel,
  Badge,
  Status,
  SearchBox,
  Drawer,
  AuditTrail,
  Empty,
} from "../enterprise/shared";
import {
  documents,
  requestList,
  requestStatus,
  projects,
  pname,
} from "@/lib/enterprise";
import { date, money } from "@/lib/data";
import { csvDownload } from "@/lib/export";
export default function Documents() {
  const { state, project, act } = useApp();
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState("all"),
    [selected, setSelected] = useState<string | null>(null),
    [note, setNote] = useState(false);
  const all = documents
      .filter((d) => project === "all" || d.project === project)
      .map((d) => ({ ...d, ...state.documentEdits[d.id] })),
    ds = all.filter(
      (d) =>
        (d.name + d.owner)
          .toLocaleLowerCase("es")
          .includes(q.toLocaleLowerCase("es")) &&
        (filter === "all" || d.status === filter),
    ),
    d = all.find((d) => d.id === selected);
  const agenda = [
    ...all.map((d) => ({
      id: d.id,
      date: d.date,
      name: d.name,
      kind: "Control de expediente",
      project: d.project,
    })),
    ...requestList(state)
      .filter(
        (r) =>
          (project === "all" || r.project === project) &&
          requestStatus(state, r) === "Aprobado",
      )
      .map((r) => ({
        id: r.id,
        date: r.due,
        name: `${r.company} · ${money(r.amount)}`,
        kind: "Pago aprobado",
        project: r.project,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <SectionTitle
        title="Expedientes de proyecto"
        description="Permisos, actas y listas de control del proyecto, con su agenda. Los contratos están en el Archivo de documentos."
        actions={
          <button className="btn primary" onClick={() => setNote(true)}>
            <Plus size={16} /> Nota de dirección
          </button>
        }
      />
      <div className="e-kpis three">
        <Kpi
          label="Expedientes"
          value={String(all.length)}
          sub="Permisos, contratos, entregas y actas"
          icon={<Files size={20} />}
        />
        <Kpi
          label="Control pendiente"
          value={String(all.filter((d) => d.status !== "Listo").length)}
          sub="Con responsable y fecha de control"
          icon={<Clock size={20} />}
          tone="amber"
        />
        <Kpi
          label="Controles completados"
          value={String(all.filter((d) => d.status === "Listo").length)}
          sub="Expedientes controlados"
          icon={<CheckCheck size={20} />}
        />
      </div>
      <div className="e-grid documents-grid">
        <Panel
          title="Control de expedientes"
          subtitle="Registros de ejemplo · no contienen permisos ni contratos reales"
        >
          <div className="e-toolbar">
            <SearchBox
              value={q}
              onChange={setQ}
              placeholder="Buscar expediente o responsable…"
            />
            <select
              aria-label="Estado del expediente"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">Todos los estados</option>
              {["Pendiente de revisión", "En revisión", "Borrador", "Listo"].map(
                (t) => (
                  <option key={t}>{t}</option>
                ),
              )}
            </select>
          </div>
          <div className="e-document-list">
            {ds.map((d) => (
              <button key={d.id} onClick={() => setSelected(d.id)}>
                <span className="document-icon">
                  <Files size={23} />
                  <small>{d.type}</small>
                </span>
                <span>
                  <b>{d.name}</b>
                  <small>
                    {pname(d.project)} · {d.id}
                  </small>
                  <small>
                    {d.owner} · {date(d.date)}
                  </small>
                </span>
                <Status status={d.status} />
                <ArrowUpRight size={17} />
              </button>
            ))}
            {!ds.length && <Empty title="No hay expedientes que coincidan" />}
          </div>
        </Panel>
        <Panel
          title="Próximas fechas"
          subtitle="Control de expedientes y pagos aprobados"
        >
          <div className="e-agenda">
            {agenda.map((a) => (
              <div key={a.id}>
                <div className="date-tile">
                  <b>{a.date.slice(-2)}</b>
                  {new Date(a.date + "T12:00")
                    .toLocaleDateString("es-PY", { month: "short" })
                    .toLocaleUpperCase("es")}
                </div>
                <span>
                  <b>{a.name}</b>
                  <small>
                    {a.kind} · {pname(a.project)}
                  </small>
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
      <Panel
        title="Notas de trabajo de la dirección"
        subtitle="Notas por proyecto y agenda de seguimiento"
        action={
          <button className="e-text-link" onClick={() => setNote(true)}>
            <Plus size={15} /> Not ekle
          </button>
        }
      >
        <div className="e-notes">
          <div className="e-note">
            <Badge tone="neutral">Agenda de ejemplo</Badge>
            <p>
              En la reunión semanal se revisan la cobranza de LUZZO, la entrega del acero
              para losas y la aprobación de certificados.
            </p>
            <small>15 de noviembre de 2026 · Dirección de proyecto</small>
          </div>
          {state.notes
            .filter(
              (n) =>
                project === "all" ||
                n.project === project ||
                n.project === "all",
            )
            .map((n) => (
              <div className="e-note" key={n.id}>
                <div className="flex-between">
                  <Badge tone="neutral">{pname(n.project)}</Badge>
                  <button
                    className="icon-button"
                    aria-label="Eliminar nota"
                    onClick={() => act({ type: "delete-note", id: n.id })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <p>{n.text}</p>
                <small>Capitel Urbano · Dirección · agregada en esta sesión</small>
              </div>
            ))}
        </div>
      </Panel>
      <Drawer
        open={!!d}
        title={d?.name ?? "Expediente"}
        eyebrow={d ? `${d.id} · ${pname(d.project)}` : undefined}
        onClose={() => setSelected(null)}
      >
        {d && (
          <>
            <div className="document-sheet">
              <span>GRUPO CAPITEL URBANO · HOJA DE CONTROL DE EXPEDIENTE</span>
              <h3>{d.name}</h3>
              <p>Proyecto: {pname(d.project)}</p>
              <div>
                <b>Alcance del control</b>
                <ul>
                  <li>Número de documento y proyecto relacionado</li>
                  <li>Firmas y aprobaciones completas</li>
                  <li>Verificación de anexos y fechas</li>
                </ul>
              </div>
              <small>
                Hoja de control de ejemplo; no es un documento oficial ni firmado.
              </small>
            </div>
            <form
              key={d.id}
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                act({
                  type: "document",
                  id: d.id,
                  patch: {
                    status: String(f.get("status")),
                    owner: String(f.get("owner")),
                    date: String(f.get("date")),
                  },
                });
              }}
            >
              <div className="form-grid">
                <label>
                  Estado del control
                  <select name="status" defaultValue={d.status}>
                    {["Borrador", "Pendiente de revisión", "En revisión", "Listo"].map(
                      (t) => (
                        <option key={t}>{t}</option>
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Fecha del control
                  <input
                    name="date"
                    type="date"
                    defaultValue={d.date}
                    required
                  />
                </label>
                <label className="full">
                  Responsable
                  <input
                    name="owner"
                    defaultValue={d.owner}
                    required
                    maxLength={80}
                  />
                </label>
              </div>
              <div className="form-actions">
                <button
                  className="btn"
                  type="button"
                  onClick={() =>
                    csvDownload(
                      [
                        ["Documento", d.name],
                        ["Proyecto", pname(d.project)],
                        ["Responsable", d.owner],
                        ["Fecha", d.date],
                        ["Estado", d.status],
                        ["Nota", "Hoja de control de ejemplo."],
                      ],
                      `${d.id}.csv`,
                    )
                  }
                >
                  <Download size={15} /> Hoja de control
                </button>
                <button className="btn primary">Guardar control</button>
              </div>
            </form>
            <h3 className="subheading">Historial de control</h3>
            <AuditTrail items={state.audit.filter((a) => a.entity === d.id)} />
          </>
        )}
      </Drawer>
      <Drawer
        open={note}
        title="Nueva nota de dirección"
        onClose={() => setNote(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (
              act({
                type: "note",
                text: String(f.get("text")),
                project: String(f.get("project")),
              })
            )
              setNote(false);
          }}
        >
          <div className="form-grid">
            <label className="full">
              Proyecto
              <select name="project" defaultValue={project}>
                <option value="all">Todos los proyectos</option>
                {projects.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="full">
              Nota y próxima acción
              <textarea
                name="text"
                required
                maxLength={1000}
                placeholder="Tema, responsable y próximo paso…"
              />
            </label>
          </div>
          <button className="btn primary" type="submit">
            Notu kaydet
          </button>
        </form>
      </Drawer>
    </>
  );
}
