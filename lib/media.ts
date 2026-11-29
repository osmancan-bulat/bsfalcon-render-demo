// Imágenes de proyectos subidas en la DEMO: se guardan solo en este navegador (IndexedDB "capitel-media").
// En producción irían a Firebase Storage con reglas por proyecto y permiso.
export const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MEDIA_MAX_BYTES = 4 * 1024 * 1024;

/** Regla única de archivos de imagen: tipo JPG, PNG o WEBP y hasta 4 MB. */
export function validateMedia(f: { name: string; size: number; type: string }) {
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  if (!(MEDIA_TYPES as readonly string[]).includes(f.type) || !["jpg", "jpeg", "png", "webp"].includes(ext))
    throw Error("Formato no admitido: use JPG, PNG o WEBP.");
  if (!(f.size > 0) || f.size > MEDIA_MAX_BYTES) throw Error(`La imagen debe pesar menos de ${MEDIA_MAX_BYTES / 1024 / 1024} MB.`);
}

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("capitel-media", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("media");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(Error("No se pudo abrir el almacenamiento de imágenes del navegador."));
  });
}
export async function putMedia(key: string, blob: Blob) {
  const d = await db();
  await new Promise<void>((resolve, reject) => {
    const t = d.transaction("media", "readwrite");
    t.objectStore("media").put(blob, key);
    t.oncomplete = () => { d.close(); resolve(); };
    t.onerror = () => { d.close(); reject(Error("No se pudo guardar la imagen: espacio del navegador insuficiente.")); };
  });
}
export async function getMedia(key: string): Promise<Blob | null> {
  const d = await db();
  return new Promise((resolve) => {
    const t = d.transaction("media", "readonly");
    const r = t.objectStore("media").get(key);
    r.onsuccess = () => resolve((r.result as Blob) ?? null);
    r.onerror = () => resolve(null);
    t.oncomplete = () => d.close();
  });
}
export async function deleteMedia(key: string) {
  const d = await db();
  await new Promise<void>((resolve) => {
    const t = d.transaction("media", "readwrite");
    t.objectStore("media").delete(key);
    t.oncomplete = () => { d.close(); resolve(); };
    t.onerror = () => { d.close(); resolve(); };
  });
}
