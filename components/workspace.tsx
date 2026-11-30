"use client";
import SalesCenter from "./sales/sales-center";
import CollectionsCenter from "./collections/collections-center";
import ClientsView from "./sales/clients-view";
import Link from "next/link";
import { useState, useEffect, Suspense } from "react";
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
  ChevronDown,
  UserRound,
} from "lucide-react";
import Login from "./login";
import { AuthProvider, useAuth } from "./security/auth";
import { AccessDenied, useSessionGuard } from "./security/guard";
import SecurityCenter from "./security/security-center";
import FleetView from "./fleet/fleet-view";
import AftersalesView from "./aftersales/aftersales-center";
import CapitelHome from "./capitel/home";
import DueCenter from "./capitel/due-center";
import TaxesView from "./capitel/taxes-view";
import BuildingsView from "./capitel/buildings-view";
import ClientAccounts from "./collections/client-accounts";
import NotificationCenter from "./capitel/notification-center";
import CurrencySwitch from "./capitel/currency-switch";
import { roleLabel, canProject } from "@/lib/security";
import { setExportGate } from "@/lib/export";
import { spaceCounts, withView } from "@/lib/panel";
import { Provider, useApp } from "./enterprise/context";
import { Logo, Drawer, SearchBox, AuditTrail } from "./enterprise/shared";
import { date } from "@/lib/data";
import { requestList, requestStatus, pname, paymentRows } from "@/lib/enterprise";
import ProjectBudget from "./treasury/project-budget";
import FinanceCenter from "./treasury/finance-center";
import ProjectCenter from "./capitel/project-center";
import { hubHref, isScopeValid, scopeProblem } from "@/lib/catalog";
import ScopePicker from "./enterprise/scope-picker";
import ReportsView from "./enterprise/reports-view";
import AdminView from "./enterprise/admin";
import Projects from "./views/Projects";
import SiteProgress from "./views/SiteProgress";
import Operations from "./views/Operations";
import Documents from "./views/Documents";
import ArchiveView from "./enterprise/archive";
import UnitsView from "./enterprise/inventory/inventory-view";
import { ContractsPage } from "./views/Pages";
import { useRouter, useSearchParams } from "next/navigation";
import { useScrollMemory } from "./use-sticky";
import { FileHost, type FileRef } from "./enterprise/finder";
import GlobalSearch from "./capitel/global-search";
import MoreSheet from "./capitel/more-sheet";
import RecordHost, { parseRecord, type RecordRef } from "./capitel/record-host";
import { canSeeAudit } from "@/lib/inventory-access";
import MyAccount from "./capitel/my-account";
import { useDismiss, leaveSheet } from "./capitel/use-dismiss";
import { useViewer } from "./security/use-viewer";
import { canOpenFile, canOpenSection, canSeeRecord } from "@/lib/access";
import { seedFleet } from "@/lib/fleet";
import { seedTaxes } from "@/lib/taxes";
import { DEV_GROUPS, DEV_MENU, BLD_MENU, HOME_ITEM, REMINDERS_ITEM, BLD_HOME, groupOf, visibleMenu, bottomItems, type NavItem } from "./capitel/nav-config";
import { Empty } from "./enterprise/shared";

// Dos espacios de trabajo con una sola cuenta: Desarrolladora / Constructora y Administración de edificios.
// Menús, barra inferior y hoja "Más" se definen en ./capitel/nav-config.ts y se filtran con lib/access.ts.

export default function Workspace({ section }: { section: string }) {
  return (
    <AuthProvider>
      <Provider>
        {section === "ingreso" ? <Login /> : <Suspense fallback={<div className="e-loading">Preparando el espacio de trabajo…</div>}><Shell section={section} /></Suspense>}
      </Provider>
    </AuthProvider>
  );
}
function Shell({ section }: { section: string }) {
  const { state, ready, today, project, setProject, act, toast, notify } = useApp();
  const auth = useAuth();
  const signedIn = useSessionGuard();
  const viewer = useViewer();
  const allowed = (sec: string) => sec === "mi-cuenta" || canOpenSection(viewer ?? null, sec);
  const visibleTabs = (g: { tabs: [string, string][] }) => g.tabs.filter(([id]) => allowed(id));
  const sp = useSearchParams();
  const bldTab = sp.get("tab") ?? "resumen";
  // Al volver atrás, cada pantalla reaparece donde estaba (filtros y pestañas se guardan en cada pantalla).
  useScrollMemory(`${section}:${bldTab}`);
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

  const SHARED = ["vencimientos", "notificaciones", "seguridad", "configuracion", "mi-cuenta"];
  const buildingSpace = section === "edificios" || (SHARED.includes(section) && typeof window !== "undefined" && sessionStorage.getItem("capitel-espacio") === "edificios");
  const menu = visibleMenu(buildingSpace ? BLD_MENU : DEV_MENU, viewer ?? null);
  const homeItem: NavItem | null = buildingSpace ? null : allowed("resumen") ? HOME_ITEM : null;
  const canDev = allowed("resumen"), canBld = allowed("edificios");
  const [sheet, setSheet] = useState(false);
  const [record, setRecord] = useState<RecordRef | null>(null);
  // Las fichas abiertas por enlaces se cierran al cambiar de módulo.
  useEffect(() => setRecord(null), [section]);
  const [openSecs, setOpenSecs] = useState<Record<string, boolean>>({});
  useEffect(() => {
    try { setOpenSecs(JSON.parse(localStorage.getItem("capitel-menu") ?? "{}")); } catch {}
  }, []);
  const toggleSec = (id: string, open: boolean) => {
    const next = { ...openSecs, [id]: !open };
    setOpenSecs(next);
    try { localStorage.setItem("capitel-menu", JSON.stringify(next)); } catch {}
  };
  const [mobile, setMobile] = useState(false),
    [overlay, setOverlay] = useState(""),
    [search, setSearch] = useState(""),
    [file, setFile] = useState<FileRef | null>(null);
  useEffect(() => {
    try {
      if (section === "edificios") sessionStorage.setItem("capitel-espacio", "edificios");
      else if (!SHARED.includes(section)) sessionStorage.setItem("capitel-espacio", "obra");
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
    // (Escape en menús y hojas: ver useDismiss)
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  const projectHub = urlValid;
  // El historial respeta los permisos: módulo de cada registro y proyectos asignados.
  const visibleAudit = state.audit.filter((e) => canSeeAudit(viewer, e) && (!viewer || !e.project || e.project === "all" || canProject(viewer, e.project)));
  const abrir = sp.get("abrir");
  useEffect(() => {
    if (!ready || !signedIn || !abrir) return;
    const ref = parseRecord(abrir);
    if (!ref) return;
    const fileKinds: Record<string, FileRef["type"]> = { customer: "customer", draft: "draft", request: "request", unit: "unit", parking: "parking" };
    if (fileKinds[ref.kind]) {
      const f: FileRef = { type: fileKinds[ref.kind], id: ref.id };
      if (viewer === undefined || canOpenFile(viewer, f)) setFile(f);
      else setRecord({ kind: ref.kind, id: ref.id });
    } else setRecord(ref);
    // Se quita ?abrir de la dirección para que recargar o volver no reabra el registro
    const rest = new URLSearchParams(sp.toString());
    rest.delete("abrir");
    router.replace(`${location.pathname}${rest.toString() ? "?" + rest.toString() : ""}`, { scroll: false });
  }, [abrir, ready, signedIn]); // eslint-disable-line react-hooks/exhaustive-deps
  const linkedVehicle = section === "vehiculos" && record?.kind === "vehicle"
    ? (state.fleet ?? seedFleet).vehicles.find((v) => v.id === record.id) : undefined;
  const linkedTax = section === "impuestos" && record?.kind === "tax"
    ? (state.taxes ?? seedTaxes).items.find((t) => t.id === record.id) : undefined;
  const focusVehicleId = linkedVehicle && (viewer === undefined || canSeeRecord(viewer, "vehicle", linkedVehicle.project)) ? linkedVehicle.id : null;
  const focusTaxId = linkedTax && (viewer === undefined || canSeeRecord(viewer, "tax", linkedTax.project)) ? linkedTax.id : null;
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
  const group = homeSection ? DEV_GROUPS[0] : groupOf(section);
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
  const dues = spaceCounts(state, space, { viewer, project: scope });
  const alertCount = dues.alerts;
  const reminderCount = allowed("vencimientos") ? spaceCounts(state, "all", { viewer, project: scope }).alerts : 0;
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
            : id === "vencimientos" && reminderCount
              ? pill(reminderCount, `${reminderCount} avisos pendientes`, "danger-pill")
              : null;
  const groupBadge = (g: { id: string }) =>
    g.id === "cobranzas" ? badge("cobros")
      : g.id === "comercial" ? badge("contratos")
        : g.id === "vencimientos" ? badge("vencimientos")
          : g.id === "gastos" && certPending + purchasePending
            ? pill(certPending + purchasePending, `${certPending} certificados y ${purchasePending} compras pendientes de aprobación`)
            : null;
  // Página activa (menú lateral, barra inferior y hoja "Más" usan la misma regla)
  const isActive = (i: NavItem) =>
    i.tab ? section === "edificios" && bldTab === i.tab : i.id === "home" ? homeSection : i.id === "luzzo" ? section === "luzzo" : groupOf(section)?.id === i.id;
  useDismiss(mobile, () => setMobile(false));
  const closeMobile = () => { if (mobile) { leaveSheet(); setMobile(false); } };
  const navLink = (i: NavItem) => (
    <Link key={i.id} href={i.id === "home" ? homeHref : i.href} className={isActive(i) ? "active" : ""} aria-current={isActive(i) ? "page" : undefined} onClick={closeMobile}>
      <i.icon size={17} aria-hidden />
      <span>{i.title}</span>
      {groupBadge(i)}
    </Link>
  );
  const bottom = bottomItems(space, viewer ?? null, hubHref("luzzo"));
  const content =
    !ready || !signedIn ? (
      <div className="e-loading">{auth.ready && !auth.user ? "Verificando la sesión…" : "Preparando el espacio de trabajo…"}</div>
    ) : !allowed(section) ? (
      <AccessDenied what={section} />
    ) : urlProject && urlValid && !canProject(auth.user, urlProject) ? (
      <AccessDenied what={section} module={`proyecto ${pname(urlProject)}`} />
    ) : (
      <>
        {section === "resumen" && <CapitelHome />}
        {section === "notificaciones" && <NotificationCenter page space={space} scope={scope} />}
        {section === "presupuestos" && <ProjectBudget />}
        {section === "informes" && <ReportsView />}
        {section === "vehiculos" && <FleetView focusVehicleId={focusVehicleId} onFocusClose={() => setRecord(null)} />}
        {section === "postventa" && <AftersalesView />}
        {section === "seguridad" && <SecurityCenter />}
        {section === "vencimientos" && <DueCenter scope={scope} />}
        {section === "impuestos" && <TaxesView focusTaxId={focusTaxId} />}
        {section === "edificios" && <BuildingsView urlTab={sp.get("tab")} />}
        {section === "mi-cuenta" && <MyAccount />}
        {section === "cuentas-corrientes" && <ClientAccounts />}
        {section === "configuracion" && <AdminView onReset={() => setOverlay("reset")} />}
        {section === "proyectos" && <Projects />}
        {section === "ventas" && <SalesCenter />}
        {section === "caja" && <FinanceCenter />}
        {section === "avance-de-obra" && <SiteProgress />}
        {["certificaciones", "compras", "proveedores"].includes(section) && <Operations mode={section} />}
        {section === "unidades" && <UnitsView />}
        {section === "clientes" && <ClientsView />}
        {section === "cobros" && <CollectionsCenter />}
        {section === "contratos" && <ContractsPage />}
        {section === "documentos" && <ArchiveView />}
        {section === "expedientes" && <Documents />}
        {projectHub && <ProjectCenter projectId={scope} />}
        {section === "proyecto" && hubId !== null && !projectHub && (
          <Empty title="Proyecto no encontrado" detail="El proyecto pudo haber sido eliminado o el enlace es incorrecto. Elíjalo en Proyectos y unidades › Proyectos." />
        )}
      </>
    );
  return (
    <div className={`enterprise-app cu-app ${buildingSpace ? "space-bld" : "space-dev"}`}>
      <aside className={`e-sidebar cu-side ${mobile ? "open" : ""}`} aria-label="Menú lateral">
        <Link href="/resumen/" className="e-brand cu-brand" aria-label="Grupo Capitel Urbano · Panel general" onClick={closeMobile}>
          <Logo />
        </Link>
        {canDev && canBld && (
          <div className="cu-spaces" role="group" aria-label="Espacio de trabajo">
            <Link href="/resumen/" className={!buildingSpace ? "on" : ""} aria-current={!buildingSpace ? "true" : undefined} onClick={closeMobile}>
              <HardHat size={15} /> Desarrolladora
            </Link>
            <Link href="/edificios/?tab=resumen" className={buildingSpace ? "on" : ""} aria-current={buildingSpace ? "true" : undefined} onClick={closeMobile}>
              <Building size={15} /> Edificios
            </Link>
          </div>
        )}
        {buildingSpace ? (
          <p className="cu-sim-tag">Escenario futuro simulado · LUZZO aún no fue entregado</p>
        ) : (
          <ScopePicker scope={scope} onChoose={choose} />
        )}
        <nav className="cu-nav" aria-label="Menú principal">
          {homeItem && navLink(homeItem)}
          {allowed("vencimientos") && navLink(REMINDERS_ITEM)}
          {menu.map((sec) => {
            const hasActive = sec.items.some(isActive);
            const open = openSecs[sec.id] ?? (hasActive || sec.id === "operacion" || sec.id === "edificio");
            return (
              <div className="cu-nav-sec" key={sec.id}>
                <button type="button" className="cu-nav-h" aria-expanded={open} aria-controls={`nav-${sec.id}`} onClick={() => toggleSec(sec.id, open)}>
                  <span>{sec.title}</span>
                  <ChevronDown size={14} aria-hidden />
                </button>
                {open && <div id={`nav-${sec.id}`} className="cu-nav-items">{sec.items.map(navLink)}</div>}
              </div>
            );
          })}
        </nav>
        <div className="cu-side-foot">
          <div className="cu-me">
            <span className="cu-me-avatar" aria-hidden><UserRound size={16} /></span>
            <Link href="/mi-cuenta/" className="cu-me-name" onClick={closeMobile} aria-current={section === "mi-cuenta" ? "page" : undefined}>
              <b>{auth.user?.name ?? "Sin sesión"}</b>
              <small>{auth.user ? roleLabel(auth.user.role) : ""} · Mi cuenta</small>
            </Link>
            <button type="button" className="icon-button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => { leaveSheet(); auth.logout("Sesión cerrada."); }}>
              <LogOut size={16} />
            </button>
          </div>
          <button className="cu-history" onClick={() => { closeMobile(); setOverlay("audit"); }}>
            <History size={14} /> Historial de operaciones <small>{visibleAudit.length}</small>
          </button>
        </div>
      </aside>
      {mobile && <button className="mobile-shade" aria-label="Cerrar menú" onClick={() => setMobile(false)} />}
      <div className="e-main">
        <header className="e-topbar">
          <div className="e-breadcrumb">
            <button className="icon-button mobile-menu" aria-label={mobile ? "Cerrar menú" : "Abrir menú"} aria-expanded={mobile} onClick={() => setMobile(!mobile)}>
              <Menu size={20} />
            </button>
            <span className="crumb-company">Capitel Urbano</span>
            <ChevronRight size={13} className="crumb-company" />
            <span className="crumb-scope">{buildingSpace ? "Edificios" : scope === "all" ? "Todos los proyectos" : pname(scope)}</span>
            <ChevronRight size={13} className="crumb-scope" />
            <b>{section === "edificios" ? (BLD_MENU.flatMap((x) => x.items).find((i) => i.tab === bldTab)?.title ?? "Edificio") : group?.title ?? "Panel general"}</b>
          </div>
          <div className="e-header-actions">
            <CurrencySwitch />
            <button aria-label="Buscar en el Centro de Gestión (Ctrl+K)" aria-haspopup="dialog" className="global-search" onClick={() => setOverlay("search")}>
              <Search size={15} />
              <span>Buscar cliente, depto., contrato, proveedor…</span>
              <kbd>⌘ K</kbd>
            </button>
            <button className="e-demo-label" title="Demostración: los datos viven en este navegador y son de ejemplo" onClick={() => setOverlay("demo")}>
              <i />
              <span><span>Demo · datos de ejemplo</span> · <span>{date(today)}</span></span>
            </button>
            <button className="icon-button" aria-label={`Abrir notificaciones (${alertCount})`} aria-haspopup="dialog" onClick={() => setOverlay("alerts")}>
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
      <nav className="cu-bottom-nav" aria-label="Navegación móvil" style={{ gridTemplateColumns: `repeat(${bottom.length + 1}, minmax(0, 1fr))` }}>
        {bottom.map((i) => (
          <Link key={i.id} href={i.href} className={!sheet && isActive(i) ? "on" : ""} aria-current={isActive(i) ? "page" : undefined}>
            <i.icon size={20} aria-hidden /><span>{i.title}</span>
            {i.id === "vencimientos" && reminderCount > 0 && <i aria-label={`${reminderCount} avisos pendientes`}>{reminderCount}</i>}
          </Link>
        ))}
        <button type="button" className={sheet ? "on" : ""} aria-haspopup="dialog" aria-expanded={sheet} onClick={() => setSheet(true)}><MoreHorizontal size={20} aria-hidden /><span>Más</span></button>
      </nav>
      <MoreSheet
        open={sheet}
        onClose={() => setSheet(false)}
        space={space}
        menu={menu}
        home={homeItem ? { ...homeItem, href: homeHref } : null}
        viewer={viewer ?? null}
        user={auth.user}
        isActive={isActive}
        onLogout={() => auth.logout("Sesión cerrada.")}
        onHistory={() => setOverlay("audit")}
      />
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
        {overlay === "search" && <GlobalSearch scope={scope} onClose={() => setOverlay("")} />}
        {overlay === "audit" && (
          <>
            <p className="drawer-intro">Registro de los cambios hechos en este navegador (demo). Se guardan las últimas 200 operaciones; solo ve las de los módulos y proyectos que su perfil permite.</p>
            <AuditTrail items={visibleAudit} />
          </>
        )}
        {overlay === "alerts" && <NotificationCenter space={space} scope={scope} onPick={() => setOverlay("")} />}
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
      <FileHost file={file && (viewer === undefined || canOpenFile(viewer, file)) ? file : null} setFile={setFile} />
      <RecordHost record={focusVehicleId || focusTaxId ? null : record} onClose={() => setRecord(null)} />
      {toast && (
        <div className="e-toast" role="status">
          <ShieldCheck size={18} />
          {toast}
        </div>
      )}
    </div>
  );
}
