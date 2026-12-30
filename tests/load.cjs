// Run this repo's TS sources directly in Node's test runner without starting Next.
const ts = require("typescript");
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "..");
require.extensions[".ts"] = (mod, file) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  });
  mod._compile(outputText.replaceAll('require("@/', 'require("' + root + '/'), file);
};
exports.world = JSON.parse(fs.readFileSync(path.join(root, "public/twinWorld.data"), "utf8"));
exports.request = value => new Request("http://localhost/", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(value)
});
