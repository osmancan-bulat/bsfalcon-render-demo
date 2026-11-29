import Workspace from "@/components/workspace";
import { notFound } from "next/navigation";
const sections = [
  "resumen",
  "luzzo",
  "proyecto",
  "proyectos",
  "unidades",
  "ventas",
  "clientes",
  "contratos",
  "cobros",
  "cuentas-corrientes",
  "caja",
  "presupuestos",
  "certificaciones",
  "compras",
  "proveedores",
  "avance-de-obra",
  "postventa",
  "impuestos",
  "vehiculos",
  "documentos",
  "expedientes",
  "vencimientos",
  "informes",
  "edificios",
  "notificaciones",
  "seguridad",
  "configuracion",
  "mi-cuenta",
];
export function generateStaticParams() {
  return sections.map((section) => ({ section }));
}
export default async function Page({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (!sections.includes(section)) notFound();
  return <Workspace section={section} />;
}
