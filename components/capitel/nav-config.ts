// Configuración única de la navegación (menú lateral, barra inferior y menú "Más"). Cada destino declara su pantalla
// (section) y opcionalmente la sección del edificio (tab); el filtro de permisos usa canOpenSection (lib/access.ts).
import {
  LayoutDashboard, Building2, UsersRound, Wallet, Landmark, ReceiptText, HardHat, KeyRound, Percent, Truck, Files,
  CalendarDays, BarChart3, LockKeyhole, Settings2, Bell, Building, Home, Receipt, UserRound, Wrench, AlertTriangle,
  Handshake, Plug, CalendarCheck, FolderOpen, FileBarChart, Coins, Users,
} from "lucide-react";
import { canOpenSection, type Viewer } from "../../lib/access.ts";

export type NavGroup = { id: string; title: string; icon: typeof LayoutDashboard; tabs: [string, string][] };
export type NavItem = { id: string; title: string; short?: string; icon: typeof LayoutDashboard; href: string; section: string; tab?: string };
export type NavSection = { id: string; title: string; items: NavItem[] };

/** Grupos con pestañas (se conservan para las pestañas superiores y la ruta de migas). */
export const DEV_GROUPS: NavGroup[] = [
  { id: "home", title: "Panel general", icon: LayoutDashboard, tabs: [] },
  { id: "proyectos", title: "Proyectos y unidades", icon: Building2, tabs: [["unidades", "Departamentos y cocheras"], ["proyectos", "Proyectos"]] },
  { id: "comercial", title: "Ventas y clientes", icon: UsersRound, tabs: [["ventas", "Reservas y ventas"], ["clientes", "Clientes"], ["contratos", "Contratos"]] },
  { id: "cobranzas", title: "Cuotas y cobranzas", icon: Wallet, tabs: [["cobros", "Cuotas y cobranzas"], ["cuentas-corrientes", "Cuentas corrientes"]] },
  { id: "postventa", title: "Entregas y postventa", icon: KeyRound, tabs: [["postventa", "Entregas y postventa"]] },
  { id: "finanzas", title: "Caja y bancos", icon: Landmark, tabs: [["caja", "Caja y bancos"]] },
  { id: "presupuesto", title: "Presupuesto de obra", icon: Coins, tabs: [["presupuestos", "Presupuesto y gastos de obra"]] },
  { id: "gastos", title: "Gastos y proveedores", icon: ReceiptText, tabs: [["certificaciones", "Certificados de obra"], ["compras", "Compras"], ["proveedores", "Proveedores"]] },
  { id: "informes", title: "Informes financieros", icon: BarChart3, tabs: [["informes", "Informes"]] },
  { id: "obra", title: "Avance de obra", icon: HardHat, tabs: [["avance-de-obra", "Avance de obra"]] },
  { id: "vehiculos", title: "Vehículos", icon: Truck, tabs: [["vehiculos", "Vehículos"]] },
  { id: "impuestos", title: "Impuestos", icon: Percent, tabs: [["impuestos", "Impuestos"]] },
  { id: "documentos", title: "Documentos", icon: Files, tabs: [["documentos", "Archivo de documentos"], ["expedientes", "Expedientes de proyecto"]] },
];
export const SHARED_GROUPS: NavGroup[] = [
  { id: "vencimientos", title: "Calendario y vencimientos", icon: CalendarDays, tabs: [["vencimientos", "Centro de Vencimientos"]] },
  { id: "notificaciones", title: "Notificaciones", icon: Bell, tabs: [["notificaciones", "Notificaciones"]] },
  { id: "seguridad", title: "Centro de seguridad", icon: LockKeyhole, tabs: [["seguridad", "Seguridad y auditoría"]] },
  { id: "configuracion", title: "Configuración", icon: Settings2, tabs: [["configuracion", "Empresa y sistema"]] },
  { id: "mi-cuenta", title: "Mi cuenta", icon: UserRound, tabs: [["mi-cuenta", "Mi cuenta"]] },
];
export const BLD_GROUPS: NavGroup[] = [{ id: "edificios", title: "Administración de edificios", icon: Building, tabs: [["edificios", "Administración de edificios"]] }];
export const ALL_GROUPS = [...DEV_GROUPS, ...BLD_GROUPS, ...SHARED_GROUPS];
export const groupOf = (section: string) => ALL_GROUPS.find((g) => g.tabs.some(([id]) => id === section));

const g = (id: string): NavItem => {
  const x = ALL_GROUPS.find((y) => y.id === id)!;
  return { id: x.id, title: x.title, icon: x.icon, href: `/${x.tabs[0][0]}/`, section: x.tabs[0][0] };
};
const bt = (tab: string, title: string, icon: typeof LayoutDashboard, short?: string): NavItem => ({ id: `bld-${tab}`, title, short, icon, href: `/edificios/?tab=${tab}`, section: "edificios", tab });

/** Menú de la Desarrolladora: Panel general arriba y cuatro secciones plegables. */
export const DEV_MENU: NavSection[] = [
  { id: "operacion", title: "Operación", items: [g("proyectos"), g("comercial"), g("cobranzas"), g("postventa")] },
  { id: "finanzas", title: "Finanzas", items: [g("finanzas"), g("presupuesto"), g("gastos"), g("informes")] },
  { id: "obra", title: "Obra y empresa", items: [g("obra"), g("vehiculos"), g("impuestos"), g("documentos")] },
  { id: "sistema", title: "Sistema", items: [g("vencimientos"), g("notificaciones"), g("seguridad"), g("configuracion")] },
];
/** Menú de Edificios: las 13 secciones del edificio como entradas propias (sin barra horizontal). */
export const BLD_MENU: NavSection[] = [
  { id: "edificio", title: "Edificio", items: [bt("resumen", "Resumen del edificio", Home, "Resumen"), bt("unidades", "Unidades", Building2), bt("propietarios", "Propietarios y residentes", Users, "Residentes"), bt("documentos", "Documentos", FolderOpen), bt("informes", "Informes del edificio", FileBarChart, "Informes")] },
  { id: "cobranza", title: "Expensas y cobranza", items: [bt("expensas", "Expensas", Receipt), bt("cobranzas", "Cobranzas y morosidad", Wallet, "Cobranzas"), bt("gastos", "Gastos comunes", ReceiptText, "Gastos")] },
  { id: "operacion-bld", title: "Operación del edificio", items: [bt("mantenimiento", "Mantenimiento", Wrench), bt("incidencias", "Incidencias", AlertTriangle), bt("proveedores", "Proveedores", Handshake), bt("servicios", "Servicios", Plug), bt("reservas", "Reservas de amenities", CalendarCheck, "Reservas")] },
  { id: "sistema", title: "Sistema", items: [g("vencimientos"), g("notificaciones"), g("seguridad"), g("configuracion")] },
];
export const HOME_ITEM: NavItem = { id: "home", title: "Panel general", icon: LayoutDashboard, href: "/resumen/", section: "resumen" };
export const BLD_HOME: NavItem = BLD_MENU[0].items[0];

/** Filtra un menú por permisos; las secciones vacías desaparecen. */
export const visibleMenu = (menu: NavSection[], v: Viewer) =>
  menu.map((s) => ({ ...s, items: s.items.filter((i) => canOpenSection(v, i.section)) })).filter((s) => s.items.length);

/** Barra inferior del teléfono: solo destinos permitidos para el rol; "Más" se agrega aparte. */
export function bottomItems(space: "obra" | "edificios", v: Viewer, luzzoHref = "/luzzo/"): NavItem[] {
  const cands: NavItem[] =
    space === "edificios"
      ? [
          { ...bt("resumen", "Inicio", Home), title: "Inicio" },
          { ...g("vencimientos"), title: "Vencimientos" },
          { ...bt("expensas", "Expensas", Receipt) },
          { ...bt("unidades", "Edificio", Building), title: "Edificio" },
        ]
      : [
          { ...HOME_ITEM, title: "Inicio", icon: Home },
          { ...g("vencimientos"), title: "Vencimientos" },
          ...[
            { id: "cobros", title: "Cobros", icon: Receipt, href: "/cobros/", section: "cobros" },
            { id: "ventas", title: "Ventas", icon: UsersRound, href: "/ventas/", section: "ventas" },
            { id: "obra", title: "Obra", icon: HardHat, href: "/avance-de-obra/", section: "avance-de-obra" },
          ].filter((i) => canOpenSection(v, i.section)).slice(0, 1),
          { id: "luzzo", title: "LUZZO", icon: Building2, href: luzzoHref, section: "luzzo" },
        ];
  return cands.filter((i) => canOpenSection(v, i.section));
}
