"use client";
// Control de documentos sensibles (DEMO · en el navegador): sesión → permiso del módulo → permiso de documentos
// sensibles → reautenticación → registro de la consulta. Imprimir/PDF depende del permiso de "descarga" y se registra.
// Nota: en el sitio estático el documento se genera en el navegador; en producción los documentos se sirven desde el
// servidor con control de permisos y enlaces firmados de corta duración (ver Centro de seguridad › Producción).
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LockKeyhole, ShieldX } from "lucide-react";
import PrintDocument from "../enterprise/print-document";
import { useAuth } from "./auth";
import { useApp } from "../enterprise/context";
import { quotesOf, adendasOf, paymentsOf, clientPortfolio } from "@/lib/enterprise";
import { useSessionGuard } from "./guard";
import type { ModuleId } from "@/lib/security";

const KINDS: Record<string, { label: string; module: ModuleId }> = {
  contrato: { label: "Contrato de compraventa", module: "satis" },
  cotizacion: { label: "Cotización", module: "satis" },
  adenda: { label: "Adenda de contrato", module: "satis" },
  cobro: { label: "Recibo de cobro", module: "tahsilat" },
  acta: { label: "Acta de entrega", module: "satis" },
  "estado-cliente": { label: "Estado de cuenta del cliente", module: "tahsilat" },
  plan: { label: "Plan de pagos", module: "satis" },
  estado: { label: "Estado de cuenta del cliente", module: "tahsilat" },
  recibo: { label: "Recibo de cobro", module: "tahsilat" },
  canje: { label: "Contrato de canje", module: "hakedis" },
  obra: { label: "Contrato de obra (contratista)", module: "hakedis" },
  informe: { label: "Informe financiero", module: "rapor" },
  direccion: { label: "Informe para la dirección", module: "rapor" },
  proyecto: { label: "Informe del proyecto", module: "rapor" },
};

export default function DocumentGate() {
  const auth = useAuth();
  const { state: app } = useApp();
  const signedIn = useSessionGuard();
  const [params, setParams] = useState<{ tur: string; id: string } | null>(null);
  const [state, setState] = useState<"checking" | "ok" | "denied" | "cancelled">("checking");
  const logged = useRef(false);
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setParams({ tur: q.get("tipo") ?? "", id: q.get("id") ?? q.get("project") ?? q.get("informe") ?? "" });
  }, []);
  const kind = params ? KINDS[params.tur] : undefined;
  const label = kind ? `${kind.label}${params?.id ? ` · ${params.id}` : ""}` : "Documento";
  useEffect(() => {
    if (!signedIn || !params || logged.current) return;
    logged.current = true;
    // Mismo alcance por proyecto que la pantalla y la búsqueda (enlace directo incluido).
    const proj =
      params.tur === "cotizacion" ? quotesOf(app).find((q) => q.id === params.id)?.project
      : params.tur === "adenda" ? adendasOf(app).find((a) => a.id === params.id)?.contractId.split("-")[0]
      : params.tur === "cobro" ? paymentsOf(app).find((x) => x.id === params.id)?.project
      : params.tur === "estado-cliente" ? clientPortfolio(app, params.id).contracts.find((k) => !auth.user?.projects?.length || !auth.user.projects.includes(k.project))?.project
      : ["contrato", "plan", "estado"].includes(params.tur) ? params.id.split("-")[0]
      : undefined;
    const outOfScope = !!proj && !!auth.user?.projects?.length && !auth.user.projects.includes(proj);
    // Cotización: permiso propio (no requiere documentos sensibles ni descarga general).
    const quoteOk = params.tur === "cotizacion" && !!auth.perms?.flags.quotes;
    if (!kind || outOfScope || !auth.can(kind.module, "view") || !(auth.perms?.flags.sensitiveDocs || quoteOk)) {
      auth.logDoc(label, params.tur, "denied", !kind ? "Tipo de documento desconocido" : "Sin permiso");
      setState("denied");
      return;
    }
    auth.requireReauth(label, params.tur).then((ok) => {
      if (!ok) {
        setState("cancelled");
        return;
      }
      auth.logDoc(label, params.tur, "view");
      setState("ok");
    });
  }, [signedIn, params]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!signedIn || !params || state === "checking")
    return <div className="doc-loading"><LockKeyhole size={16} /> Verificando el acceso…</div>;
  if (state !== "ok")
    return (
      <section className="sec-denied doc-denied" role="alert">
        <ShieldX size={34} />
        <h1>{state === "denied" ? "No tiene permiso para abrir este documento" : "La verificación no se completó"}</h1>
        <p>
          {state === "denied"
            ? "El acceso a documentos sensibles depende del rol y de los permisos del usuario. El intento quedó registrado en Centro de seguridad › Accesos a documentos."
            : "Un documento sensible no se abre sin reautenticación."}
        </p>
        <Link className="btn primary" href="/resumen">Volver al Centro de Gestión</Link>
      </section>
    );
  const canPrint = !!auth.perms?.flags.download || (params.tur === "cotizacion" && !!auth.perms?.flags.quotes);
  return (
    <div className={canPrint ? "" : "doc-noprint"} data-print-label={label}>
      <PrintDocument
        canPrint={canPrint}
        onPrint={() => {
          if (!canPrint) {
            auth.logDoc(label, params.tur, "denied", "Sin permiso de impresión o descarga");
            return false;
          }
          auth.logDoc(label, params.tur, "download", "Imprimir / PDF");
          return true;
        }}
      />
    </div>
  );
}
