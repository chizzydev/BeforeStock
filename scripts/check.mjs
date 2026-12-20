import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
const paths = [
  ...readdirSync("src")
    .filter((f) => f.endsWith(".ts"))
    .map((f) => "src/" + f),
  "public/app.js",
  ...readdirSync("tests")
    .filter((f) => f.endsWith(".ts"))
    .map((f) => "tests/" + f),
];
for (const file of paths) {
  const result = spawnSync(process.execPath, ["--check", file], {
    stdio: "inherit",
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
  if (!readFileSync(file, "utf8").trim()) throw Error("Empty file: " + file);
}
console.log("Syntax and source checks passed for " + paths.length + " files.");
