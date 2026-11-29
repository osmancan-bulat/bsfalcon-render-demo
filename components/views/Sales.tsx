"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  Download,
  ChevronLeft,
  ChevronRight,
  UsersRound,
  Wallet,
  Clock,
  TriangleAlert,
  ArrowUpRight,
  Building2,
} from "lucide-react";
import { useApp } from "../enterprise/context";
import {
  SectionTitle,
  Kpi,
  Panel,
  Badge,
  Status,
  SearchBox,
  Empty,
  Drawer,
  Progress,
} from "../enterprise/shared";
import CustomerPanel from "../enterprise/customer-panel";
import NewSaleForm from "../enterprise/sale-form";
import ContractsTab from "../enterprise/contracts-tab";
import PaymentsTab from "../enterprise/payments-tab";
import { unitById } from "@/lib/units";
import {
  PAYMENT_STATUSES,
  paymentRows,
  type PaymentStatus,
  activeReceipts,
} from "@/lib/enterprise";
import {
  projects,
  summary,
  customerList,
  installmentList,
  outstanding,
  reservedUnits,
  pname,
  SNAPSHOT,
} from "@/lib/enterprise";
import { money, moneyIn, compact, date } from "@/lib/data";
import { csvDownload } from "@/lib/export";
import { useAuthOptional } from "../security/auth";
export default function Sales() {
  const auth = useAuthOptional();
  // Montos cobrados y saldos solo con permiso de cobranzas (misma regla en pantalla y en la exportación)
  const canCollections = !auth || auth.can("tahsilat", "view");
  const { state, project, act } = useApp();
  const [tab, setTab] = useState("Clientes"),
    [q, setQ] = useState(""),
    [filter, setFilter] = useState("all"),
    [page, setPage] = useState(0),
    [sort, setSort] = useState("default"),
    [customer, setCustomer] = useState<string | null>(null),
    [unit, setUnit] = useState<string | null>(null),
    [contract, setContract] = useState(false),
    [saleType, setSaleType] = useState("cash"),
    [payStatus, setPayStatus] = useState<PaymentStatus | undefined>(undefined);
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    setQ(p.get("q") ?? "");
    const tabs: Record<string, string> = {
      envanter: "Inventario",
      taksit: "Cuotas y anticipos",
      sozlesmeler: "Contratos",
    };
    const sekme = p.get("sekme");
    if (sekme && tabs[sekme]) setTab(tabs[sekme]);
    if (p.get("filtre") === "gecikmis") {
      setFilter("late");
      setPayStatus("Vencida");
    }
    const durum = p.get("estado");
    if (durum && (PAYMENT_STATUSES as readonly string[]).includes(durum))
      setPayStatus(durum as PaymentStatus);
    const u = p.get("unit");
    if (u && unitById(u)) {
      setTab("Inventario");
      setUnit(u);
    }
  }, []);
  const s = summary(state, project),
    all = customerList(state).filter(
      (c) => project === "all" || c.project === project,
    ),
    ins = installmentList(state),
    late = (id: string) =>
      ins.some(
        (i) =>
          i.customerId === id && i.due < SNAPSHOT && outstanding(state, i) > 0,
      );
  const cs = all
    .filter(
      (c) =>
        (c.name + " " + c.unit)
          .toLocaleLowerCase("es")
          .includes(q.toLocaleLowerCase("es")) &&
        (filter === "all" || (filter === "late" ? late(c.id) : !late(c.id))),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name, "es")
        : sort === "price"
          ? b.price - a.price
          : 0,
    );
  const rows = ins
    .filter(
      (i) =>
        all.some((c) => c.id === i.customerId) &&
        i.due.startsWith("2026-11") &&
        (
          all.find((c) => c.id === i.customerId)!.name +
          " " +
          all.find((c) => c.id === i.customerId)!.unit
        )
          .toLocaleLowerCase("es")
          .includes(q.toLocaleLowerCase("es")) &&
        (filter === "all" ||
          (filter === "paid"
            ? outstanding(state, i) === 0
            : filter === "late"
              ? i.due < SNAPSHOT && outstanding(state, i) > 0
              : i.due >= SNAPSHOT && outstanding(state, i) > 0)),
    )
    .sort((a, b) => a.due.localeCompare(b.due));
  const items = tab === "Clientes" ? cs : rows;
  const maxPage = Math.max(0, Math.ceil(items.length / 8) - 1);
  const shownPage = Math.min(page, maxPage);
  const unitProject = projects.find((p) => p.id === unit?.split("-")[0]);
  const isReserved =
    unitProject && reservedUnits(state, unitProject.id).includes(unit!);
  function exportList() {
    csvDownload(
      [
        canCollections
          ? ["Cliente", "Proyecto", "Unidad", "Precio del contrato", "Cobrado", "Saldo por cobrar"]
          : ["Cliente", "Proyecto", "Unidad", "Precio del contrato"],
        ...cs.map((c) => {
          const paid =
            c.deposit +
            c.paidMonths * c.installment +
            activeReceipts(state)
              .filter((r) =>
                ins.some(
                  (i) => i.customerId === c.id && i.id === r.installmentId,
                ),
              )
              .reduce((a, r) => a + r.amount, 0);
          return canCollections ? [c.name, pname(c.project), c.unit, c.price, paid, c.price - paid] : [c.name, pname(c.project), c.unit, c.price];
        }),
      ],
      "capitel-ventas.csv",
    );
  }
  return (
    <>
      <SectionTitle
        title="Reservas y ventas"
        description="Del inventario a la última cuota: cada cliente en una sola cuenta."
        actions={
          <>
            <button className="btn" onClick={exportList}>
              <Download size={16} /> Exportar
            </button>
            <button
              className="btn primary"
              onClick={() => {
                setTab("Inventario");
                setContract(false);
                setUnit(null);
              }}
            >
              <Plus size={17} /> Nueva venta
            </button>
          </>
        }
      />
      <div className="e-kpis">
        <Kpi
          label="Unidades vendidas"
          value={String(s.sold)}
          sub={`de ${s.total} departamentos`}
          tag={`${Math.round((s.sold / s.total) * 100)} % vendido`}
          progress={(s.sold / s.total) * 100}
          icon={<Building2 size={19} />}
        />
        <Kpi
          label="Cobrado"
          value={compact(s.collected)}
          sub="Anticipos y cuotas"
          progress={(s.collected / s.revenue) * 100}
          icon={<Wallet size={19} />}
        />
        <Kpi
          label="Por cobrar en noviembre"
          value={compact(s.month)}
          sub={`${compact(s.received)} cobrado este mes`}
          icon={<Clock size={19} />}
        />
        <Kpi
          label="Cuotas vencidas"
          value={money(s.overdueTotal)}
          sub={`${
            new Set(
              paymentRows(state)
                .filter(
                  (r) =>
                    r.status === "Vencida" &&
                    (project === "all" || r.project === project),
                )
                .map((r) => r.customerId),
            ).size
          } clientes · cuotas y anticipos`}
          icon={<TriangleAlert size={19} />}
          tone="red"
        />
      </div>
      <Panel>
        <div className="e-tabs">
          {[
            "Clientes",
            "Contratos",
            "Cuotas y anticipos",
            "Inventario",
          ].map((t) => (
            <button
              key={t}
              className={tab === t ? "active" : ""}
              onClick={() => {
                setTab(t);
                setFilter("all");
                setPage(0);
              }}
            >
              {t}
              {t === "Clientes" && <small>{all.length}</small>}
            </button>
          ))}
        </div>
        {tab === "Contratos" && (
          <ContractsTab
            project={project}
            onOpen={setCustomer}
            initialQuery={q}
            key={q}
          />
        )}
        {tab === "Cuotas y anticipos" && (
          <PaymentsTab key={payStatus ?? "all"} initialStatus={payStatus} />
        )}
        {tab === "Clientes" && (
          <>
            <div className="e-toolbar">
              <SearchBox
                value={q}
                onChange={(v) => {
                  setQ(v);
                  setPage(0);
                }}
                placeholder="Nombre del cliente o n.º de departamento…"
              />
              <select
                aria-label="Filtro por estado de pago"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Todos los estados</option>
                <option value="late">Con atraso</option>
                <option value="regular">
                  {tab === "Clientes" ? "Al día" : "Próximas cuotas"}
                </option>
                {tab !== "Clientes" && (
                  <option value="paid">Pagadas</option>
                )}
              </select>
              {tab === "Clientes" && (
                <select
                  aria-label="Orden"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="default">Por unidad</option>
                  <option value="name">Nombre A–Z</option>
                  <option value="price">Monto del contrato ↓</option>
                </select>
              )}
            </div>
            <div className="e-table-wrap">
              <table>
                <thead>
                  {tab === "Clientes" ? (
                    <tr>
                      <th>Cliente / unidad</th>
                      <th>Proyecto</th>
                      <th>Monto del contrato</th>
                      <th>Cobrado</th>
                      <th>Estado de pago</th>
                      <th />
                    </tr>
                  ) : (
                    <tr>
                      <th>Cliente / unidad</th>
                      <th>Vencimiento</th>
                      <th>Monto de la cuota</th>
                      <th className="numeric">Saldo</th>
                      <th>Estado</th>
                      <th />
                    </tr>
                  )}
                </thead>
                <tbody>
                  {tab === "Clientes"
                    ? cs.slice(shownPage * 8, shownPage * 8 + 8).map((c) => {
                        const paid =
                          c.deposit +
                          c.paidMonths * c.installment +
                          activeReceipts(state)
                            .filter((r) =>
                              ins.some(
                                (i) =>
                                  i.customerId === c.id &&
                                  i.id === r.installmentId,
                              ),
                            )
                            .reduce((a, r) => a + r.amount, 0);
                        return (
                          <tr key={c.id}>
                            <td>
                              <button
                                className="customer-cell"
                                onClick={() => setCustomer(c.id)}
                              >
                                <span className="avatar muted">
                                  {c.name
                                    .split(" ")
                                    .map((n) => n[0])
                                    .slice(0, 2)
                                    .join("")}
                                </span>
                                <span>
                                  <b>{c.name}</b>
                                  <small>
                                    {c.unit} · {c.owner ?? "Equipo de ventas"}
                                  </small>
                                </span>
                              </button>
                            </td>
                            <td>{pname(c.project)}</td>
                            <td className="numeric">{money(c.price)}</td>
                            <td>
                              <div className="table-finance">
                                <b>{money(paid)}</b>
                                <Progress value={(paid / c.price) * 100} />
                              </div>
                            </td>
                            <td>
                              <Status
                                status={
                                  late(c.id)
                                    ? "Con atraso"
                                    : "Al día"
                                }
                              />
                            </td>
                            <td>
                              <button
                                className="icon-button"
                                aria-label={`Abrir la cuenta de ${c.name}`}
                                onClick={() => setCustomer(c.id)}
                              >
                                <ArrowUpRight size={17} />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    : rows.slice(shownPage * 8, shownPage * 8 + 8).map((i) => {
                        const c = all.find((c) => c.id === i.customerId)!,
                          remain = outstanding(state, i);
                        return (
                          <tr key={i.id}>
                            <td>
                              <button
                                className="table-link"
                                onClick={() => setCustomer(c.id)}
                              >
                                <b>{c.name}</b>
                                <small>
                                  {pname(c.project)} · {c.unit}
                                </small>
                              </button>
                            </td>
                            <td>{date(i.due)}</td>
                            <td>{money(i.amount)}</td>
                            <td>{money(remain)}</td>
                            <td>
                              <Status
                                status={
                                  remain === 0
                                    ? "Pagada"
                                    : remain < i.amount
                                      ? "Pago parcial"
                                      : i.due < SNAPSHOT
                                        ? "Vencida"
                                        : "Programada"
                                }
                              />
                            </td>
                            <td>
                              <button
                                className="btn compact"
                                onClick={() => setCustomer(c.id)}
                              >
                                {remain ? "Registrar cobro" : "Abrir cuenta"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                </tbody>
              </table>
              {items.length === 0 && (
                <Empty
                  title="No hay registros que coincidan"
                  detail="Cambie la búsqueda o el filtro de estado de pago."
                />
              )}
            </div>
            <div className="e-pagination">
              <span>
                Mostrando {items.length ? shownPage * 8 + 1 : 0}–
                {Math.min(shownPage * 8 + 8, items.length)} de {items.length}
              </span>
              <div>
                <button
                  aria-label="Página anterior"
                  disabled={shownPage === 0}
                  onClick={() => setPage(shownPage - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span>
                  {shownPage + 1} / {maxPage + 1}
                </span>
                <button
                  aria-label="Sonraki sayfa"
                  disabled={shownPage === maxPage}
                  onClick={() => setPage(shownPage + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
        {tab === "Inventario" && (
          <div className="e-inventory">
            <div className="inventory-explainer">
              <span>Elija una unidad para vender o reservar.</span>
              <div>
                <Badge>Vendida</Badge>
                <Badge tone="amber">Reservada / en firma</Badge>
                <Badge tone="neutral">Disponible</Badge>
              </div>
            </div>
            {projects
              .filter((p) => project === "all" || p.id === project)
              .map((p) => (
                <section key={p.id}>
                  <div className="flex-between">
                    <h3>{p.name}</h3>
                    <small>
                      {p.mix || `${p.total} unidades`}
                    </small>
                  </div>
                  <div className="e-unit-grid">
                    {Array.from({ length: p.total }, (_, i) => {
                      const id = `${p.id}-${i + 1}`,
                        c = all.find((c) => c.id === id),
                        barter = state.barters.find((b) => b.unitId === id),
                        draft = state.drafts.some((d) => d.id === id),
                        reserved = reservedUnits(state, p.id).includes(id);
                      return (
                        <button
                          key={id}
                          className={
                            c
                              ? "sold"
                              : barter || draft
                                ? "reserved"
                                : reserved
                                  ? "reserved"
                                  : "available"
                          }
                          aria-label={`${p.name} · unidad ${unitById(id)?.label ?? i + 1} · ${c ? "vendida" : barter ? "canje" : reserved ? "reservada" : "disponible"}`}
                          onClick={() => {
                            if (barter) {
                              location.href = "/contratos/?tipo=canje";
                            } else if (draft) setTab("Contratos");
                            else if (c) setCustomer(c.id);
                            else {
                              setUnit(id);
                              setContract(false);
                            }
                          }}
                        >
                          <small>
                            {unitById(id)?.type} · {unitById(id)?.gross} m²
                          </small>
                          <b>{unitById(id)?.label}</b>
                          <span>
                            {c
                              ? "Vendida"
                              : barter
                                ? "Canje"
                                : draft
                                  ? "Borrador"
                                  : reserved
                                    ? "Reservada"
                                    : "Disponible"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
          </div>
        )}
      </Panel>
      {customer && (
        <CustomerPanel
          key={customer}
          id={customer}
          onClose={() => setCustomer(null)}
        />
      )}
      <Drawer
        open={!!unit}
        onClose={() => setUnit(null)}
        title={
          contract
            ? "Nuevo contrato de compraventa"
            : `${pname(unitProject?.id ?? "")} · Depto. ${unit?.split("-")[1]}`
        }
        eyebrow="INVENTARIO"
      >
        {unitProject && unit && (
          <>
            {!contract ? (
              <>
                <UnitFacts id={unit} />
                <Status status={isReserved ? "Reservada" : "Disponible"} />
                <label className="form-label">
                  Tipo de venta
                  <select
                    value={saleType}
                    onChange={(e) => setSaleType(e.target.value)}
                  >
                    <option value="cash">Venta</option>
                    <option value="barter">Canje por obra</option>
                  </select>
                </label>
                {saleType === "barter" ? (
                  <Link className="btn primary" href={`/barter?unit=${unit}`}>
                    Crear acuerdo de canje
                  </Link>
                ) : (
                  <div className="form-actions">
                    <button
                      className="btn"
                      onClick={() => {
                        if (
                          act({
                            type: isReserved ? "release" : "reserve",
                            id: unit,
                          })
                        )
                          setUnit(null);
                      }}
                    >
                      {isReserved ? "Liberar reserva" : "Reservar"}
                    </button>
                    <button
                      className="btn primary"
                      onClick={() => setContract(true)}
                    >
                      Crear venta <ArrowUpRight size={16} />
                    </button>
                  </div>
                )}
              </>
            ) : (
              <NewSaleForm
                unitId={unit}
                onDone={(name) => {
                  setUnit(null);
                  setTab("Contratos");
                  setQ(name);
                  setFilter("all");
                  setPage(0);
                }}
              />
            )}
          </>
        )}
      </Drawer>
    </>
  );
}

function UnitFacts({ id }: { id: string }) {
  const u = unitById(id);
  if (!u) return null;
  return (
    <dl className="cc-unit-facts">
      <div>
        <dt>Tip</dt>
        <dd>{u.type}</dd>
      </div>
      <div>
        <dt>Superficie</dt>
        <dd className="num">
          {u.gross} m²
        </dd>
      </div>
      <div>
        <dt>Piso</dt>
        <dd>{u.floorLabel}</dd>
      </div>
      <div>
        <dt>Orientación (ejemplo)</dt>
        <dd>
          {u.facade}
          {u.corner ? " · esquina" : ""}{u.parking ? ` · cochera ${u.parking}` : ""}
        </dd>
      </div>
      <div>
        <dt>Precio de lista (referencial)</dt>
        <dd className="num">{moneyIn(u.listPrice, "USD")}</dd>
      </div>
      <div>
        <dt>Precio por m²</dt>
        <dd className="num">{moneyIn(Math.round(u.listPrice / u.gross), "USD")}</dd>
      </div>
    </dl>
  );
}
