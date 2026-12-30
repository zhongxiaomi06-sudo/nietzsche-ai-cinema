// A local inspection bundle from the same React components, no Next server or network.
// Usage: node tests/offline.cjs /path/to/evidence
const path = require("node:path");
const fs = require("node:fs");
const ts = require("typescript");
const out = process.argv[2];
if (!out) throw new Error("Specify output directory");
const read = p => fs.readFileSync(p,"utf8");
const modules = {};
function compile(id) {
  if (modules[id] || id === "react") return;
  const file = [id+".ts",id+".tsx"].find(p=>fs.existsSync(p));
  if (!file) throw new Error(id);
  const {outputText} = ts.transpileModule(read(file), {
    fileName:file, compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,
      jsx:ts.JsxEmit.React,jsxFactory:"React.createElement",jsxFragmentFactory:"React.Fragment"}
  });
  modules[id] = "pending";
  modules[id] = outputText.replace(/require\("([^"]+)"\)/g, (_,dep)=>{
    const resolved = dep.startsWith(".") ? path.join(path.dirname(id),dep) : dep.replace(/^@\//,"");
    compile(resolved);
    return "require("+JSON.stringify(resolved)+")";
  });
}
compile("app/page");
const js = Object.entries(modules).map(([id,code])=>JSON.stringify(id)+":(exports,require)=>{"+code+"\n}").join(",\n");
const index = `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>尼采 · 最后的十二年 | 本地演示</title>
<style>${read("app/globals.css").replace(/^@tailwind.*$/gm,"")}</style></head><body><div id="root"></div>
<script>${read("node_modules/react/umd/react.production.min.js")}</script>
<script>${read("node_modules/react-dom/umd/react-dom.production.min.js")}</script>
<script>
if(location.protocol === "file:"){
 const base=document.createElement("base");
 base.href=${JSON.stringify(path.relative(out,path.resolve("public"))+"/")};document.head.append(base);
 const world=${read("public/twinWorld.data").replaceAll("<","\\u003c")};
 window.fetch=async url=>url==="/twinWorld.data" ? Response.json(world) : Response.json({ok:false,error:"disabled"},{status:503});
}
const sources={${js}},cache={react:React};
function load(id){ if(!cache[id]){cache[id]={};sources[id](cache[id],load)}return cache[id] }
ReactDOM.createRoot(document.querySelector("#root")).render(React.createElement(load("app/page").default));
</script></body></html>`;
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,"本地体验.html"),index);
console.log(Object.keys(modules).length+" source modules, React "+require("react").version);
