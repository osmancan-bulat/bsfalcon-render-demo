"use client";
// Visor de fotos y planos a pantalla completa: acercar/alejar (botones, rueda, doble toque, pellizco con dos dedos),
// arrastrar la imagen ampliada, pasar de imagen con flechas o deslizando, y cerrar con Escape, Atrás o el botón.
import { useEffect, useRef, useState } from "react";
import { X, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import { getMedia } from "@/lib/media";
import type { MediaRef } from "@/lib/project-profile";
import { useDismiss } from "./use-dismiss";

/** URL mostrable de una imagen (publicada o guardada en este navegador). */
export function useMediaSrc(m?: MediaRef) {
  const [url, setUrl] = useState<string | undefined>(m?.src);
  useEffect(() => {
    if (!m) return setUrl(undefined);
    if (m.src) return setUrl(m.src);
    if (!m.key) return setUrl(undefined);
    let alive = true;
    let obj = "";
    getMedia(m.key).then((b) => {
      if (!alive || !b) return;
      obj = URL.createObjectURL(b);
      setUrl(obj);
    });
    return () => {
      alive = false;
      if (obj) URL.revokeObjectURL(obj);
    };
  }, [m?.id, m?.src, m?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return url;
}

export function MediaImg({ m, className, alt, loading }: { m?: MediaRef; className?: string; alt?: string; loading?: "lazy" | "eager" }) {
  const url = useMediaSrc(m);
  if (!url) return <span className={`mv-missing ${className ?? ""}`} aria-hidden />;
  return <img src={url} className={className} alt={alt ?? m?.label ?? ""} loading={loading} draggable={false} />;
}

export default function MediaViewer({ items, index, onClose }: { items: MediaRef[]; index: number | null; onClose: () => void }) {
  const open = index !== null;
  useDismiss(open, onClose);
  const [i, setI] = useState(index ?? 0);
  const [z, setZ] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; t: number } | null>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (index !== null) { setI(index); setZ(1); setPos({ x: 0, y: 0 }); setTimeout(() => closeBtn.current?.focus(), 30); }
  }, [index]);
  const reset = () => { setZ(1); setPos({ x: 0, y: 0 }); };
  const go = (d: number) => { setI((n) => (n + d + items.length) % items.length); reset(); };
  const zoom = (f: number) => setZ((v) => { const n = Math.min(5, Math.max(1, +(v * f).toFixed(2))); if (n === 1) setPos({ x: 0, y: 0 }); return n; });
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "+" || e.key === "=") zoom(1.4);
      if (e.key === "-") zoom(1 / 1.4);
      if (e.key === "0") reset();
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [open, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !items.length) return null;
  const m = items[i];
  return (
    <div className="mv" role="dialog" aria-modal="true" aria-label={`${m.label} · ${i + 1} de ${items.length}`}>
      <header className="mv-bar">
        <span className="mv-title"><b>{m.label}</b><small>{m.kind === "plano" ? "Plano" : m.kind === "render" ? "Imagen de proyecto" : "Foto"} · {m.official ? `oficial${m.source ? ` · ${m.source}` : ""}` : "cargada en la demo"} · {i + 1}/{items.length}</small></span>
        <span className="mv-tools">
          <button type="button" onClick={() => zoom(1 / 1.4)} aria-label="Alejar" disabled={z <= 1}><ZoomOut size={18} /></button>
          <span className="mv-z" aria-live="polite">{Math.round(z * 100)} %</span>
          <button type="button" onClick={() => zoom(1.4)} aria-label="Acercar" disabled={z >= 5}><ZoomIn size={18} /></button>
          <button type="button" onClick={reset} aria-label="Ajustar a la pantalla"><Maximize2 size={17} /></button>
          <button type="button" ref={closeBtn} onClick={onClose} aria-label="Cerrar visor" className="mv-close"><X size={20} /></button>
        </span>
      </header>
      <div
        className={`mv-stage ${z > 1 ? "zoomed" : ""}`}
        onWheel={(e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); }}
        onDoubleClick={() => (z > 1 ? reset() : zoom(2.2))}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z };
            drag.current = null;
          } else drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y, t: Date.now() };
        }}
        onPointerMove={(e) => {
          if (!pointers.current.has(e.pointerId)) return;
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch.current && pointers.current.size === 2) {
            const [a, b] = [...pointers.current.values()];
            const n = Math.min(5, Math.max(1, pinch.current.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d)));
            setZ(n);
            if (n === 1) setPos({ x: 0, y: 0 });
          } else if (drag.current && z > 1) setPos({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y });
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          pointers.current.delete(e.pointerId);
          if (pointers.current.size < 2) pinch.current = null;
          // Deslizar a los lados sin zoom cambia de imagen
          if (d && z === 1 && Date.now() - d.t < 600 && Math.abs(e.clientX - d.x) > 60 && Math.abs(e.clientY - d.y) < 50) go(e.clientX < d.x ? 1 : -1);
          drag.current = null;
        }}
        onPointerCancel={(e) => { pointers.current.delete(e.pointerId); pinch.current = null; drag.current = null; }}
      >
        <div className="mv-img" style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${z})` }}>
          <MediaImg m={m} alt={m.label} loading="eager" />
        </div>
      </div>
      {items.length > 1 && (
        <>
          <button type="button" className="mv-nav prev" onClick={() => go(-1)} aria-label="Imagen anterior"><ChevronLeft size={26} /></button>
          <button type="button" className="mv-nav next" onClick={() => go(1)} aria-label="Imagen siguiente"><ChevronRight size={26} /></button>
          <div className="mv-strip" role="group" aria-label="Imágenes">
            {items.map((x, k) => (
              <button key={x.id} type="button" className={k === i ? "on" : ""} aria-label={x.label} aria-current={k === i} onClick={() => { setI(k); reset(); }}>
                <MediaImg m={x} loading="lazy" alt="" />
              </button>
            ))}
          </div>
        </>
      )}
      <p className="mv-help">Rueda o pellizco para acercar · arrastre para mover · doble toque para ajustar · Esc para cerrar</p>
    </div>
  );
}
