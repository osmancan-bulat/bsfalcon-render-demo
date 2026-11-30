"use client";
// Comprobantes adjuntos a un registro financiero (cobro, pago, operación, conciliación, gasto, impuesto).
// DEMO: los archivos se guardan solo en este navegador (IndexedDB). No hay almacenamiento en la nube.
// Si el navegador no puede guardar, no se crea nada: el registro financiero ya existe y queda igual.
import { useEffect, useRef, useState } from "react";
import { Paperclip, Eye } from "lucide-react";
import { readArchive, saveArchive, type ArchiveFile } from "@/lib/archive";
import { useAuthOptional } from "../security/auth";
import { date } from "@/lib/data";
import { SNAPSHOT } from "@/lib/enterprise";
import type { ModuleId } from "@/lib/security";
import { attachmentError } from "@/lib/treasury";


export default function Attachments({ record, project = "all", module, kind = "Comprobante", sensitive = true, accept = "application/pdf,image/jpeg,image/png" }: { record: string; project?: string; module: ModuleId; kind?: string; sensitive?: boolean; accept?: string }) {
  const auth = useAuthOptional();
  // Comprobantes financieros: requieren el permiso de documentos sensibles. Fotos de obra: solo el permiso del módulo.
  const canView = !auth || (auth.can(module, "view") && (!sensitive || !!auth.perms?.flags.sensitiveDocs));
  const canAdd = !auth || auth.can(module, "edit");
  const [files, setFiles] = useState<ArchiveFile[] | null>(null);
  const [msg, setMsg] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const load = () => readArchive().then((xs) => setFiles(xs.filter((f) => f.record === record))).catch(() => setMsg("No se pudo leer el archivo del navegador."));
  useEffect(() => {
    if (canView) load();
  }, [record]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!canView) return <p className="muted small">Comprobantes: su perfil no abre documentos sensibles.</p>;
  async function add(f: File) {
    setMsg("");
    const bad = attachmentError(f.type, f.size);
    if (bad) return setMsg(bad);
    try {
      await saveArchive({ id: `${record}-${Date.now()}`, name: f.name, project, record, company: "", kind, date: SNAPSHOT, expiry: "", description: `${kind} de ${record}`, size: f.size, mime: f.type, blob: f, uploadedAt: new Date().toISOString() });
      setMsg("Archivo guardado en este navegador.");
      load();
    } catch (e) {
      setMsg(`${e instanceof Error ? e.message : "No se pudo guardar el archivo."} No se guardó nada.`);
    }
  }
  const view = (f: ArchiveFile) => {
    const url = URL.createObjectURL(f.blob);
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  return (
    <div className="tr-att">
      <ul>
        {(files ?? []).map((f) => (
          <li key={f.id}>
            <Paperclip size={13} /> <span>{f.name}</span> <small className="muted">{Math.ceil(f.size / 1024)} KB · {date(f.date)}</small>
            <button type="button" className="btn small ghost" onClick={() => view(f)}><Eye size={13} /> Ver</button>
          </li>
        ))}
        {files && !files.length && <li className="muted small">{sensitive ? "Sin comprobantes adjuntos." : "Sin fotos ni documentos."}</li>}
      </ul>
      {canAdd && (
        <>
          <input ref={input} type="file" accept={accept} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) add(f); e.target.value = ""; }} />
          <button type="button" className="btn small" onClick={() => input.current?.click()}><Paperclip size={13} /> {sensitive ? "Adjuntar comprobante" : "Adjuntar foto o documento"}</button>
        </>
      )}
      {msg && <p className="muted small" role="status">{msg}</p>}
      <p className="muted small">Demo: los archivos quedan solo en este navegador (PDF, JPG o PNG, hasta 5 MB); no se suben a la nube.</p>
    </div>
  );
}
