"use client";
// Estado de pantalla que sobrevive a ir y volver (filtros, pestaña, búsqueda) durante la sesión del navegador.
// Solo preferencias de vista: nunca datos del negocio. Si el navegador no permite guardar, funciona igual sin recordar.
import { useEffect, useState } from "react";

export function useSticky<T>(key: string, initial: T): [T, (v: T) => void] {
  const k = `capitel-ui:${key}`;
  const [v, setV] = useState<T>(() => {
    try {
      const raw = typeof window === "undefined" ? null : window.sessionStorage.getItem(k);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      window.sessionStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* sin almacenamiento: no se recuerda */
    }
  }, [k, v]);
  return [v, setV];
}
