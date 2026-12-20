import { build } from "esbuild";
await build({
  entryPoints: ["src/browser-signing.ts"],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  outfile: "public/payment-signing.js",
  minify: true,
  legalComments: "eof",
});
