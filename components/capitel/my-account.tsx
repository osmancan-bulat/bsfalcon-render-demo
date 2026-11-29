"use client";
// Mi cuenta: datos del usuario, a qué puede acceder, cambio de contraseña, verificación en dos pasos y cierre de
// sesión. DEMO: todo se valida en este navegador; en producción lo gestiona Firebase Authentication.
import { useState } from "react";
import { KeyRound, LogOut, ShieldCheck, ShieldAlert, UserRound, Check } from "lucide-react";
import { useAuth, isTourUser } from "../security/auth";
import { MODULES, roleLabel, otpauthUri, newTotpSecret, passwordProblem } from "@/lib/security";
import { pname } from "@/lib/enterprise";
import { date } from "@/lib/data";
import { DEV_OPTIONS_ENABLED } from "@/lib/dev-config";
import { DevOptionsMount } from "../dev/dev-mount";

const LEVEL: Record<string, string> = { edit: "Ver y registrar", view: "Solo ver", none: "Sin acceso" };

export default function MyAccount() {
  const auth = useAuth();
  const u = auth.user!;
  const tour = isTourUser(u);
  const [pw, setPw] = useState({ cur: "", next: "", again: "" });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const problem = pw.next ? passwordProblem(pw.next, u.username) : null;
  const mods = MODULES.filter((m) => m.id !== "kat");
  return (
    <div className="ma">
      <header className="ma-head">
        <span className="ma-avatar" aria-hidden><UserRound size={26} /></span>
        <div>
          <h1>{u.name}</h1>
          <p>{roleLabel(u.role)} · {u.email}{auth.session ? ` · sesión iniciada ${date(new Date(auth.session.startedAt).toISOString().slice(0, 10))}` : ""}</p>
        </div>
        <button type="button" className="btn" onClick={() => auth.logout("Sesión cerrada.")}><LogOut size={15} /> Cerrar sesión</button>
      </header>
      <p className="ma-note"><ShieldAlert size={15} /> Demostración: usuario, contraseña y permisos se guardan en este navegador. En la versión real los gestiona el servidor y solo el propietario puede cambiar permisos.</p>

      {msg && <p className={msg.ok ? "sec-info" : "sec-error"} role="status">{msg.text}</p>}

      <div className="ma-grid">
        <section className="pg-panel">
          <header><div><h2><KeyRound size={16} /> Contraseña</h2><small>Cámbiela cuando quiera; la actual es obligatoria.</small></div></header>
          {tour ? (
            <p className="ma-muted">Este es un ingreso de presentación sin contraseña. Para usar contraseñas, cree la cuenta del administrador desde la pantalla de ingreso.</p>
          ) : (
            <form
              className="sec-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (pw.next !== pw.again) return setMsg({ ok: false, text: "Las contraseñas nuevas no coinciden." });
                const m = await auth.changeOwnPassword(pw.cur, pw.next);
                setMsg(m ? { ok: false, text: m } : { ok: true, text: "Contraseña cambiada." });
                if (!m) setPw({ cur: "", next: "", again: "" });
              }}
            >
              <label className="sec-field">Contraseña actual<input type="password" value={pw.cur} onChange={(e) => setPw({ ...pw, cur: e.target.value })} autoComplete="current-password" required /></label>
              <label className="sec-field">Nueva contraseña<input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" required /></label>
              <small className={problem ? "sec-hint" : "ma-muted"}>{problem ?? "Mínimo 10 caracteres, con letras y números."}</small>
              <label className="sec-field">Repita la nueva contraseña<input type="password" value={pw.again} onChange={(e) => setPw({ ...pw, again: e.target.value })} autoComplete="new-password" required /></label>
              <button className="btn primary" type="submit">Cambiar contraseña</button>
            </form>
          )}
        </section>

        <section className="pg-panel">
          <header><div><h2><ShieldCheck size={16} /> Verificación en dos pasos</h2><small>Código de 6 dígitos de una aplicación de autenticación.</small></div></header>
          {tour ? (
            <p className="ma-muted">No disponible en el ingreso de presentación.</p>
          ) : u.totp ? (
            <div className="sec-form">
              <p><b>Activa.</b> Se pide el código al ingresar y al abrir documentos sensibles.</p>
              <button type="button" className="btn" onClick={() => setMsg({ ok: true, text: auth.disableTotp(u.id) ?? "Verificación en dos pasos desactivada." })}>Desactivar</button>
            </div>
          ) : secret ? (
            <form
              className="sec-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const m = await auth.enableTotp(secret, code);
                setMsg(m ? { ok: false, text: m } : { ok: true, text: "Verificación en dos pasos activada." });
                if (!m) { setSecret(""); setCode(""); }
              }}
            >
              <p>Agregue esta clave en su aplicación (tipo: basada en tiempo) y escriba el código que genera.</p>
              <code className="sec-secret">{secret.match(/.{1,4}/g)?.join(" ")}</code>
              <small className="ma-muted ma-uri">{otpauthUri(secret, u.username)}</small>
              <label className="sec-field">Código de verificación<input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoComplete="one-time-code" required /></label>
              <div className="ma-row"><button className="btn primary" type="submit"><Check size={15} /> Activar</button><button className="btn" type="button" onClick={() => setSecret("")}>Cancelar</button></div>
            </form>
          ) : (
            <div className="sec-form">
              <p className="ma-muted">Desactivada.</p>
              <button type="button" className="btn" onClick={() => setSecret(newTotpSecret())}>Comenzar activación</button>
            </div>
          )}
        </section>

        <section className="pg-panel ma-wide">
          <header><div><h2>Mis permisos</h2><small>Los asigna el administrador general en Centro de seguridad › Usuarios y permisos.</small></div></header>
          <p className="ma-muted">Proyectos: {u.projects?.length ? u.projects.map(pname).join(", ") : "todos los proyectos"}</p>
          <ul className="ma-perms">
            {mods.map((m) => {
              const lv = auth.perms?.modules[m.id] ?? "none";
              return <li key={m.id} className={lv}><span>{m.label}</span><b>{LEVEL[lv]}</b></li>;
            })}
          </ul>
        </section>
      </div>
      {DEV_OPTIONS_ENABLED && <DevOptionsMount />}
    </div>
  );
}
