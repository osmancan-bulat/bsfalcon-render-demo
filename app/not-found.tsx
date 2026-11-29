// Página no encontrada (404) con la identidad de Grupo Capitel Urbano. Sitio estático: se publica como 404.html.
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="nf">
      <div className="nf-card">
        <img src="/images/capitel/logo.png" alt="Grupo Capitel Urbano S.A." className="nf-logo" />
        <span className="nf-code">404</span>
        <h1>Página no encontrada</h1>
        <p>La dirección no existe o cambió. Puede volver al Centro de Gestión o buscar el registro desde el panel.</p>
        <div className="nf-actions">
          <Link href="/resumen/" className="nf-primary">Ir al Panel general</Link>
          <Link href="/" className="nf-secondary">Ingresar</Link>
        </div>
        <small>Grupo Capitel Urbano · Centro de Gestión Integral · demostración</small>
      </div>
    </main>
  );
}
