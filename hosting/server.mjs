import { action } from "./groups.mjs";
import { storage, digest, token, requireThat, Problem } from "./store.mjs";
import { isIP } from "node:net";
import { createServer } from "node:http";
import { readFileSync, chownSync } from "node:fs";
const routes = new Map([["/health", ["text/plain", "ok"]]]);
for (const [name, type] of Object.entries({
  "index.html": "text/html",
  "styles.css": "text/css",
  "signer.js": "text/javascript",
  "planner.js": "text/javascript",
  "THIRD-PARTY-NOTICES.txt": "text/plain",
})) {
  routes.set(name === "index.html" ? "/" : "/" + name, [
    type,
    readFileSync(new URL(name, import.meta.url)),
  ]);
}
const port = Number(process.env.PORT || 4300);
const hosted = !!process.env.RAILWAY_SERVICE_ID;
const origin = hosted
  ? "https://beforestock-production.up.railway.app"
  : "http://127.0.0.1:" + port;
if (hosted && process.getuid?.() === 0) {
  if (process.env.RAILWAY_VOLUME_MOUNT_PATH === "/data")
    chownSync("/data", 1000, 1000);
  process.setgroups([]);
  process.setgid(1000);
  process.setuid(1000);
}
process.umask(0o077);
const db = storage(hosted);
const cookie = hosted ? "__Host-beforestock" : "bs-local";
const rates = new Map();
function admit(key, limit) {
  if (rates.size > 4096 && !rates.has(key)) return false;
  const n = (rates.get(key) || 0) + 1;
  rates.set(key, n);
  return n <= limit;
}
setInterval(() => rates.clear(), 60000).unref();
async function api(req, res) {
  const send = (status, data) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "Referrer-Policy": "no-referrer",
    });
    res.end(JSON.stringify(data));
  };
  if (!db)
    return send(503, {
      error: "Payment setup is offline. You can still plan orders.",
    });
  if (
    req.method !== "POST" ||
    req.headers.origin !== origin ||
    req.headers.host !== new URL(origin).host ||
    req.headers["content-type"] !== "application/json" ||
    req.headers["x-beforestock"] !== "1" ||
    (hosted && req.headers["x-forwarded-proto"] !== "https")
  )
    return send(403, { error: "Open the original BeforeStock page." });
  const ip = hosted
    ? String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "")
        .split(",")
        .at(-1)
        .trim()
    : req.socket.remoteAddress;
  const bucket = digest(isIP(ip) ? ip : "unknown");
  if (!admit("all", 1500) || !admit(bucket, 240))
    return send(429, { error: "Too many requests. Wait a minute." });
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      requireThat(length < 24576, "This order is too large.");
      chunks.push(chunk);
    }
    const b = JSON.parse(Buffer.concat(chunks).toString());
    let value = req.headers.cookie
      ?.split(/; */)
      .find((t) => t.startsWith(cookie + "="))
      ?.slice(cookie.length + 1);
    if (!/^[a-f0-9]{64}$/.test(value || "")) {
      requireThat(
        ["session", "join", "create"].includes(b.op),
        "Open this purchase in the original browser.",
      );
      value = token();
    }
    const user = digest(value);
    requireThat(admit(user, 150), "Please wait a minute before continuing.");
    const result =
      b.op === "session" ? { ready: true } : await action(db, user, bucket, b);
    res.setHeader(
      "Set-Cookie",
      cookie +
        "=" +
        value +
        "; Path=/; HttpOnly; SameSite=Strict; Max-Age=691200" +
        (hosted ? "; Secure" : ""),
    );
    send(200, result);
  } catch (err) {
    if (!(err instanceof Problem))
      console.warn(
        "Purchase request incomplete",
        err instanceof SyntaxError
          ? "invalid input"
          : err.message?.includes("testnet")
            ? "testnet"
            : err.message?.includes("test network")
              ? "network"
              : "validation",
      );
    send(400, {
      error:
        err instanceof Problem
          ? err.message
          : /testnet|test network|test account/i.test(err.message)
            ? "Stellar testnet could not verify this step. Refresh and check the same purchase shortly."
            : "This step could not be verified. Refresh the purchase and check the saved status before retrying.",
    });
  }
}
const server = createServer(
  { requestTimeout: 15000, headersTimeout: 10000, maxHeaderSize: 8192 },
  (req, res) => {
    if (req.url === "/purchase")
      return void api(req, res).catch(() => res.destroy());
    const asset = routes.get(req.url);
    const allowed = ["HEAD", "GET"].includes(req.method);
    const [type, data] =
      allowed && asset ? asset : ["text/plain", "Unavailable"];
    res.writeHead(!allowed ? 405 : asset ? 200 : 404, {
      "Content-Type": type + "; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; connect-src 'self'",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), payment=()",
      "Strict-Transport-Security": "max-age=31536000",
    });
    res.end(data);
  },
);
server.maxConnections = 96;
server.listen(
  port,
  process.env.RAILWAY_SERVICE_ID ? "0.0.0.0" : "127.0.0.1",
  () => console.log("Planner listening on port", port),
);
