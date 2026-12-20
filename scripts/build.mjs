import {
  copyFileSync,
  readFileSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
const check = spawnSync(process.execPath, ["scripts/check.mjs"], {
  stdio: "inherit",
});
if (check.status !== 0) process.exit(check.status ?? 1);
const bundle = spawnSync(process.execPath, ["scripts/bundle.mjs"], {
  stdio: "inherit",
});
if (bundle.status !== 0) process.exit(bundle.status ?? 1);
mkdirSync("dist", { recursive: true });
const runtime = {
  src: [
    "browser-signing.ts",
    "domain.ts",
    "payment-service.ts",
    "payment.ts",
    "sample.ts",
    "server.ts",
    "stellar.ts",
  ],
  public: ["app.js", "styles.css", "index.html", "payment-signing.js"],
};
const allowed = new Set([
  "package.json",
  "package-lock.json",
  "THIRD-PARTY-NOTICES.txt",
  ...Object.keys(runtime),
  ...Object.entries(runtime).flatMap(([dir, names]) =>
    names.map((name) => dir + "/" + name),
  ),
]);
for (const file of readdirSync("dist", { recursive: true })) {
  if (!allowed.has(file.replaceAll("\\", "/")))
    throw Error("Unexpected build output. Use a fresh dist directory: " + file);
}
for (const [dir, names] of Object.entries(runtime)) {
  mkdirSync("dist/" + dir, { recursive: true });
  for (const name of names)
    copyFileSync(dir + "/" + name, "dist/" + dir + "/" + name);
}
copyFileSync("THIRD-PARTY-NOTICES.txt", "dist/THIRD-PARTY-NOTICES.txt");
const { name, version, engines, dependencies } = JSON.parse(
  readFileSync("package.json", "utf8"),
);
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
delete lock.packages[""].devDependencies;
for (const [path, info] of Object.entries(lock.packages))
  if (info.dev) delete lock.packages[path];
writeFileSync("dist/package-lock.json", JSON.stringify(lock, null, 2));
writeFileSync(
  "dist/package.json",
  JSON.stringify(
    {
      name,
      version,
      engines,
      dependencies,
      private: true,
      type: "module",
      scripts: { start: "node src/server.ts" },
    },
    null,
    2,
  ),
);
console.log(
  "Production package: dist/ (Node 24.13+, pinned Stellar SDK runtime, browser bundle included).",
);
