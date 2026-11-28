// Catálogo de identidades ficticias. Todas las personas y empresas son inventadas; no tienen relación con
// clientes, empleados ni proveedores reales de Grupo Capitel Urbano.
// El nombre se deriva del número de registro: el mismo número da siempre la misma persona.
const FIRST = [
  "Lucía", "Martín", "Valentina", "Diego", "Camila", "Santiago", "Florencia", "Matías", "Sofía",
  "Rodrigo", "Micaela", "Gustavo", "Paula", "Federico", "Natalia", "Hernán", "Carolina", "Andrés",
  "Romina", "Pablo", "Agustina", "Ramón", "Belén", "Joaquín", "Gabriela",
];
const LAST = [
  "Benítez", "Giménez", "Acosta", "Ortiz", "Duarte", "Villalba", "Cabrera", "Franco",
  "Rojas", "Sosa", "Martínez", "Fernández", "Cáceres", "Ayala", "Ramírez", "Galeano",
  "Insfrán", "Meza", "Báez", "Núñez", "López", "Zárate", "Aquino", "Riveros",
];

/**
 * Nombre del n-ésimo cliente ficticio. 25 nombres × 24 apellidos; por el teorema chino del resto es único
 * para n < 600 (nombre n mod 25, apellido 7n mod 24; 7 y 24 son coprimos).
 */
export const personName = (n: number) =>
  `${FIRST[(n + 19) % 25]} ${LAST[(n * 7 + 9) % 24]}`;

/** Contratistas y proveedores ficticios. */
export const FIRM = {
  yapi: "Estructuras del Paraná S.R.L.",
  teknik: "Instalaciones Itaipú S.A.",
  cephe: "Fachadas y Aberturas del Este",
  demir: "Aceros Alto Paraná",
  aluminyum: "Vidriería Monday",
} as const;

/** Asesores comerciales ficticios. */
export const ADVISORS = ["Agustina Rojas · Ventas", "Federico Ayala · Ventas"];

/** Nombres genéricos de versiones anteriores → identidades ficticias actuales. */
const LEGACY_FIRMS: [string, string][] = [
  ["Constructora demo", FIRM.yapi],
  ["Instalaciones demo", FIRM.teknik],
  ["Fachadas demo", FIRM.cephe],
  ["Aceros demo", FIRM.demir],
  ["Aberturas demo", FIRM.aluminyum],
  ["Asesor demo 1", ADVISORS[0]],
  ["Asesor demo 2", ADVISORS[1]],
];

/** Reemplaza nombres de versiones anteriores ("Cliente demo 081") por la identidad ficticia del mismo número. */
export function renameLegacy(text: string): string {
  let out = text.replace(/Cliente demo (\d{1,3})/g, (_, n) => personName(Number(n)));
  for (const [from, to] of LEGACY_FIRMS) out = out.split(from).join(to);
  return out;
}
