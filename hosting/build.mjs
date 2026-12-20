import { build } from "esbuild";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
  readdirSync,
} from "node:fs";
const read = (file) => readFileSync(file, "utf8").replaceAll("\r\n", "\n");
mkdirSync("build", { recursive: true });
const copy = ["Dockerfile"];
const notices = "THIRD-PARTY-NOTICES.txt";
const files = [
  ...copy,
  "server.mjs",
  "signer.js",
  notices,
  "planner.js",
  "index.html",
  "styles.css",
];
for (const item of readdirSync("build", { withFileTypes: true }))
  if (!item.isFile() || !files.includes(item.name))
    throw Error("Use a clean build directory");
await build({
  entryPoints: ["hosting/server.mjs"],
  platform: "node",
  format: "esm",
  banner: {
    js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);",
  },
  bundle: true,
  target: "node24",
  outfile: "build/server.mjs",
});
await build({
  entryPoints: ["src/browser-signing.ts"],
  platform: "browser",
  format: "esm",
  bundle: true,
  minify: true,
  target: "es2022",
  outfile: "build/signer.js",
});
const result = await build({
  entryPoints: ["hosting/planner.js"],
  bundle: true,
  minify: true,
  platform: "browser",
  outfile: "build/planner.js",
  metafile: true,
  write: false,
});
for (const source of Object.keys(result.metafile.inputs))
  if (
    ![
      "hosting/planner.js",
      "hosting/checkout.js",
      "src/domain.ts",
      "src/sample.ts",
    ].includes(source)
  )
    throw Error("Unexpected module " + source);
writeFileSync("build/planner.js", result.outputFiles[0].contents);
writeFileSync(
  "build/styles.css",
  read("public/styles.css") + "\n" + read("hosting/styles.css"),
);
writeFileSync(
  "build/index.html",
  read("public/index.html")
    .replace("/app.js", "/planner.js")
    .replace("</head>", '<link rel="icon" href="data:,"></head>')
    .replace(
      "Collective purchasing",
      '<button class="btn subtle small-btn" data-action="reset">Reset</button>',
    )
    .replace('class="top-note"', 'class="reset"')
    .replace(
      "<span>Group orders</span>",
      '<a href="/THIRD-PARTY-NOTICES.txt">Credits</a>',
    )
    .replace("Loading orders", "Loading planner"),
);
for (const file of copy) copyFileSync("hosting/" + file, "build/" + file);
copyFileSync(notices, "build/" + notices);
console.log("Planner files in build/", files);
