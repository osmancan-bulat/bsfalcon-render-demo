// Versión de revisión en turco (solo en esta computadora). Compila con las opciones de desarrollador en out-review/
// —separada de out/ y de la compilación de Render, que nunca las incluye— y la sirve en http://127.0.0.1:3280.
// Uso:  node scripts/review-tr.mjs           (compila si no existe out-review y sirve)
//       node scripts/review-tr.mjs --build   (recompila siempre, p. ej. después de cambios)
//       node scripts/review-tr.mjs --build --build-only   (solo compila)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.chdir(path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));

const root = path.resolve("out-review");
const PORT = Number(process.env.PORT ?? 3280);
if (process.argv.includes("--build") || !fs.existsSync(path.join(root, "index.html"))) {
  console.log("Compilando la versión de revisión (opciones de desarrollador activas)…");
  const backup = fs.existsSync("out") ? "out.__cliente" : null;
  if (backup) fs.renameSync("out", backup);
  const r = spawnSync(process.execPath, ["--max-old-space-size=1536", "node_modules/next/dist/bin/next", "build", "--webpack"], {
    stdio: "inherit",
    env: { ...process.env, NEXT_PUBLIC_CAPITEL_DEV_OPTIONS: "1" },
  });
  fs.rmSync(root, { recursive: true, force: true });
  if (r.status === 0) fs.renameSync("out", root);
  else fs.rmSync("out", { recursive: true, force: true });
  if (backup) fs.renameSync(backup, "out");
  if (r.status !== 0) process.exit(r.status ?? 1);
}
if (process.argv.includes("--build-only")) process.exit(0);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".txt": "text/plain" };
http
  .createServer((req, res) => {
    let f = path.join(root, decodeURIComponent(req.url.split("?")[0]));
    if (!f.startsWith(root)) return res.writeHead(403).end();
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!fs.existsSync(f)) {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      return fs.createReadStream(path.join(root, "404.html")).on("error", () => res.end("404")).pipe(res);
    }
    res.writeHead(200, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream" });
    fs.createReadStream(f).pipe(res);
  })
  .listen(PORT, "127.0.0.1", () => {
    console.log(`\nRevisión en turco:   http://127.0.0.1:${PORT}/?idioma=tr`);
    console.log(`Volver al español:   http://127.0.0.1:${PORT}/?idioma=es`);
    console.log("Ctrl+C para detener.");
  });
