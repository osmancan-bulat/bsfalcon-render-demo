"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  Building2,
  Wallet,
  HardHat,
  Files,
  UsersRound,
  Bell,
  Search,
  ChevronRight,
  LogOut,
  Menu,
  CalendarDays,
  History,
  RotateCcw,
  ShieldCheck,
  BarChart3,
  Settings2,
  Truck,
  LockKeyhole,
  KeyRound,
  Landmark,
  ReceiptText,
  Building,
  Home,
  MoreHorizontal,
  Percent,
  Receipt,
} from "lucide-react";
import Login from "./login";
import { AuthProvider, useAuth } from "./security/auth";
import { AccessDenied, useSessionGuard } from "./security/guard";
import SecurityCenter from "./security/security-center";
import FleetView from "./fleet/fleet-view";
import AftersalesView from "./capitel/aftersales-view";
import CapitelHome from "./capitel/home";
import MobileHome from "./capitel/mobile-home";
import DueCenter from "./capitel/due-center";
import TaxesView from "./capitel/taxes-view";
import BuildingsView from "./capitel/buildings-view";
import AccountsView from "./capitel/accounts-view";
import NotificationCenter from "./capitel/notification-center";
import CurrencySwitch from "./capitel/currency-switch";
import { roleLabel, canProject } from "@/lib/security";
import { setExportGate } from "@/lib/export";
import { spaceCounts, withView } from "@/lib/panel";
import { Provider, useApp } from "./enterprise/context";
import { Logo, Drawer, SearchBox, AuditTrail } from "./enterprise/shared";
import { requestList, requestStatus, pname, paymentRows } from "@/lib/enterprise";
import BudgetView from "./falcon/BudgetView";
import ProjectFocus from "./falcon/ProjectFocus";
import { hubHref, isScopeValid, scopeProblem } from "@/lib/catalog";
import ScopePicker from "./enterprise/scope-picker";
import ReportsView from "./enterprise/reports-view";
import AdminView from "./enterprise/admin";
import Projects from "./views/Projects";
import Sales from "./views/Sales";
import SiteProgress from "./views/SiteProgress";
import Operations from "./views/Operations";
import Documents from "./views/Documents";
import Finance from "./enterprise/finance";
import CommandCenter from "./enterprise/command-center";
import ArchiveView from "./enterprise/archive";
import UnitsView from "./enterprise/units-view";
import { CustomersPage, PaymentsPage, ContractsPage } from "./views/Pages";
import { useRouter } from "next/navigation";
import { SearchResults, FileHost, type FileRef } from "./enterprise/finder";
import { Empty } from "./enterprise/shared";

// Dos espacios de trabajo con una sola cuenta: Desarrolladora / Constructora y Administración de edificios.
type Group = {
  id: string;
  title: string;
  icon: typeof LayoutDashboard;
  tabs: [string, string][];
};
const DEV_GROUPS: Group[] = [
  { id: "home", title: "Panel general", icon: LayoutDashboard, tabs: [] },
  { id: "proyectos", title: "Proyectos y unidades", icon: Building2, tabs: [["unidades", "Departamentos y cocheras"], ["proyectos", "Proyectos"]] },
  { id: "comercial", title: "Ventas y clientes", icon: UsersRound, tabs: [["ventas", "Reservas y ventas"], ["clientes", "Clientes"], ["contratos", "Contratos"]] },
  { id: "cobranzas", title: "Cuotas y cobranzas", icon: Wallet, tabs: [["cobros", "Cuotas y cobranzas"], ["cuentas-corrientes", "Cuentas corrientes"]] },
  { id: "finanzas", title: "Caja y presupuestos", icon: Landmark, tabs: [["caja", "Caja y bancos"], ["presupuestos", "Presupuestos"]] },
  { id: "gastos", title: "Gastos y proveedores", icon: ReceiptText, tabs: [["certificaciones", "Certificados de obra"], ["compras", "Compras"], ["proveedores", "Proveedores"]] },
  { id: "obra", title: "Avance de obra", icon: HardHat, tabs: [["avance-de-obra", "Avance de obra"]] },
  { id: "postventa", title: "Entregas y postventa", icon: KeyRound, tabs: [["postventa", "Entregas y postventa"]] },
  { id: "impuestos", title: "Impuestos", icon: Percent, tabs: [["impuestos", "Impuestos"]] },
  { id: "vehiculos", title: "Vehículos", icon: Truck, tabs: [["vehiculos", "Vehículos"]] },
  { id: "documentos", title: "Documentos", icon: Files, tabs: [["documentos", "Archivo de documentos"], ["expedientes", "Expedientes de proyecto"]] },
  { id: "vencimientos", title: "Calendario y vencimientos", icon: CalendarDays, tabs: [["vencimientos", "Centro de Vencimientos"]] },
  { id: "informes", title: "Informes financieros", icon: BarChart3, tabs: [["informes", "Informes"]] },
];
const BLD_GROUPS: Group[] = [
  { id: "edificios", title: "Administración de edificios", icon: Building, tabs: [["edificios", "Administración de edificios"]] },
  { id: "vencimientos", title: "Calendario y vencimientos", icon: CalendarDays, tabs: [["vencimientos", "Centro de Vencimientos"]] },
];
const SHARED_GROUPS: Group[] = [
  { id: "seguridad", title: "Centro de seguridad", icon: LockKeyhole, tabs: [["seguridad", "Seguridad y auditoría"]] },
  { id: "configuracion", title: "Configuración", icon: Settings2, tabs: [["configuracion", "Empresa y sistema"]] },
];
const ALL_GROUPS = [...DEV_GROUPS, ...BLD_GROUPS, ...SHARED_GROUPS];
const groupOf = (section: string, list: Group[]) => list.find((g) => g.tabs.some(([id]) => id === section));

export default function Workspace({ section }: { section: string }) {
  return (
    <AuthProvider>
      <Provider>
        {section === "ingreso" ? <Login /> : <Shell section={section} />}
      </Provider>
    </AuthProvider>
  );
}
function Shell({ section }: { section: string }) {
  const { state, ready, project, setProject, act, toast, notify } = useApp();
  const auth = useAuth();
  const signedIn = useSessionGuard();
  const visibleTabs = (g: Group) => g.tabs.filter(([id]) => auth.canSection(id));
  // Exportación CSV e informes: permiso de descarga + reautenticación + registro de acceso
  useEffect(() => {
    setExportGate(async (name) => {
      if (!auth.perms?.flags.download) {
        auth.logDoc(name, "Exportación CSV", "denied", "Sin permiso de descarga");
        notify("No tiene permiso de exportación (descarga); el intento quedó registrado.");
        return false;
      }
      const ok = await auth.requireReauth(name, "Exportación CSV");
      if (ok) auth.logDoc(name, "Exportación CSV", "download");
      return ok;
    });
    return () => setExportGate(null);
  }, [auth.perms, auth.user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const buildingSpace = section === "edificios" || ((section === "vencimientos" || section === "notificaciones") && typeof window !== "undefined" && sessionStorage.getItem("capitel-espacio") === "edificios");
  const groups = [...(buildingSpace ? BLD_GROUPS : DEV_GROUPS), ...SHARED_GROUPS];
  const navGroups = groups.filter((g) => (g.id === "home" ? auth.canSection("resumen") : visibleTabs(g).length > 0));
  const [mobile, setMobile] = useState(false),
    [overlay, setOverlay] = useState(""),
    [search, setSearch] = useState(""),
    [file, setFile] = useState<FileRef | null>(null);
  useEffect(() => {
    try {
      if (section === "edificios") sessionStorage.setItem("capitel-espacio", "edificios");
      else if (section !== "vencimientos" && section !== "notificaciones" && section !== "seguridad" && section !== "configuracion") sessionStorage.setItem("capitel-espacio", "obra");
    } catch {}
  }, [section]);
  // Los proyectos nuevos se abren en /proyecto/?id=… (página única en el sitio estático; el id se lee de la consulta).
  const [hubId, setHubId] = useState<string | null>(null);
  useEffect(() => {
    if (section === "proyecto") setHubId(new URLSearchParams(location.search).get("id") ?? "");
  }, [section]);
  const urlProject = section === "luzzo" ? "luzzo" : section === "proyecto" ? hubId : null;
  const urlValid = urlProject !== null && isScopeValid(urlProject);
  const scope = urlValid ? urlProject! : section === "resumen" ? "all" : project;
  const pending = requestList(state).filter((r) => requestStatus(state, r) === "Pendiente de aprobación");
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOverlay("search");
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const projectHub = urlValid;
  const homeSection = projectHub || section === "resumen" || section === "proyecto";
  const router = useRouter();
  useEffect(() => {
    if (section === "resumen" || urlValid) setProject(scope);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, scope, urlValid]);
  // Usuario limitado a ciertos proyectos: el alcance "todos" se reemplaza por su primer proyecto permitido.
  useEffect(() => {
    if (!auth.user?.projects?.length) return;
    if (!canProject(auth.user, project)) setProject(auth.user.projects[0]);
  }, [auth.user, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const urlKnown = section !== "proyecto" || hubId !== null;
  useEffect(() => {
    if (!ready || urlProject === null || !urlKnown || urlValid) return;
    const why = scopeProblem(urlProject);
    notify(
      why === "archived"
        ? "Este proyecto está archivado; puede reactivarlo desde Proyectos."
        : "No se encontró el proyecto del enlace; se abrió el panel general.",
    );
    setProject("all");
    router.replace(why === "archived" ? "/proyectos" : "/resumen");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, urlProject, urlKnown, urlValid]);
  useEffect(() => {
    for (const href of ["/resumen", "/luzzo", "/vencimientos", "/cobros", "/edificios"]) router.prefetch(href);
  }, [router]);
  const homeHref = hubHref(project);
  const group = homeSection ? DEV_GROUPS[0] : groupOf(section, ALL_GROUPS);
  const lateCount = new Set(
    withView(null, () => paymentRows(state))
      .filter((r) => r.status === "Vencida" && (scope === "all" || r.project === scope))
      .map((r) => r.customerId),
  ).size;
  const draftCount = state.drafts.filter((d) => scope === "all" || d.project === scope).length;
  const choose = (id: string) => {
    setProject(id);
    setMobile(false);
    if (homeSection) router.push(hubHref(id));
  };
  const certPending = pending.filter((r) => (scope === "all" || r.project === scope) && r.type === "Certificado de obra").length;
  const purchasePending = pending.filter((r) => (scope === "all" || r.project === scope) && r.type === "Compra").length;
  // Avisos del espacio activo (misma fuente que panel, notificaciones y Centro de Vencimientos).
  const space = buildingSpace ? "edificios" : "obra";
  const dues = spaceCounts(state, space);
  const alertCount = dues.alerts;
  const pill = (n: number, label: string, cls = "") => (
    <small className={cls} title={label} aria-label={label}>
      {n}
    </small>
  );
  const badge = (id: string) =>
    id === "cobros" && lateCount
      ? pill(lateCount, `${lateCount} clientes con cuotas vencidas`, "danger-pill")
      : id === "contratos" && draftCount
        ? pill(draftCount, `${draftCount} contratos en borrador o pendientes de firma`)
        : id === "certificaciones" && certPending
          ? pill(certPending, `${certPending} certificados pendientes de aprobación`)
          : id === "compras" && purchasePending
            ? pill(purchasePending, `${purchasePending} compras pendientes de aprobación`)
            : id === "vencimientos" && dues.overdue
              ? pill(dues.overdue, `${dues.overdue} vencimientos atrasados (${buildingSpace ? "edificios · simulación" : "desarrolladora"})`, "danger-pill")
              : null;
  const groupBadge = (g: Group) =>
    g.id === "cobranzas" ? badge("cobros")
      : g.id === "comercial" ? badge("contratos")
        : g.id === "vencimientos" ? badge("vencimientos")
          : g.id === "gastos" && certPending + purchasePending
            ? pill(certPending + purchasePending, `${certPending} certificados y ${purchasePending} compras pendientes de aprobación`)
            : null;
  const content =
    !ready || !signedIn ? (
      <div className="e-loading">{auth.ready && !auth.user ? "Verificando la sesión…" : "Preparando el espacio de trabajo…"}</div>
    ) : !auth.canSection(section) ? (
      <AccessDenied what={section} />
    ) : urlProject && urlValid && !canProject(auth.user, urlProject) ? (
      <AccessDenied what={section} module={`proyecto ${pname(urlProject)}`} />
    ) : (
      <>
        {section === "resumen" && (
          <>
            <div className="only-mobile"><MobileHome /></div>
            <div className="only-desktop"><CapitelHome /></div>
          </>
        )}
        {section === "notificaciones" && <NotificationCenter page space={space} />}
        {section === "presupuestos" && <BudgetView />}
        {section === "informes" && <ReportsView />}
        {section === "vehiculos" && <FleetView />}
        {section === "postventa" && <AftersalesView />}
        {section === "seguridad" && <SecurityCenter />}
        {section === "vencimientos" && <DueCenter space={space} />}
        {section === "impuestos" && <TaxesView />}
        {section === "edificios" && <BuildingsView />}
        {section === "cuentas-corrientes" && <AccountsView />}
        {section === "configuracion" && <AdminView onReset={() => setOverlay("reset")} />}
        {section === "proyectos" && <Projects />}
        {section === "ventas" && <Sales />}
        {section === "caja" && <Finance />}
        {section === "avance-de-obra" && <SiteProgress />}
        {["certificaciones", "compras", "proveedores"].includes(section) && <Operations mode={section} />}
        {section === "unidades" && <UnitsView />}
        {section === "clientes" && <CustomersPage />}
        {section === "cobros" && <PaymentsPage />}
        {section === "contratos" && <ContractsPage />}
        {section === "documentos" && <ArchiveView />}
        {section === "expedientes" && <Documents />}
        {projectHub && <ProjectFocus projectId={scope} />}
        {projectHub && <CommandCenter projectId={scope} />}
        {section === "proyecto" && hubId !== null && !projectHub && (
          <Empty title="Proyecto no encontrado" detail="El proyecto pudo haber sido eliminado o el enlace es incorrecto. Elíjalo en Proyectos y unidades › Proyectos." />
        )}
      </>
    );
  return (
    <div className={`enterprise-app cu-app ${buildingSpace ? "space-bld" : "space-dev"}`}>
      <aside className={`e-sidebar ${mobile ? "open" : ""}`}>
        <Link href="/resumen" className="e-brand" aria-label="Grupo Capitel Urbano · inicio">
          <Logo />
        </Link>
        <div className="cu-spaces" role="group" aria-label="Espacio de trabajo">
          <Link href="/resumen" className={!buildingSpace ? "on" : ""} aria-current={!buildingSpace ? "page" : undefined} onClick={() => setMobile(false)}>
            <HardHat size={14} /> Desarrolladora
          </Link>
          <Link href="/edificios" className={buildingSpace ? "on" : ""} aria-current={buildingSpace ? "page" : undefined} onClick={() => setMobile(false)}>
            <Building size={14} /> Edificios
          </Link>
        </div>
        {!buildingSpace && <ScopePicker scope={scope} onChoose={choose} />}
        <nav aria-label="Menú principal">
          {navGroups.map((g) => (
            <Link
              key={g.id}
              aria-current={group?.id === g.id ? "page" : undefined}
              className={group?.id === g.id ? "active" : ""}
              href={g.id === "home" ? homeHref : `/${visibleTabs(g)[0][0]}`}
              onClick={() => setMobile(false)}
            >
              <g.icon size={18} />
              <span>{g.title}</span>
              {groupBadge(g)}
            </Link>
          ))}
        </nav>
        <div className="e-sidebar-bottom">
          <button className="e-history" onClick={() => setOverlay("audit")}>
            <History size={16} /> Historial de operaciones <small>{state.audit.length}</small>
          </button>
          <div className="e-profile demo">
            <div>
              <b>{auth.user?.name ?? "Sin sesión"}</b>
              <small>{auth.user ? roleLabel(auth.user.role) : ""} · sesión DEMO</small>
            </div>
            <button type="button" className="icon-button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => auth.logout("Sesión cerrada.")}>
              <LogOut size={16} />
            </button>
          </div>
          <div className="e-powered">
            GRUPO CAPITEL URBANO<span> · </span>
            <small>CENTRO DE GESTIÓN INTEGRAL</small>
          </div>
        </div>
      </aside>
      {mobile && <button className="mobile-shade" aria-label="Cerrar menú" onClick={() => setMobile(false)} />}
      <div className="e-main">
        <header className="e-topbar">
          <div className="e-breadcrumb">
            <button className="icon-button mobile-menu" aria-label="Abrir menú" onClick={() => setMobile(!mobile)}>
              <Menu size={20} />
            </button>
            <span className="crumb-company">Capitel Urbano</span>
            <ChevronRight size={13} className="crumb-company" />
            <span className="crumb-scope">{buildingSpace ? "Edificios" : scope === "all" ? "Todos los proyectos" : pname(scope)}</span>
            <ChevronRight size={13} className="crumb-scope" />
            <b>{group?.title ?? (section === "notificaciones" ? "Notificaciones" : "Panel general")}</b>
          </div>
          <div className="e-header-actions">
            <CurrencySwitch />
            <button aria-label="Buscar en el espacio de trabajo" className="global-search" onClick={() => setOverlay("search")}>
              <Search size={15} />
              <span>Buscar proyecto, cliente u operación</span>
              <kbd>⌘ K</kbd>
            </button>
            <button className="e-demo-label" title="Demostración: los datos viven en este navegador y son de ejemplo" onClick={() => setOverlay("demo")}>
              <i />
              <span>Demo · datos de ejemplo · 15 nov 2026</span>
            </button>
            <button className="icon-button" aria-label={`Abrir notificaciones (${alertCount})`} onClick={() => setOverlay("alerts")}>
              <Bell size={19} />
              {alertCount > 0 && <i className="notification-dot" />}
            </button>
          </div>
        </header>
        <main className="e-content">
          {group && visibleTabs(group).length > 1 && (
            <nav className="section-tabs" aria-label={`Secciones de ${group.title}`}>
              {visibleTabs(group).map(([id, title]) => (
                <Link key={id} href={`/${id}`} className={id === section ? "active" : ""} aria-current={id === section ? "page" : undefined}>
                  {title}
                  {badge(id)}
                </Link>
              ))}
            </nav>
          )}
          {content}
          <footer className="e-footer">
            <span>
              Demostración preparada para Grupo Capitel Urbano S.A. con datos de ejemplo; no es un sistema en producción.
            </span>
            <button onClick={() => setOverlay("reset")}>
              <RotateCcw size={13} /> Restablecer la demo
            </button>
          </footer>
        </main>
      </div>
      <nav className="cu-bottom-nav" aria-label="Navegación móvil">
        <Link href="/resumen" className={section === "resumen" ? "on" : ""}><Home size={20} /><span>Inicio</span></Link>
        <Link href="/vencimientos" className={section === "vencimientos" ? "on" : ""}>
          <CalendarDays size={20} /><span>Vencimientos</span>
          {dues.overdue > 0 && <i aria-label={`${dues.overdue} vencidos`}>{dues.overdue}</i>}
        </Link>
        <Link href="/cobros" className={section === "cobros" ? "on" : ""}><Receipt size={20} /><span>Cobros</span></Link>
        <Link href={buildingSpace ? "/edificios" : "/luzzo"} className={section === "luzzo" || section === "edificios" ? "on" : ""}>
          {buildingSpace ? <Building size={20} /> : <Building2 size={20} />}<span>{buildingSpace ? "Edificio" : "LUZZO"}</span>
        </Link>
        <button type="button" onClick={() => setMobile(true)}><MoreHorizontal size={20} /><span>Más</span></button>
      </nav>
      <Drawer
        open={!!overlay}
        onClose={() => setOverlay("")}
        title={
          overlay === "search"
            ? "Buscar"
            : overlay === "audit"
              ? "Historial de operaciones"
              : overlay === "reset"
                ? "Restablecer la demo"
                : overlay === "demo"
                  ? "Esta es una demostración"
                  : "Notificaciones"
        }
      >
        {overlay === "search" && (
          <>
            <SearchBox value={search} onChange={setSearch} placeholder="Cliente, departamento, n.º de contrato, empresa…" />
            <SearchResults
              query={search}
              onPick={(f) => {
                setOverlay("");
                setSearch("");
                if (f) setFile(f);
              }}
            />
          </>
        )}
        {overlay === "audit" && (
          <>
            <p className="drawer-intro">Registro de los cambios hechos en este navegador. Se guardan las últimas 100 operaciones.</p>
            <AuditTrail items={state.audit} />
          </>
        )}
        {overlay === "alerts" && <NotificationCenter space={space} onPick={() => setOverlay("")} />}
        {overlay === "demo" && (
          <section className="acct-section demo-scope">
            <p className="drawer-intro">
              Este Centro de Gestión es una demostración preparada para Grupo Capitel Urbano S.A. Personas, contratos y montos son
              datos de ejemplo; no contiene información real de clientes.
            </p>
            <ul className="confirm-list">
              <li>
                <b>Verificado en fuentes oficiales (grupocapitelurbano.com.py y brochure de LUZZO):</b> LUZZO en Calle José Bozzano,
                Barrio Boquerón; 13 niveles; 60 departamentos (20 de 1 dormitorio de 47 m² y 40 de 2 dormitorios de 81 m²);
                60 cocheras; amenities de planta baja y terraza; logo, fotos y planos.
              </li>
              <li>
                <b>Datos de ejemplo:</b> distribución por piso y numeración, precios de lista (referencias de avisos), plan 20/60/20
                (tomado de un aviso, no es condición oficial), ventas, clientes, cobros, caja, gastos, impuestos, vehículos, avance
                de obra, administración del edificio y todos los nombres de personas.
              </li>
              <li>
                <b>Fecha de entrega sin confirmar:</b> las fuentes indican 11/2027 y 10/2028; la demo no fija una fecha.
              </li>
              <li>
                <b>Las monedas no se mezclan.</b> Contratos en USD y en guaraníes se muestran por separado; la equivalencia usa solo el
                tipo de cambio de referencia definido en Configuración.
              </li>
              <li>
                <b>Fecha del escenario: 15 de noviembre de 2026.</b> Vencimientos, atrasos y recordatorios se calculan con esa fecha.
              </li>
              <li>
                <b>Los datos se guardan solo en este navegador.</b> No hay base de datos en servidor.
              </li>
              <li>
                <b>El ingreso no es seguridad real.</b> Roles, contraseñas y verificación en dos pasos funcionan en el navegador a modo de
                demostración; la versión real usa autenticación y reglas en el servidor bajo control de la empresa.
              </li>
              <li>
                <b>Sin envíos externos.</b> No hay SMS, correos, WhatsApp ni notificaciones push reales; las notificaciones son ejemplos dentro de la aplicación.
              </li>
            </ul>
            <div className="form-actions">
              <button className="btn" onClick={() => setOverlay("reset")}>Restablecer la demo</button>
              <button className="btn primary" onClick={() => setOverlay("")}>Entendido</button>
            </div>
          </section>
        )}
        {overlay === "reset" && (
          <>
            <p className="drawer-intro">
              Se eliminan los cobros, operaciones, notas y cambios registrados y se vuelve a los datos iniciales de la demo. Los
              usuarios y la configuración de seguridad no se borran.
            </p>
            <div className="form-actions">
              <button className="btn" onClick={() => setOverlay("")}>Cancelar</button>
              <button
                className="btn primary"
                onClick={() => {
                  act({ type: "reset" });
                  setOverlay("");
                }}
              >
                Volver al inicio
              </button>
            </div>
          </>
        )}
      </Drawer>
      <FileHost file={file} setFile={setFile} />
      {toast && (
        <div className="e-toast" role="status">
          <ShieldCheck size={18} />
          {toast}
        </div>
      )}
    </div>
  );
}
