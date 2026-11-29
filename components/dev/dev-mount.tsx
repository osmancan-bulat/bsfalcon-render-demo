"use client";
// Carga las herramientas de revisión SOLO en compilaciones con NEXT_PUBLIC_CAPITEL_DEV_OPTIONS=1. La condición se
// resuelve al compilar: en la demo publicada el import() desaparece y el diccionario turco no entra en el paquete.
import dynamic from "next/dynamic";

const Translator =
  process.env.NEXT_PUBLIC_CAPITEL_DEV_OPTIONS === "1" ? dynamic(() => import("./dom-translator"), { ssr: false }) : () => null;
const Options =
  process.env.NEXT_PUBLIC_CAPITEL_DEV_OPTIONS === "1" ? dynamic(() => import("./dev-options"), { ssr: false }) : () => null;

export function DevTranslatorMount() {
  return <Translator />;
}
export function DevOptionsMount() {
  return <Options />;
}
