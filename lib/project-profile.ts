// Perfil de proyecto reutilizable: identidad, fotos, tipologías con planos, amenities, formas de pago y datos
// verificados. LUZZO es el primer perfil (datos de RESEARCH.md); cualquier proyecto nuevo se completa desde el
// sistema sin programar. Cada dato lleva su marca: verificado (con fuente) o de demostración.
import type { Currency } from "./currency.ts";
import { LUZZO_TYPES } from "./units.ts";
import { LUZZO_FACTS, LUZZO_AMENITIES, LUZZO_GALLERY } from "./portfolio.ts";

export type MediaKind = "foto" | "render" | "plano" | "logo";
export type MediaRef = {
  id: string;
  /** Imagen publicada con la app (LUZZO). */
  src?: string;
  /** Imagen subida en este navegador (IndexedDB "capitel-media"). */
  key?: string;
  label: string;
  kind: MediaKind;
  /** Material oficial de la empresa (true) o cargado como ejemplo/borrador (false). */
  official: boolean;
  source?: string;
  size?: number;
};
export type Typology = {
  id: string;
  /** Nombre que usan las unidades del inventario (Unit.type), p. ej. "2 dormitorios". */
  name: string;
  m2: number;
  bedrooms: number;
  bathrooms: number;
  /** Id del plano (MediaRef kind "plano"). */
  plan?: string;
  photos: string[];
  /** Precio desde (referencial); la moneda de la lista. */
  priceFrom?: number;
  currency: Currency;
  verified: boolean;
  source?: string;
};
export type Fact = { label: string; value: string; source?: string; verified: boolean };
export type PaymentOption = { name: string; detail: string; verified: boolean };
export type ProjectProfile = {
  project: string;
  logo?: string;
  address: string;
  description: string;
  startDate?: string;
  delivery: string;
  facts: Fact[];
  /** Ids de fotos/renders del carrusel, en orden. */
  gallery: string[];
  media: MediaRef[];
  typologies: Typology[];
  amenities: { area: string; items: string[] }[];
  payment: PaymentOption[];
  /** true solo si la distribución por piso, numeración y cocheras están confirmadas por la empresa. */
  layoutVerified: boolean;
  updated?: string;
};

const img = (id: string, src: string, label: string, kind: MediaKind, source = "grupocapitelurbano.com.py"): MediaRef => ({ id, src, label, kind, official: true, source });

/** LUZZO: perfil inicial con datos verificados (sitio oficial, brochure, ficha Amaira) y marcas de demostración. */
export const LUZZO_PROFILE: ProjectProfile = (() => {
  const gallery = LUZZO_GALLERY.map((g, i) => img(`lz-g${i + 1}`, g.src, g.label, i < 2 ? "render" : "foto"));
  const t1 = LUZZO_TYPES["1D"], t2 = LUZZO_TYPES["2D"];
  const planes = [img("lz-p1", t1.plan, "Planta oficial · 1 dormitorio · 47 m²", "plano", "Sitio oficial · brochure"), img("lz-p2", t2.plan, "Planta oficial · 2 dormitorios · 81 m²", "plano", "Sitio oficial · brochure")];
  const photos1 = t1.photos.map((src, i) => img(`lz-t1-${i}`, src, `1 dormitorio · imagen ${i + 1}`, "render"));
  const photos2 = t2.photos.map((src, i) => img(`lz-t2-${i}`, src, `2 dormitorios · imagen ${i + 1}`, "render"));
  return {
    project: "luzzo",
    logo: "lz-logo",
    address: "Calle José Bozzano, Barrio Boquerón · Ciudad del Este",
    description:
      "Primer proyecto y proyecto insignia de Grupo Capitel Urbano: edificio residencial de 13 niveles con 60 departamentos de 1 y 2 dormitorios, 60 cocheras, coworking y lobby con minimarket en planta baja, y terraza con gimnasio panorámico, sauna, laundry, SUM, dos quinchos y piscina.",
    delivery: "A confirmar (fuentes: 11/2027 y 10/2028)",
    facts: LUZZO_FACTS.map(([label, value, source]) => ({ label, value, source, verified: true })),
    gallery: gallery.map((g) => g.id),
    media: [img("lz-logo", "/images/capitel/luzzo-logo.png", "Logo de LUZZO", "logo"), ...gallery, ...planes, ...photos1, ...photos2],
    typologies: [
      { id: "lz-1d", name: t1.type, m2: t1.gross, bedrooms: 1, bathrooms: t1.baths, plan: "lz-p1", photos: photos1.map((p) => p.id), priceFrom: t1.base, currency: "USD", verified: true, source: "Sitio oficial (precio: referencia de avisos)" },
      { id: "lz-2d", name: t2.type, m2: t2.gross, bedrooms: 2, bathrooms: t2.baths, plan: "lz-p2", photos: photos2.map((p) => p.id), priceFrom: t2.base, currency: "USD", verified: true, source: "Sitio oficial (precio: referencia de avisos)" },
    ],
    amenities: LUZZO_AMENITIES.map((a) => ({ area: a.area, items: [...a.items] })),
    payment: [{ name: "20 / 60 / 20", detail: "20 % anticipo · 60 % durante la obra · 20 % a la entrega. Tomado de un aviso: ejemplo, no condición oficial.", verified: false }],
    layoutVerified: false,
  };
})();

/** Perfil vacío para un proyecto nuevo: solo lo que cargó el usuario; nada inventado. */
export const emptyProfile = (p: { id: string; location?: string; description?: string; delivery?: string }): ProjectProfile => ({
  project: p.id,
  address: p.location ?? "",
  description: p.description ?? "",
  delivery: p.delivery || "A definir",
  facts: [],
  gallery: [],
  media: [],
  typologies: [],
  amenities: [],
  payment: [],
  layoutVerified: false,
});

/** Perfil vigente de un proyecto (guardado por el usuario › perfil inicial › vacío). */
export function profileOf(s: { profiles?: Record<string, ProjectProfile> }, p: { id: string; location?: string; description?: string; delivery?: string }): ProjectProfile {
  return s.profiles?.[p.id] ?? (p.id === "luzzo" ? LUZZO_PROFILE : emptyProfile(p));
}
export const mediaById = (pr: ProjectProfile, id?: string) => (id ? pr.media.find((m) => m.id === id) : undefined);
/** Tipología de una unidad del inventario (por nombre; si no, por superficie). */
export const typologyForUnit = (pr: ProjectProfile, u: { type: string; gross: number }) =>
  pr.typologies.find((t) => t.name === u.type) ?? pr.typologies.find((t) => t.m2 === u.gross);

/** Lista de pendientes para completar un perfil (se muestra al crear un proyecto). */
export function profileChecklist(pr: ProjectProfile, unitCount: number) {
  return [
    { id: "datos", label: "Dirección, descripción y fechas", done: !!pr.address && !!pr.description && !!pr.delivery },
    { id: "fotos", label: "Fotos o renders del proyecto", done: pr.gallery.length > 0 },
    { id: "tipologias", label: "Tipologías con m², dormitorios y baños", done: pr.typologies.length > 0 },
    { id: "planos", label: "Planos de las tipologías", done: pr.typologies.length > 0 && pr.typologies.every((t) => !!t.plan) },
    { id: "unidades", label: "Torres, pisos, unidades y cocheras", done: unitCount > 0 },
    { id: "amenities", label: "Áreas comunes", done: pr.amenities.some((a) => a.items.length > 0) },
    { id: "pago", label: "Formas de pago", done: pr.payment.length > 0 },
  ];
}

export const MEDIA_LIMIT = 40;
/** Validación del perfil antes de guardarlo (motor y formulario usan la misma regla). */
export function validateProfile(pr: ProjectProfile) {
  if (pr.address.trim().length > 200 || pr.description.trim().length > 2000) throw Error("Dirección o descripción demasiado largas.");
  if (pr.startDate && !/^\d{4}-\d{2}-\d{2}$/.test(pr.startDate)) throw Error("La fecha de inicio no es válida.");
  if (pr.media.length > MEDIA_LIMIT) throw Error(`Máximo ${MEDIA_LIMIT} imágenes por proyecto.`);
  const ids = new Set(pr.media.map((m) => m.id));
  if (ids.size !== pr.media.length) throw Error("Imágenes duplicadas.");
  for (const m of pr.media) if (!m.src && !m.key) throw Error("Imagen sin archivo.");
  if (pr.gallery.some((g) => !ids.has(g)) || (pr.logo && !ids.has(pr.logo))) throw Error("La galería usa una imagen inexistente.");
  const names = new Set<string>();
  for (const t of pr.typologies) {
    if (!t.name.trim()) throw Error("Cada tipología necesita un nombre.");
    if (names.has(t.name.trim().toLocaleLowerCase("es"))) throw Error(`La tipología «${t.name}» está repetida.`);
    names.add(t.name.trim().toLocaleLowerCase("es"));
    if (!(t.m2 > 0 && t.m2 < 2000)) throw Error(`Superficie no válida en «${t.name}».`);
    if (!(Number.isInteger(t.bedrooms) && t.bedrooms >= 0 && t.bedrooms <= 10 && Number.isInteger(t.bathrooms) && t.bathrooms >= 0 && t.bathrooms <= 10)) throw Error(`Dormitorios o baños no válidos en «${t.name}».`);
    if (t.priceFrom !== undefined && !(t.priceFrom > 0)) throw Error(`Precio no válido en «${t.name}».`);
    if (t.plan && mediaById(pr, t.plan)?.kind !== "plano") throw Error(`El plano de «${t.name}» no es una imagen de plano.`);
  }
}
