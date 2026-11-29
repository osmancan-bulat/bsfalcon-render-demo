"use client";
// Centro de notificaciones (DEMO): avisos calculados dentro de la aplicación a partir del Centro de Vencimientos.
// No hay notificaciones push reales: se puede probar una notificación LOCAL del navegador (sin servidor) que, al
// tocarla, abre el registro relacionado. El envío con la aplicación cerrada requiere Web Push (ver Seguridad › Producción).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, ChevronRight, Smartphone } from "lucide-react";
import { useApp } from "../enterprise/context";
import { SNAPSHOT } from "@/lib/enterprise";
import { date, moneyIn } from "@/lib/data";
import { dueSummary, bucketOfDue, type DueItem } from "@/lib/vencimientos";
import { spaceDues, type Space } from "@/lib/panel";
import { useViewer } from "../security/use-viewer";

export default function NotificationCenter({ page = false, onPick, space = "obra", scope = "all" }: { page?: boolean; onPick?: () => void; space?: Space; scope?: string }) {
  const viewer = useViewer();
  const { state } = useApp();
  const router = useRouter();
  const s = dueSummary(spaceDues(state, space, { viewer, project: scope }));
  const [msg, setMsg] = useState("");
  const open = (d: DueItem) => {
    onPick?.();
    router.push(d.href);
  };
  async function testLocal(d?: DueItem) {
    try {
      if (!("Notification" in window)) return setMsg("Este navegador no admite notificaciones.");
      const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (perm !== "granted") return setMsg("Permiso de notificaciones no concedido. Puede habilitarlo en la configuración del navegador.");
      const item = d ?? s.alerts[0];
      const title = item ? `Vence ${date(item.due)} · ${item.cat}` : "Capitel Urbano · prueba";
      const body = item ? `${item.title}${item.amount && item.currency ? ` · ${moneyIn(item.amount, item.currency)}` : ""}` : "Notificación local de ejemplo";
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
      if (reg) await reg.showNotification(title, { body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: item?.href ?? "/vencimientos" }, tag: item?.id ?? "prueba" });
      else new Notification(title, { body, icon: "/icons/icon-192.png" });
      setMsg("Notificación local de ejemplo enviada a este dispositivo (sin servidor). Tóquela para abrir el registro.");
    } catch {
      setMsg("No se pudo mostrar la notificación en este navegador.");
    }
  }
  const groups: [string, DueItem[]][] = [
    ["Vencidos", s.overdue],
    ["Hoy", s.today],
    ["Dentro del período de aviso", s.alerts.filter((x) => !["Vencidos", "Hoy"].includes(bucketOfDue(x)))],
  ];
  return (
    <div className={`cu-notif ${page ? "page" : ""}`}>
      {page && (
        <header className="fc-head">
          <div>
            <span className="eyebrow">Notificaciones · {date(SNAPSHOT)}</span>
            <h1>Centro de notificaciones</h1>
            <p>Avisos generados por la aplicación según el período de aviso de cada vencimiento. Son ejemplos dentro de la demo.</p>
          </div>
        </header>
      )}
      <p className="cu-demo-note"><BellRing size={14} /> Notificaciones de ejemplo dentro de la aplicación · sin envío push real</p>
      {groups.map(([title, items]) =>
        items.length ? (
          <section key={title}>
            <h3>{title} <small>{items.length}</small></h3>
            <ul>
              {items.slice(0, page ? 50 : 8).map((d) => (
                <li key={d.id}>
                  <button type="button" onClick={() => open(d)}>
                    <span className={`cu-mdate ${d.due < SNAPSHOT ? "bad" : ""}`}>{date(d.due).replace(/ \d{4}$/, "")}</span>
                    <span><b>{d.title}</b><small>{d.cat} · responsable: {d.owner}</small></span>
                    {d.amount && d.currency ? <em>{moneyIn(d.amount, d.currency)}</em> : null}
                    <ChevronRight size={15} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
      {!s.alerts.length && <p className="muted">No hay avisos activos.</p>}
      <div className="cu-notif-test">
        <button type="button" className="btn" onClick={() => testLocal()}><Smartphone size={15} /> Probar notificación local en este dispositivo</button>
        {msg && <p className="fc-note" role="status">{msg}</p>}
      </div>
    </div>
  );
}
