"use client";
// Editor del perfil de proyecto (permiso Proyectos · editar). Sin programar: identidad, fechas, logo, fotos,
// tipologías con su plano, áreas comunes y formas de pago. DEMO: las imágenes se guardan solo en este navegador.
import { useState } from "react";
import { Plus, Trash2, Upload, Info, Star } from "lucide-react";
import { useApp } from "../enterprise/context";
import { Drawer } from "../enterprise/shared";
import { projects } from "@/lib/enterprise";
import { profileOf, validateProfile, MEDIA_LIMIT, type ProjectProfile, type MediaRef, type MediaKind, type Typology } from "@/lib/project-profile";
import { validateMedia, putMedia, deleteMedia, MEDIA_MAX_BYTES } from "@/lib/media";
import { MediaImg } from "./media-viewer";

const uid = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export default function ProjectEditor({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { state, act } = useApp();
  const p = projects.find((x) => x.id === projectId)!;
  const [pr, setPr] = useState<ProjectProfile>(() => structuredClone(profileOf(state, p)));
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [removedKeys, setRemovedKeys] = useState<string[]>([]);
  const set = (patch: Partial<ProjectProfile>) => setPr({ ...pr, ...patch });

  async function upload(files: FileList | null, kind: MediaKind): Promise<MediaRef[]> {
    const out: MediaRef[] = [];
    if (!files) return out;
    setErr("");
    for (const f of Array.from(files)) {
      try {
        validateMedia(f);
        if (pr.media.length + out.length >= MEDIA_LIMIT) throw Error(`Máximo ${MEDIA_LIMIT} imágenes por proyecto.`);
        const key = uid(`${projectId}-${kind}`);
        await putMedia(key, f);
        out.push({ id: key, key, label: f.name.replace(/\.[^.]+$/, ""), kind, official: false, size: f.size });
      } catch (e) {
        setErr(`${f.name}: ${(e as Error).message}`);
      }
    }
    return out;
  }
  const removeMedia = (id: string) => {
    const m = pr.media.find((x) => x.id === id);
    if (m?.key) setRemovedKeys([...removedKeys, m.key]);
    setPr({
      ...pr,
      media: pr.media.filter((x) => x.id !== id),
      gallery: pr.gallery.filter((g) => g !== id),
      logo: pr.logo === id ? undefined : pr.logo,
      typologies: pr.typologies.map((t) => ({ ...t, plan: t.plan === id ? undefined : t.plan, photos: t.photos.filter((x) => x !== id) })),
    });
  };
  const setTypo = (i: number, patch: Partial<Typology>) => set({ typologies: pr.typologies.map((t, k) => (k === i ? { ...t, ...patch } : t)) });
  const gallery = pr.gallery.map((id) => pr.media.find((m) => m.id === id)).filter(Boolean) as MediaRef[];

  return (
    <Drawer open onClose={onClose} title="Editar proyecto" eyebrow={p.name}>
      <form
        className="pe"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          try {
            validateProfile(pr);
          } catch (x) {
            return setErr((x as Error).message);
          }
          setBusy(true);
          const ok = act({ type: "profile-set", project: projectId, profile: pr });
          if (ok) {
            for (const k of removedKeys) await deleteMedia(k);
            onClose();
          }
          setBusy(false);
        }}
      >
        <p className="pe-note"><Info size={14} /> Demostración: las imágenes que suba se guardan <b>solo en este navegador</b> (JPG, PNG o WEBP de hasta {MEDIA_MAX_BYTES / 1024 / 1024} MB; máximo {MEDIA_LIMIT} por proyecto). En producción se guardan en el almacenamiento de la empresa.</p>
        {err && <p className="sec-error" role="alert">{err}</p>}

        <fieldset>
          <legend>Identidad y fechas</legend>
          <div className="pe-logo">
            {pr.logo ? <MediaImg m={pr.media.find((m) => m.id === pr.logo)} className="pe-logo-img" /> : <span className="pe-logo-empty">Sin logo</span>}
            <label className="btn small"><Upload size={14} /> Logo<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const [m] = await upload(e.target.files, "logo"); if (m) set({ media: [...pr.media, m], logo: m.id }); e.target.value = ""; }} /></label>
          </div>
          <label>Dirección<input value={pr.address} onChange={(e) => set({ address: e.target.value })} maxLength={200} /></label>
          <label>Descripción<textarea rows={3} value={pr.description} onChange={(e) => set({ description: e.target.value })} maxLength={2000} /></label>
          <div className="pe-row">
            <label>Inicio de obra<input type="date" value={pr.startDate ?? ""} onChange={(e) => set({ startDate: e.target.value || undefined })} /></label>
            <label>Entrega estimada<input value={pr.delivery} onChange={(e) => set({ delivery: e.target.value })} maxLength={80} placeholder="A definir" /></label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Fotos y renders ({gallery.length})</legend>
          <div className="pe-media">
            {gallery.map((m, i) => (
              <div key={m.id} className="pe-media-item">
                <MediaImg m={m} loading="lazy" />
                <input value={m.label} aria-label="Título de la imagen" onChange={(e) => set({ media: pr.media.map((x) => (x.id === m.id ? { ...x, label: e.target.value } : x)) })} />
                <span>
                  {i > 0 && <button type="button" title="Usar como portada" aria-label="Usar como portada" onClick={() => set({ gallery: [m.id, ...pr.gallery.filter((g) => g !== m.id)] })}><Star size={14} /></button>}
                  <button type="button" title="Quitar" aria-label={`Quitar ${m.label}`} onClick={() => removeMedia(m.id)}><Trash2 size={14} /></button>
                </span>
                <small>{m.official ? "Oficial" : "Cargada en la demo"}</small>
              </div>
            ))}
          </div>
          <label className="btn small pe-up"><Upload size={14} /> Agregar fotos<input type="file" multiple accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const ms = await upload(e.target.files, "foto"); if (ms.length) set({ media: [...pr.media, ...ms], gallery: [...pr.gallery, ...ms.map((m) => m.id)] }); e.target.value = ""; }} /></label>
        </fieldset>

        <fieldset>
          <legend>Tipologías y planos</legend>
          {pr.typologies.map((t, i) => {
            const plan = pr.media.find((m) => m.id === t.plan);
            return (
              <div key={t.id} className="pe-typo">
                <div className="pe-row">
                  <label>Nombre<input value={t.name} onChange={(e) => setTypo(i, { name: e.target.value })} placeholder="2 dormitorios" required /></label>
                  <label>m²<input type="number" min={1} step="0.1" value={t.m2} onChange={(e) => setTypo(i, { m2: Number(e.target.value) })} required /></label>
                  <label>Dorm.<input type="number" min={0} max={10} value={t.bedrooms} onChange={(e) => setTypo(i, { bedrooms: Number(e.target.value) })} /></label>
                  <label>Baños<input type="number" min={0} max={10} value={t.bathrooms} onChange={(e) => setTypo(i, { bathrooms: Number(e.target.value) })} /></label>
                </div>
                <div className="pe-row">
                  <label>Precio desde (referencial)<input type="number" min={0} value={t.priceFrom ?? ""} onChange={(e) => setTypo(i, { priceFrom: e.target.value ? Number(e.target.value) : undefined })} /></label>
                  <label>Moneda<select value={t.currency} onChange={(e) => setTypo(i, { currency: e.target.value as Typology["currency"] })}><option>USD</option><option>PYG</option></select></label>
                  <label className="check-row"><input type="checkbox" checked={t.verified} onChange={(e) => setTypo(i, { verified: e.target.checked })} /> Confirmada por la empresa</label>
                </div>
                <div className="pe-plan">
                  {plan ? <MediaImg m={plan} loading="lazy" /> : <span className="pe-logo-empty">Sin plano</span>}
                  <label className="btn small"><Upload size={14} /> {plan ? "Cambiar plano" : "Subir plano"}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async (e) => { const [m] = await upload(e.target.files, "plano"); if (m) { const old = t.plan; setPr((cur) => ({ ...cur, media: [...cur.media.filter((x) => x.id !== old || x.src), m], typologies: cur.typologies.map((q, k) => (k === i ? { ...q, plan: m.id } : q)) })); } e.target.value = ""; }} /></label>
                  <button type="button" className="btn small" onClick={() => set({ typologies: pr.typologies.filter((_, k) => k !== i) })}><Trash2 size={14} /> Quitar tipología</button>
                </div>
              </div>
            );
          })}
          <button type="button" className="btn small" onClick={() => set({ typologies: [...pr.typologies, { id: uid("tp"), name: "", m2: 0, bedrooms: 1, bathrooms: 1, photos: [], currency: "USD", verified: false }] })}><Plus size={14} /> Agregar tipología</button>
        </fieldset>

        <fieldset>
          <legend>Áreas comunes</legend>
          {pr.amenities.map((a, i) => (
            <div key={i} className="pe-row">
              <label>Sector<input value={a.area} onChange={(e) => set({ amenities: pr.amenities.map((x, k) => (k === i ? { ...x, area: e.target.value } : x)) })} /></label>
              <label className="grow">Ítems (uno por línea)<textarea rows={3} value={a.items.join("\n")} onChange={(e) => set({ amenities: pr.amenities.map((x, k) => (k === i ? { ...x, items: e.target.value.split("\n").map((l) => l.trim()).filter(Boolean) } : x)) })} /></label>
              <button type="button" className="btn small" aria-label="Quitar sector" onClick={() => set({ amenities: pr.amenities.filter((_, k) => k !== i) })}><Trash2 size={14} /></button>
            </div>
          ))}
          <button type="button" className="btn small" onClick={() => set({ amenities: [...pr.amenities, { area: "", items: [] }] })}><Plus size={14} /> Agregar sector</button>
        </fieldset>

        <fieldset>
          <legend>Formas de pago</legend>
          {pr.payment.map((o, i) => (
            <div key={i} className="pe-row">
              <label>Nombre<input value={o.name} onChange={(e) => set({ payment: pr.payment.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)) })} /></label>
              <label className="grow">Detalle<input value={o.detail} onChange={(e) => set({ payment: pr.payment.map((x, k) => (k === i ? { ...x, detail: e.target.value } : x)) })} /></label>
              <label className="check-row"><input type="checkbox" checked={o.verified} onChange={(e) => set({ payment: pr.payment.map((x, k) => (k === i ? { ...x, verified: e.target.checked } : x)) })} /> Oficial</label>
              <button type="button" className="btn small" aria-label="Quitar forma de pago" onClick={() => set({ payment: pr.payment.filter((_, k) => k !== i) })}><Trash2 size={14} /></button>
            </div>
          ))}
          <button type="button" className="btn small" onClick={() => set({ payment: [...pr.payment, { name: "", detail: "", verified: false }] })}><Plus size={14} /> Agregar forma de pago</button>
        </fieldset>

        <fieldset>
          <legend>Inventario</legend>
          <p className="pe-help">Torres, pisos, unidades y cocheras se agregan en <b>Departamentos y cocheras › Agregar torre</b> (con una cochera por unidad). Use los nombres de tipología de arriba para vincular cada unidad con su plano.</p>
          <label className="check-row"><input type="checkbox" checked={pr.layoutVerified} onChange={(e) => set({ layoutVerified: e.target.checked })} /> La empresa confirmó la distribución por piso, la numeración y las cocheras</label>
        </fieldset>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? "Guardando…" : "Guardar perfil"}</button>
        </div>
      </form>
    </Drawer>
  );
}
