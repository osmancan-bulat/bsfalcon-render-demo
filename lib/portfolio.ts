// Grupo Capitel Urbano S.A. — información pública verificada (consulta: 28 nov 2026).
// Fuentes: grupocapitelurbano.com.py (sitio oficial), brochure oficial de LUZZO (PDF) y ficha de Amaira.
// Solo se registran datos publicados; lo demás se marca como dato de demostración. Ver RESEARCH.md.
export type PortfolioItem = {
  id: string;
  name: string;
  kind: string;
  location: string;
  /** Datos publicados. */
  facts: string;
  status: "En obra · venta en pozo" | "En planificación";
  image?: string;
  source: string;
  /** Id del proyecto gestionado en la demo (si existe). */
  demoProject?: string;
};

export const PORTFOLIO: PortfolioItem[] = [
  {
    id: "luzzo",
    name: "LUZZO",
    kind: "Edificio residencial · proyecto insignia",
    location: "Calle José Bozzano · Barrio Boquerón · Ciudad del Este",
    facts: "13 niveles · 60 departamentos (20 de 1 dormitorio y 40 de 2 dormitorios) · 47–81 m² · 60 cocheras · amenities en planta baja y terraza",
    status: "En obra · venta en pozo",
    image: "/images/capitel/fachada-hum-1.webp",
    source: "grupocapitelurbano.com.py · brochure oficial LUZZO",
    demoProject: "luzzo",
  },
  {
    id: "plan-2027",
    name: "Nuevo edificio 2027",
    kind: "Nombre y características a definir",
    location: "A definir",
    facts: "Proyecto mencionado por la dirección de la empresa. Sin datos publicados.",
    status: "En planificación",
    source: "Conversación con la empresa (no publicado)",
  },
  {
    id: "plan-2028",
    name: "Nuevo edificio 2028",
    kind: "Nombre y características a definir",
    location: "A definir",
    facts: "Proyecto mencionado por la dirección de la empresa. Sin datos publicados.",
    status: "En planificación",
    source: "Conversación con la empresa (no publicado)",
  },
];

/** Avisos de terceros no se gestionan en la demo. */
export const LISTINGS: string[] = [];

export const COMPANY = {
  name: "Grupo Capitel Urbano",
  legal: "Grupo Capitel Urbano S.A.",
  kind: "Desarrolladora inmobiliaria",
  city: "Ciudad del Este · Paraguay",
  slogan: "Invertí con visión, construí tu futuro.",
  pillars: ["Criterio", "Respaldo", "Visión", "Transparencia", "Profesionalismo"],
  process: ["Investigación y análisis", "Diseño y planificación", "Gestión y ejecución", "Comercialización estratégica", "Entrega y postventa"],
  web: "grupocapitelurbano.com.py",
  instagram: "@capitelurbano",
};

/** Datos publicados de LUZZO con su fuente. */
export const LUZZO_FACTS: [string, string, string][] = [
  ["Ubicación", "Calle José Bozzano, Barrio Boquerón, Ciudad del Este", "Brochure oficial"],
  ["Niveles", "13", "Sitio oficial · brochure"],
  ["Departamentos", "60 · 20 de 1 dormitorio y 40 de 2 dormitorios", "Brochure oficial"],
  ["Cocheras", "60", "Sitio oficial"],
  ["Tipologías", "47 m² · 1 dormitorio · 1 baño — 81 m² · 2 dormitorios · 2 baños", "Sitio oficial"],
  ["Estado comercial", "Venta en pozo", "Ficha Amaira"],
  ["Entrega", "A confirmar: una fuente indica 11/2027 y otra 10/2028", "Ficha Amaira · avisos"],
];
export const LUZZO_AMENITIES: { area: string; items: string[] }[] = [
  { area: "Planta baja", items: ["Coworking y sala de reuniones", "Lobby con espacios de estar", "Minimarket self check-out", "Cocheras"] },
  { area: "Terraza", items: ["Gimnasio con vista panorámica", "Sauna", "Laundry", "Salón de usos múltiples (SUM)", "Dos quinchos con parrilla", "Piscina"] },
];
export const LUZZO_GALLERY: { src: string; label: string }[] = [
  { src: "/images/capitel/fachada-hum-1.webp", label: "Fachada al atardecer" },
  { src: "/images/capitel/fachada-ok.webp", label: "Fachada" },
  { src: "/images/capitel/aerea-1.webp", label: "Vista aérea de las amenities" },
  { src: "/images/capitel/piscina-1.webp", label: "Piscina" },
  { src: "/images/capitel/gym-1.webp", label: "Gimnasio" },
  { src: "/images/capitel/quincho-1.webp", label: "Quincho con parrilla" },
  { src: "/images/capitel/sum-1.webp", label: "SUM" },
  { src: "/images/capitel/sauna-1.webp", label: "Sauna" },
  { src: "/images/capitel/lobby-1.webp", label: "Lobby con minimarket" },
  { src: "/images/capitel/coworking-1.webp", label: "Coworking" },
  { src: "/images/capitel/terraza-1.webp", label: "Terraza" },
];
