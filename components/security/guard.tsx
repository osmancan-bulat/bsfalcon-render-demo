"use client";
// Protección de pantallas y sesión (DEMO · en el navegador). Sin sesión redirige al ingreso; en una pantalla sin
// permiso muestra el bloqueo en lugar del contenido y registra el intento en el Centro de seguridad.
import Link from "next/link";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ShieldX } from "lucide-react";
import { useAuth } from "./auth";
import { roleLabel, SECTION_MODULE, MODULES } from "@/lib/security";

/** Sin sesión, redirige al ingreso (con dirección de regreso). */
export function useSessionGuard() {
  const auth = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!auth.ready || auth.user) return;
    const r = location.pathname + location.search;
    router.replace(`/?r=${encodeURIComponent(r)}`);
  }, [auth.ready, auth.user, router]);
  return auth.ready && !!auth.user;
}

export function AccessDenied({ what, module }: { what: string; module?: string }) {
  const auth = useAuth();
  const logged = useRef("");
  useEffect(() => {
    if (logged.current === what) return;
    logged.current = what;
    auth.logDenied(what);
  }, [what]); // eslint-disable-line react-hooks/exhaustive-deps
  const mod = module ?? MODULES.find((m) => m.id === SECTION_MODULE[what])?.label;
  return (
    <section className="sec-denied" role="alert">
      <ShieldX size={34} />
      <h1>No tiene permiso para esta sección</h1>
      <p>
        El usuario {auth.user ? `${auth.user.name} · ${roleLabel(auth.user.role)}` : "sin sesión"} no tiene permiso de
        lectura{mod ? ` para “${mod}”` : ""}. El intento quedó registrado en el Centro de seguridad.
      </p>
      <p className="muted">Si necesita acceso, consulte al administrador general.</p>
      <Link className="btn primary" href="/resumen">Volver al panel general</Link>
    </section>
  );
}
