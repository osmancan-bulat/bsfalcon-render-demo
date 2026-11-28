"use client";
// Ingreso: identidad de Grupo Capitel Urbano, usuario/correo + contraseña, mostrar/ocultar contraseña, verificación en
// dos pasos, mensajes de error controlados y cambio obligatorio de contraseña temporal. En el primer uso: alta del
// primer administrador (la contraseña la define el cliente; el código no trae contraseñas ni cuentas del desarrollador).
// Modo de presentación claramente etiquetado. Esta pantalla es una DEMO: la verificación se hace en el navegador.
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, KeyRound, LockKeyhole, LogOut, ShieldAlert, ShieldCheck, UserRound } from "lucide-react";
import { Logo } from "./enterprise/shared";
import { useApp } from "./enterprise/context";
import { useAuth } from "./security/auth";
import { generatePassword, passwordProblem, roleLabel, type RoleId } from "@/lib/security";

const SAMPLE_ROLES: { role: RoleId; username: string; name: string }[] = [
  { role: "architect", username: "direccion.tecnica", name: "Dirección técnica (ejemplo)" },
  { role: "finance", username: "finanzas", name: "Administración y Finanzas (ejemplo)" },
  { role: "sales", username: "ventas", name: "Ventas (ejemplo)" },
  { role: "buildings", username: "edificios", name: "Administración de edificios (ejemplo)" },
  { role: "viewer", username: "consulta", name: "Solo lectura (ejemplo)" },
];

export default function Login() {
  useApp();
  const auth = useAuth();
  const router = useRouter();
  const [target, setTarget] = useState("/resumen");
  const [created, setCreated] = useState<{ username: string; role: RoleId; password: string }[] | null>(null);
  useEffect(() => {
    const r = new URLSearchParams(location.search).get("r");
    if (r && r.startsWith("/") && !r.startsWith("//")) setTarget(r);
  }, []);
  return (
    <main className="login-v3 sec-login cu-login">
      <section className="lv-visual">
        <img className="lv-bg" src="/images/capitel/fachada-hum-1.webp" alt="" aria-hidden />
        <div className="lv-shade" />
        <div className="lv-brand">
          <Logo />
        </div>
        <div className="lv-story">
          <span className="eyebrow">GRUPO CAPITEL URBANO · CENTRO DE GESTIÓN INTEGRAL</span>
          <h1>
            Obra, ventas, cobranzas
            <br />
            y edificios en un solo lugar.
          </h1>
          <p>
            Desarrolladora y constructora · Administración de edificios. Proyectos, cuotas en USD y guaraníes, vencimientos,
            impuestos, vehículos y seguridad por roles. Ciudad del Este, Paraguay.
          </p>
          <ul className="lv-facts">
            <li><b>60</b><span>Departamentos LUZZO</span></li>
            <li><b>US$ · ₲</b><span>Monedas separadas</span></li>
            <li><b>2</b><span>Espacios de trabajo</span></li>
          </ul>
        </div>
        <img className="lv-luzzo" src="/images/capitel/luzzo-logo.png" alt="LUZZO" />
      </section>
      <section className="lv-form">
        <div className="lv-form-inner">
          <div className="product-logo">
            GRUPO CAPITEL URBANO<span>·</span>Centro de Gestión Integral
          </div>
          <span className="sec-demo-badge">
            <ShieldAlert size={14} /> INGRESO DE DEMOSTRACIÓN · verificación en el navegador
          </span>
          {!auth.ready ? (
            <p className="lv-lead">Cargando componentes de seguridad…</p>
          ) : created ? (
            <CreatedList created={created} onDone={() => router.push(target)} />
          ) : auth.user?.mustChange ? (
            <ChangePassword onDone={() => router.push(target)} />
          ) : auth.user ? (
            <SignedIn target={target} />
          ) : auth.tourAllowed ? (
            <>
              <Tour onDone={() => router.push(target)} />
              {auth.store.users.some((u) => !u.email.endsWith("@presentacion.test")) && (
                <details className="lv-setup">
                  <summary>Ingresar con usuario y contraseña</summary>
                  {auth.pendingTotp ? <SecondFactor onDone={() => router.push(target)} /> : <SignIn onDone={() => router.push(target)} />}
                </details>
              )}
              <details className="lv-setup">
                <summary>Crear el primer administrador (configuración inicial)</summary>
                <Setup onDone={() => router.push(target)} onCreated={setCreated} />
              </details>
            </>
          ) : auth.pendingTotp ? (
            <SecondFactor onDone={() => router.push(target)} />
          ) : (
            <SignIn onDone={() => router.push(target)} />
          )}
          <p className="lv-disclaimer">
            <LockKeyhole size={15} />
            <span>
              <b>Este ingreso es una DEMO.</b> Funciona en un sitio estático: el resumen de la contraseña, la sesión y los permisos
              se guardan solo en este navegador y alguien con conocimientos técnicos podría saltearlos. No cargue datos reales.
              La versión real usa autenticación y reglas en el servidor, con la base de datos bajo control de la empresa
              (Centro de seguridad › Arquitectura de producción). Personas, empresas y montos son de ejemplo.
            </span>
          </p>
        </div>
        <footer>Demostración preparada para Grupo Capitel Urbano S.A. · Ciudad del Este, Paraguay</footer>
      </section>
    </main>
  );
}

const TOUR_ROLES: { role: RoleId; title: string; detail: string }[] = [
  { role: "admin", title: "Propietario / Administrador general", detail: "Toda la empresa, usuarios y seguridad" },
  { role: "architect", title: "Arquitecto / Dirección técnica", detail: "Obra, certificados, presupuestos" },
  { role: "finance", title: "Administración y Finanzas", detail: "Cobranzas, caja, impuestos" },
  { role: "sales", title: "Ventas", detail: "Unidades, reservas, contratos" },
  { role: "buildings", title: "Administración de edificios", detail: "Expensas, mantenimiento, amenities" },
  { role: "viewer", title: "Solo lectura", detail: "Consulta sin operaciones" },
];

/** Modo de presentación: en un navegador sin configurar, ingreso por rol sin contraseña. No da seguridad y así se indica. */
function Tour({ onDone }: { onDone: () => void }) {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="lv-tour">
      <p className="lv-lead">
        <b>Modo de presentación.</b> Elija un rol y la demo se abre con datos de ejemplo. Este ingreso no usa contraseña y
        <b> no es autenticación real</b>: sirve solo para recorrer el producto. Se cierra cuando se crea el primer administrador.
      </p>
      <div className="lv-tour-roles">
        {TOUR_ROLES.map((t) => (
          <button
            key={t.role}
            type="button"
            className={t.role === "admin" ? "btn primary" : "btn"}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const e = await auth.startTour(t.role);
              setBusy(false);
              if (e) setErr(e);
              else onDone();
            }}
          >
            <b>{t.title}</b>
            <small>{t.detail}</small>
          </button>
        ))}
      </div>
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
      className="sec-form"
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
      <p className="lv-lead">Ingrese con el usuario o correo que le asignó el administrador.</p>
      {auth.notice && !err && <p className="sec-info" role="status">{auth.notice}</p>}
      <label className="sec-field" htmlFor="login-id">
        Usuario o correo electrónico
        <span className="sec-input-icon">
          <UserRound size={16} />
          <input id="login-id" value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" autoFocus required />
        </span>
      </label>
      <PasswordInput id="login-pw" label="Contraseña" value={pw} onChange={setPw} autoComplete="current-password" />
      {err && <p className="sec-error" role="alert">{err}</p>}
      <button className="lv-enter" type="submit" disabled={busy}>
        {busy ? "Verificando…" : "Ingresar"} <ArrowRight size={18} />
      </button>
      <p className="sec-help">¿Olvidó su contraseña? El administrador general le asigna una contraseña temporal desde el Centro de seguridad.</p>
    </form>
  );
}

function SecondFactor({ onDone }: { onDone: () => void }) {
  const auth = useAuth();
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  return (
    <form
      className="sec-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const m = await auth.verifySecondFactor(code);
        setCode("");
        if (m) return setErr(m);
        onDone();
      }}
    >
      <h2>Verificación en dos pasos</h2>
      <p className="lv-lead">Ingrese el código de 6 dígitos de su aplicación de verificación (Google Authenticator, Microsoft Authenticator, etc.).</p>
      <label className="sec-field" htmlFor="totp">
        Código de verificación
        <span className="sec-input-icon">
          <KeyRound size={16} />
          <input id="totp" inputMode="numeric" maxLength={6} pattern="\d{6}" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoComplete="one-time-code" autoFocus required />
        </span>
      </label>
      {err && <p className="sec-error" role="alert">{err}</p>}
      <button className="lv-enter" type="submit">
        Verificar <ArrowRight size={18} />
      </button>
      <button type="button" className="sec-link" onClick={auth.cancelSecondFactor}>
        Ingresar con otro usuario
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
      className="sec-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (pw !== pw2) return setErr("Las contraseñas no coinciden.");
        const m = await auth.changeOwnPassword(cur, pw);
        if (m) return setErr(m);
        onDone();
      }}
    >
      <h2><KeyRound size={20} /> Cambie su contraseña temporal</h2>
      <p className="lv-lead"><b>{auth.user?.name}</b> · {auth.user ? roleLabel(auth.user.role) : ""}. Por seguridad, defina una contraseña personal antes de continuar.</p>
      <PasswordInput id="cp-cur" label="Contraseña temporal" value={cur} onChange={setCur} autoComplete="current-password" />
      <PasswordInput id="cp-new" label="Nueva contraseña (10+ caracteres, letras y números)" value={pw} onChange={setPw} autoComplete="new-password" />
      {problem && <small className="sec-hint">{problem}</small>}
      <PasswordInput id="cp-new2" label="Repita la nueva contraseña" value={pw2} onChange={setPw2} autoComplete="new-password" />
      {err && <p className="sec-error" role="alert">{err}</p>}
      <button className="lv-enter" type="submit">Guardar y continuar <ArrowRight size={18} /></button>
      <button type="button" className="sec-link" onClick={() => auth.logout("Sesión cerrada.")}><LogOut size={14} /> Cerrar sesión</button>
    </form>
  );
}

function SignedIn({ target }: { target: string }) {
  const auth = useAuth();
  return (
    <div className="sec-form">
      <h2>Sesión iniciada</h2>
      <p className="lv-lead">
        <b>{auth.user!.name}</b> · {roleLabel(auth.user!.role)}
      </p>
      <Link href={target} className="lv-enter">
        Continuar al Centro de Gestión <ArrowRight size={18} />
      </Link>
      <button type="button" className="sec-link" onClick={() => auth.logout("Sesión cerrada.")}>
        <LogOut size={14} /> Cerrar sesión
      </button>
    </div>
  );
}

function CreatedList({ created, onDone }: { created: { username: string; role: RoleId; password: string }[]; onDone: () => void }) {
  return (
    <div className="sec-form">
      <h2>Usuarios de ejemplo por rol</h2>
      <p className="lv-lead">
        Las contraseñas se generaron al azar y se muestran <b>solo ahora</b>; en el navegador se guarda únicamente su resumen.
        Anótelas para probar los roles. En el primer ingreso cada usuario debe cambiarla.
      </p>
      <table className="sec-cred">
        <thead>
          <tr><th>Usuario</th><th>Rol</th><th>Contraseña temporal</th></tr>
        </thead>
        <tbody>
          {created.map((c) => (
            <tr key={c.username}><td>{c.username}</td><td>{roleLabel(c.role)}</td><td><code>{c.password}</code></td></tr>
          ))}
        </tbody>
      </table>
      <button className="lv-enter" type="button" onClick={onDone}>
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
      className="sec-form"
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
      <h2>
        <ShieldCheck size={20} /> Primer administrador
      </h2>
      <p className="lv-lead">
        Este navegador todavía no tiene usuarios. Cree la cuenta del <b>Propietario / Administrador general</b>. La contraseña la
        define usted; el código no incluye contraseñas ni cuentas del desarrollador. Al crearla, el modo de presentación se cierra.
      </p>
      <label className="sec-field">Nombre y apellido<input value={f.name} onChange={set("name")} required autoComplete="name" /></label>
      <div className="sec-two">
        <label className="sec-field">Usuario<input value={f.username} onChange={set("username")} required autoComplete="username" placeholder="ej. direccion" /></label>
        <label className="sec-field">Correo electrónico<input type="email" value={f.email} onChange={set("email")} required autoComplete="email" placeholder="nombre@ejemplo.test" /></label>
      </div>
      <PasswordInput id="setup-pw" label="Contraseña (10+ caracteres, letras y números)" value={f.pw} onChange={(v) => setF({ ...f, pw: v })} autoComplete="new-password" />
      {problem && <small className="sec-hint">{problem}</small>}
      <PasswordInput id="setup-pw2" label="Repita la contraseña" value={f.pw2} onChange={(v) => setF({ ...f, pw2: v })} autoComplete="new-password" />
      <label className="sec-check">
        <input type="checkbox" checked={samples} onChange={(e) => setSamples(e.target.checked)} /> Crear 5 usuarios de ejemplo para probar los roles
        (dirección técnica, finanzas, ventas, edificios y solo lectura; contraseñas aleatorias que se muestran una sola vez)
      </label>
      {err && <p className="sec-error" role="alert">{err}</p>}
      <button className="lv-enter" type="submit" disabled={busy}>
        {busy ? "Creando…" : "Crear administrador e ingresar"} <ArrowRight size={18} />
      </button>
    </form>
  );
}
