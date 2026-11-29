// Permisos centrales (DEMO): búsqueda, notificaciones, vencimientos, menús, barra inferior y apertura de registros
// para los seis roles, permisos adicionales por usuario y restricción por proyecto.
import assert from "node:assert/strict";
import fs from "node:fs";
import { seedState, customerList } from "../lib/enterprise.ts";
import { setCurrencyView } from "../lib/currency.ts";
import { search, buildIndex, fold } from "../lib/search.ts";
import { spaceDues, spaceCounts, dueBoard } from "../lib/panel.ts";
import { canSeeRecord, canSeeDue, canOpenFile, canOpenSection, RECORD_MODULE } from "../lib/access.ts";
import { ROLES, SECTION_MODULE } from "../lib/security.ts";
import { DEV_MENU, BLD_MENU, visibleMenu, bottomItems } from "../components/capitel/nav-config.ts";

let checks = 0;
const test = (name, fn) => {
  try {
    fn();
  } finally {
    setCurrencyView(null);
  }
  checks++;
  console.log("PASS:", name);
};
const s = structuredClone(seedState);
const role = (r, extra = {}) => ({ role: r, ...extra });
const kinds = (hits) => new Set(hits.map((h) => h.kind));
const QUERIES = ["benitez", "CER-014", "AACB", "IRE", "104", "C-04", "LUZZO", "Estructuras", "REC-D01", "planos", "quincho", "ascensor", "propietario", "expensa", "OC-023", "Duarte"];

test("Search never returns a record the role cannot see (six roles, all record types)", () => {
  for (const { id } of ROLES)
    for (const q of QUERIES)
      for (const h of search(s, q, { viewer: role(id) }))
        assert(canSeeRecord(role(id), h.kind, h.project), `${id} sees ${h.kind} for "${q}"`);
});

test("Regression: Ventas no longer finds or opens certificates, purchases, vehicles or taxes", () => {
  const sales = role("sales");
  assert.equal(search(s, "CER-014", { viewer: sales }).length, 0);
  assert.equal(search(s, "OC-023", { viewer: sales }).length, 0);
  assert.equal(search(s, "AACB", { viewer: sales }).length, 0);
  assert(!kinds(search(s, "IRE", { viewer: sales })).has("tax"));
  assert(kinds(search(s, "benitez", { viewer: sales })).has("customer"), "sales still finds clients");
  assert.equal(canOpenFile(sales, { type: "request", id: "CER-014" }), false);
  // El detalle tampoco se filtra por nombre, monto o descripción
  const text = JSON.stringify(search(s, "Estructuras", { viewer: sales }));
  assert(!/612|Estructuras del Paraná/.test(text));
});

test("Role coverage: architect, finance, buildings, viewer and owner see exactly their areas", () => {
  const k = (r, q) => kinds(search(s, q, { viewer: role(r) }));
  // Arquitecto: obra, certificados y compras; sin clientes, cobros ni impuestos; deptos sin nombre del comprador
  assert(k("architect", "CER-014").has("request"));
  assert(!k("architect", "benitez").has("customer") && !k("architect", "benitez").has("contract") && !k("architect", "benitez").has("receipt"));
  assert(!search(s, "benitez", { viewer: role("architect") }).some((h) => /Benítez/.test(h.title + h.detail)));
  assert(!k("architect", "IRE").has("tax"));
  // Finanzas y propietario: todo
  for (const r of ["finance", "admin"]) for (const kind of ["customer", "request", "vehicle", "tax", "resident"]) {
    const q = { customer: "benitez", request: "CER-014", vehicle: "AACB", tax: "IRE", resident: "propietario" }[kind];
    assert(k(r, q).has(kind), `${r} ${kind}`);
  }
  // Edificios: solo el edificio simulado y proyectos
  assert(k("buildings", "propietario").has("resident"));
  assert.equal(search(s, "benitez", { viewer: role("buildings") }).length, 0);
  assert.equal(search(s, "CER-014", { viewer: role("buildings") }).length, 0);
  // Solo lectura: ventas y vehículos (vista), sin certificados ni impuestos
  assert(k("viewer", "benitez").has("customer") && k("viewer", "AACB").has("vehicle"));
  assert.equal(search(s, "CER-014", { viewer: role("viewer") }).length, 0);
});

test("Per-user permissions granted by the owner change search, notifications and record access at once", () => {
  const plain = role("sales");
  const granted = role("sales", { overrides: { hakedis: "view", impuesto: "view" } });
  assert.equal(search(s, "CER-014", { viewer: plain }).length, 0);
  assert.equal(search(s, "CER-014", { viewer: granted }).length, 1);
  assert(canOpenFile(granted, { type: "request", id: "CER-014" }));
  const cats = (v) => new Set(spaceDues(s, "obra", { viewer: v }).map((d) => d.cat));
  assert(!cats(plain).has("Impuestos") && cats(granted).has("Impuestos") && cats(granted).has("Proveedores"));
  // Quitar un permiso propio del rol también se respeta
  const revoked = role("finance", { overrides: { tahsilat: "none" } });
  assert(!kinds(search(s, "benitez", { viewer: revoked })).has("installment"));
  assert(!spaceDues(s, "obra", { viewer: revoked }).some((d) => d.cat === "Cuotas de clientes"));
});

test("Project-restricted users only see records of their projects (company-wide records stay)", () => {
  const other = role("admin", { projects: ["otro"] });
  assert.equal(search(s, "benitez", { viewer: other }).length, 0);
  assert.equal(search(s, "LUZZO", { viewer: other }).length, 0);
  assert(kinds(search(s, "IRE", { viewer: other })).has("tax"), "taxes are company-wide");
  assert(!spaceDues(s, "obra", { viewer: other }).some((d) => d.cat === "Cuotas de clientes"));
  assert(!canOpenFile(other, { type: "customer", id: "luzzo-4" }));
  assert(canSeeRecord(role("admin", { projects: ["luzzo"] }), "customer", "luzzo"));
});

test("Search works in both currencies, without accents, and goes straight to the record", () => {
  const pygName = (() => { setCurrencyView("PYG"); const n = customerList(s)[0].name; setCurrencyView(null); return n; })();
  setCurrencyView("USD");
  assert(search(s, pygName).some((h) => h.kind === "customer" && h.currency === "PYG"), "PYG client found while USD is selected");
  assert(search(s, "CER-014").length === 1, "PYG certificate found while USD is selected");
  setCurrencyView("PYG");
  assert(search(s, "Benítez").some((h) => h.currency === "USD"), "USD client found while PYG is selected");
  setCurrencyView(null);
  assert.deepEqual(search(s, "benitez").map((h) => h.key), search(s, "BENÍTEZ").map((h) => h.key));
  assert.equal(fold("Ñandutí Ramírez"), "nanduti ramirez");
  const routes = fs.readFileSync("app/[section]/page.tsx", "utf8").match(/"([a-z-]+)",/g).map((x) => x.slice(1, -2));
  for (const e of buildIndex(s)) {
    const path = e.href.split("/")[1];
    assert(routes.includes(path), e.href);
    if (e.kind !== "project") assert(/abrir=[a-z]+:/.test(e.href), `direct link ${e.href}`);
  }
  // Sin restos de otras empresas en la búsqueda
  const src = ["lib/search.ts", "components/capitel/global-search.tsx", "components/enterprise/finder.tsx"].map((f) => fs.readFileSync(f, "utf8")).join("\n");
  assert(!/503F|CTR-ALN|tur=is|Alion|Falcon|Güzel/i.test(fs.readFileSync("components/capitel/global-search.tsx", "utf8") + fs.readFileSync("lib/search.ts", "utf8")));
  assert(!/SearchResults/.test(fs.readFileSync("components/workspace.tsx", "utf8")), "old search no longer used");
  void src;
});

test("Notifications, bell, menu badge, due center and panel agree for every role and workspace", () => {
  for (const { id } of ROLES)
    for (const space of ["obra", "edificios"]) {
      const v = role(id);
      const xs = spaceDues(s, space, { viewer: v, project: "all" });
      assert(xs.every((d) => canSeeDue(v, d)), `${id} ${space}`);
      if (space === "obra") assert.equal(spaceCounts(s, space, { viewer: v, project: "all" }).overdue, dueBoard(s, { viewer: v, project: "all" }).windows.vencidos.items.length, id);
    }
  const sales = new Set(spaceDues(s, "obra", { viewer: role("sales") }).map((d) => d.cat));
  for (const c of ["Impuestos", "Vehículos · seguro", "Vehículos · mantenimiento", "Proveedores"]) assert(!sales.has(c), c);
  const arch = new Set(spaceDues(s, "obra", { viewer: role("architect") }).map((d) => d.cat));
  assert(arch.has("Proveedores") && !arch.has("Cuotas de clientes") && !arch.has("Impuestos"));
  assert.equal(spaceDues(s, "edificios", { viewer: role("sales") }).length, 0, "sales has no building simulation");
  assert(spaceDues(s, "edificios", { viewer: role("buildings") }).length > 0);
  // El edificio simulado nunca entra en la constructora
  assert(spaceDues(s, "obra").every((d) => !["Expensas", "Gastos del edificio", "Mantenimiento y servicios"].includes(d.cat)));
  // Los vencimientos abren su registro
  assert(spaceDues(s, "obra").filter((d) => d.cat !== "Recordatorios").every((d) => /abrir=/.test(d.href)));
});

test("Menus and bottom bar only offer screens the role can open; Edificios has its own bar without Cobros", () => {
  for (const { id } of ROLES) {
    const v = role(id);
    for (const menu of [DEV_MENU, BLD_MENU]) for (const sec of visibleMenu(menu, v)) for (const i of sec.items) assert(canOpenSection(v, i.section), `${id} ${i.id}`);
    for (const space of ["obra", "edificios"]) for (const i of bottomItems(space, v)) assert(canOpenSection(v, i.section), `${id} bottom ${i.id}`);
    assert(!bottomItems("edificios", v).some((i) => i.id === "cobros"), `${id} edificios`);
  }
  assert.deepEqual(bottomItems("edificios", role("admin")).map((i) => i.title), ["Inicio", "Vencimientos", "Expensas", "Edificio"]);
  assert.deepEqual(bottomItems("obra", role("admin")).map((i) => i.title), ["Inicio", "Vencimientos", "Cobros", "LUZZO"]);
  assert(!bottomItems("obra", role("architect")).some((i) => i.id === "cobros"), "architect has no Cobros button");
  assert.deepEqual(visibleMenu(DEV_MENU, role("admin")).map((x) => x.title), ["Operación", "Finanzas", "Obra y empresa", "Sistema"]);
  assert(!visibleMenu(DEV_MENU, role("sales")).some((x) => x.title === "Finanzas"));
  assert.equal(BLD_MENU.flatMap((x) => x.items).filter((i) => i.tab).length, 13, "13 building sections in the menu");
});

test("Direct URL access, Mi cuenta and 404: same central rule everywhere", () => {
  const routes = fs.readFileSync("app/[section]/page.tsx", "utf8").match(/"([a-z-]+)",/g).map((x) => x.slice(1, -2));
  for (const r of Object.keys(SECTION_MODULE)) assert(routes.includes(r), r);
  assert(routes.includes("mi-cuenta"));
  for (const { id } of ROLES) assert(canOpenSection(role(id), "mi-cuenta"), id);
  assert(!canOpenSection(role("sales"), "caja") && !canOpenSection(role("architect"), "caja") && canOpenSection(role("architect"), "presupuestos"));
  const ws = fs.readFileSync("components/workspace.tsx", "utf8");
  assert(/!allowed\(section\) \? \(\s*<AccessDenied/.test(ws), "URL guard uses the central rule");
  assert(/canOpenFile\(viewer, file\)/.test(ws), "record panels guarded");
  assert(fs.existsSync("app/not-found.tsx"));
  const rh = fs.readFileSync("components/capitel/record-host.tsx", "utf8");
  assert(/canSeeRecord\(viewer, entry\.kind, entry\.project\)/.test(rh) && /No tiene permiso para ver este registro/.test(rh));
  for (const k of Object.keys(RECORD_MODULE)) assert(RECORD_MODULE[k]);
});

test("Exports: every CSV passes the download gate, and the sales CSV hides collections without permission", () => {
  const files = ["components/enterprise/finance.tsx", "components/enterprise/payments-tab.tsx", "components/enterprise/reports-view.tsx", "components/enterprise/request-panel.tsx", "components/views/Documents.tsx", "components/views/Operations.tsx", "components/sales/clients-view.tsx", "components/views/SiteProgress.tsx"];
  for (const f of files) {
    const src = fs.readFileSync(f, "utf8");
    assert(!/new Blob\(/.test(src) && /csvDownload\(/.test(src), `${f} uses the guarded csvDownload`);
  }
  const exp = fs.readFileSync("lib/export.ts", "utf8");
  assert(/if \(exportGate && !\(await exportGate\(name\)\)\) return;/.test(exp), "gate before any file is produced");
  const ws = fs.readFileSync("components/workspace.tsx", "utf8");
  assert(/flags\.download/.test(ws) && /requireReauth/.test(ws) && /logDoc\(name, "Exportación CSV", "denied"/.test(ws), "download permission + re-auth + audit log");
  const sales = fs.readFileSync("components/sales/clients-view.tsx", "utf8");
  assert(/\.\.\.\(acc\.money \? \["Saldo USD", "Saldo PYG"\] : \[\]\)/.test(sales), "balances only with collections permission");
  assert(!/Konut|Tahsil|Kalan alacak/.test(sales));
});

console.log(`${checks} access suites passed.`);
