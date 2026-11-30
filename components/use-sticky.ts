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

/**
 * Posición de desplazamiento por pantalla: al volver con "atrás" (navegador, gesto o botón del teléfono) la pantalla
 * reaparece donde estaba. Al entrar de forma normal empieza arriba, como siempre.
 */
export function useScrollMemory(path: string) {
  useEffect(() => {
    const key = `capitel-ui:scroll:${path}`;
    let timer = 0;
    const back = (window as unknown as { __cuBack?: boolean }).__cuBack;
    (window as unknown as { __cuBack?: boolean }).__cuBack = false;
    if (back) {
      let y = 0;
      try {
        y = Number(window.sessionStorage.getItem(key) ?? 0);
      } catch {
        y = 0;
      }
      if (y > 0) {
        const go = () => window.scrollTo(0, y);
        requestAnimationFrame(() => requestAnimationFrame(go));
        timer = window.setTimeout(go, 350);
      }
    }
    let raf = 0;
    const save = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        try {
          window.sessionStorage.setItem(key, String(Math.round(window.scrollY)));
        } catch {
          /* sin almacenamiento */
        }
      });
    };
    window.addEventListener("scroll", save, { passive: true });
    return () => {
      window.removeEventListener("scroll", save);
      cancelAnimationFrame(raf);
      clearTimeout(timer);
    };
  }, [path]);
}

if (typeof window !== "undefined") window.addEventListener("popstate", () => ((window as unknown as { __cuBack?: boolean }).__cuBack = true));
