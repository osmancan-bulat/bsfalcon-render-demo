"use client";
// Opciones de desarrollador (Mi cuenta). Solo existe si la compilación define NEXT_PUBLIC_CAPITEL_DEV_OPTIONS=1:
// la demo publicada para la empresa no incluye esta sección. Idioma de revisión: español (producto) o turco (interno).
import { useEffect, useState } from "react";
import { Languages } from "lucide-react";
import { getLang, setLang, type Lang } from "@/lib/i18n";

export default function DevOptions() {
  const [lang, setL] = useState<Lang>("es");
  const [missing, setMissing] = useState<[string, number][]>([]);
  useEffect(() => setL(getLang()), []);
  const change = (l: Lang) => {
    setLang(l);
    location.reload();
  };
  return (
    <section className="pg-panel dev-options">
      <header>
        <div>
          <h2><Languages size={16} /> Opciones de desarrollador</h2>
          <small>Solo en compilaciones de prueba. Idioma de revisión interna: no cambia datos, cálculos ni permisos.</small>
        </div>
      </header>
      <div className="dev-lang" role="group" aria-label="Idioma de revisión">
        <button type="button" className={`btn small ${lang === "es" ? "primary" : ""}`} aria-pressed={lang === "es"} onClick={() => change("es")}>Español</button>
        <button type="button" className={`btn small ${lang === "tr" ? "primary" : ""}`} aria-pressed={lang === "tr"} onClick={() => change("tr")}>Türkçe</button>
      </div>
      {lang === "tr" && (
        <div className="dev-missing">
          <button type="button" className="btn small ghost" onClick={() => setMissing([...(window.__i18nMissing ?? new Map()).entries()].sort((a, b) => b[1] - a[1]))}>
            Textos sin traducción vistos en esta sesión
          </button>
          {missing.length > 0 && (
            <>
              <p className="muted small">{missing.length} textos (nombres, montos y datos cargados no se traducen a propósito).</p>
              <textarea readOnly rows={8} value={missing.map(([k]) => k).join("\n")} />
            </>
          )}
        </div>
      )}
    </section>
  );
}
