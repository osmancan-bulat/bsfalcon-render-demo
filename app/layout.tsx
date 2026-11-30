import type { Metadata, Viewport } from "next";
import { DEV_OPTIONS_ENABLED } from "@/lib/dev-config";
import { DevTranslatorMount } from "@/components/dev/dev-mount";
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
import "./capitel-ui.css";
import "./capitel-login.css";
import "./capitel-panel.css";
import "./inventory.css";
import "./sales.css";
import "./capitel-nav.css";
import "./capitel-project.css";
import Pwa from "@/components/capitel/pwa";
export const metadata: Metadata = {
  title: "Grupo Capitel Urbano | Centro de Gestión Integral",
  description:
    "Demostración del Centro de Gestión Integral de Grupo Capitel Urbano: obra, ventas, cuotas, vencimientos y administración de edificios (datos de demostración).",
  robots: { index: false, follow: false },
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Capitel Urbano", statusBarStyle: "black-translucent" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = {
  themeColor: "#0b0b0c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-PY" translate={DEV_OPTIONS_ENABLED ? "no" : undefined} className={DEV_OPTIONS_ENABLED ? "notranslate" : undefined}>
      <head>
        {DEV_OPTIONS_ENABLED && <meta name="google" content="notranslate" />}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Montserrat:wght@600;700;800&display=swap"
        />
      </head>
      <body>
        {children}
        <Pwa />
        {DEV_OPTIONS_ENABLED && <DevTranslatorMount />}
      </body>
    </html>
  );
}
