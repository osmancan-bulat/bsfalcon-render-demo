import type { Metadata } from "next";
import "./theme.css";
import "./globals.css";
import "./enterprise.css";
import "./components.css";
import "./command-center.css";
import "./print.css";
import "./simple.css";
import "./platform.css";
import "./polish.css";
import "./layer.css";
import "./security.css";
import "./capitel.css";
export const metadata: Metadata = {
  title: "Grupo Capitel Urbano | Centro de Gestión Integral",
  description:
    "Demostración del Centro de Gestión Integral de Grupo Capitel Urbano: obra, ventas, cuotas, vencimientos y administración de edificios (datos de demostración).",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-PY">
      <body>{children}</body>
    </html>
  );
}
