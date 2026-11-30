// Grupo Capitel Urbano · capa de seguridad de DEMOSTRACIÓN (del lado del navegador).
//
// IMPORTANTE: esta aplicación es un sitio estático (Render Static Site). Sin servidor, la autenticación, las
// sesiones y los permisos de esta capa funcionan SOLO EN EL NAVEGADOR y alguien con acceso a las herramientas de
// desarrollo podría saltearlos. No es seguridad de producción: en la versión real las mismas reglas se aplican en
// el servidor (Firebase Authentication, reglas de Firestore/Storage, funciones del servidor y registro de auditoría).
// El código fuente no contiene contraseñas reales ni por defecto, ni cuentas del desarrollador: la contraseña del
// primer administrador la define el cliente en el navegador y solo se guarda su resumen PBKDF2-SHA256 con sal.

export type RoleId = "admin" | "architect" | "finance" | "sales" | "buildings" | "viewer";
export type Level = "none" | "view" | "edit";
export type ModuleId =
  | "genel" | "projeler" | "kat" | "satis" | "tahsilat" | "finans" | "hakedis"
  | "presupuesto" | "santiye" | "belge" | "takvim" | "rapor" | "arac" | "impuesto" | "edificio" | "yonetim" | "guvenlik";
export type Flags = {
  /** Ver documentos sensibles (contratos, estados de cuenta, recibos, informes, archivos). */
  sensitiveDocs: boolean;
  /** Descargar / imprimir documentos sensibles o exportar CSV. */
  download: boolean;
  /** Aprobar certificados, compras y pagos. */
  approve: boolean;
  /** Gestionar usuarios y permisos. */
  manageUsers: boolean;
  /** Ver e imprimir/guardar en PDF cotizaciones para el cliente (sin abrir contratos, recibos ni exportaciones). */
  quotes?: boolean;
};
export type Permissions = { modules: Record<ModuleId, Level>; flags: Flags };

export const ROLES: { id: RoleId; label: string; detail: string }[] = [
  { id: "admin", label: "Propietario / Administrador general", detail: "Todos los módulos, usuarios, permisos, seguridad y respaldos" },
  { id: "architect", label: "Arquitecto / Dirección técnica", detail: "Proyectos, obra, certificados, compras, presupuesto y gastos de obra; sin caja de la empresa ni datos financieros de clientes" },
  { id: "finance", label: "Administración y Finanzas", detail: "Cobranzas, caja, gastos, impuestos, vencimientos e informes" },
  { id: "sales", label: "Ventas", detail: "Unidades, reservas, clientes y contratos; no ve caja ni informes de la empresa" },
  { id: "buildings", label: "Administración de edificios", detail: "Edificios administrados, expensas, mantenimiento y reservas de amenities" },
  { id: "viewer", label: "Solo lectura", detail: "Ve pantallas operativas; no registra operaciones ni abre documentos sensibles" },
];

export const MODULES: { id: ModuleId; label: string }[] = [
  { id: "genel", label: "Panel general y centro de proyecto" },
  { id: "projeler", label: "Proyectos, departamentos y cocheras" },
  { id: "kat", label: "Canje por terreno (no se usa)" },
  { id: "satis", label: "Reservas, ventas, clientes y contratos" },
  { id: "tahsilat", label: "Cuotas, cobranzas y cuentas corrientes" },
  { id: "finans", label: "Caja y bancos de la empresa" },
  { id: "presupuesto", label: "Presupuesto y gastos de obra" },
  { id: "hakedis", label: "Gastos, proveedores, certificados y compras" },
  { id: "santiye", label: "Avance de obra" },
  { id: "belge", label: "Documentos" },
  { id: "takvim", label: "Calendario y vencimientos" },
  { id: "rapor", label: "Informes financieros" },
  { id: "arac", label: "Vehículos" },
  { id: "impuesto", label: "Impuestos" },
  { id: "edificio", label: "Administración de edificios" },
  { id: "yonetim", label: "Configuración" },
  { id: "guvenlik", label: "Centro de seguridad" },
];

const all = (l: Level) => Object.fromEntries(MODULES.map((m) => [m.id, l])) as Record<ModuleId, Level>;
const perms = (modules: Partial<Record<ModuleId, Level>>, base: Level, flags: Flags): Permissions => ({
  modules: { ...all(base), ...modules },
  flags,
});
export const ROLE_DEFAULTS: Record<RoleId, Permissions> = {
  admin: perms({}, "edit", { sensitiveDocs: true, download: true, approve: true, manageUsers: true, quotes: true }),
  architect: perms(
    { genel: "view", projeler: "edit", santiye: "edit", hakedis: "edit", presupuesto: "edit", belge: "edit", takvim: "edit", arac: "view", edificio: "view" },
    "none",
    { sensitiveDocs: false, download: false, approve: false, manageUsers: false },
  ),
  finance: perms(
    { projeler: "view", kat: "view", satis: "view", santiye: "view", edificio: "view", yonetim: "none", guvenlik: "none" },
    "edit",
    { sensitiveDocs: true, download: true, approve: false, manageUsers: false },
  ),
  sales: perms(
    { genel: "view", projeler: "view", satis: "edit", tahsilat: "view", takvim: "edit", belge: "view" },
    "none",
    { sensitiveDocs: true, download: false, approve: false, manageUsers: false, quotes: true },
  ),
  buildings: perms(
    { genel: "view", projeler: "view", edificio: "edit", takvim: "edit", belge: "view" },
    "none",
    { sensitiveDocs: false, download: false, approve: false, manageUsers: false },
  ),
  viewer: perms(
    { genel: "view", projeler: "view", satis: "view", santiye: "view", takvim: "view", arac: "view", edificio: "view" },
    "none",
    { sensitiveDocs: false, download: false, approve: false, manageUsers: false },
  ),
};

/** Ruta de la pantalla → módulo. Una ruta que no figura se considera "genel". */
export const SECTION_MODULE: Record<string, ModuleId> = {
  resumen: "genel", luzzo: "genel", proyecto: "genel", notificaciones: "genel", "mi-cuenta": "genel",
  proyectos: "projeler", unidades: "projeler",
  clientes: "satis", contratos: "satis", ventas: "satis", postventa: "satis",
  cobros: "tahsilat", "cuentas-corrientes": "tahsilat",
  caja: "finans", presupuestos: "presupuesto",
  certificaciones: "hakedis", compras: "hakedis", proveedores: "hakedis",
  "avance-de-obra": "santiye",
  documentos: "belge", expedientes: "belge",
  vencimientos: "takvim",
  informes: "rapor",
  vehiculos: "arac",
  impuestos: "impuesto",
  edificios: "edificio",
  configuracion: "yonetim",
  seguridad: "guvenlik",
};

/** Tipo de operación → permiso requerido. */
export function actionRequirement(type: string): { module: ModuleId; level: "edit"; approve?: boolean; admin?: boolean } {
  if (["receipt", "deposit-receipt", "receipt-reverse", "deposit-reverse", "reschedule", "payment", "payment-reverse"].includes(type)) return { module: "tahsilat", level: "edit" };
  if (["contract-approve", "contract-reject", "quote-approve", "adenda-decide", "rescission-decide"].includes(type)) return { module: "satis", level: "edit", approve: true };
  if (["contract-submit", "client-create", "client-update", "client-note", "lead-create", "lead-note", "lead-close", "lead-convert", "quote-create", "quote-cancel", "adenda-create", "rescission-create"].includes(type)) return { module: "satis", level: "edit" };
  if (type === "rescission-refund") return { module: "tahsilat", level: "edit" };
  if (["account-create", "account-update", "account-archive", "account-delete", "cash-op", "cash-op-reverse", "cash-count", "reconcile", "period-close"].includes(type)) return { module: "finans", level: "edit" };
  if (type === "period-reopen" || type === "treasury-policy") return { module: "finans", level: "edit", admin: true };
  if (type === "budget-revise") return { module: "presupuesto", level: "edit", approve: true };
  if (type === "budget-line-create" || type === "budget-assign") return { module: "presupuesto", level: "edit" };
  if (type === "budget-etc") return { module: "presupuesto", level: "edit", approve: true };
  if (type === "sales-policy") return { module: "yonetim", level: "edit", admin: true };
  if (["contract", "contract-status", "contract-sign", "contract-cancel", "contract-transfer", "reserve", "release", "customer", "reservation-create", "reservation-extend", "reservation-cancel", "reservation-release"].includes(type)) return { module: "satis", level: "edit" };
  if (type === "inventory-settings") return { module: "yonetim", level: "edit", admin: true };
  if (type === "unit-archive") return { module: "projeler", level: "edit", admin: true };
  if (["handover-step", "ticket-create", "ticket-update", "handover-plan"].includes(type)) return { module: "satis", level: "edit" };
  if (["handover-check", "handover-record", "ticket-work"].includes(type)) return { module: "santiye", level: "edit" };
  if (type === "handover-tech") return { module: "santiye", level: "edit" };
  if (type === "handover-saldo") return { module: "tahsilat", level: "edit" };
  if (type === "checklist-set" || type === "warranty-set") return { module: "satis", level: "edit", admin: true };
  if (["approve", "reject", "pay-order", "supplier-pay", "work-advance", "retention-release", "work-terms", "quote-pick"].includes(type)) return { module: "hakedis", level: "edit", approve: true };
  if (type === "supplier-payment-reverse") return { module: "finans", level: "edit", approve: true };
  if (type === "procurement-policy") return { module: "hakedis", level: "edit", admin: true };
  if (["supplier-create", "supplier-update", "invoice-create", "invoice-void", "reception-create", "quote-add"].includes(type)) return { module: "hakedis", level: "edit" };
  if (["request", "edit-request", "deliver", "barter", "barter-progress", "barter-offset", "work-create", "work"].includes(type)) return { module: "hakedis", level: "edit" };
  if (type === "expense") return { module: "presupuesto", level: "edit" };
  if (["share-assign", "share-step", "obligation-toggle"].includes(type)) return { module: "kat", level: "edit" };
  if (["process-step", "work-progress", "work-schedule", "task-create", "task-done", "site-log"].includes(type)) return { module: "santiye", level: "edit" };
  if (["project-create", "project-update", "project-status", "project-delete", "block-create", "unit-update", "profile-set", "parking-assign", "units-create", "unit-archive"].includes(type)) return { module: "projeler", level: "edit" };
  if (["reminder", "reminder-update", "reminder-done", "due-meta"].includes(type)) return { module: "takvim", level: "edit" };
  if (["tax-create", "tax-final", "tax-update", "tax-done"].includes(type)) return { module: "impuesto", level: "edit" };
  if (type === "document") return { module: "belge", level: "edit" };
  if (type.startsWith("vehicle") || type.startsWith("fleet")) return { module: "arac", level: "edit" };
  if (type.startsWith("bld-")) return { module: "edificio", level: "edit" };
  if (type === "fx-set") return { module: "yonetim", level: "edit" };
  if (type === "reset") return { module: "yonetim", level: "edit", admin: true };
  return { module: "genel", level: "edit" };
}

export type User = {
  id: string;
  username: string;
  email: string;
  name: string;
  role: RoleId;
  active: boolean;
  /** Permisos distintos de los del rol (solo los campos modificados). */
  overrides?: Partial<Permissions["modules"]>;
  flagOverrides?: Partial<Flags>;
  /** Proyectos a los que accede; vacío o ausente = todos los proyectos. */
  projects?: string[];
  hash: string;
  salt: string;
  iterations: number;
  /** Clave TOTP (RFC 6238) en base32. Solo demo: se guarda en el navegador. */
  totp?: string;
  failed: number;
  lockedUntil?: number;
  createdAt: number;
  lastLogin?: number;
  mustChange?: boolean;
};
export type LoginEvent = { id: string; at: number; username: string; userId?: string; ok: boolean; reason: string };
export type DocEvent = { id: string; at: number; userId: string; user: string; doc: string; kind: string; action: "view" | "download" | "denied" | "reauth" | "reauth-failed"; detail?: string };
export type SessionRecord = { sid: string; userId: string; startedAt: number; lastActive: number; endedAt?: number; endReason?: string };
export type SecuritySettings = { idleMinutes: number; absoluteHours: number; lockAfter: number; lockMinutes: number; reauthMinutes: number; require2faForAdmins: boolean };
export type SecurityStore = {
  version: 1;
  users: User[];
  logins: LoginEvent[];
  docs: DocEvent[];
  sessions: SessionRecord[];
  denied: { id: string; at: number; userId: string; user: string; what: string }[];
  settings: SecuritySettings;
};
export const DEFAULT_SETTINGS: SecuritySettings = { idleMinutes: 15, absoluteHours: 8, lockAfter: 5, lockMinutes: 5, reauthMinutes: 5, require2faForAdmins: false };
export const emptyStore = (): SecurityStore => ({ version: 1, users: [], logins: [], docs: [], sessions: [], denied: [], settings: { ...DEFAULT_SETTINGS } });

export function effectivePermissions(u: Pick<User, "role" | "overrides" | "flagOverrides">): Permissions {
  const base = ROLE_DEFAULTS[u.role] ?? ROLE_DEFAULTS.viewer;
  return { modules: { ...base.modules, ...(u.overrides ?? {}) }, flags: { ...base.flags, ...(u.flagOverrides ?? {}) } };
}
export const levelRank = (l: Level) => (l === "edit" ? 2 : l === "view" ? 1 : 0);
export function can(u: Pick<User, "role" | "overrides" | "flagOverrides"> | null, module: ModuleId, level: Level = "view") {
  if (!u) return false;
  return levelRank(effectivePermissions(u).modules[module]) >= levelRank(level);
}
export function canSection(u: Pick<User, "role" | "overrides" | "flagOverrides"> | null, section: string) {
  // Entregas: ventas ve todo; la dirección de obra entra para checklist, medidores y observaciones (sin datos del comprador).
  if (section === "postventa") return can(u, "satis", "view") || can(u, "santiye", "view");
  return can(u, SECTION_MODULE[section] ?? "genel", "view");
}
/** ¿El usuario accede a este proyecto? "all" requiere acceso a todos los proyectos. */
export function canProject(u: Pick<User, "projects"> | null, project: string) {
  if (!u) return false;
  if (!u.projects || u.projects.length === 0) return true;
  return project !== "all" && u.projects.includes(project);
}
/** ¿Se puede realizar la operación? Si no, devuelve el motivo en español. */
export function checkAction(u: Pick<User, "role" | "overrides" | "flagOverrides"> | null, type: string): string | null {
  if (!u) return "No hay una sesión iniciada.";
  const r = actionRequirement(type);
  const p = effectivePermissions(u);
  if (r.admin && u.role !== "admin") return "Esta operación está reservada al administrador general.";
  if (levelRank(p.modules[r.module]) < 2)
    return `Sin permiso: no puede registrar operaciones en “${MODULES.find((m) => m.id === r.module)!.label}”.`;
  if (r.approve && !p.flags.approve) return "Sin permiso: se requiere permiso de aprobación y pago.";
  return null;
}

/* ------------------------------ Contraseñas e identidad ------------------------------ */

export const PBKDF2_ITERATIONS = 210000;
const enc = new TextEncoder();
const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export const randomId = (p: string) => `${p}-${b64(randomBytes(9)).replace(/[^A-Za-z0-9]/g, "").slice(0, 10)}`;

export async function hashPassword(password: string, salt?: string, iterations = PBKDF2_ITERATIONS) {
  const s = salt ?? b64(randomBytes(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(s), iterations }, key, 256);
  return { hash: b64(bits), salt: s, iterations };
}
/** Comparación de tiempo constante. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function verifyPassword(u: Pick<User, "hash" | "salt" | "iterations">, password: string) {
  const { hash } = await hashPassword(password, u.salt, u.iterations);
  return same(hash, u.hash);
}
/** Regla de contraseña: 10+ caracteres, letras y números, sin el usuario. Devuelve el problema o null. */
export function passwordProblem(password: string, username = ""): string | null {
  if (password.length < 10) return "La contraseña debe tener al menos 10 caracteres.";
  if (!/[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/.test(password) || !/\d/.test(password)) return "La contraseña debe combinar letras y números.";
  if (username && password.toLocaleLowerCase("es").includes(username.toLocaleLowerCase("es"))) return "La contraseña no puede contener el nombre de usuario.";
  if (/^(.)\1+$/.test(password) || /(0123|1234|2345|3456|4567|5678|6789|qwer|asdf|contrase|password|capitel)/i.test(password))
    return "La contraseña contiene una secuencia fácil de adivinar.";
  return null;
}
/** Contraseña aleatoria fuerte que se muestra una sola vez (usuarios de ejemplo por rol). */
export function generatePassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(14);
  let s = "";
  for (const b of bytes) s += alphabet[b % alphabet.length];
  return s.slice(0, 4) + "-" + s.slice(4, 9) + "-" + s.slice(9) + (/\d/.test(s) ? "" : "7");
}

/* ------------------------------ TOTP (RFC 6238) ------------------------------ */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(bytes: Uint8Array) {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string) {
  const clean = s.replace(/=+$/, "").replace(/\s/g, "").toUpperCase();
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of clean) {
    const i = B32.indexOf(c);
    if (i < 0) throw Error("Base32 no válido");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}
export const newTotpSecret = () => base32Encode(randomBytes(20));
export async function totpCode(secret: string, at = Date.now(), step = 30, digits = 6) {
  const counter = Math.floor(at / 1000 / step);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c & 255;
    c = Math.floor(c / 256);
  }
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = mac[mac.length - 1] & 15;
  const bin = ((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
  return String(bin % 10 ** digits).padStart(digits, "0");
}
/** Verifica con tolerancia de ±1 paso (30 s) de diferencia de reloj. */
export async function verifyTotp(secret: string, code: string, at = Date.now()) {
  const c = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(c)) return false;
  for (const d of [-1, 0, 1]) if ((await totpCode(secret, at + d * 30000)) === c) return true;
  return false;
}
export const otpauthUri = (secret: string, account: string) =>
  `otpauth://totp/${encodeURIComponent("Capitel Urbano DEMO:" + account)}?secret=${secret}&issuer=${encodeURIComponent("Capitel Urbano DEMO")}&digits=6&period=30`;

/* ------------------------------ Flujo de inicio de sesión (puro) ------------------------------ */

export type LoginResult =
  | { ok: true; user: User; needsTotp: boolean }
  | { ok: false; message: string; locked?: boolean };
const GENERIC = "Usuario / correo o contraseña incorrectos.";
/**
 * Evalúa el ingreso con usuario o correo + contraseña y actualiza el almacén (intentos fallidos, bloqueo,
 * registro de ingresos). El mensaje de error no revela si el usuario existe.
 */
export async function attemptLogin(store: SecurityStore, identifier: string, password: string, now = Date.now()): Promise<{ store: SecurityStore; result: LoginResult }> {
  const id = identifier.trim().toLocaleLowerCase("es");
  const s: SecurityStore = { ...store, users: store.users.map((u) => ({ ...u })), logins: [...store.logins] };
  const log = (ok: boolean, reason: string, userId?: string) =>
    (s.logins = [{ id: randomId("ING"), at: now, username: identifier.trim().slice(0, 80), userId, ok, reason }, ...s.logins].slice(0, 300));
  const u = s.users.find((x) => x.username.toLocaleLowerCase("es") === id || x.email.toLocaleLowerCase("es") === id);
  if (!u) {
    // Mismo tiempo de respuesta para usuarios inexistentes: verificación ficticia
    await hashPassword(password || "x", "AAAAAAAAAAAAAAAAAAAAAA==", PBKDF2_ITERATIONS);
    log(false, "Usuario desconocido");
    return { store: s, result: { ok: false, message: GENERIC } };
  }
  if (!u.active) {
    log(false, "Cuenta desactivada", u.id);
    return { store: s, result: { ok: false, message: "La cuenta está desactivada. Consulte al administrador general." } };
  }
  if (u.lockedUntil && u.lockedUntil > now) {
    log(false, "Cuenta bloqueada", u.id);
    const min = Math.ceil((u.lockedUntil - now) / 60000);
    return { store: s, result: { ok: false, locked: true, message: `La cuenta se bloqueó temporalmente por intentos fallidos. Intente nuevamente en ${min} minutos.` } };
  }
  if (!(await verifyPassword(u, password))) {
    u.failed = (u.failed ?? 0) + 1;
    const left = s.settings.lockAfter - u.failed;
    if (left <= 0) {
      u.lockedUntil = now + s.settings.lockMinutes * 60000;
      u.failed = 0;
      log(false, "Contraseña incorrecta · cuenta bloqueada", u.id);
      return { store: s, result: { ok: false, locked: true, message: `Demasiados intentos fallidos. La cuenta se bloqueó por ${s.settings.lockMinutes} minutos.` } };
    }
    log(false, "Contraseña incorrecta", u.id);
    return { store: s, result: { ok: false, message: left <= 2 ? `${GENERIC} Intentos restantes: ${left}.` : GENERIC } };
  }
  u.failed = 0;
  u.lockedUntil = undefined;
  const needsTotp = !!u.totp;
  if (!needsTotp) {
    u.lastLogin = now;
    log(true, "Ingreso correcto", u.id);
  }
  return { store: s, result: { ok: true, user: u, needsTotp } };
}

export function sessionExpired(sess: Pick<SessionRecord, "startedAt" | "lastActive">, settings: SecuritySettings, now = Date.now()): string | null {
  if (now - sess.lastActive > settings.idleMinutes * 60000) return "La sesión se cerró por inactividad.";
  if (now - sess.startedAt > settings.absoluteHours * 3600000) return "La sesión venció.";
  return null;
}
export const reauthValid = (reauthAt: number | undefined, settings: SecuritySettings, now = Date.now()) =>
  !!reauthAt && now - reauthAt < settings.reauthMinutes * 60000;

export const roleLabel = (r: RoleId) => ROLES.find((x) => x.id === r)?.label ?? r;
