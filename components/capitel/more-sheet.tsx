"use client";
// Menú "Más" del teléfono: hoja inferior con espacio de trabajo, todos los módulos permitidos en íconos y la cuenta.
// Se cierra con Atrás, Escape, tocando afuera o el botón cerrar; la página de fondo no se desplaza.
import Link from "next/link";
import { useEffect, useRef } from "react";
import { X, HardHat, Building, UserRound, LockKeyhole, LogOut, History, LayoutDashboard } from "lucide-react";
import { roleLabel } from "@/lib/security";
import { canOpenSection, type Viewer } from "@/lib/access";
import { useDismiss, leaveSheet } from "./use-dismiss";
import type { NavSection, NavItem } from "./nav-config";

export default function MoreSheet({
  open, onClose, space, menu, home, viewer, user, isActive, onLogout, onHistory,
}: {
  open: boolean;
  onClose: () => void;
  space: "obra" | "edificios";
  menu: NavSection[];
  home: NavItem | null;
  viewer: Viewer;
  user: { name: string; role: Parameters<typeof roleLabel>[0] } | null;
  isActive: (i: NavItem) => boolean;
  onLogout: () => void;
  onHistory: () => void;
}) {
  useDismiss(open, onClose);
  // Navegar desde la hoja: se conserva el historial (Atrás vuelve a la pantalla anterior, no reabre la hoja)
  const nav = () => { leaveSheet(); onClose(); };
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) setTimeout(() => panel.current?.querySelector<HTMLElement>("a, button")?.focus(), 40);
  }, [open]);
  if (!open) return null;
  const canBld = canOpenSection(viewer, "edificios");
  const canDev = canOpenSection(viewer, "resumen");
  const link = (i: NavItem) => (
    <Link key={i.id} href={i.href} className={isActive(i) ? "on" : ""} aria-current={isActive(i) ? "page" : undefined} onClick={nav}>
      <i.icon size={20} aria-hidden />
      <span>{i.short ?? i.title}</span>
    </Link>
  );
  return (
    <div className="ms-root" role="presentation">
      <button type="button" className="ms-shade" aria-label="Cerrar menú" onClick={onClose} />
      <div className="ms-sheet" role="dialog" aria-modal="true" aria-label="Más opciones" ref={panel}>
        <div className="ms-grab" aria-hidden />
        <header>
          <b>Menú</b>
          <button type="button" className="ms-close" aria-label="Cerrar" onClick={onClose}><X size={20} /></button>
        </header>
        {canDev && canBld && (
          <div className="ms-spaces" role="group" aria-label="Espacio de trabajo">
            <Link href="/resumen/" className={space === "obra" ? "on" : ""} aria-current={space === "obra" ? "page" : undefined} onClick={nav}>
              <HardHat size={18} /><span><b>Desarrolladora</b><small>Obra, ventas y finanzas</small></span>
            </Link>
            <Link href="/edificios/?tab=resumen" className={space === "edificios" ? "on" : ""} aria-current={space === "edificios" ? "page" : undefined} onClick={nav}>
              <Building size={18} /><span><b>Edificios</b><small>Simulación futura</small></span>
            </Link>
          </div>
        )}
        <div className="ms-scroll">
          {home && <div className="ms-grid ms-home">{link({ ...home, icon: home.icon ?? LayoutDashboard })}</div>}
          {menu.map((s) => (
            <section key={s.id}>
              <h3>{s.title}</h3>
              <div className="ms-grid">{s.items.map(link)}</div>
            </section>
          ))}
        </div>
        <footer className="ms-account">
          <div className="ms-user">
            <UserRound size={18} aria-hidden />
            <span><b>{user?.name ?? "Sin sesión"}</b><small>{user ? roleLabel(user.role) : ""} · sesión DEMO</small></span>
          </div>
          <div className="ms-acts">
            <Link href="/mi-cuenta/" onClick={nav}><UserRound size={16} /> Mi cuenta</Link>
            {canOpenSection(viewer, "seguridad") && <Link href="/seguridad/" onClick={nav}><LockKeyhole size={16} /> Seguridad</Link>}
            <button type="button" onClick={() => { onClose(); onHistory(); }}><History size={16} /> Historial</button>
            <button type="button" className="danger" onClick={() => { leaveSheet(); onLogout(); }}><LogOut size={16} /> Cerrar sesión</button>
          </div>
        </footer>
      </div>
    </div>
  );
}
