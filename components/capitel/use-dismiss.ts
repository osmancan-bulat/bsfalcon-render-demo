"use client";
// Cierre uniforme de menús y hojas en el teléfono: Escape, botón Atrás del navegador/Android y bloqueo del
// desplazamiento de la página mientras el menú está abierto.
import { useEffect, useRef } from "react";

export function useDismiss(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  closeRef.current = close;
  const pushed = useRef(false);
  useEffect(() => {
    if (!open) return;
    // Atrás cierra el menú en vez de abandonar la pantalla
    try {
      history.pushState({ ...(history.state ?? {}), cuSheet: true }, "");
      pushed.current = true;
    } catch {}
    const onPop = () => {
      pushed.current = false;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("cu-locked");
    return () => {
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      document.documentElement.classList.remove("cu-locked");
      // Cerrado sin usar Atrás: se quita la entrada agregada (salvo que se haya navegado a otra pantalla)
      if (pushed.current && history.state?.cuSheet) {
        pushed.current = false;
        history.back();
      }
    };
  }, [open]);
}

/** Navegar desde un menú abierto: reemplaza la entrada temporal para que Atrás vuelva a la pantalla anterior. */
export function leaveSheet() {
  try {
    if (history.state?.cuSheet) history.replaceState({ ...history.state, cuSheet: false }, "");
  } catch {}
}
