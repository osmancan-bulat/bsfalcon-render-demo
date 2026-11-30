"use client";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  seedState,
  applyAction,
  migrateSaved,
  type EnterpriseState,
  type Action,
  projects,
} from "@/lib/enterprise";
import { syncCatalog, resolveScope, scopeProblem } from "@/lib/catalog";
import { setCurrencyView, currencyView, type Currency } from "@/lib/currency";
import { useAuthOptional } from "../security/auth";
import { SCENARIO_TIME, operatingTime, syncOperatingClock } from "@/lib/operating-clock";
import { roleLabel } from "@/lib/security";
type AppContext = {
  state: EnterpriseState;
  ready: boolean;
  today: string;
  project: string;
  setProject: (id: string) => void;
  act: (a: Action) => boolean;
  toast: string;
  notify: (s: string) => void;
  currency: Currency;
  setCurrency: (c: Currency) => void;
};
const Context = createContext<AppContext | null>(null);
export function Provider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<EnterpriseState>(seedState),
    [ready, setReady] = useState(false),
    [project, setP] = useState("all"),
    [toast, notify] = useState("");
  const current = useRef(state);
  const [clock, setClock] = useState(SCENARIO_TIME);
  const today = clock.slice(0, 10);
  useEffect(() => {
    const refresh = () => {
      syncOperatingClock();
      setClock(operatingTime);
    };
    refresh();
    const timer = window.setInterval(refresh, 1000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  // Vista de moneda: los montos se calculan solo con contratos y registros de la moneda elegida
  const [currency, setCur] = useState<Currency>("USD");
  setCurrencyView(currency);
  useEffect(() => {
    try {
      const c = localStorage.getItem("capitel-moneda");
      if (c === "USD" || c === "PYG") setCur(c);
    } catch {}
  }, []);
  const setCurrency = (c: Currency) => {
    setCurrencyView(c);
    setCur(c);
    try {
      localStorage.setItem("capitel-moneda", c);
    } catch {}
  };
  const auth = useAuthOptional();
  // El catálogo (proyectos y unidades) se sincroniza con este estado en cada render.
  syncCatalog(state);
  // Otra pestaña guardó cambios: se cargan aquí para no trabajar (ni guardar) sobre datos viejos.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "capitel-enterprise-v1" || !e.newValue) return;
      const loaded = migrateSaved(e.newValue);
      if (!loaded) return;
      current.current = loaded.state;
      setState(loaded.state);
      notify("Se cargaron los cambios guardados en otra pestaña.");
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  useEffect(() => {
    try {
      const raw = localStorage.getItem("capitel-enterprise-v1");
      const loaded = raw ? migrateSaved(raw) : null;
      if (raw && !loaded) {
        // Okunamayan kayıt silinmez: yedeklenir, uygulama örnek veriyle açılır.
        try {
          localStorage.setItem("capitel-enterprise-v1-yedek-okunamayan", raw);
        } catch {}
        notify(
          "No se pudieron leer los registros del navegador; se respaldaron y se inició con los datos de ejemplo.",
        );
      }
      if (loaded && loaded.repaired > 0) {
        try {
          localStorage.setItem("capitel-enterprise-v1-yedek-onarim", raw!);
          localStorage.setItem(
            "capitel-onarim-raporu",
            JSON.stringify({
              at: new Date().toISOString(),
              repaired: loaded.repaired,
              fields: loaded.fields,
            }),
          );
          localStorage.setItem(
            "capitel-enterprise-v1",
            JSON.stringify(loaded.state),
          );
        } catch {}
        notify(
          `Se omitieron ${loaded.repaired} registros dañados (${loaded.fields.join(", ")}); los datos anteriores se respaldaron — Configuración › Respaldos.`,
        );
      }
      if (loaded) {
        if (loaded.migrated) {
          // Önceki kayıt silinmez: yedeği saklanır, ardından kurgusal adlarla yeniden yazılır.
          try {
            localStorage.setItem("capitel-enterprise-v1-yedek-v1", raw!);
            localStorage.setItem(
              "capitel-enterprise-v1",
              JSON.stringify(loaded.state),
            );
          } catch {}
        }
        current.current = loaded.state;
        setState(loaded.state);
      }
      const saved = localStorage.getItem("capitel-project");
      syncCatalog(current.current);
      // Yenilemede mevcut olmayan veya arşivdeki proje seçimi korunmaz; kayıt da düzeltilir.
      const valid = resolveScope(saved);
      setP(valid);
      if (saved !== null && saved !== valid)
        localStorage.setItem("capitel-project", valid);
    } catch {
      notify("No se pudieron leer los registros; se inició con los datos de ejemplo.");
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notify(""), 4500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  // Çift gönderim koruması: aynı işlem 1 saniye içinde tekrar gelirse yok sayılır
  // (çift tıklama, Enter + tıklama). Farklı tutar veya kayıtla yapılan işlemler etkilenmez.
  const last = useRef<{ key: string; at: number } | null>(null);
  function act(a: Action) {
    const key = JSON.stringify(a);
    const now = Date.now();
    if (a.type !== "reset" && last.current?.key === key && now - last.current.at < 1000)
      return true;
    last.current = { key, at: now };
    // Yetki denetimi (DEMO · tarayıcı içi): yetkisiz işlem uygulanmaz ve Güvenlik Merkezi kaydına yazılır.
    if (auth) {
      const denied = auth.checkAction(a.type);
      if (denied) {
        auth.logDenied(`Operación: ${a.type}`);
        notify(denied);
        return false;
      }
    }
    // Otra pestaña guardó una revisión más nueva: se recarga y no se aplica la operación sobre datos viejos.
    try {
      const raw = localStorage.getItem("capitel-enterprise-v1");
      const storedRev = Number(/"rev":(\d+)/.exec(raw ?? "")?.[1] ?? 0);
      if (raw && storedRev > (current.current.rev ?? 0)) {
        const loaded = migrateSaved(raw);
        if (loaded) {
          current.current = loaded.state;
          setState(loaded.state);
          notify("Había cambios más recientes hechos en otra pestaña: se cargaron. Revise y repita la operación.");
          return false;
        }
      }
    } catch {}
    // Quién opera (para reglas de propiedad de reservas y el historial). DEMO: la sesión vive en el navegador.
    const actor = auth?.user ? { id: auth.user.id, name: auth.user.name, manager: auth.user.role === "admin" || !!auth.perms?.flags.approve, role: auth.user.role, ...(auth.user.projects?.length ? { projects: auth.user.projects } : {}) } : undefined;
    const withActor = actor && !("actor" in a && a.actor) ? ({ ...a, actor } as Action) : a;
    // Las operaciones se validan con todos los registros, sin el filtro de moneda de la vista.
    const prevView = currencyView();
    try {
      setCurrencyView(null);
      let next = applyAction(current.current, withActor);
      setCurrencyView(prevView);
      if (auth?.user && next.audit.length && next.audit[0] !== current.current.audit[0])
        next = { ...next, audit: [{ ...next.audit[0], user: `${auth.user.name} · ${roleLabel(auth.user.role)}` }, ...next.audit.slice(1)] };
      next = { ...next, rev: (current.current.rev ?? 0) + 1 };
      // Se guarda ANTES de mostrar el cambio: si el navegador no puede guardar, la operación no se aplica.
      try {
        localStorage.setItem("capitel-enterprise-v1", JSON.stringify(next));
      } catch {
        syncCatalog(current.current);
        notify(
          "No se guardó: el navegador no tiene espacio suficiente. La operación NO se aplicó y los datos anteriores están intactos. Libere espacio (por ejemplo, quite imágenes del proyecto) e intente de nuevo.",
        );
        return false;
      }
      current.current = next;
      setState(next);
      notify(
        a.type === "reset"
          ? "La demo volvió a su estado inicial."
          : (next.audit[0]?.message ?? "Operación completada."),
      );
      return true;
    } catch (e) {
      setCurrencyView(prevView);
      notify(e instanceof Error ? e.message : "No se pudo completar la operación.");
      return false;
    }
  }
  const setProject = (id: string) => {
    const v = resolveScope(id);
    setP(v);
    try {
      localStorage.setItem("capitel-project", v);
    } catch {}
  };
  // Kapsam her çizimde katalogla doğrulanır: seçili proje silinir veya arşivlenirse alt bileşenler
  // hiçbir zaman geçersiz kimliği görmez; durum ve kalıcı kayıt "Todos los proyectos"e düzeltilir.
  const effective = resolveScope(project);
  useEffect(() => {
    if (!ready || effective === project) return;
    const why = scopeProblem(project);
    setP(effective);
    try {
      localStorage.setItem("capitel-project", effective);
    } catch {}
    notify(
      why === "archived"
        ? "El proyecto seleccionado fue archivado; el alcance pasó a “Todos los proyectos”."
        : "El proyecto seleccionado ya no existe; el alcance pasó a “Todos los proyectos”.",
    );
  }, [ready, effective, project]);
  return (
    <Context.Provider
      value={{
        state,
        ready,
        today,
        project: effective,
        setProject,
        act,
        toast,
        notify,
        currency,
        setCurrency,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useApp() {
  const c = useContext(Context);
  if (!c) throw Error("Provider required");
  return c;
}
