import { DatabaseSync } from "node:sqlite";
import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
export const token = () => randomBytes(32).toString("hex");
export const digest = (value) =>
  createHash("sha256").update(value).digest("hex");
export function requireThat(
  ok,
  message = "This action is unavailable. Refresh the purchase and check your role.",
) {
  if (!ok) throw new Problem(message);
}
export class Problem extends Error {}
export function storage(hosted) {
  const root = hosted
    ? process.env.RAILWAY_VOLUME_MOUNT_PATH
    : process.env.PILOT_DIR;
  const secret = process.env.PILOT_KEY?.trim();
  if (!root || !/^([a-f0-9]{64})$/.test(secret || "")) return null;
  const key = Buffer.from(secret, "hex");
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(root, "pilot.sqlite"));
  // One mounted volume, one writer. A second process fails before serving requests.
  db.exec(`PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;
PRAGMA secure_delete=ON; PRAGMA max_page_count=16384;
CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, expiry INTEGER, body BLOB);
CREATE TABLE IF NOT EXISTS usage(k TEXT PRIMARY KEY, n INTEGER, expiry INTEGER);
BEGIN EXCLUSIVE; COMMIT;`);
  const read = db.prepare("SELECT body FROM sessions WHERE id=? AND expiry>?");
  const put = db.prepare("INSERT OR REPLACE INTO sessions VALUES(?,?,?)");
  const count = db.prepare(
    "INSERT INTO usage VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN expiry<=? THEN 1 ELSE n+1 END,expiry=CASE WHEN expiry<=? THEN excluded.expiry ELSE expiry END RETURNING n",
  );
  function clean() {
    db.prepare("DELETE FROM sessions WHERE expiry<=?").run(Date.now());
    db.prepare("DELETE FROM usage WHERE expiry<=?").run(Date.now());
  }
  clean();
  setInterval(clean, 600000).unref();
  return {
    quota(k, max, ms) {
      const now = Date.now();
      requireThat(
        count.get(digest(k), now + ms, now, now).n <= max,
        "This usage limit has been reached. Please try later. Saved purchases are still available.",
      );
    },
    size: () => db.prepare("SELECT count(*) n FROM sessions").get().n,
    get(id) {
      const row = read.get(id, Date.now());
      if (!row) return null;
      const b = Buffer.from(row.body),
        c = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
      c.setAAD(Buffer.from(id));
      c.setAuthTag(b.subarray(12, 28));
      return JSON.parse(
        Buffer.concat([c.update(b.subarray(28)), c.final()]).toString(),
      );
    },
    save(id, data, until) {
      const iv = randomBytes(12),
        c = createCipheriv("aes-256-gcm", key, iv);
      c.setAAD(Buffer.from(id));
      const body = Buffer.concat([c.update(JSON.stringify(data)), c.final()]);
      put.run(id, until, Buffer.concat([iv, c.getAuthTag(), body]));
    },
  };
}
