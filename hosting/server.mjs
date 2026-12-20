import { createServer } from "node:http";
import { readFileSync } from "node:fs";
const routes = new Map([["/health", ["text/plain", "ok"]]]);
for (const [name, type] of Object.entries({
  "index.html": "text/html",
  "styles.css": "text/css",
  "planner.js": "text/javascript",
  "THIRD-PARTY-NOTICES.txt": "text/plain",
})) {
  routes.set(name === "index.html" ? "/" : "/" + name, [
    type,
    readFileSync(new URL(name, import.meta.url)),
  ]);
}
const port = Number(process.env.PORT || 4300);
createServer((req, res) => {
  const asset = routes.get(req.url);
  const allowed = ["HEAD", "GET"].includes(req.method);
  const [type, data] = allowed && asset ? asset : ["text/plain", "Unavailable"];
  res.writeHead(!allowed ? 405 : asset ? 200 : 404, {
    "Content-Type": type + "; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Security-Policy":
      "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), payment=()",
    "Strict-Transport-Security": "max-age=31536000",
  });
  res.end(data);
}).listen(port, process.env.RAILWAY_SERVICE_ID ? "0.0.0.0" : "127.0.0.1", () =>
  console.log("Planner listening on port", port),
);
