"use client";
// Centro de seguridad (DEMO). Usuarios y permisos (por módulo, por proyecto y documentos sensibles), sesiones,
// ingresos, cambios financieros críticos, accesos a documentos, respaldos, configuración y arquitectura de producción.
// Ningún control que no funcione de verdad se muestra como "activo": cada uno indica dónde funciona (navegador / servidor).
import { useMemo, useState } from "react";
import {
  ShieldCheck, ShieldAlert, Users, MonitorSmartphone, LogIn, FileLock2, Landmark, DatabaseBackup, Settings2, Server,
  KeyRound, LockOpen, UserPlus, CircleSlash,
} from "lucide-react";
import { useAuth } from "./auth";
import { useApp } from "../enterprise/context";
import { Panel, Badge } from "../enterprise/shared";
import Backups from "../enterprise/backups";
import { projects } from "@/lib/enterprise";
import {
  ROLES, MODULES, ROLE_DEFAULTS, effectivePermissions, roleLabel, generatePassword, newTotpSecret, otpauthUri, sessionExpired,
  type RoleId, type Level, type ModuleId, type User, type Flags,
} from "@/lib/security";

const TABS = [
  ["general", "Estado general", ShieldCheck],
  ["usuarios", "Usuarios y permisos", Users],
  ["sesiones", "Sesiones", MonitorSmartphone],
  ["ingresos", "Registro de ingresos", LogIn],
  ["financiero", "Cambios financieros", Landmark],
  ["documentos", "Accesos a documentos", FileLock2],
  ["respaldos", "Respaldos", DatabaseBackup],
  ["ajustes", "Configuración y mi cuenta", Settings2],
  ["produccion", "Arquitectura de producción", Server],
] as const;
type Tab = (typeof TABS)[number][0];
const dt = (t?: number) => (t ? new Date(t).toLocaleString("es-PY", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");
const FLAG_LABELS: [keyof Flags, string][] = [
  ["sensitiveDocs", "Ver documentos sensibles"],
  ["quotes", "Imprimir cotizaciones para clientes"],
  ["download", "Descargar / imprimir / exportar CSV"],
  ["approve", "Aprobar y pagar"],
  ["manageUsers", "Gestionar usuarios y permisos"],
];

export default function SecurityCenter() {
  const auth = useAuth();
  const admin = !!auth.perms?.flags.manageUsers;
  const [tab, setTab] = useState<Tab>("general");
  return (
    <div className="sec-center">
      <header className="sec-head">
        <div>
          <span className="sec-eyebrow">Capitel Urbano · Seguridad y auditoría</span>
          <h1>Centro de seguridad</h1>
          <p>
            Usuarios, roles, acceso por proyecto, sesiones y registro de operaciones sensibles. <b>DEMO:</b> en esta versión los
            controles funcionan solo en este navegador; la infraestructura real figura en “Arquitectura de producción”.
          </p>
        </div>
        <span className="sec-demo-badge"><ShieldAlert size={14} /> Demo del lado del navegador · sin verificación en servidor</span>
      </header>
      <nav className="sec-tabs" role="tablist" aria-label="Secciones del Centro de seguridad">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>
      {!admin && tab !== "general" && tab !== "ajustes" && tab !== "produccion" && (
        <p className="sec-info">Vista de solo lectura: los cambios de usuarios y permisos están reservados al administrador general.</p>
      )}
      {tab === "general" && <Overview go={setTab} />}
      {tab === "usuarios" && <UsersTab admin={admin} />}
      {tab === "sesiones" && <SessionsTab admin={admin} />}
      {tab === "ingresos" && <LoginsTab />}
      {tab === "financiero" && <FinancialTab />}
      {tab === "documentos" && <DocsTab />}
      {tab === "respaldos" && <BackupTab />}
      {tab === "ajustes" && <SettingsTab admin={admin} />}
      {tab === "produccion" && <ArchitectureTab />}
    </div>
  );
}

function Overview({ go }: { go: (t: Tab) => void }) {
  const { store } = useAuth();
  const now = Date.now();
  const day = now - 86400000;
  const users = store.users;
  const locked = users.filter((u) => u.lockedUntil && u.lockedUntil > now);
  const failed24 = store.logins.filter((l) => !l.ok && l.at > day);
  const no2fa = users.filter((u) => u.active && !u.totp);
  const adminsNo2fa = no2fa.filter((u) => u.role === "admin");
  const mustChange = users.filter((u) => u.active && u.mustChange);
  const active = store.sessions.filter((s) => !s.endedAt && !sessionExpired(s, store.settings, now));
  const docs24 = store.docs.filter((d) => d.at > day);
  const tour = users.length > 0 && users.every((u) => u.username.startsWith("presentacion."));
  const alerts: { tone: "red" | "amber" | "info"; title: string; detail: string; tab?: Tab }[] = [
    { tone: "red", title: "Sin autenticación en servidor", detail: "Demo estática: ingreso, sesión y permisos funcionan en el navegador y pueden saltearse. No cargue datos reales.", tab: "produccion" },
    ...(tour ? [{ tone: "amber" as const, title: "Modo de presentación activo", detail: "Todavía no se creó el primer administrador; el ingreso por rol no usa contraseña.", tab: "usuarios" as Tab }] : []),
    ...(adminsNo2fa.length ? [{ tone: "amber" as const, title: `${adminsNo2fa.length} administradores sin verificación en dos pasos`, detail: adminsNo2fa.map((u) => u.username).join(", "), tab: "ajustes" as Tab }] : []),
    ...(locked.length ? [{ tone: "amber" as const, title: `${locked.length} cuentas bloqueadas temporalmente`, detail: locked.map((u) => u.username).join(", "), tab: "usuarios" as Tab }] : []),
    ...(failed24.length ? [{ tone: failed24.length >= 5 ? ("red" as const) : ("amber" as const), title: `${failed24.length} ingresos fallidos en las últimas 24 h`, detail: [...new Set(failed24.map((l) => l.username))].slice(0, 6).join(", "), tab: "ingresos" as Tab }] : []),
    ...(store.denied.filter((d) => d.at > day).length ? [{ tone: "amber" as const, title: `${store.denied.filter((d) => d.at > day).length} intentos sin permiso en las últimas 24 h`, detail: "Bloqueados y registrados", tab: "documentos" as Tab }] : []),
    ...(mustChange.length ? [{ tone: "info" as const, title: `${mustChange.length} usuarios con contraseña temporal`, detail: "Deben cambiarla en el primer ingreso", tab: "usuarios" as Tab }] : []),
  ];
  return (
    <>
      <div className="sec-kpis">
        <Kpi icon={<Users size={16} />} label="Usuarios" value={`${users.filter((u) => u.active).length} / ${users.length}`} sub="activos / total (este navegador)" />
        <Kpi icon={<KeyRound size={16} />} label="Verificación en dos pasos" value={`${users.filter((u) => u.totp).length} / ${users.length}`} sub="usuarios con TOTP" tone={adminsNo2fa.length ? "warn" : "good"} />
        <Kpi icon={<MonitorSmartphone size={16} />} label="Sesiones activas" value={String(active.length)} sub={`se cierran tras ${store.settings.idleMinutes} min sin actividad`} />
        <Kpi icon={<LogIn size={16} />} label="Ingresos fallidos (24 h)" value={String(failed24.length)} sub={`bloqueo de ${store.settings.lockMinutes} min tras ${store.settings.lockAfter} errores`} tone={failed24.length ? "warn" : undefined} />
        <Kpi icon={<FileLock2 size={16} />} label="Accesos a documentos (24 h)" value={String(docs24.length)} sub={`${docs24.filter((d) => d.action === "denied").length} bloqueados`} />
        <Kpi icon={<CircleSlash size={16} />} label="Cuentas bloqueadas" value={String(locked.length)} sub="bloqueo temporal" tone={locked.length ? "bad" : undefined} />
      </div>
      <div className="sec-grid">
        <Panel title="Alertas de seguridad" subtitle="Calculadas al instante con los registros">
          <ul className="sec-alerts">
            {alerts.map((a) => (
              <li key={a.title} className={a.tone}>
                <span><b>{a.title}</b><small>{a.detail}</small></span>
                {a.tab && <button className="btn small" onClick={() => go(a.tab!)}>Ver</button>}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Estado de los controles" subtitle="Qué funciona y dónde funciona">
          <ul className="sec-checks">
            {CHECKS.map(([label, st, where]) => (
              <li key={label}>
                <span>{label}</span>
                {st === "demo" ? <Badge tone="amber">{where}</Badge> : <Badge tone="red">{where}</Badge>}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <Panel title="Propiedad de los datos después de la entrega" subtitle="Compromiso de la versión real">
        <ul className="cu-rules">
          <li>La base de datos, el almacenamiento de archivos y el hosting se crean en cuentas a nombre de Grupo Capitel Urbano.</li>
          <li>El desarrollador no conserva cuentas de administrador, accesos ocultos, contraseñas maestras ni claves guardadas.</li>
          <li>Durante el soporte, el acceso técnico se otorga con un usuario temporal creado por la empresa y queda en el registro de auditoría; la empresa lo puede revocar en cualquier momento.</li>
          <li>Al finalizar la entrega se rotan las claves de servicio y se transfiere la titularidad de dominio, repositorio y proyecto en la nube.</li>
        </ul>
      </Panel>
    </>
  );
}

const CHECKS: [string, "demo" | "none", string][] = [
  ["Ingreso con usuario / correo y contraseña", "demo", "En el navegador"],
  ["Resumen de contraseña (PBKDF2-SHA256 con sal)", "demo", "En el navegador"],
  ["Bloqueo por intentos fallidos", "demo", "En el navegador"],
  ["Cierre de sesión por inactividad y vencimiento", "demo", "En el navegador"],
  ["Verificación en dos pasos (TOTP)", "demo", "En el navegador"],
  ["Permisos por rol, módulo y proyecto", "demo", "En el navegador"],
  ["Reautenticación para documentos sensibles", "demo", "En el navegador"],
  ["Registro de accesos y operaciones", "demo", "En el navegador"],
  ["Autenticación en servidor (Firebase Authentication)", "none", "Necesario en producción"],
  ["Base de datos con reglas de seguridad (Firestore)", "none", "Necesario en producción"],
  ["Archivos en almacenamiento seguro (Cloud Storage)", "none", "Necesario en producción"],
  ["Respaldo automático en servidor", "none", "Necesario en producción"],
];

function Kpi({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: string; sub: string; tone?: "good" | "warn" | "bad" }) {
  return (
    <section className={`sec-kpi ${tone ?? ""}`}>
      <span>{icon} {label}</span>
      <b>{value}</b>
      <small>{sub}</small>
    </section>
  );
}

function UsersTab({ admin }: { admin: boolean }) {
  const auth = useAuth();
  const { notify } = useApp();
  const [sel, setSel] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [shown, setShown] = useState<{ user: string; password: string } | null>(null);
  const now = Date.now();
  const selected = auth.store.users.find((u) => u.id === sel) ?? null;
  const reset = async (u: User) => {
    const p = generatePassword();
    const m = await auth.resetPassword(u.id, p);
    if (m) return notify(m);
    setShown({ user: u.username, password: p });
    notify(`Contraseña temporal generada para ${u.username}.`);
  };
  return (
    <>
      {shown && (
        <p className="sec-info" role="status">
          Contraseña temporal de <b>{shown.user}</b> (se muestra solo ahora): <code>{shown.password}</code>
          <button className="btn small" onClick={() => setShown(null)}>Ocultar</button>
        </p>
      )}
      <Panel
        title="Usuarios"
        subtitle="Usuarios de demostración de este navegador · las contraseñas se guardan solo como resumen con sal"
        action={admin && <button className="btn primary" onClick={() => setCreating(!creating)}><UserPlus size={15} /> Agregar usuario</button>}
      >
        {creating && admin && <CreateUser onDone={(user, password) => { setCreating(false); setShown({ user, password }); }} />}
        <div className="table-wrap">
          <table className="sec-table">
            <thead>
              <tr><th>Usuario</th><th>Rol</th><th>Proyectos</th><th>Estado</th><th>2 pasos</th><th>Último ingreso</th><th /></tr>
            </thead>
            <tbody>
              {auth.store.users.map((u) => {
                const locked = u.lockedUntil && u.lockedUntil > now;
                return (
                  <tr key={u.id} className={sel === u.id ? "open" : ""}>
                    <td><b>{u.name}</b><small>{u.username} · {u.email}</small></td>
                    <td>
                      {admin ? (
                        <select value={u.role} aria-label={`Rol de ${u.username}`} onChange={(e) => { const m = auth.updateUser(u.id, { role: e.target.value as RoleId, overrides: undefined, flagOverrides: undefined }); notify(m ?? `Rol de ${u.username} actualizado.`); }}>
                          {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                        </select>
                      ) : roleLabel(u.role)}
                      {(u.overrides || u.flagOverrides) && <small>Permisos personalizados</small>}
                    </td>
                    <td>{u.projects?.length ? u.projects.map((p) => projects.find((x) => x.id === p)?.name ?? p).join(", ") : "Todos"}</td>
                    <td>
                      <Badge tone={!u.active ? "neutral" : locked ? "red" : "green"}>{!u.active ? "Desactivado" : locked ? "Bloqueado" : "Activo"}</Badge>
                      {u.mustChange && <small>Contraseña temporal</small>}
                    </td>
                    <td>{u.totp ? <Badge tone="green">Activa</Badge> : <Badge tone="neutral">No</Badge>}</td>
                    <td>{dt(u.lastLogin)}</td>
                    <td className="sec-row-actions">
                      <button className="btn small" onClick={() => setSel(sel === u.id ? null : u.id)}>Permisos</button>
                      {admin && (
                        <>
                          {locked && <button className="btn small" onClick={() => notify(auth.unlockUser(u.id) ?? "Bloqueo quitado.")}><LockOpen size={13} /> Desbloquear</button>}
                          <button className="btn small" onClick={() => reset(u)}>Restablecer contraseña</button>
                          {u.totp && <button className="btn small" onClick={() => notify(auth.disableTotp(u.id) ?? "Verificación en dos pasos desactivada.")}>Quitar 2 pasos</button>}
                          {u.id !== auth.user?.id && (
                            <button className="btn small" onClick={() => notify(auth.updateUser(u.id, { active: !u.active }) ?? (u.active ? "Cuenta desactivada." : "Cuenta activada."))}>
                              {u.active ? "Desactivar" : "Activar"}
                            </button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      {selected && <PermissionEditor user={selected} admin={admin} />}
      <Panel title="Permisos por rol" subtitle="Edita = puede registrar operaciones · Ve = solo lectura · — = sin acceso. Los roles finales los define la empresa.">
        <div className="table-wrap">
          <table className="sec-table sec-matrix">
            <thead>
              <tr><th>Módulo</th>{ROLES.map((r) => <th key={r.id}>{r.label}</th>)}</tr>
            </thead>
            <tbody>
              {MODULES.filter((m) => m.id !== "kat").map((m) => (
                <tr key={m.id}>
                  <td>{m.label}</td>
                  {ROLES.map((r) => <td key={r.id}><LevelBadge l={ROLE_DEFAULTS[r.id].modules[m.id]} /></td>)}
                </tr>
              ))}
              {FLAG_LABELS.map(([k, label]) => (
                <tr key={k} className="flag">
                  <td>{label}</td>
                  {ROLES.map((r) => <td key={r.id}>{ROLE_DEFAULTS[r.id].flags[k] ? "✓" : "—"}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}
const LevelBadge = ({ l }: { l: Level }) => (l === "edit" ? <Badge tone="green">Edita</Badge> : l === "view" ? <Badge tone="info">Ve</Badge> : <span className="muted">—</span>);

function CreateUser({ onDone }: { onDone: (username: string, password: string) => void }) {
  const auth = useAuth();
  const { notify } = useApp();
  const [f, setF] = useState({ name: "", username: "", email: "", role: "sales" as RoleId, project: "" });
  return (
    <form
      className="sec-inline"
      onSubmit={async (e) => {
        e.preventDefault();
        const p = generatePassword();
        const m = await auth.createUser({ name: f.name, username: f.username, email: f.email, role: f.role, password: p, projects: f.project ? [f.project] : undefined });
        if (m) return notify(m);
        notify(`Usuario ${f.username} creado.`);
        onDone(f.username, p);
      }}
    >
      <label>Nombre y apellido<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
      <label>Usuario<input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} required /></label>
      <label>Correo electrónico<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></label>
      <label>Rol
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as RoleId })}>
          {ROLES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </label>
      <label>Acceso a proyectos
        <select value={f.project} onChange={(e) => setF({ ...f, project: e.target.value })}>
          <option value="">Todos los proyectos</option>
          {projects.map((p) => <option key={p.id} value={p.id}>Solo {p.name}</option>)}
        </select>
      </label>
      <button className="btn primary" type="submit">Crear (se genera una contraseña temporal)</button>
      <small className="muted">Ingrese solo datos ficticios. La contraseña temporal se muestra una vez y debe cambiarse en el primer ingreso.</small>
    </form>
  );
}

function PermissionEditor({ user, admin }: { user: User; admin: boolean }) {
  const auth = useAuth();
  const { notify } = useApp();
  const eff = effectivePermissions(user);
  const base = ROLE_DEFAULTS[user.role];
  const setLevel = (m: ModuleId, l: Level) => {
    const o = { ...(user.overrides ?? {}) };
    if (base.modules[m] === l) delete o[m];
    else o[m] = l;
    notify(auth.updateUser(user.id, { overrides: Object.keys(o).length ? o : undefined }) ?? "Permiso actualizado.");
  };
  const setFlag = (k: keyof Flags, v: boolean) => {
    const o = { ...(user.flagOverrides ?? {}) };
    if (base.flags[k] === v) delete o[k];
    else o[k] = v;
    notify(auth.updateUser(user.id, { flagOverrides: Object.keys(o).length ? o : undefined }) ?? "Permiso actualizado.");
  };
  const toggleProject = (id: string, on: boolean) => {
    const cur = new Set(user.projects ?? []);
    if (on) cur.add(id);
    else cur.delete(id);
    notify(auth.updateUser(user.id, { projects: cur.size ? [...cur] : undefined }) ?? "Acceso a proyectos actualizado.");
  };
  return (
    <Panel
      title={`${user.name} · permisos`}
      subtitle={`Base: rol ${roleLabel(user.role)}; los campos cambiados son personales`}
      action={admin && (user.overrides || user.flagOverrides) && (
        <button className="btn small" onClick={() => notify(auth.updateUser(user.id, { overrides: undefined, flagOverrides: undefined }) ?? "Se volvió a los permisos del rol.")}>Volver a los permisos del rol</button>
      )}
    >
      <h3 className="subheading">Módulos</h3>
      <div className="sec-perm-grid">
        {MODULES.filter((m) => m.id !== "kat").map((m) => (
          <label key={m.id} className={user.overrides?.[m.id] ? "changed" : ""}>
            <span>{m.label}</span>
            <select disabled={!admin} value={eff.modules[m.id]} onChange={(e) => setLevel(m.id, e.target.value as Level)}>
              <option value="none">Sin acceso</option>
              <option value="view">Ve</option>
              <option value="edit">Edita</option>
            </select>
          </label>
        ))}
      </div>
      <h3 className="subheading">Información sensible</h3>
      <div className="sec-flags">
        {FLAG_LABELS.map(([k, label]) => (
          <label key={k} className={user.flagOverrides?.[k] !== undefined ? "changed" : ""}>
            <input type="checkbox" disabled={!admin || (k === "manageUsers" && user.id === auth.user?.id)} checked={eff.flags[k]} onChange={(e) => setFlag(k, e.target.checked)} /> {label}
          </label>
        ))}
      </div>
      <h3 className="subheading">Proyectos</h3>
      <div className="sec-flags">
        {projects.map((p) => (
          <label key={p.id} className={user.projects?.length ? "changed" : ""}>
            <input type="checkbox" disabled={!admin} checked={!user.projects?.length || user.projects.includes(p.id)} onChange={(e) => toggleProject(p.id, e.target.checked)} /> {p.name}
          </label>
        ))}
        <small className="muted">Sin selección = acceso a todos los proyectos, incluidos los que se agreguen en el futuro.</small>
      </div>
      <p className="muted">
        DEMO: los permisos se aplican en el menú, las pantallas, las operaciones y los documentos dentro del navegador. En producción cada
        solicitud se valida en el servidor con la misma tabla de permisos (reglas de Firestore y funciones del servidor); ocultar el menú no es seguridad.
      </p>
    </Panel>
  );
}

function SessionsTab({ admin }: { admin: boolean }) {
  const auth = useAuth();
  const now = Date.now();
  const name = (id: string) => auth.store.users.find((u) => u.id === id)?.username ?? id;
  const rows = auth.store.sessions.slice(0, 40);
  return (
    <Panel title="Sesiones" subtitle="Solo se ven las sesiones abiertas en este navegador (demo estática; no hay lista central de sesiones)">
      <div className="table-wrap">
        <table className="sec-table">
          <thead><tr><th>Usuario</th><th>Inicio</th><th>Última actividad</th><th>Estado</th><th /></tr></thead>
          <tbody>
            {rows.map((s) => {
              const exp = sessionExpired(s, auth.store.settings, now);
              const live = !s.endedAt && !exp;
              return (
                <tr key={s.sid}>
                  <td><b>{name(s.userId)}</b><small>{s.sid}{s.sid === auth.session?.sid ? " · esta sesión" : ""}</small></td>
                  <td>{dt(s.startedAt)}</td>
                  <td>{dt(s.lastActive)}</td>
                  <td>{live ? <Badge tone="green">Activa</Badge> : <Badge tone="neutral">{s.endReason ?? "Vencida"}</Badge>}</td>
                  <td>{live && (admin || s.userId === auth.user?.id) && <button className="btn small" onClick={() => auth.endSession(s.sid)}>Cerrar</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function LoginsTab() {
  const { store } = useAuth();
  const [only, setOnly] = useState<"all" | "fail">("all");
  const rows = store.logins.filter((l) => only === "all" || !l.ok).slice(0, 150);
  return (
    <Panel
      title="Registro de ingresos"
      subtitle={`${store.logins.length} registros · los intentos fallidos no revelan si el usuario existe`}
      action={
        <div className="sec-seg">
          <button className={only === "all" ? "on" : ""} onClick={() => setOnly("all")}>Todos</button>
          <button className={only === "fail" ? "on" : ""} onClick={() => setOnly("fail")}>Fallidos ({store.logins.filter((l) => !l.ok).length})</button>
        </div>
      }
    >
      <div className="table-wrap">
        <table className="sec-table">
          <thead><tr><th>Fecha y hora</th><th>Usuario ingresado</th><th>Resultado</th><th>Detalle</th></tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id}>
                <td>{dt(l.at)}</td>
                <td>{l.username}</td>
                <td>{l.ok ? <Badge tone="green">Correcto</Badge> : <Badge tone="red">Fallido</Badge>}</td>
                <td>{l.reason}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="muted">Sin registros.</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

const FIN = /REC-|PEX-|CER-|OC-|GTO-|GDO-|cobro|pago|anticipo|firmad|anulad|compens|gasto|contrato|cesión|vencimiento|eliminad|archiv|expensa/i;
function FinancialTab() {
  const { state } = useApp();
  const rows = useMemo(() => state.audit.filter((a) => FIN.test(`${a.entity} ${a.message}`)), [state.audit]);
  return (
    <Panel title="Cambios financieros críticos" subtitle="Cobros, pagos, contratos, anulaciones, compensaciones, gastos y expensas · con el usuario que operó">
      <div className="table-wrap">
        <table className="sec-table">
          <thead><tr><th>Fecha</th><th>Registro</th><th>Cambio</th><th>Usuario</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td>{a.time}</td>
                <td><code>{a.entity}</code></td>
                <td>{a.message}</td>
                <td>{a.user ?? <span className="muted">Registro de ejemplo (anterior a la sesión)</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">Los registros se guardan en este navegador y se limitan a las últimas 100 operaciones. En producción se usa un registro de auditoría en el servidor que no se puede modificar.</p>
    </Panel>
  );
}

const ACTION_LABEL: Record<string, [string, string]> = {
  view: ["Consulta", "info"],
  download: ["Descarga / impresión", "amber"],
  denied: ["Bloqueado", "red"],
  reauth: ["Reautenticado", "green"],
  "reauth-failed": ["Verificación fallida", "red"],
};
function DocsTab() {
  const { store } = useAuth();
  return (
    <>
      <Panel title="Accesos a documentos sensibles" subtitle="Contratos, estados de cuenta, recibos, informes, archivos, datos personales y exportaciones CSV">
        <div className="table-wrap">
          <table className="sec-table">
            <thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Documento</th><th>Tipo</th><th>Acción</th><th>Detalle</th></tr></thead>
            <tbody>
              {store.docs.slice(0, 150).map((d) => (
                <tr key={d.id}>
                  <td>{dt(d.at)}</td>
                  <td>{d.user}</td>
                  <td>{d.doc}</td>
                  <td>{d.kind}</td>
                  <td><Badge tone={ACTION_LABEL[d.action][1]}>{ACTION_LABEL[d.action][0]}</Badge></td>
                  <td>{d.detail ?? ""}</td>
                </tr>
              ))}
              {!store.docs.length && <tr><td colSpan={6} className="muted">Todavía no hay accesos a documentos sensibles.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Intentos sin permiso" subtitle="Pantallas y operaciones bloqueadas">
        <div className="table-wrap">
          <table className="sec-table">
            <thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Intento</th></tr></thead>
            <tbody>
              {store.denied.slice(0, 100).map((d) => (
                <tr key={d.id}><td>{dt(d.at)}</td><td>{d.user}</td><td>{d.what}</td></tr>
              ))}
              {!store.denied.length && <tr><td colSpan={3} className="muted">No hay intentos bloqueados.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

function BackupTab() {
  return (
    <>
      <p className="sec-info">
        Estos respaldos corresponden solo a los registros de demostración de este navegador (respaldo manual en JSON y restauración).
        <b> No hay</b> respaldo central, automático ni cifrado en servidor; en producción se programan respaldos diarios de Firestore,
        retención con versiones y pruebas periódicas de restauración, en la cuenta de la empresa.
      </p>
      <Backups />
    </>
  );
}

function SettingsTab({ admin }: { admin: boolean }) {
  const auth = useAuth();
  const { notify } = useApp();
  const st = auth.store.settings;
  const [f, setF] = useState({ idleMinutes: st.idleMinutes, lockAfter: st.lockAfter, lockMinutes: st.lockMinutes, reauthMinutes: st.reauthMinutes });
  const [pw, setPw] = useState({ cur: "", next: "", again: "" });
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  return (
    <div className="sec-grid">
      <Panel title="Mi cuenta" subtitle={`${auth.user?.name} · ${auth.user && roleLabel(auth.user.role)}`}>
        <form
          className="sec-inline"
          onSubmit={async (e) => {
            e.preventDefault();
            if (pw.next !== pw.again) return notify("Las contraseñas nuevas no coinciden.");
            const m = await auth.changeOwnPassword(pw.cur, pw.next);
            notify(m ?? "Contraseña cambiada.");
            if (!m) setPw({ cur: "", next: "", again: "" });
          }}
        >
          <label>Contraseña actual<input type="password" value={pw.cur} onChange={(e) => setPw({ ...pw, cur: e.target.value })} autoComplete="current-password" required /></label>
          <label>Nueva contraseña<input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required /></label>
          <label>Repita la nueva contraseña<input type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} autoComplete="new-password" required /></label>
          <button className="btn primary" type="submit">Cambiar contraseña</button>
        </form>
        <div className="sec-totp">
          <h3><KeyRound size={16} /> Verificación en dos pasos (TOTP)</h3>
          {auth.user?.totp ? (
            <>
              <p><Badge tone="green">Activa</Badge> Se pide el código al ingresar y al abrir documentos sensibles.</p>
              <button className="btn small" onClick={() => notify(auth.disableTotp(auth.user!.id) ?? "Verificación en dos pasos desactivada.")}>Desactivar</button>
            </>
          ) : secret ? (
            <form
              className="sec-inline"
              onSubmit={async (e) => {
                e.preventDefault();
                const m = await auth.enableTotp(secret, code);
                notify(m ?? "Verificación en dos pasos activada.");
                if (!m) {
                  setSecret("");
                  setCode("");
                }
              }}
            >
              <p>Agregue esta clave a su aplicación de verificación (tipo: basada en tiempo) y escriba el código de 6 dígitos que genera.</p>
              <code className="sec-secret">{secret.match(/.{1,4}/g)?.join(" ")}</code>
              <small className="muted sec-uri">{otpauthUri(secret, auth.user?.username ?? "")}</small>
              <label>Código de verificación<input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required /></label>
              <button className="btn primary" type="submit">Activar</button>
              <button className="btn" type="button" onClick={() => setSecret("")}>Cancelar</button>
            </form>
          ) : (
            <>
              <p className="muted">Desactivada. DEMO: la clave secreta se guarda en este navegador; en producción se guarda cifrada en el servidor.</p>
              <button className="btn" onClick={() => setSecret(newTotpSecret())}>Comenzar activación</button>
            </>
          )}
        </div>
      </Panel>
      <Panel title="Reglas de sesión e ingreso" subtitle={admin ? "Las modifica el administrador general" : "Solo lectura"}>
        <form
          className="sec-inline"
          onSubmit={(e) => {
            e.preventDefault();
            notify(auth.updateSettings(f) ?? "Configuración de seguridad guardada.");
          }}
        >
          <label>Cierre por inactividad (min)<input type="number" min={2} max={120} value={f.idleMinutes} onChange={(e) => setF({ ...f, idleMinutes: Number(e.target.value) })} disabled={!admin} /></label>
          <label>Intentos fallidos antes del bloqueo<input type="number" min={3} max={10} value={f.lockAfter} onChange={(e) => setF({ ...f, lockAfter: Number(e.target.value) })} disabled={!admin} /></label>
          <label>Duración del bloqueo (min)<input type="number" min={1} max={120} value={f.lockMinutes} onChange={(e) => setF({ ...f, lockMinutes: Number(e.target.value) })} disabled={!admin} /></label>
          <label>Validez de la reautenticación (min)<input type="number" min={1} max={60} value={f.reauthMinutes} onChange={(e) => setF({ ...f, reauthMinutes: Number(e.target.value) })} disabled={!admin} /></label>
          {admin && <button className="btn primary" type="submit">Guardar</button>}
        </form>
        <p className="muted">Duración máxima de la sesión: {st.absoluteHours} horas. Regla de contraseña: 10+ caracteres, letras y números, sin el usuario ni secuencias fáciles.</p>
        {admin && <button className="btn small" onClick={() => { auth.clearLogs(); notify("Registros de ingresos y documentos borrados (demo)."); }}>Borrar registros de la demo</button>}
      </Panel>
    </div>
  );
}

const ARCH: [string, string, string, "partial" | "prod"][] = [
  ["Autenticación", "Contraseña verificada en el navegador con resumen PBKDF2; se puede saltear.", "Firebase Authentication (correo y contraseña, invitación del administrador, segundo factor por SMS o TOTP); tokens verificados en el servidor.", "partial"],
  ["Permisos por rol y proyecto", "Control de menú, pantallas, operaciones y documentos en el navegador.", "Firestore Security Rules + custom claims por rol y lista de proyectos; las operaciones financieras pasan por Cloud Functions que vuelven a verificar el permiso.", "partial"],
  ["Base de datos", "No hay: los registros viven en el localStorage del navegador.", "Cloud Firestore en un proyecto de Google Cloud a nombre de la empresa; región sudamericana (São Paulo); entornos de prueba y producción separados.", "prod"],
  ["Documentos sensibles", "Se generan en el navegador; reautenticación antes de abrirlos.", "Cloud Storage con reglas por rol, sin enlaces públicos, URLs firmadas de corta duración y registro de cada descarga.", "prod"],
  ["Registro de auditoría", "Ingresos, accesos a documentos, intentos bloqueados y operaciones financieras en el navegador.", "Colección de auditoría de solo escritura desde Cloud Functions (nadie la edita ni la borra), con fecha, usuario, dispositivo y cambio.", "partial"],
  ["Respaldos", "Respaldo manual en JSON (solo este navegador).", "Exportación programada diaria de Firestore y Storage a un bucket de la empresa, con retención y prueba de restauración.", "prod"],
  ["Notificaciones móviles", "Avisos dentro de la app y notificación local de prueba.", "Firebase Cloud Messaging (Web Push) + Cloud Scheduler que revisa vencimientos y envía avisos aunque la app esté cerrada; al tocar se abre el registro.", "prod"],
  ["HTTPS y encabezados", "Render sirve el sitio con HTTPS; encabezados noindex/nosniff.", "Firebase Hosting o Render con HTTPS, HSTS, CSP y X-Frame-Options; dominio de la empresa.", "partial"],
  ["Acceso del desarrollador", "No aplica (demo sin datos reales).", "Sin cuentas maestras ni accesos ocultos. El soporte usa un usuario temporal creado y revocable por la empresa, registrado en auditoría.", "prod"],
  ["Datos personales", "Todos los datos son ficticios.", "Política de privacidad y consentimiento según la normativa paraguaya de protección de datos vigente (a revisar con el asesor legal), retención y borrado, acceso mínimo necesario.", "prod"],
];
function ArchitectureTab() {
  return (
    <>
      <p className="sec-info">
        <b>Esta demo no es apta para datos reales de la empresa.</b> Sin servidor, los datos y los controles de seguridad están en el
        navegador del usuario. Para el uso real se implementa la siguiente infraestructura, en cuentas propiedad de Grupo Capitel Urbano.
      </p>
      <Panel title="Requisito · en esta demo · en producción" subtitle="“Parcial” = la lógica existe, pero sin servidor no brinda seguridad">
        <div className="table-wrap">
          <table className="sec-table sec-arch">
            <thead><tr><th>Requisito</th><th>En esta demo</th><th>En producción</th><th>Estado</th></tr></thead>
            <tbody>
              {ARCH.map(([k, demo, prod, st]) => (
                <tr key={k}>
                  <td><b>{k}</b></td>
                  <td>{demo}</td>
                  <td>{prod}</td>
                  <td>{st === "prod" ? <Badge tone="red">Requiere producción</Badge> : <Badge tone="amber">Parcial · navegador</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title="Plan de implementación" subtitle="Conservando las pantallas y los cálculos de esta demo">
        <ol className="sec-steps">
          <li><b>Proyecto en la nube de la empresa:</b> Firebase / Google Cloud creado con la cuenta de Grupo Capitel Urbano; el desarrollador recibe acceso temporal revocable.</li>
          <li><b>Datos:</b> Firestore con las mismas reglas de cálculo (saldos, planes de pago, expensas separadas); las pruebas automáticas actuales se ejecutan contra el servidor.</li>
          <li><b>Identidad:</b> Firebase Authentication con invitación, contraseña fuerte, segundo factor, bloqueo por intentos y cierre de sesiones remoto.</li>
          <li><b>Documentos:</b> Cloud Storage privado con URLs firmadas y registro de descargas.</li>
          <li><b>Notificaciones:</b> PWA instalable en Android e iPhone (iOS 16.4+ desde la pantalla de inicio) con Web Push vía Firebase Cloud Messaging y tareas programadas.</li>
          <li><b>Operación:</b> respaldos diarios con prueba de restauración, monitoreo, actualizaciones de seguridad y traspaso de titularidad al finalizar.</li>
        </ol>
        <p className="muted">Estos servicios tienen niveles gratuitos para el volumen de una empresa de este tamaño, pero pueden generar costos según el uso; en esta demo no se activó ningún servicio pago.</p>
      </Panel>
    </>
  );
}
