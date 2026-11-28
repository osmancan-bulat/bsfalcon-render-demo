"use client";
// Registro del service worker (PWA instalable: "Agregar a pantalla de inicio" en Android y iPhone).
// Solo en producción y con HTTPS o localhost; si falla, la aplicación funciona igual.
import { useEffect } from "react";

export default function Pwa() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}
