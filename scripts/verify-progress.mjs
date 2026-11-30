// Etapa 10 · Avance de obra: planificado vs real, atrasos, programa, tareas, bitácora, y separación estricta entre
// avance físico, gasto y certificado. Permisos: la dirección de obra (arquitecto) registra avance sin ver finanzas.
import assert from "node:assert/strict";
import { seedState, applyAction, workList, budgetRows, scheduleOf, siteTasksOf, siteLogsOf, workContracts, workAccount, progressInfo } from "../lib/enterprise.ts";
import { progressSummary, workRows, workCost } from "../lib/progress.ts";
import { plannedAt, SEED_SCHEDULE } from "../lib/progress-model.ts";
import { checkAction } from "../lib/security.ts";
import { canOpenSection } from "../lib/access.ts";
import { projectStatus } from "../lib/panel.ts";
import { projectWorks, centerAccess } from "../lib/project-center.ts";
import { budgetReport } from "../lib/falcon-reports.ts";
import { resetCatalogCache, syncCatalog } from "../lib/catalog.ts";

let checks = 0;
const test = (name, fn) => { fn(); checks++; console.log("PASS:", name); };
const seed = () => structuredClone(seedState);
const ARQ = { id: "a", name: "Diego (arquitecto)", manager: false, role: "architect" };

test("Planned progress is linear between planned dates; LUZZO example schedule is flagged as example", () => {
  assert.equal(plannedAt({ plannedStart: "2026-01-01", plannedEnd: "2026-01-11" }, "2025-12-31"), 0);
  assert.equal(plannedAt({ plannedStart: "2026-01-01", plannedEnd: "2026-01-11" }, "2026-01-06"), 50);
  assert.equal(plannedAt({ plannedStart: "2026-01-01", plannedEnd: "2026-01-11" }, "2026-02-01"), 100);
  const p = progressSummary(seed(), "luzzo");
  assert(p.example, "unverified LUZZO dates are marked as example");
  assert(Object.values(SEED_SCHEDULE).every((x) => x.example));
});

test("Physical progress = existing weighted engine; planned is weighted the same way; delays are detected with their reason", () => {
  const s = seed();
  const p = progressSummary(s, "luzzo");
  assert.equal(p.physical, progressInfo(s, "luzzo").value, "one progress engine");
  const manual = workRows(s, "luzzo").reduce((a, w) => a + (w.weight * w.planned) / 100, 0);
  assert.equal(p.planned, Math.round(manual * 10) / 10);
  const w2 = p.rows.find((w) => w.id === "w2");
  assert(w2.late && w2.status === "Atrasado" && w2.schedule.delayReason, "structure is behind plan with a reason");
  assert(!p.rows.find((w) => w.id === "w1").late, "finished work is not late");
  assert(p.upcomingTasks.some((t) => t.id === "TA-001") && p.overdueTasks.some((t) => t.id === "TA-006"), "next and overdue tasks");
});

test("Physical progress, spending and certification stay separate: updating progress changes neither cost nor certificates", () => {
  let s = seed();
  const before = progressSummary(s, "luzzo");
  s = applyAction(s, { type: "work-progress", id: "w2", progress: 60, date: "2026-11-15", note: "Losa piso 6 hormigonada", actor: ARQ });
  const after = progressSummary(s, "luzzo");
  assert(after.physical > before.physical);
  assert.equal(after.spent, before.spent, "progress is not money");
  assert.equal(after.certified, before.certified, "progress is not a certificate");
  assert.equal(after.spentPct, before.spentPct);
  assert.notEqual(after.physical, after.spentPct);
  assert.deepEqual(budgetRows(s, "luzzo"), budgetRows(seed(), "luzzo"));
  const w = workContracts(s, "luzzo")[0];
  assert.equal(workAccount(s, w.id).certified, workAccount(seed(), w.id).certified);
});

test("Progress updates: history with who/when/why, automatic actual start and end, lowering needs a reason, no future dates", () => {
  let s = seed();
  assert.throws(() => applyAction(s, { type: "work-progress", id: "w2", progress: 101, date: "2026-11-15", note: "", actor: ARQ }), /entre 0 y 100/);
  assert.throws(() => applyAction(s, { type: "work-progress", id: "w2", progress: 40, date: "2026-11-15", note: "", actor: ARQ }), /motivo/);
  assert.throws(() => applyAction(s, { type: "work-progress", id: "w2", progress: 55, date: "2026-12-01", note: "", actor: ARQ }), /futura/);
  s = applyAction(s, { type: "work-progress", id: "w5", progress: 5, date: "2026-11-14", note: "Replanteo", actor: ARQ });
  assert.equal(scheduleOf(s).w5.actualStart, "2026-11-14");
  s = applyAction(s, { type: "work-progress", id: "w4", progress: 100, date: "2026-11-15", note: "", actor: ARQ });
  assert.equal(scheduleOf(s).w4.actualEnd, "2026-11-15");
  s = applyAction(s, { type: "work-progress", id: "w4", progress: 90, date: "2026-11-15", note: "Corrección de medición", actor: ARQ });
  assert.equal(scheduleOf(s).w4.actualEnd, undefined, "reopened work has no end date");
  assert.deepEqual(s.progressLog.map((e) => `${e.workId}:${e.from}->${e.to}`), ["w5:0->5", "w4:4->100", "w4:100->90"]);
  assert.equal(s.progressLog[0].by, ARQ.name);
});

test("Schedule edits validate dates; tasks and site diary are recorded with author; reminders of delay are explicit", () => {
  let s = seed();
  assert.throws(() => applyAction(s, { type: "work-schedule", id: "w5", patch: { plannedStart: "2027-05-01", plannedEnd: "2027-04-01" }, actor: ARQ }), /posterior/);
  s = applyAction(s, { type: "work-schedule", id: "w5", patch: { plannedStart: "2027-02-01", responsible: "Diego · arquitectura", delayReason: "" }, actor: ARQ });
  assert.equal(scheduleOf(s).w5.plannedStart, "2027-02-01");
  assert.equal(scheduleOf(s).w5.example, false, "edited schedule is no longer example");
  s = applyAction(s, { type: "task-create", record: { workId: "w2", name: "Curado de losa piso 6", due: "2026-11-30", responsible: "Jefe de obra" }, actor: ARQ });
  const t = siteTasksOf(s).at(-1);
  s = applyAction(s, { type: "task-done", id: t.id, done: true, actor: ARQ });
  assert.equal(siteTasksOf(s).find((x) => x.id === t.id).done.by, ARQ.name);
  assert.throws(() => applyAction(s, { type: "site-log", record: { project: "luzzo", date: "2026-11-15", text: "  " }, actor: ARQ }), /Escriba/);
  assert.throws(() => applyAction(s, { type: "site-log", record: { project: "luzzo", date: "2026-11-20", text: "x" }, actor: ARQ }), /futura/);
  s = applyAction(s, { type: "site-log", record: { project: "luzzo", date: "2026-11-15", workId: "w2", text: "Hormigonado losa piso 6", weather: "Soleado", crew: 36 }, actor: ARQ });
  assert.equal(siteLogsOf(s)[0].by, ARQ.name);
  assert.equal(siteLogsOf(s)[0].crew, 36);
});

test("Work package links its budget lines, purchases and certificates; cost compares to its own budget", () => {
  const c = workCost(seed(), "w2");
  assert.deepEqual(c.lines.map((l) => l.id), ["RB-03"]);
  assert(c.requests.some((r) => r.id === "CER-013"), "contractor certificates are linked");
  assert(c.budget > 0 && c.spent >= 0);
});

test("Permissions: the architect records progress, tasks and diary but cannot pay, collect, see sales or company cash", () => {
  for (const t of ["work-progress", "work-schedule", "task-create", "task-done", "site-log"]) assert.equal(checkAction({ role: "architect" }, t), null, t);
  for (const t of ["supplier-pay", "payment", "cash-op", "client-update", "contract"]) assert(checkAction({ role: "architect" }, t), `architect ${t}`);
  for (const sec of ["caja", "cobros", "clientes", "ventas"]) assert(!canOpenSection({ role: "architect", projects: [] }, sec), `architect cannot open ${sec}`);
  assert(canOpenSection({ role: "architect", projects: [] }, "avance-de-obra"));
  for (const r of ["sales", "viewer", "buildings"]) assert(checkAction({ role: r }, "work-progress"), r);
});

test("Weights must add up to 100 to show a project percentage (existing rule kept)", () => {
  const s = seed();
  assert.equal(workList(s).filter((w) => w.project === "luzzo").reduce((a, w) => a + w.weight, 0), 100);
  assert.notEqual(progressSummary(s, "luzzo").physical, null);
});

test("Same numbers everywhere: project center, general panel and progress center share progress; spending matches the budget report", () => {
  let s = seed();
  s = applyAction(s, { type: "work-progress", id: "w2", progress: 55, date: "2026-11-15", note: "", actor: ARQ });
  const p = progressSummary(s, "luzzo");
  assert.equal(projectStatus(s, "luzzo").progress.value, p.physical, "panel");
  assert.equal(projectWorks(s, "luzzo", centerAccess(undefined)).progress.value, p.physical, "project center");
  assert.equal(projectWorks(s, "luzzo", centerAccess(undefined)).packages.find((w) => w.id === "w2").progress, 55);
  const rep = budgetReport(s, "luzzo");
  assert.equal(Math.round(p.budget), Math.round(rep.budget), "budget = budget report");
  const rows = budgetRows(s, "luzzo");
  assert.equal(Math.round(p.spent), Math.round(rows.reduce((a, l) => a + l.actual, 0)), "spent = budget lines actual cost");
  const w2 = workCost(s, "w2");
  assert.equal(w2.spent, rows.find((l) => l.id === "RB-03").actual, "package cost = its budget line");
});

test("A new project uses the same infrastructure: packages, schedule, progress, tasks and diary work without example data", () => {
  resetCatalogCache();
  let s = applyAction(seed(), { type: "project-create", record: { name: "Torre Nueva", code: "TNV", location: "Asunción (prueba)", delivery: "A definir", description: "prueba" } });
  const id = s.projectsCustom.at(-1).id;
  syncCatalog(s);
  s = applyAction(s, { type: "work-create", record: { project: id, name: "Estructura", company: "Constructora Uno SA", value: 1000000000, weight: 60 } });
  s = applyAction(s, { type: "work-create", record: { project: id, name: "Terminaciones", company: "Terminaciones Dos SA", value: 500000000, weight: 40 } });
  const [a, b] = workList(s).filter((w) => w.project === id);
  let p = progressSummary(s, id);
  assert.equal(p.physical, 0);
  assert.equal(p.planned, null, "without a schedule nothing planned is invented");
  assert(!p.example, "a new project carries no example data");
  s = applyAction(s, { type: "work-schedule", id: a.id, patch: { plannedStart: "2026-11-01", plannedEnd: "2027-04-30" }, actor: ARQ });
  s = applyAction(s, { type: "work-schedule", id: b.id, patch: { plannedStart: "2027-03-01", plannedEnd: "2027-08-31" }, actor: ARQ });
  s = applyAction(s, { type: "work-progress", id: a.id, progress: 10, date: "2026-11-15", note: "", actor: ARQ });
  s = applyAction(s, { type: "task-create", record: { workId: a.id, name: "Replanteo", due: "2026-11-20", responsible: "Jefe de obra" }, actor: ARQ });
  s = applyAction(s, { type: "site-log", record: { project: id, date: "2026-11-15", workId: a.id, text: "Inicio de obra" }, actor: ARQ });
  p = progressSummary(s, id);
  assert.equal(p.physical, 6, "10 % of a 60 % package");
  assert(p.planned > 0 && p.planned < 10);
  assert.equal(p.upcomingTasks.length, 1);
  assert.equal(p.logs.length, 1);
  assert.equal(projectStatus(s, id).progress.value, 6);
  assert.equal(scheduleOf(s)[a.id].actualStart, "2026-11-15");
  resetCatalogCache();
  syncCatalog(seedState);
});

console.log(`${checks} progress checks passed.`);
