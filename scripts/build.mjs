import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = new URL("../", import.meta.url);
const { output } = await build({
  configFile: false,
  root: fileURLToPath(root),
  base: "./",
  publicDir: false,
  build: {
    write: false,
    rolldownOptions: { output: { comments: false } },
    target: "es2022",
    modulePreload: false,
    assetsInlineLimit: 16 * 1024 * 1024,
    chunkSizeWarningLimit: 18000,
  },
});
assert.equal(output.length, 3, output.map((file) => file.fileName).join(", "));
const code = output.find((file) => file.type === "chunk").code;
const css = output.find((file) => file.fileName.endsWith(".css")).source;
const index = output.find((file) => file.fileName === "index.html").source;
const read = (file) => readFile(new URL(file, root), "utf8");
const dependencies = ["three", "@fontsource-variable/inter", "@fontsource/barlow-condensed"];
const notices = await Promise.all([
  read("LICENSE"),
  read("NOTICE.md"),
  read("licenses/Multiface.txt"),
  ...dependencies.map(
    async (name) => name + "\n" + (await read("node_modules/" + name + "/LICENSE")),
  ),
]);
const inline = (text) => text.replace(/<\/script/gi, "<\\/script");
const html = index
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () => '<script type="module">' + inline(code) + "</script>",
  )
  .replace(/<link rel="stylesheet"[^>]*>/, () => "<style>" + css + "</style>")
  .replace(
    "</body>",
    () =>
      '<script id="credits" type="text/plain">' + inline(notices.join("\n\n")) + "</script></body>",
  );
assert.doesNotMatch(html, /(?:src|href)="\.\/assets\/[^"]+/);
assert.doesNotMatch(css, /url\((?!['"]?data:)/);
await mkdir(new URL("dist/", root), { recursive: true });
await writeFile(new URL("dist/index.html", root), html);
console.log("Saved dist/index.html");
