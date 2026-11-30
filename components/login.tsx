"use client";
// Ingreso: identidad de Grupo Capitel Urbano, usuario/correo + contraseña, mostrar/ocultar contraseña, verificación en
// dos pasos, mensajes de error controlados y cambio obligatorio de contraseña temporal. En el primer uso: alta del
// primer administrador (la contraseña la define el cliente; el código no trae contraseñas ni cuentas del desarrollador).
// Modo de presentación claramente etiquetado. Esta pantalla es una DEMO: la verificación se hace en el navegador.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  ChevronRight,
  Eye,
  EyeOff,
  HardHat,
  Info,
  KeyRound,
  Landmark,
  LogOut,
  RotateCcw,
  ScanEye,
  ShieldCheck,
  Tag,
  UserRound,
} from "lucide-react";
import { useApp } from "./enterprise/context";
import { isTourUser, useAuth } from "./security/auth";
import { generatePassword, passwordProblem, roleLabel, type RoleId } from "@/lib/security";

const SAMPLE_ROLES: { role: RoleId; username: string; name: string }[] = [
  { role: "architect", username: "direccion.tecnica", name: "Dirección técnica (ejemplo)" },
  { role: "finance", username: "finanzas", name: "Administración y Finanzas (ejemplo)" },
  { role: "sales", username: "ventas", name: "Ventas (ejemplo)" },
  { role: "buildings", username: "edificios", name: "Administración de edificios (ejemplo)" },
  { role: "viewer", username: "consulta", name: "Solo lectura (ejemplo)" },
];

/** Pantalla de inicio de cada rol cuando no se pidió una dirección concreta. */
const LANDING: Partial<Record<RoleId, string>> = { buildings: "/edificios" };

type View = "home" | "roles" | "signin" | "setup";

export default function Login() {
  useApp();
  const auth = useAuth();
  const router = useRouter();
  const [requested, setRequested] = useState<string | null>(null);
  const [view, setView] = useState<View>("home");
  const [go, setGo] = useState(false);
  const [created, setCreated] = useState<{ username: string; role: RoleId; password: string }[] | null>(null);
  useEffect(() => {
    const r = new URLSearchParams(location.search).get("r");
    if (r && r.startsWith("/") && !r.startsWith("//")) setRequested(r);
  }, []);
  const destination = (role?: RoleId) => requested ?? (role && LANDING[role]) ?? "/resumen";
  // Se navega cuando la sesión quedó lista (rol conocido y sin contraseña temporal pendiente).
  useEffect(() => {
    if (go && auth.user && !auth.user.mustChange) router.push(destination(auth.user.role));
  }, [go, auth.user]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = () => setGo(true);
  const hasAccounts = auth.store.users.some((u) => !isTourUser(u));
  const back = (
    <button type="button" className="cl-back" onClick={() => setView("home")}>
      <ArrowLeft size={16} /> Volver
    </button>
  );

  let body: React.ReactNode;
  if (!auth.ready) body = <p className="cl-lead">Preparando el ingreso…</p>;
  else if (created) body = <CreatedList created={created} onDone={done} />;
  else if (auth.user?.mustChange) body = <ChangePassword onDone={done} />;
  else if (go && auth.user) body = <p className="cl-lead">Abriendo el Centro de Gestión…</p>;
  else if (auth.user) body = <SignedIn onContinue={done} />;
  else if (auth.pendingTotp) body = <SecondFactor onDone={done} />;
  else if (!auth.tourAllowed) body = <SignIn onDone={done} />;
  else if (view === "roles") body = <>{back}<RolePicker onDone={done} /></>;
  else if (view === "signin") body = <>{back}<SignIn onDone={done} /></>;
  else if (view === "setup") body = <>{back}<Setup onDone={done} onCreated={setCreated} /></>;
  else body = <TourHome onDone={done} onView={setView} hasAccounts={hasAccounts} />;

  return (
    <main className="cl">
      <section className="cl-visual" aria-label="LUZZO · imagen oficial del proyecto">
        <img className="cl-photo" src="/images/capitel/fachada-hum-1.webp" alt="" aria-hidden />
        <div className="cl-shade" />
        <img className="cl-logo" src="/images/capitel/logo-light.png" alt="Grupo Capitel Urbano S.A." />
        <div className="cl-project">
          <img src="/images/capitel/luzzo-logo.png" alt="LUZZO" />
          <span>Barrio Boquerón · Ciudad del Este</span>
        </div>
        <small className="cl-credit">Imagen oficial del proyecto</small>
      </section>
      <section className="cl-panel">
        <div className="cl-card">
          <header className="cl-head">
            <div className="cl-kick-row">
              <span className="cl-kicker">Grupo Capitel Urbano</span>
              {auth.tourAllowed && !auth.user && <span className="cl-badge">Demostración</span>}
            </div>
            <h1>Centro de Gestión Integral</h1>
          </header>
          {body}
        </div>
        <footer className="cl-foot">
          <DemoNotice />
          {auth.ready && !auth.tourAllowed && !auth.user && process.env.NEXT_PUBLIC_CAPITEL_DEMO_LOGIN !== "1" && <DemoReset />}
          <p className="cl-legal">© Grupo Capitel Urbano S.A. · Ciudad del Este, Paraguay</p>
        </footer>
      </section>
    </main>
  );
}

/** Aviso de demostración: breve, con detalle desplegable. No presenta la demo como seguridad real. */
function DemoNotice() {
  return (
    <details className="cl-notice">
      <summary>
        <Info size={15} />
        <span>Versión de demostración con datos de ejemplo. No ingrese datos ni contraseñas reales.</span>
      </summary>
      <div>
        <p>
          En esta demo, usuarios, contraseñas y permisos se guardan solo en este navegador. Sirve para conocer el sistema,
          no protege información real.
        </p>
        <p>
          En la versión final el ingreso se valida en el servidor, los datos quedan en cuentas de la empresa y todas las
          facultades de administración — usuarios, roles y accesos — están bajo control del propietario. El desarrollador no
          conserva cuentas ni accesos.
        </p>
      </div>
    </details>
  );
}

/** Registros locales de esta demo: todos usan el prefijo "capitel-" en este sitio. */
const DEMO_PREFIX = "capitel-";
const RESET_ITEMS = [
  "Usuarios, contraseñas (su resumen), verificación en dos pasos e historial de ingresos",
  "Sesión abierta",
  "Cambios hechos en los datos de ejemplo (ventas, cobros, edificios, etc.) y sus respaldos locales",
  "Preferencias de vista: proyecto, moneda y espacio de trabajo",
];

/** Restablecer la demo: solo borra los registros locales de esta demo en este navegador, previa confirmación. */
function DemoReset() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const reset = () => {
    setBusy(true);
    for (const store of [localStorage, sessionStorage]) {
      try {
        Object.keys(store).filter((k) => k.startsWith(DEMO_PREFIX)).forEach((k) => store.removeItem(k));
      } catch {
        /* almacenamiento no disponible */
      }
    }
    location.replace("/");
  };
  if (!open)
    return (
      <button type="button" className="cl-reset-link" onClick={() => setOpen(true)}>
        <RotateCcw size={14} /> ¿Olvidó la contraseña de la demo? Restablecer la demo
      </button>
    );
  return (
    <div className="cl-reset" role="alertdialog" aria-labelledby="cl-reset-title" aria-describedby="cl-reset-desc">
      <h2 id="cl-reset-title"><RotateCcw size={16} /> Restablecer la demo en este navegador</h2>
      <p id="cl-reset-desc">Se borrarán solo los registros locales de esta demo guardados en este navegador:</p>
      <ul>
        {RESET_ITEMS.map((t) => <li key={t}>{t}</li>)}
      </ul>
      <p>La demo vuelve a su estado inicial con el modo de presentación. No afecta otros sitios ni otros dispositivos y no se puede deshacer.</p>
      <div className="cl-reset-actions">
        <button type="button" className="cl-reset-cancel" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
        <button type="button" className="cl-reset-ok" onClick={reset} disabled={busy}>{busy ? "Restableciendo…" : "Sí, restablecer"}</button>
      </div>
    </div>
  );
}

const ROLE_ICON: Record<RoleId, React.ReactNode> = {
  admin: <ShieldCheck size={18} />,
  architect: <HardHat size={18} />,
  finance: <Landmark size={18} />,
  sales: <Tag size={18} />,
  buildings: <Building2 size={18} />,
  viewer: <ScanEye size={18} />,
};

const OTHER_ROLES: { role: RoleId; title: string; detail: string }[] = [
  { role: "architect", title: "Arquitecto / Dirección técnica", detail: "Obra, certificados y presupuestos" },
  { role: "finance", title: "Administración y Finanzas", detail: "Cobranzas, caja e impuestos" },
  { role: "sales", title: "Ventas", detail: "Unidades, reservas y contratos" },
  { role: "buildings", title: "Administración de edificios", detail: "Expensas, mantenimiento y amenities" },
  { role: "viewer", title: "Solo lectura", detail: "Consulta sin operaciones" },
];

function useTour(onDone: () => void) {
  const auth = useAuth();
  const [busy, setBusy] = useState<RoleId | null>(null);
  const [err, setErr] = useState("");
  const start = async (role: RoleId) => {
    if (busy) return;
    setBusy(role);
    setErr("");
    const e = await auth.startTour(role);
    setBusy(null);
    if (e) setErr(e);
    else onDone();
  };
  return { busy, err, start };
}

/** Modo de presentación: en un navegador sin administrador, ingreso por rol sin contraseña. Así se indica. */
function TourHome({ onDone, onView, hasAccounts }: { onDone: () => void; onView: (v: View) => void; hasAccounts: boolean }) {
  const auth = useAuth();
  const { busy, err, start } = useTour(onDone);
  return (
    <div className="cl-body">
      {auth.notice && <p className="sec-info" role="status">{auth.notice}</p>}
      <p className="cl-lead">Recorra el sistema con datos de ejemplo de LUZZO: obra, ventas, cobranzas y edificios.</p>
      <button type="button" className="cl-primary" disabled={!!busy} onClick={() => start("admin")}>
        <span className="cl-primary-icon">{ROLE_ICON.admin}</span>
        <span className="cl-primary-text">
          <b>{busy === "admin" ? "Abriendo…" : "Ingresar como Propietario"}</b>
          <small>Administrador general</small>
        </span>
        <ArrowRight size={20} />
      </button>
      <button type="button" className="cl-secondary" onClick={() => onView("roles")}>
        Ver la demo con otro rol <ChevronRight size={16} />
      </button>
      {err && <p className="sec-error" role="alert">{err}</p>}
      <div className="cl-sep"><span>Acceso con cuenta</span></div>
      <div className="cl-links">
        {hasAccounts && (
          <button type="button" onClick={() => onView("signin")}>
            <UserRound size={16} /> Ingresar con usuario y contraseña
          </button>
        )}
        <button type="button" onClick={() => onView("setup")}>
          <KeyRound size={16} /> Crear la cuenta del administrador
        </button>
      </div>
      <p className="cl-note">Sin contraseña: este acceso es solo para presentación y se desactiva al crear la cuenta del administrador.</p>
    </div>
  );
}

function RolePicker({ onDone }: { onDone: () => void }) {
  const { busy, err, start } = useTour(onDone);
  return (
    <div className="cl-body">
      <h2>Elegir un rol</h2>
      <p className="cl-lead">Cada rol ve solo los módulos y acciones que le corresponden.</p>
      <ul className="cl-roles">
        {OTHER_ROLES.map((r) => (
          <li key={r.role}>
            <button type="button" disabled={!!busy} onClick={() => start(r.role)}>
              <span className="cl-role-icon">{ROLE_ICON[r.role]}</span>
              <span className="cl-role-text">
                <b>{r.title}</b>
                <small>{busy === r.role ? "Abriendo…" : r.detail}</small>
              </span>
              <ChevronRight size={18} />
            </button>
          </li>
        ))}
      </ul>
      {err && <p className="sec-error" role="alert">{err}</p>}
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete, id, label }: { value: string; onChange: (v: string) => void; autoComplete: string; id: string; label: string }) {
  const [show, setShow] = useState(false);
  return (
    <label className="sec-field" htmlFor={id}>
      {label}
      <span className="sec-pw">
        <input id={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"} aria-pressed={show}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    </label>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const auth = useAuth();
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="sec-form cl-body"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        setErr("");
        const r = await auth.login(id, pw);
        setBusy(false);
        setPw("");
        if (!r.ok) return setErr(r.message ?? "No se pudo iniciar sesión.");
        if (!r.needsTotp) onDone();
      }}
    >
      <h2>Iniciar sesión</h2>
      {auth.notice && !err && <p className="sec-info" role="status">{auth.notice}</p>}
      <label className="sec-field" htmlFor="login-id">
        Usuario o correo electrónico
        <span className="sec-input-icon">
          <UserRound size={16} />
          <input id="login-id" value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus required />
        </span>
      </label>
      <PasswordInput id="login-pw" label="Contraseña" value={pw} onChange={setPw} autoComplete="current-password" />
      {err && <p className="sec-error" role="alert">{err}</p>}
      <button className="cl-submit" type="submit" disabled={busy}>
        {busy ? "Verificando…" : "Ingresar"} <ArrowRight size={18} />
      </button>
      <p className="sec-help">¿Olvidó su contraseña? El administrador general le asigna una temporal desde el Centro de seguridad.</p>
    </form>
  );
}

function SecondFactor({ onDone }: { onDone: () => void }) {
  const auth = useAuth();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="sec-form cl-body"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        setBusy(true);
        const m = await auth.verifySecondFactor(code);
        setBusy(false);
        setCode("");
        if (m) return setErr(m);
        onDone();
      }}
    >
      <h2>Verificación en dos pasos</h2>
      <p className="cl-lead">Ingrese el código de 6 dígitos de su aplicación de autenticación.</p>
      <label className="sec-field" htmlFor="totp">
        Código de verificación
        <input
          id="totp"
          className="cl-otp"
          inputMode="numeric"
          maxLength={6}
          pattern="\d{6}"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          autoComplete="one-time-code"
          placeholder="000000"
          autoFocus
          required
        />
      </label>
      {err && <p className="sec-error" role="alert">{err}</p>}
      <button className="cl-submit" type="submit" disabled={busy || code.length !== 6}>
        {busy ? "Verificando…" : "Verificar"} <ArrowRight size={18} />
      </button>
      <button type="button" className="sec-link" onClick={auth.cancelSecondFactor}>
        <ArrowLeft size={14} /> Ingresar con otro usuario
      </button>
    </form>
  );
}

/** Cambio obligatorio de la contraseña temporal en el primer ingreso. */
function ChangePassword({ onDone }: { onDone: () => void }) {
  const auth = useAuth();
  const [cur, setCur] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const problem = pw ? passwordProblem(pw, auth.user?.username) : null;
  return (
    <form
      className="sec-form cl-body"
      onSubmit={async (e) => {
        e.preventDefault();
        if (pw !== pw2) return setErr("Las contraseñas no coinciden.");
        const m = await auth.changeOwnPassword(cur, pw);
        if (m) return setErr(m);
        onDone();
      }}
    >
      <h2>Defina su contraseña</h2>
      <p className="cl-lead"><b>{auth.user?.name}</b> · {auth.user ? roleLabel(auth.user.role) : ""}. Reemplace la contraseña temporal antes de continuar.</p>
      <PasswordInput id="cp-cur" label="Contraseña temporal" value={cur} onChange={setCur} autoComplete="current-password" />
      <PasswordInput id="cp-new" label="Nueva contraseña" value={pw} onChange={setPw} autoComplete="new-password" />
      <small className={problem ? "sec-hint" : "cl-hint"}>{problem ?? "Mínimo 10 caracteres, con letras y números."}</small>
      <PasswordInput id="cp-new2" label="Repita la nueva contraseña" value={pw2} onChange={setPw2} autoComplete="new-password" />
      {err && <p className="sec-error" role="alert">{err}</p>}
      <button className="cl-submit" type="submit">Guardar y continuar <ArrowRight size={18} /></button>
      <button type="button" className="sec-link" onClick={() => auth.logout("Sesión cerrada.")}><LogOut size={14} /> Cerrar sesión</button>
    </form>
  );
}

function SignedIn({ onContinue }: { onContinue: () => void }) {
  const auth = useAuth();
  return (
    <div className="sec-form cl-body">
      <h2>Sesión iniciada</h2>
      <p className="cl-lead">
        <b>{auth.user!.name}</b> · {roleLabel(auth.user!.role)}
      </p>
      <button type="button" className="cl-submit" onClick={onContinue}>
        Continuar al Centro de Gestión <ArrowRight size={18} />
      </button>
      <button type="button" className="sec-link" onClick={() => auth.logout("Sesión cerrada.")}>
        <LogOut size={14} /> Cerrar sesión
      </button>
    </div>
  );
}

function CreatedList({ created, onDone }: { created: { username: string; role: RoleId; password: string }[]; onDone: () => void }) {
  return (
    <div className="sec-form cl-body">
      <h2>Usuarios de ejemplo creados</h2>
      <p className="cl-lead">
        Contraseñas temporales generadas al azar. Se muestran <b>solo ahora</b>; cada usuario la cambia en su primer ingreso.
      </p>
      <ul className="cl-cred">
        {created.map((c) => (
          <li key={c.username}>
            <span>
              <b>{c.username}</b>
              <small>{roleLabel(c.role)}</small>
            </span>
            <code aria-label={`Contraseña temporal de ${c.username}`}>{c.password}</code>
          </li>
        ))}
      </ul>
      <button className="cl-submit" type="button" onClick={onDone}>
        Ir al Centro de Gestión <ArrowRight size={18} />
      </button>
    </div>
  );
}

function Setup({ onDone, onCreated }: { onDone: () => void; onCreated: (c: { username: string; role: RoleId; password: string }[]) => void }) {
  const auth = useAuth();
  const [f, setF] = useState({ name: "", username: "", email: "", pw: "", pw2: "" });
  const [samples, setSamples] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const problem = f.pw ? passwordProblem(f.pw, f.username) : null;
  return (
    <form
      className="sec-form cl-body"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (f.pw !== f.pw2) return setErr("Las contraseñas no coinciden.");
        setBusy(true);
        const list = samples ? SAMPLE_ROLES.map((x) => ({ ...x, password: generatePassword() })) : [];
        const m = await auth.setupAdmin({ name: f.name, username: f.username, email: f.email, password: f.pw }, list);
        setBusy(false);
        if (m) return setErr(m);
        if (list.length) onCreated(list.map((x) => ({ username: x.username, role: x.role, password: x.password })));
        else onDone();
      }}
    >
      <h2>Cuenta del administrador</h2>
      <p className="cl-lead">
        Cree la cuenta del <b>Propietario / Administrador general</b>. Usted define la contraseña; al crearla, el acceso de
        presentación se desactiva en este navegador.
      </p>
      <p className="cl-tip">Use datos de prueba y una contraseña nueva: no repita la de su correo ni la de otros servicios.</p>
      <label className="sec-field">Nombre y apellido<input value={f.name} onChange={set("name")} required autoComplete="name" /></label>
      <div className="sec-two">
        <label className="sec-field">Usuario<input value={f.username} onChange={set("username")} required autoComplete="username" autoCapitalize="none" spellCheck={false} placeholder="ej. direccion" /></label>
        <label className="sec-field">Correo electrónico<input type="email" value={f.email} onChange={set("email")} required autoComplete="email" placeholder="nombre@ejemplo.test" /></label>
      </div>
      <PasswordInput id="setup-pw" label="Contraseña" value={f.pw} onChange={(v) => setF({ ...f, pw: v })} autoComplete="new-password" />
      <small className={problem ? "sec-hint" : "cl-hint"}>{problem ?? "Mínimo 10 caracteres, con letras y números."}</small>
      <PasswordInput id="setup-pw2" label="Repita la contraseña" value={f.pw2} onChange={(v) => setF({ ...f, pw2: v })} autoComplete="new-password" />
      <label className="sec-check">
        <input type="checkbox" checked={samples} onChange={(e) => setSamples(e.target.checked)} />
        <span>Crear también 5 usuarios de ejemplo, uno por rol, para probar permisos.</span>
      </label>
      {err && <p className="sec-error" role="alert">{err}</p>}
      <button className="cl-submit" type="submit" disabled={busy}>
        {busy ? "Creando…" : "Crear cuenta e ingresar"} <ArrowRight size={18} />
      </button>
    </form>
  );
}
