// Centro de proyecto y perfiles reutilizables: proyecto nuevo independiente de LUZZO, perfil y planos, inventario
// único (panel = centro), finanzas por proyecto y moneda, y permisos de los seis roles. Todo en memoria: las pruebas
// no dejan registros guardados.
import assert from "node:assert/strict";
import fs from "node:fs";
import { seedState, applyAction } from "../lib/enterprise.ts";
import { setCurrencyView } from "../lib/currency.ts";
import { resetCatalogCache, syncCatalog } from "../lib/catalog.ts";
import { units } from "../lib/units.ts";
import { projectStatus, currencySummary, projectInventory } from "../lib/panel.ts";
import { centerAccess, visibleTabs, commercial, projectFinance, projectWorks, projectObligations } from "../lib/project-center.ts";
import { profileOf, validateProfile, LUZZO_PROFILE, profileChecklist, typologyForUnit, MEDIA_LIMIT } from "../lib/project-profile.ts";
import { validateMedia } from "../lib/media.ts";
import { ROLES } from "../lib/security.ts";

let checks = 0;
const test = (name, fn) => {
  try {
    resetCatalogCache();
    fn();
  } finally {
    setCurrencyView(null);
    resetCatalogCache();
    syncCatalog(seedState);
  }
  checks++;
  console.log("PASS:", name);
};
const seed = () => structuredClone(seedState);
const NEW = { name: "Torre de Prueba", code: "TPR", location: "Ciudad del Este (prueba)", delivery: "A definir", description: "Proyecto de prueba automática" };
const newProject = (s0 = seed()) => {
  let s = applyAction(s0, { type: "project-create", record: NEW });
  const id = s.projectsCustom.at(-1).id;
  s = applyAction(s, { type: "block-create", project: id, block: "A", floors: 3, perFloor: 4, startFloor: 1, unitType: "2 dormitorios", gross: 81, listPrice: 120000, facade: "Frente", parking: true });
  return { s, id };
};
const sale = (id, project, over = {}) => ({
  id, project, name: "Comprador de prueba", unit: id.split("-").pop(), price: 500000000, listPrice: 500000000, deposit: 0, depositExpected: 100000000,
  installment: 0, paidMonths: 0, currency: "PYG",
  plan: { deposits: [{ amount: 100000000, due: "2026-11-20" }], count: 10, firstDue: "2026-12-15", interim: [] },
  ...over,
});

test("LUZZO is the first profile: verified data, official plans and photos, demo layout marked", () => {
  const pr = profileOf(seed(), { id: "luzzo" });
  assert.equal(pr, LUZZO_PROFILE);
  assert.deepEqual(pr.typologies.map((t) => [t.m2, t.bedrooms, t.bathrooms, t.verified]), [[47, 1, 1, true], [81, 2, 2, true]]);
  for (const t of pr.typologies) assert.equal(pr.media.find((m) => m.id === t.plan)?.kind, "plano");
  assert(pr.media.every((m) => m.official && m.src?.startsWith("/images/capitel/")), "only official LUZZO images");
  assert.equal(pr.layoutVerified, false, "floor layout is demo data");
  assert(pr.payment.every((o) => !o.verified), "20/60/20 is an example");
  assert(pr.facts.every((f) => f.verified && f.source));
  assert.doesNotThrow(() => validateProfile(pr));
  // Cada unidad de LUZZO encuentra su tipología oficial
  for (const u of units.filter((x) => x.project === "luzzo")) assert(typologyForUnit(pr, u), u.id);
});

test("A second project is created, profiled and managed independently of LUZZO", () => {
  const before = seed();
  const { s: s1, id } = newProject(before);
  const pr0 = profileOf(s1, { id, location: NEW.location, description: NEW.description, delivery: NEW.delivery });
  assert.equal(pr0.typologies.length, 0, "nothing invented for a new project");
  assert(profileChecklist(pr0, 12).some((c) => !c.done));
  const profile = {
    ...pr0,
    startDate: "2027-03-01",
    media: [
      { id: "m-plano", key: "k-plano", label: "Planta tipo", kind: "plano", official: false },
      { id: "m-foto", key: "k-foto", label: "Render fachada", kind: "render", official: false },
    ],
    gallery: ["m-foto"],
    typologies: [{ id: "t1", name: "2 dormitorios", m2: 81, bedrooms: 2, bathrooms: 2, plan: "m-plano", photos: [], priceFrom: 120000, currency: "USD", verified: false }],
    amenities: [{ area: "Terraza", items: ["Piscina"] }],
    payment: [{ name: "Contado", detail: "Pago total a la firma", verified: false }],
  };
  const s = applyAction(s1, { type: "profile-set", project: id, profile });
  const pr = profileOf(s, { id });
  assert.equal(pr.typologies[0].plan, "m-plano");
  assert(profileChecklist(pr, 12).every((c) => c.done));
  const inv = projectInventory(s, id);
  assert.equal(inv.total, 12);
  assert.equal(inv.parking.total, 12, "one parking space per unit");
  assert.equal(inv.counts["Disponible"], 12);
  assert(units.filter((u) => u.project === id).every((u) => typologyForUnit(pr, u)?.id === "t1"), "units linked to the typology plan");
  assert.deepEqual(projectInventory(s, "luzzo"), projectInventory(before, "luzzo"), "LUZZO unchanged");
  assert.deepEqual(profileOf(s, { id: "luzzo" }), LUZZO_PROFILE, "LUZZO profile unchanged");
});

test("Finance per project and currency: a PYG sale in the new project never touches LUZZO or USD", () => {
  const { s: s0, id } = newProject();
  const unit = units.find((u) => u.project === id).id;
  const s = applyAction(s0, { type: "contract", record: sale(unit, id) });
  const n = currencySummary(s, "PYG", id);
  assert.equal(n.contracted, 500000000);
  assert.equal(n.contracts, 1);
  assert.equal(currencySummary(s, "USD", id).contracts, 0);
  for (const c of ["USD", "PYG"]) {
    const a = currencySummary(s, c, "luzzo"), b = currencySummary(s0, c, "luzzo");
    assert.deepEqual({ ...a }, { ...b }, `LUZZO ${c} unchanged`);
  }
  assert.equal(currencySummary(s, "PYG").contracted, currencySummary(s0, "PYG").contracted + 500000000, "company total adds within PYG only");
  assert.equal(currencySummary(s, "USD").contracted, currencySummary(s0, "USD").contracted);
  const inv = projectInventory(s, id);
  assert.equal(inv.counts["Vendida"], 1);
  assert.equal(inv.parking.linked, 1);
  // La misma unidad no puede venderse dos veces
  assert.throws(() => applyAction(s, { type: "contract", record: sale(unit, id, { name: "Otro comprador" }) }));
  // Un proyecto con ventas no se elimina
  assert.throws(() => applyAction(s, { type: "project-delete", id }), /no puede eliminarse/);
});

test("Panel and project center share one inventory and one progress engine (34 linked parking spaces)", () => {
  const s = seed();
  const inv = projectInventory(s, "luzzo");
  const panel = projectStatus(s);
  assert.equal(panel.parking.linked, inv.parking.linked);
  assert.equal(inv.parking.linked, 34);
  assert.equal(panel.stock.sold, inv.counts["Vendida"]);
  assert.equal(panel.stock.reserved, inv.counts["Reservada"] + inv.counts["En firma"]);
  assert.equal(Object.values(inv.counts).reduce((a, b) => a + b, 0), inv.total, "one status per unit");
  assert.equal(projectWorks(s, "luzzo", centerAccess(null)).progress.value, panel.progress.value);
  const src = fs.readFileSync("components/capitel/project-center.tsx", "utf8");
  assert(!/unitTaken/.test(src), "no second inventory rule in the center");
});

test("Profile and media validation: duplicates, wrong plan type, dates, size and file type", () => {
  const base = { ...profileOf(seed(), { id: "x" }), project: "x" };
  assert.throws(() => validateProfile({ ...base, typologies: [{ id: "a", name: "1D", m2: 40, bedrooms: 1, bathrooms: 1, photos: [], currency: "USD", verified: false }, { id: "b", name: "1d", m2: 41, bedrooms: 1, bathrooms: 1, photos: [], currency: "USD", verified: false }] }), /repetida/);
  assert.throws(() => validateProfile({ ...base, media: [{ id: "f", key: "k", label: "f", kind: "foto", official: false }], typologies: [{ id: "a", name: "A", m2: 40, bedrooms: 1, bathrooms: 1, plan: "f", photos: [], currency: "USD", verified: false }] }), /plano/);
  assert.throws(() => validateProfile({ ...base, startDate: "01/03/2027" }), /fecha/);
  assert.throws(() => validateProfile({ ...base, media: Array.from({ length: MEDIA_LIMIT + 1 }, (_, i) => ({ id: `m${i}`, key: `k${i}`, label: "x", kind: "foto", official: false })) }), /Máximo/);
  assert.throws(() => validateMedia({ name: "plano.pdf", size: 1000, type: "application/pdf" }), /Formato/);
  assert.throws(() => validateMedia({ name: "foto.jpg", size: 5 * 1024 * 1024, type: "image/jpeg" }), /pesar/);
  assert.doesNotThrow(() => validateMedia({ name: "foto.webp", size: 800000, type: "image/webp" }));
  // La acción del motor aplica la misma validación
  const { s, id } = newProject();
  assert.throws(() => applyAction(s, { type: "profile-set", project: id, profile: { ...profileOf(s, { id }), startDate: "mañana" } }));
  assert.throws(() => applyAction(s, { type: "profile-set", project: "luzzo", profile: { ...profileOf(s, { id }) } }), /no corresponde/);
});

test("Deleting a test project removes its units and profile (cleanup)", () => {
  const { s: s0, id } = newProject();
  const s1 = applyAction(s0, { type: "profile-set", project: id, profile: { ...profileOf(s0, { id }), description: "Temporal" } });
  const s = applyAction(s1, { type: "project-delete", id });
  assert(!s.projectsCustom.some((p) => p.id === id));
  assert(!(s.unitsCustom ?? []).some((u) => u.project === id));
  assert(!s.profiles?.[id], "profile removed");
});

test("Six roles: tabs, blocks and totals follow the central permissions (no indirect leaks)", () => {
  const s = seed();
  const tabs = (r, extra = {}) => visibleTabs(centerAccess({ role: r, ...extra })).map((t) => t.id);
  assert.deepEqual(tabs("admin"), ["resumen", "comercial", "finanzas", "obra", "documentos"]);
  assert.deepEqual(tabs("finance"), ["resumen", "comercial", "finanzas", "obra", "documentos"]);
  assert(!tabs("architect").includes("finanzas"), "architect: no finance tab");
  assert(tabs("architect").includes("obra"));
  assert(!tabs("buildings").includes("finanzas") && !tabs("buildings").includes("obra"));
  for (const r of ["architect", "buildings", "viewer"]) {
    const x = centerAccess({ role: r });
    assert.deepEqual(projectFinance(s, "luzzo", x), { rows: [], upcoming: [] }, `${r}: no money`);
  }
  const arch = centerAccess({ role: "architect" });
  const c = commercial(s, "luzzo", arch);
  assert.equal(c.clients.length, 0, "architect: no client names");
  assert.equal(c.signing.length, 0);
  assert(c.inventory.total === 60, "architect still sees the inventory");
  assert(projectWorks(s, "luzzo", arch).budget && projectWorks(s, "luzzo", arch).requests.length > 0, "architect: budget and certificates");
  const sales = centerAccess({ role: "sales" });
  assert.equal(projectWorks(s, "luzzo", sales).budget, null, "sales: no budget");
  assert.equal(projectWorks(s, "luzzo", sales).requests.length, 0, "sales: no certificates or purchases");
  assert(commercial(s, "luzzo", sales).clients.length > 0);
  assert(!projectObligations(s, "luzzo", { role: "sales" }, sales).dues.some((d) => ["Impuestos", "Proveedores"].includes(d.cat)));
  // Permiso adicional otorgado por el propietario
  const granted = centerAccess({ role: "architect", overrides: { tahsilat: "view" } });
  assert(visibleTabs(granted).some((t) => t.id === "finanzas"));
  assert(projectFinance(s, "luzzo", granted).rows.length > 0 && projectFinance(s, "luzzo", granted).upcoming.length > 0);
  // Solo caja (sin cobranzas): sin cobros próximos ni datos de clientes
  const cashOnly = centerAccess({ role: "viewer", overrides: { finans: "view" } });
  assert.equal(projectFinance(s, "luzzo", cashOnly).upcoming.length, 0);
  for (const { id } of ROLES) assert(visibleTabs(centerAccess({ role: id }))[0].id === "resumen");
  const src = fs.readFileSync("components/capitel/project-center.tsx", "utf8");
  assert(/x\.collections && f\.rows\.map/.test(src), "overdue amounts need collections permission");
  assert(/x\.sell && <Link/.test(src) && /x\.collect && <Link/.test(src) && /x\.editProfile && <button/.test(src), "buttons gated");
});

test("Parking: every space belongs to exactly one unit and cannot be assigned twice", () => {
  const { s: s0, id } = newProject();
  const s = applyAction(s0, { type: "block-create", project: id, block: "B", floors: 2, perFloor: 3, startFloor: 1, unitType: "2 dormitorios", gross: 81, listPrice: 120000, facade: "Frente", parking: true });
  for (const pid of ["luzzo", id]) {
    const codes = units.filter((u) => u.project === pid && u.parking).map((u) => u.parking);
    assert.equal(new Set(codes).size, codes.length, `${pid}: unique parking codes`);
  }
  const all = units.filter((u) => u.parking).map((u) => `${u.project}:${u.parking}`);
  assert.equal(new Set(all).size, all.length);
  // La cochera sigue a su unidad: no hay acción que la reasigne y una unidad vendida no se edita
  const sold = units.find((u) => u.project === "luzzo" && u.parking && s.contracts.concat([]).length >= 0 && seedState.contracts.some((c) => c.id === u.id));
  if (sold) assert.throws(() => applyAction(s, { type: "unit-update", id: sold.id, patch: { type: sold.type, gross: sold.gross, listPrice: sold.listPrice, facade: sold.facade } }), /no puede editarse/);
  const inv = projectInventory(s, id);
  assert.equal(inv.parking.total, 18);
  assert.equal(inv.parking.linked + inv.parking.byStatus["Disponible"], inv.parking.total);
});

test("Browser storage full: images are not added and the user gets a clear message; records are rolled back (stage 5)", () => {
  const media = fs.readFileSync("lib/media.ts", "utf8");
  assert(/t\.onabort = \(\) => \{ d\.close\(\); reject\(Error\(STORAGE_FULL\)\)/.test(media), "abort (quota) handled");
  assert(/catch \{\s*d\.close\(\);\s*return reject\(Error\(STORAGE_FULL\)\)/.test(media), "synchronous quota error handled");
  assert(/No se perdió ningún dato/.test(media));
  const editor = fs.readFileSync("components/capitel/project-editor.tsx", "utf8");
  // La imagen se guarda antes de agregarla al perfil; si falla, el perfil no cambia
  assert(/await putMedia\(key, f\);\s*out\.push/.test(editor));
  assert(/for \(const k of removedKeys\) await deleteMedia\(k\)/.test(editor) && editor.indexOf("deleteMedia(k)") > editor.indexOf('act({ type: "profile-set"'), "files removed only after a successful save");
  const ctx = fs.readFileSync("components/enterprise/context.tsx", "utf8");
  // Etapa 5: si el guardado falla, la operación no se aplica (ya no queda visible "hasta recargar").
  assert(/La operación NO se aplicó y los datos anteriores están intactos/.test(ctx), "record save failure is explained and rolled back");
});

console.log(`${checks} project suites passed.`);
